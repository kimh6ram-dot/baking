// 1단계: 재료 넣기 + 섞기
//  - 재료 버튼 터치/길게 누르기 → 볼에 투입 (분말=입자 낙하·더미, 액체=줄기·웅덩이, 고체=3D 오브젝트)
//  - 주걱 선택 후 볼 안에서 원을 그리며 드래그 → 이동 거리·회전 방향 기반으로 섞임 진행
//  - 제자리 터치/클릭은 진행도에 기여하지 않는다
import { INGREDIENTS, BY_ID } from '../data/ingredients.js';
import { addIngredient, amountOf, liquidAmount, recalc, textureLabel, createDough } from '../state/dough.js';
import { BOWL_FLOOR, BOWL_INNER_R } from '../render/world.js';

const NEED = 16;           // 섞임 100%에 필요한 (가중) 이동 거리
const MAX_STEP = 0.5;      // 한 이벤트로 인정하는 최대 이동 (순간이동 방지)

const mixState = { spatula: false, drag: null, dirMemory: 0, holdTimer: 0, holdDelay: 0, holdId: null, btns: {} };

function clampBowl(p) {
  const r = Math.hypot(p.x, p.z);
  if (r > BOWL_INNER_R) { p.x *= BOWL_INNER_R / r; p.z *= BOWL_INNER_R / r; }
  return p;
}

