// 2단계: 반죽하기 = 손(누르기·잡고 끌기·접기) + 밀대(펴기). 반죽은 MatField 의 반죽(Dg) 높이장이며 질량이 보존된다.
//  - 손: 누르면 접촉부가 움푹 들어가 주변으로 퍼지고(탄성 스프링으로 일부 복원), 반죽을 잡고 끌면 잡은 지점의 반죽이 마우스를 따라 끌려온다.
//        가장자리를 당기면 길쭉하게 늘어나고, 안쪽으로 밀면 겹쳐 두꺼워진다. 손을 떼도 만든 형태는 그대로 남는다(원형 복원 없음).
//  - 밀대: 지나간 자리를 최소 두께까지 누르고, 눌린 반죽은 진행 방향으로 밀려 면적이 늘어난다.
//  - 이 단계의 결과(외곽선·두께 분포)가 그대로 모양/굽기로 전달된다 (sim/toBody.js).
import * as THREE from 'three';
import { BOARD_TOP } from '../render/world.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const SUB = 0.12;           // 한 번에 처리하는 최대 이동 거리 (입력 누락·큰 점프에도 질량이 안정적으로 이동)

const T = { tool: 'hand' };
const kn = { down: false, pos: null, lastMove: 0, still: 0 };          // 손: 잡은 위치
const rs = { prev: null, init: 1 };                                    // 밀대

const F = ctx => ctx.world.mixVisual.field;
const PIN_SVG = '<svg viewBox="0 0 44 24" width="34" height="20"><rect x="1" y="10" width="7" height="4" rx="2" fill="#B5804A"/><rect x="36" y="10" width="7" height="4" rx="2" fill="#B5804A"/><rect x="7" y="3" width="30" height="18" rx="6" fill="#DDB57C" stroke="#8A5A2A" stroke-width="1.5"/></svg>';
const ground = (ctx, e, y = BOARD_TOP + 0.2) => ctx.engine.groundAt(ctx.engine.ndc(e), y);
// 밀대 중심선 아래 반죽 표면 높이 (반죽 밖이면 도마 위)
function pinContactY(ctx, x, z) { const f = F(ctx); let m = 0; for (const dx of [-0.8, -0.4, 0, 0.4, 0.8]) m = Math.max(m, f.heightAt(x + dx, z)); return Math.max(0.02, m); }

function setTool(ctx, t) {
  T.tool = t; kn.down = false; kn.pos = null; rs.prev = null;
  const w = ctx.world; w.rollingPin.visible = t === 'roll';
  if (t === 'roll') { w.toolTarget.set(0, BOARD_TOP + 1.2, 1.9); w.rollingPin.position.copy(w.toolTarget); w.toolYawTarget = 0; }
}

