// 2~8단계 + 인트로.
//  치대기/밀기는 실제 정점 변형(DoughBody)을 사용한다. 나머지(발효·굽기·꾸미기·결과)는 기본 상호작용 수준.
import * as THREE from 'three';
import { BOARD_TOP } from '../render/world.js';
import { UNIT_CM } from '../render/doughBody.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const SUB = 0.1;            // 한 번에 처리하는 최대 이동 거리 (정점 뒤집힘 방지용 서브스텝)

export const introStage = {
  id: 'intro', name: '시작', intro: true,
  view: { look: [0, 0.6, 0.2], pitch: 50, fitW: 5.6, sway: 0.28 },
  layout: { bowl: true, mix: true },
  hint: () => '', meters: () => [], canNext: () => true, nextLabel: '시작',
  resetFields() {},
};

// ───────────────────────── 치대기 ─────────────────────────
const kn = { down: false, last: null, phase: 0 };
function hitDough(ctx, e) {
  const h = ctx.engine.pick(ctx.engine.ndc(e), [ctx.world.dough.mesh]);
  return h ? { x: h.point.x, z: h.point.z, hit: h } : null;
}
export const kneadStage = {
  id: 'knead', name: '치대기',
  view: { look: [0, 0.2, 0.2], pitch: 58, fitW: 4.2 },
  layout: { bowl: false, mix: false },
  hint: ctx => ctx.state.dough.knead >= 1 ? '잘 치댔어요! 다음 단계로 가요' : '반죽을 꾹 누르고, 누른 채로 밀어 치대보세요',
  meters: ctx => [{ label: '치댄 정도', value: ctx.state.dough.knead, text: `${Math.floor(ctx.state.dough.knead * 100)}%` }],
  canNext: ctx => ctx.state.dough.knead >= 1, nextLabel: '밀기 →',
  resetFields: ctx => { const d = ctx.state.dough; d.body = null; d.knead = 0; },   // 처음 확정 상태부터 다시
  enter(ctx) {
    const d = ctx.state.dough; ctx.world.dough.freeze(d);          // 믹싱 결과를 정점으로 확정 (이후 영구 변형)
    kn.down = false; kn.last = null;
  },
  update(dt, ctx) {
    const d = ctx.state.dough;
    if (kn.down && kn.last && d.body) {                            // 누르고 있는 동안 접촉 지점이 서서히 눌린다
      d.body.pressAt(kn.last.x, kn.last.z, { dt, rf: 0.5, soft: d.params.softness, el: 0.2 + 0.3 * d.params.firmness });
      d.knead = clamp(d.knead + dt * 0.02);
    }
  },
  pointer: {
    down(ctx, e) { kn.down = true; const h = hitDough(ctx, e); kn.last = h; },
    move(ctx, e) {
      const d = ctx.state.dough, h = hitDough(ctx, e);
      if (!h) { kn.last = null; return; }
      if (kn.last && d.body) {
        const vx = h.x - kn.last.x, vz = h.z - kn.last.z, len = Math.hypot(vx, vz);
        if (len > 0.003) {
          const n = Math.ceil(len / SUB);
          for (let s = 1; s <= n; s++) {                           // 서브스텝: 정점이 뒤집히거나 찢어지지 않게
            const f = s / n, cx = kn.last.x + vx * f, cz = kn.last.z + vz * f;
            kn.phase += len / n * 9;
            d.body.dragAt(cx, cz, vx / n, vz / n, { rf: 0.5, phase: kn.phase, el: 0.2 + 0.3 * d.params.firmness });
          }
          d.knead = clamp(d.knead + len * 0.05);
        }
      }
      kn.last = h;
    },
    up() { kn.down = false; kn.last = null; },
  },
};

