// 2단계: 반죽하기 = 기존 '치대기'(손) + '밀대로 펴기'(밀대)를 한 화면에 통합. 도구는 손/밀대 두 가지.
// 반죽의 실제 정점 변형(DoughBody.pressAt / dragAt / rollAt)과 밀대·부피 보존 로직은 그대로이고, 수치/평가 항목만 제거했다.
import * as THREE from 'three';
import { BOARD_TOP } from '../render/world.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const SUB = 0.1;            // 한 번에 처리하는 최대 이동 거리 (정점 뒤집힘 방지용 서브스텝)

const T = { tool: 'hand' };
const kn = { down: false, last: null, phase: 0 };                       // 손
const rs = { prev: null, axis: new THREE.Vector2(1, 0), init: 1 };      // 밀대

const hitDough = (ctx, e) => { const h = ctx.engine.pick(ctx.engine.ndc(e), [ctx.world.dough.mesh]); return h ? { x: h.point.x, z: h.point.z } : null; };
const PIN_SVG = '<svg viewBox="0 0 44 24" width="34" height="20"><rect x="1" y="10" width="7" height="4" rx="2" fill="#B5804A"/><rect x="36" y="10" width="7" height="4" rx="2" fill="#B5804A"/><rect x="7" y="3" width="30" height="18" rx="6" fill="#DDB57C" stroke="#B5804A" stroke-width="1.6"/></svg>';

function setTool(ctx, t) {
  T.tool = t; kn.down = false; kn.last = null; rs.prev = null;
  const w = ctx.world; w.rollingPin.visible = t === 'roll';
  if (t === 'roll') { w.toolTarget.set(0, BOARD_TOP + 1.2, 1.9); w.rollingPin.position.copy(w.toolTarget); w.toolYawTarget = 0; }
}

export const doughStage = {
  id: 'dough', name: '반죽하기',
  view: { look: [0, 0.2, 0.2], pitch: 60, fitW: 4.4 },
  layout: { bowl: false, mix: false },
  hint: () => (T.tool === 'hand' ? '손으로 꾹꾹 눌러서 치대요' : '밀대로 쭉쭉 밀어서 펴요'),
  meters: () => [],
  canNext: ctx => { const d = ctx.state.dough; return d.knead >= 0.4 || (d.rollCm ?? 9) <= 1.6; },     // 조금이라도 반죽했으면 다음으로
  nextLabel: '모양 만들기 →',
  resetFields: ctx => { const d = ctx.state.dough; d.body = null; d.knead = 0; d.roll = 0; d.rollCm = 1; },     // 처음 확정 상태부터 다시

  enter(ctx) {
    const d = ctx.state.dough; ctx.world.dough.freeze(d);          // 믹싱 결과를 정점으로 확정 (이후 영구 변형)
    d.body.measure(); rs.init = d.body.thicknessCm; kn.down = false; kn.last = null; rs.prev = null;
    ctx.ui.setPanel(el => {
      const row = document.createElement('div'); row.className = 'ing-grid tools';
      for (const [id, icon, name] of [['hand', '<span class="ic">✋</span>', '손'], ['roll', PIN_SVG, '밀대']]) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'ing big'; b.dataset.tool = id; b.innerHTML = `${icon}<span class="nm">${name}</span>`;
        b.addEventListener('click', () => setTool(ctx, id)); row.appendChild(b);
      }
      el.appendChild(row);
    });
    setTool(ctx, 'hand');
  },
  exit(ctx) { ctx.world.rollingPin.visible = false; kn.down = false; },
  update(dt, ctx) {
    const d = ctx.state.dough; if (!d.body) return;
    document.querySelectorAll('#panel [data-tool]').forEach(b => b.classList.toggle('has', b.dataset.tool === T.tool));
    d.rollCm = d.body.thicknessCm;
    const prog = clamp((rs.init - d.rollCm) / Math.max(0.5, rs.init - 0.5)); d.roll = prog;
    ctx.engine.view.fitW = 4.4 + 2.2 * prog;                        // 펼칠수록 화면이 넓어진다
    if (T.tool === 'hand' && kn.down && kn.last) {                  // 누르고 있는 동안 접촉 지점이 서서히 눌린다
      d.body.pressAt(kn.last.x, kn.last.z, { dt, rf: 0.5, soft: d.params.softness, el: 0.2 + 0.3 * d.params.firmness });
      d.knead = clamp(d.knead + dt * 0.02);
    }
  },

  pointer: {
    down(ctx, e) {
      if (T.tool === 'hand') { kn.down = true; kn.last = hitDough(ctx, e); return; }
      const p = ctx.engine.groundAt(ctx.engine.ndc(e), BOARD_TOP); rs.prev = p; if (p) ctx.world.toolTarget.set(p.x, BOARD_TOP + 1.2, p.z);
    },
    move(ctx, e) {
      const d = ctx.state.dough;
      if (T.tool === 'hand') {
        const h = hitDough(ctx, e);
        if (!h) { kn.last = null; return; }
        if (kn.last && d.body) {
          const vx = h.x - kn.last.x, vz = h.z - kn.last.z, len = Math.hypot(vx, vz);
          if (len > 0.003) {
            const n = Math.ceil(len / SUB);
            for (let s = 1; s <= n; s++) {                          // 서브스텝: 정점이 뒤집히거나 찢어지지 않게
              const f = s / n; kn.phase += len / n * 9;
              d.body.dragAt(kn.last.x + vx * f, kn.last.z + vz * f, vx / n, vz / n, { rf: 0.5, phase: kn.phase, el: 0.2 + 0.3 * d.params.firmness });
            }
            d.knead = clamp(d.knead + len * 0.05);
          }
        }
        kn.last = h; return;
      }
      const p = ctx.engine.groundAt(ctx.engine.ndc(e), BOARD_TOP), w = ctx.world;
      if (!p || !rs.prev || !d.body) { rs.prev = p; return; }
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
      const a = Math.atan2(-rs.axis.y, rs.axis.x);
      w.toolYawTarget = w.toolYaw + Math.atan2(Math.sin(a - w.toolYaw), Math.cos(a - w.toolYaw));
      const fwdSign = Math.sign(vx * rs.axis.y * -1 + vz * rs.axis.x) || 1;
      w.rollingPin.userData.inner.rotation.x -= fwdSign * len / 0.24;
    },
    up() { kn.down = false; kn.last = null; rs.prev = null; },
  },
};