export const doughStage = {
  id: 'dough', name: '반죽하기',
  view: { look: [0, 0.15, 0.2], pitch: 58, fitW: 3.6 },
  layout: { bowl: false, mix: false },
  title: '반죽을 치대세요',
  hint: () => (T.tool === 'hand' ? '꾹 누르거나 잡고 끌어요' : '밀대를 위아래로 밀어요'),
  meters: ctx => (T.tool === 'roll' ? [{ label: '반죽 두께', text: `${F(ctx).thicknessCm().toFixed(1)}cm` }] : []),
  canNext: ctx => { const d = ctx.state.dough; return d.knead >= 0.4 || (d.rollCm ?? 9) <= 2.4; },     // 조금이라도 반죽했으면 다음으로
  nextLabel: '모양 만들기 →',
  resetFields: ctx => { const d = ctx.state.dough, f = F(ctx); if (d.fieldDoughStart) f.restore(d.fieldDoughStart); d.body = null; d.knead = 0; d.roll = 0; d.rollCm = 1; },     // 섞기를 마친 상태부터 다시

  enter(ctx) {
    const d = ctx.state.dough, f = F(ctx);
    if (d.body) { if (d.fieldAtShape) f.restore(d.fieldAtShape); d.body = null; }               // 모양 단계에서 돌아옴: 만들어 둔 반죽 형태 그대로 복원
    else { f.finalize(); if (ctx.forward || !d.fieldDoughStart) d.fieldDoughStart = f.snapshot(); }   // 섞기에서 넘어옴: 남은 재료를 반죽으로 확정(위치·형태 유지)
    f.mode = 'board'; f.computeStats(d.params.color); rs.init = Math.max(f.thicknessCm(), 1); kn.down = false; kn.pos = null; rs.prev = null; d.rollCm = f.thicknessCm();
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
    const d = ctx.state.dough, f = F(ctx); document.querySelectorAll('#panel [data-tool]').forEach(b => b.classList.toggle('has', b.dataset.tool === T.tool));
    f.computeStats(d.params.color); d.rollCm = f.thicknessCm();
    const prog = clamp((rs.init - d.rollCm) / Math.max(0.5, rs.init - 1.2)); d.roll = prog;
    ctx.engine.view.fitW = 3.6 + 2.4 * clamp(prog + f.stats.area / 6);   // 펼칠수록 화면이 넓어진다
    if (T.tool === 'hand' && kn.down && kn.pos) {                    // 잡은 채 멈춰 있으면 손가락이 반죽을 누른다
      kn.still += dt; if (kn.still > 0.12) { f.press(kn.pos.x, kn.pos.z, 0.3, 1.2 + 1.2 * d.params.softness, dt); d.knead = clamp(d.knead + dt * 0.02); }
    }
    if (!(T.tool === 'hand' && kn.down) && !rs.prev) f.coalesce(dt, 0.3 + 0.7 * clamp(d.knead));     // 조작 중이 아닐 때만 점탄성으로 서서히 뭉친다(밀대로 편 뒤에는 비활성)
    if (d.knead > 0.02 && !f.rolled) f.smoothDough(0.012 * d.knead * Math.min(1, dt * 20));       // 치댈수록 표면이 매끈하고 고르게 (외곽선은 유지)
  },

  pointer: {
    down(ctx, e) {
      const f = F(ctx);
      if (T.tool === 'hand') { const p = ground(ctx, e); if (p && f.doughAt(p.x, p.z, 0.32)) { kn.down = true; kn.pos = { x: p.x, z: p.z }; kn.still = 0; } return; }
      const p = ctx.engine.groundAt(ctx.engine.ndc(e), BOARD_TOP); rs.prev = p; if (p) ctx.world.toolTarget.set(p.x, BOARD_TOP + pinContactY(ctx, p.x, p.z), p.z);
    },
    move(ctx, e) {
      const d = ctx.state.dough, f = F(ctx);
      if (T.tool === 'hand') {
        if (!kn.down || !kn.pos) return;
        const p = ground(ctx, e); if (!p) return;                    // 반죽 바깥으로 나가도 잡은 상태는 유지된다
        const vx = p.x - kn.pos.x, vz = p.z - kn.pos.z, len = Math.hypot(vx, vz);
        if (len > 0.004) {
          const n = Math.ceil(len / SUB);
          for (let s = 0; s < n; s++) { f.drag(kn.pos.x + vx * s / n, kn.pos.z + vz * s / n, vx / n, vz / n); }    // 서브스텝: 빠른 드래그도 누락 없이 같은 거리만큼 이동
          kn.pos = { x: p.x, z: p.z }; kn.still = 0; d.knead = clamp(d.knead + len * 0.04);
        }
        return;
      }
      const p = ctx.engine.groundAt(ctx.engine.ndc(e), BOARD_TOP), w = ctx.world;
      if (!p || !rs.prev) { rs.prev = p; return; }
      // 밀대는 항상 가로(x축)로 놓이고, 위아래(z) 이동량만큼만 반죽을 민다. 좌우 이동은 밀대를 옮길 뿐 반죽을 누르지 않는다.
      const vx = p.x - rs.prev.x, vz = p.z - rs.prev.z, dz = Math.abs(vz);
      w.toolYawTarget = 0;
      if (dz < 0.004) { rs.prev = p; w.toolTarget.set(p.x, BOARD_TOP + pinContactY(ctx, p.x, p.z), p.z); return; }
      const n = Math.ceil(dz / SUB); let topY = 0;
      for (let s = 1; s <= n; s++) { const fr = s / n; f.roll(rs.prev.x + vx * fr, rs.prev.z + vz * fr, vz / n); topY = Math.max(topY, pinContactY(ctx, rs.prev.x + vx * fr, rs.prev.z + vz * fr)); }
      rs.prev = p; d.knead = clamp(d.knead + dz * 0.01);
      w.toolTarget.set(p.x, BOARD_TOP + Math.max(topY, pinContactY(ctx, p.x, p.z), 0.02), p.z);      // 밀대는 닿은 반죽 표면 높이에 맞춰 오르내린다 (공중에 뜨지 않음)
      w.rollingPin.userData.inner.rotation.x += vz / 0.24;          // 구르듯 회전 (이동 방향 기준)
    },
    up() { kn.down = false; kn.pos = null; rs.prev = null; },
    cancel() { kn.down = false; kn.pos = null; rs.prev = null; },
  },
};