// ───────────────────────── 밀기 ─────────────────────────
const rs = { prev: null, axis: new THREE.Vector2(1, 0), init: 0 };
export const rollStage = {
  id: 'roll', name: '밀기',
  view: { look: [0, 0.1, 0.2], pitch: 62, fitW: 6.2 },
  layout: { bowl: false, mix: false },
  hint: ctx => rollStage.cm(ctx) <= 1.2 ? '좋아요! 더 얇게 밀어도 돼요' : '밀대를 드래그해서 반죽을 얇게 펴세요',
  cm: ctx => ctx.state.dough.body ? ctx.state.dough.body.thicknessCm : 3,
  meters: ctx => { const cm = rollStage.cm(ctx); return [{ label: '반죽 두께', value: clamp(1 - (cm - 0.5) / Math.max(0.5, rs.init - 0.5)), text: `${cm.toFixed(1)}cm${cm <= 1.2 ? ' OK' : ''}` }]; },
  canNext: ctx => rollStage.cm(ctx) <= 1.2, nextLabel: '모양 만들기 →',
  resetFields: ctx => { const d = ctx.state.dough; if (d.body) d.body.restore('roll', d); d.roll = 0; },
  enter(ctx) {
    const d = ctx.state.dough; if (ctx.forward || !d.body.snaps.roll) d.body.snapshot('roll', d); d.body.measure(); rs.init = d.body.thicknessCm;
    rs.prev = null; const w = ctx.world;
    w.toolTarget.set(0, BOARD_TOP + 1.2, 1.9); w.rollingPin.visible = true; w.rollingPin.position.copy(w.toolTarget); w.toolYawTarget = 0;
  },
  exit(ctx) { ctx.world.rollingPin.visible = false; },
  update(dt, ctx) {
    const d = ctx.state.dough; if (!d.body) return;
    d.rollCm = d.body.thicknessCm;                                  // 점수(밀기 두께)용
    ctx.engine.view.fitW = 4.4 + 2.2 * clamp((rs.init - d.body.thicknessCm) / Math.max(0.5, rs.init - 0.5));
    d.roll = clamp((rs.init - d.body.thicknessCm) / Math.max(0.5, rs.init - 0.5));
  },
  pointer: {
    down(ctx, e) { const p = ctx.engine.groundAt(ctx.engine.ndc(e), BOARD_TOP); rs.prev = p; if (p) ctx.world.toolTarget.set(p.x, BOARD_TOP + 1.2, p.z); },
    move(ctx, e) {
      const p = ctx.engine.groundAt(ctx.engine.ndc(e), BOARD_TOP), w = ctx.world, d = ctx.state.dough; if (!p || !rs.prev || !d.body) { rs.prev = p; return; }
      const vx = p.x - rs.prev.x, vz = p.z - rs.prev.z, len = Math.hypot(vx, vz);
      if (len < 0.004) return;
      // 밀대 축은 이동 방향에 수직. 부호를 맞춰 부드럽게 보간
      let ax = -vz / len, az = vx / len; if (ax * rs.axis.x + az * rs.axis.y < 0) { ax = -ax; az = -az; }
      rs.axis.set(rs.axis.x + (ax - rs.axis.x) * 0.4, rs.axis.y + (az - rs.axis.y) * 0.4).normalize();
      const n = Math.ceil(len / SUB); let topY = 0;
      for (let s = 1; s <= n; s++) {
        const f = s / n, r = d.body.rollAt(rs.prev.x + vx * f, rs.prev.z + vz * f, rs.axis.x, rs.axis.y, len / n, { soft: d.params.softness });
        if (r.topY > topY) topY = r.topY;
      }
      rs.prev = p;
      // 밀대는 닿은 반죽 높이를 따라 오르내리고, 이동 방향에 맞춰 회전
      w.toolTarget.set(p.x, BOARD_TOP + Math.max(topY, 0.09), p.z);
      w.toolYawTarget = w.toolYaw + Math.atan2(Math.sin(Math.atan2(-rs.axis.y, rs.axis.x) - w.toolYaw), Math.cos(Math.atan2(-rs.axis.y, rs.axis.x) - w.toolYaw));
      const fwdSign = Math.sign(vx * rs.axis.y * -1 + vz * rs.axis.x) || 1;
      w.rollingPin.userData.inner.rotation.x -= fwdSign * len / 0.24;
    },
    up() { rs.prev = null; },
  },
};

