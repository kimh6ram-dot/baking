// 1단계: 재료 섞기
//  - 기본 재료(밀가루·우유·계란·버터)는 적절한 양으로 자동 제공 (설탕·이스트는 내부 처리, UI 비노출)
//  - 플레이어는 맛(플레인/초코/말차/딸기) 한 가지만 고르고, 주걱을 원형으로 드래그해 섞는다 (섞임 진행·재료가 합쳐지는 연출은 기존 그대로)
//  - 제자리 터치/클릭은 진행도에 기여하지 않는다 (이동 거리·회전 방향 기반)
import { FLAVORS, setRecipe, setFlavor, VISIBLE_BASE, recalc } from '../state/dough.js';
import { BOWL_FLOOR, BOWL_INNER_R } from '../render/world.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const NEED = 16;           // 섞임 100%에 필요한 (가중) 이동 거리
const MAX_STEP = 0.5;      // 한 이벤트로 인정하는 최대 이동 (순간이동 방지)

const tipY = d => BOWL_FLOOR + 0.16 + 0.24 * Math.min(1, d.mix * 1.2);   // 주걱 끝이 재료(점점 높아지는 반죽) 속에 잠기도록
const mx = { drag: null, dirMemory: 0, timers: [] };

function clampBowl(p) {
  const r = Math.hypot(p.x, p.z);
  if (r > BOWL_INNER_R) { p.x *= BOWL_INNER_R / r; p.z *= BOWL_INNER_R / r; }
  return p;
}
function pourIn(ctx, ids, gap = 260) {            // 재료가 차례로 쏟아져 들어가는 연출
  const d = ctx.state.dough;
  ids.forEach((id, i) => mx.timers.push(setTimeout(() => { if (d.ingredients[id]) ctx.world.mixVisual.spawnAdd(id, d); }, 150 + i * gap)));
}

export const mixStage = {
  id: 'mix', name: '재료 섞기',
  view: { look: [0, 0.45, 0.15], pitch: 60, fitW: 4.7 },   // 믹싱 볼이 크게
  title: '재료를 섞어주세요.',
  layout: { bowl: true, mix: true },

  resetFields(ctx) {
    const s = ctx.state, d = s.dough;
    d.ingredients = {}; d.solids = []; d.mix = 0; d.mixed = false; d.body = null; d.flavor = 'plain';
    recalc(d); ctx.world.mixVisual.reset(); mx.drag = null;
  },

  hint: ctx => (ctx.state.dough.mixed ? '다 섞였어요! 다음으로 가요' : '주걱을 돌려서 섞어요'),
  meters: () => [],
  canNext: ctx => ctx.state.dough.mixed,
  nextLabel: '반죽하기 →',

  enter(ctx) {
    const d = ctx.state.dough; mx.drag = null; mx.dirMemory = 0;
    if (!d.ingredients.flour) { setRecipe(d, d.flavor || 'plain'); pourIn(ctx, [...VISIBLE_BASE, FLAVORS[d.flavor].ing].filter(Boolean)); }   // 처음 들어오면 자동으로 재료 제공
    ctx.ui.setPanel(el => this.buildPanel(el, ctx));
    const w = ctx.world; w.spatula.visible = true; w.toolTarget.set(1.5, BOWL_FLOOR + 1.3, 0.6); w.spatula.position.copy(w.toolTarget);   // 주걱은 항상 손에 들려 있다
  },
  exit(ctx) { mx.timers.forEach(clearTimeout); mx.timers = []; ctx.world.spatula.visible = false; mx.drag = null; },

  buildPanel(el, ctx) {
    const row = document.createElement('div'); row.className = 'ing-grid flavors';
    for (const [id, f] of Object.entries(FLAVORS)) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ing big'; b.dataset.flavor = id;
      b.innerHTML = `<span class="ic">${f.icon}</span><span class="nm">${f.name}</span>`;
      b.addEventListener('click', () => {
        const d = ctx.state.dough;
        if (setFlavor(d, id) && FLAVORS[id].ing) ctx.world.mixVisual.spawnAdd(FLAVORS[id].ing, d);
      });
      row.appendChild(b);
    }
    el.appendChild(row);
  },

  update(dt, ctx) {
    const d = ctx.state.dough;
    document.querySelectorAll('#panel [data-flavor]').forEach(b => b.classList.toggle('has', b.dataset.flavor === d.flavor));
    if (!mx.drag) { const t = ctx.engine.time; ctx.world.toolTarget.set(1.5 + Math.sin(t * 1.5) * 0.05, BOWL_FLOOR + 1.3, 0.6); }   // 대기 중 주걱은 볼 가장자리에서 살짝 흔들림
  },

  pointer: {
    down(ctx, e) {
      const p = ctx.engine.groundAt(ctx.engine.ndc(e), BOWL_FLOOR + 0.6); if (!p) return;
      mx.drag = { prev: clampBowl(p) }; mx.dirMemory = 0;
      ctx.world.toolTarget.set(mx.drag.prev.x, tipY(ctx.state.dough), mx.drag.prev.z);
    },
    move(ctx, e) {
      const dr = mx.drag; if (!dr) return;
      const raw = ctx.engine.groundAt(ctx.engine.ndc(e), BOWL_FLOOR + 0.6); if (!raw) return;
      const p = clampBowl(raw), prev = dr.prev, w = ctx.world;
      w.toolTarget.set(p.x, tipY(ctx.state.dough), p.z);
      const dx = p.x - prev.x, dz = p.z - prev.z, dist = Math.hypot(dx, dz);
      if (dist < 0.004) return;                                     // 정지 = 진행 없음
      const d = ctx.state.dough; dr.prev = p;
      if (d.params.total === 0) return;
      const step = Math.min(dist, MAX_STEP), r = Math.hypot(prev.x, prev.z);
      // 회전 성분: 중심 기준 각도 변화 (부호 = 시계/반시계)
      const dth = Math.atan2(prev.x * p.z - prev.z * p.x, prev.x * p.x + prev.z * p.z);
      const arc = r > 0.2 ? Math.min(Math.abs(dth) * Math.min(r, 1.4), MAX_STEP) : 0;
      // 같은 방향으로 계속 도는 정도 (왔다갔다 문지르기보다 원을 그릴 때 더 크게 인정)
      mx.dirMemory = mx.dirMemory * 0.9 + Math.sign(dth) * 0.1;
      const coherence = 0.55 + 0.45 * Math.min(1, Math.abs(mx.dirMemory) * 2);
      const gain = (arc + 0.2 * step) * coherence;
      const need = NEED * (1 + 0.5 * d.params.firmness) * (1 + d.params.total / 900) * (1.15 - 0.3 * d.params.softness);
      d.mix = Math.min(1, d.mix + gain / need);
      if (d.mix > 0.985) d.mix = 1;
      const mv = w.mixVisual; mv.swirl += dth * 1.4; mv.swirlVel = clamp(mv.swirlVel * 0.7 + dth * 1.4 * 50 * 0.3, -9, 9);   // 빨리 저을수록 재료가 더 빨리 돈다
      w.dough.group.rotation.y += dth * 0.5;
      if (!d.mixed && d.mix >= 1) { d.mixed = true; ctx.ui.toast('반죽 완성!'); }
    },
    up() { mx.drag = null; },
  },
};