export const mixStage = {
  id: 'mix', name: '재료 섞기',
  view: { look: [0, 0.5, 0.15], pitch: 63, fitW: 4.9 },
  layout: { bowl: true, mix: true },
  tool: true,

  resetFields(ctx) {
    const s = ctx.state, fresh = createDough();
    s.dough.ingredients = {}; s.dough.solids = []; s.dough.mix = 0; s.dough.mixed = false; s.dough.seed = fresh.seed;
    s.dough.body = null; recalc(s.dough); ctx.world.mixVisual.reset(); mixState.spatula = false; mixState.drag = null;
  },

  hint(ctx) {
    const d = ctx.state.dough, total = d.params.total;
    if (total === 0) return '아래 재료를 눌러 볼에 넣어보세요 (길게 누르면 계속 넣어져요)';
    if (!d.ingredients.flour) return '강력분은 꼭 필요해요';
    if (liquidAmount(d) === 0) return '우유·물·계란 같은 수분 재료도 넣어주세요';
    if (d.mixed) return '반죽이 완성됐어요! 다음 단계로 가요';
    if (!mixState.spatula) return '주걱을 선택하고, 볼 안에서 원을 그리며 드래그해 섞으세요';
    return '볼 안에서 원을 그리듯 크게 저어주세요';
  },

  meters(ctx) {
    const d = ctx.state.dough; if (d.params.total === 0) return [];
    return [
      { label: '섞인 정도', value: d.mix, text: `${Math.floor(d.mix * 100)}%` },
      { label: '수분', value: Math.min(1, d.params.hydration / 1.2), text: textureLabel(d) },
    ];
  },

  canNext(ctx) { const d = ctx.state.dough; return d.mixed && d.ingredients.flour && liquidAmount(d) > 0; },
  nextLabel: '치대기 →',

  enter(ctx) {
    mixState.drag = null; mixState.dirMemory = 0;
    ctx.ui.setPanel(el => this.buildPanel(el, ctx));
    this.refreshToolButton(ctx);
  },
  exit(ctx) { this.stopHold(); ctx.world.spatula.visible = false; mixState.drag = null; },

  refreshToolButton(ctx) {
    ctx.ui.setToolButton('🥄 주걱', mixState.spatula, () => { mixState.spatula = !mixState.spatula; this.refreshToolButton(ctx); this.applyTool(ctx); });
  },
  applyTool(ctx) {
    const w = ctx.world; w.spatula.visible = mixState.spatula;
    if (mixState.spatula) { w.toolTarget.set(1.5, BOWL_FLOOR + 1.3, 0.6); w.spatula.position.copy(w.toolTarget); }
  },

  buildPanel(el, ctx) {
    const grid = document.createElement('div'); grid.className = 'ing-grid';
    mixState.btns = {};
    for (const s of INGREDIENTS) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ing'; b.dataset.id = s.id;
      b.innerHTML = `<span class="ic">${s.icon}</span><span class="nm">${s.name}</span><em class="qty"></em>`;
      b.addEventListener('pointerdown', e => { e.preventDefault(); this.startHold(ctx, s.id); });
      for (const t of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(t, () => this.stopHold());
      b.addEventListener('contextmenu', e => e.preventDefault());
      mixState.btns[s.id] = b; grid.appendChild(b);
    }
    el.appendChild(grid);
  },

  add(ctx, id) {
    const d = ctx.state.dough, r = addIngredient(d, id);
    if (!r.ok) { ctx.ui.toast(r.reason); this.stopHold(); return; }
    ctx.world.mixVisual.spawnAdd(id, d);
    const b = mixState.btns[id]; if (b) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  },
  startHold(ctx, id) {
    this.stopHold(); mixState.holdId = id; this.add(ctx, id);
    mixState.holdDelay = 0.35; mixState.holdTimer = 0.14;
  },
  stopHold() { mixState.holdId = null; },

  update(dt, ctx) {
    // 길게 누르면 일정 간격으로 계속 투입
    if (mixState.holdId) {
      if (mixState.holdDelay > 0) mixState.holdDelay -= dt;
      else { mixState.holdTimer -= dt; if (mixState.holdTimer <= 0) { mixState.holdTimer = 0.14; this.add(ctx, mixState.holdId); } }
    }
    const d = ctx.state.dough;
    for (const id in mixState.btns) {
      const q = mixState.btns[id].querySelector('.qty'), a = amountOf(d, id), s = BY_ID[id];
      const txt = a > 0 ? `${a}${s.unitLabel}` : '';
      if (q.textContent !== txt) q.textContent = txt;
      mixState.btns[id].classList.toggle('has', a > 0);
      mixState.btns[id].classList.toggle('maxed', a + s.unit > s.max);
    }
    if (!mixState.drag && mixState.spatula) {
      // 대기 중 주걱은 볼 가장자리에서 살짝 흔들린다
      const t = ctx.engine.time; ctx.world.toolTarget.set(1.5 + Math.sin(t * 1.5) * 0.05, BOWL_FLOOR + 1.3, 0.6);
    }
  },

  pointer: {
    down(ctx, e) {
      if (!mixState.spatula) { if (ctx.state.dough.params.total > 0) ctx.ui.toast('먼저 🥄 주걱을 선택하세요'); return; }
      const p = ctx.engine.groundAt(ctx.engine.ndc(e), BOWL_FLOOR + 0.6); if (!p) return;
      mixState.drag = { prev: clampBowl(p) }; mixState.dirMemory = 0;
      ctx.world.toolTarget.set(mixState.drag.prev.x, BOWL_FLOOR + 0.55, mixState.drag.prev.z);
    },
    move(ctx, e) {
      const dr = mixState.drag; if (!dr) return;
      const raw = ctx.engine.groundAt(ctx.engine.ndc(e), BOWL_FLOOR + 0.6); if (!raw) return;
      const p = clampBowl(raw), prev = dr.prev, w = ctx.world;
      w.toolTarget.set(p.x, BOWL_FLOOR + 0.55, p.z);
      const dx = p.x - prev.x, dz = p.z - prev.z, dist = Math.hypot(dx, dz);
      if (dist < 0.004) return;                                     // 정지 = 진행 없음
      const d = ctx.state.dough; dr.prev = p;
      if (d.params.total === 0) return;
      const step = Math.min(dist, MAX_STEP);
      const r = Math.hypot(prev.x, prev.z);
      // 회전 성분: 중심 기준 각도 변화 (부호 = 시계/반시계)
      const dth = Math.atan2(prev.x * p.z - prev.z * p.x, prev.x * p.x + prev.z * p.z);
      const arc = r > 0.2 ? Math.min(Math.abs(dth) * Math.min(r, 1.4), MAX_STEP) : 0;
      // 같은 방향으로 계속 도는 정도 (왔다갔다 문지르기보다 원을 그릴 때 더 크게 인정)
      mixState.dirMemory = mixState.dirMemory * 0.9 + Math.sign(dth) * 0.1;
      const coherence = 0.55 + 0.45 * Math.min(1, Math.abs(mixState.dirMemory) * 2);
      const gain = (arc + 0.2 * step) * coherence;
      const need = NEED * (1 + 0.5 * d.params.firmness) * (1 + d.params.total / 900) * (1.15 - 0.3 * d.params.softness);
      const before = d.mix;
      d.mix = Math.min(1, d.mix + gain / need);
      if (d.mix > 0.985) d.mix = 1;
      w.mixVisual.swirl += dth * 1.4; w.dough.group.rotation.y += dth * 0.5;
      if (!d.mixed && d.mix >= 1) { d.mixed = true; ctx.ui.toast('반죽 완성!'); }
      void before;
    },
    up(ctx) { mixState.drag = null; },
  },
};
