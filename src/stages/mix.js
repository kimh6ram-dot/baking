// 1단계: 재료 넣기 → 맛 선택 → 섞기 (모두 1/5 단계 안에서 진행)
//   빈 볼에서 시작 → 밀가루 → 계란 → 우유 → 버터를 차례로 직접 넣고(현재 재료만 활성) → 맛 선택(분말 추가 연출) → 주걱으로 원형 드래그해 섞기.
//   재료 투입량은 자동(계량/수량 설정 없음). 이미 넣은 재료는 다시 넣을 수 없다. 설탕·이스트는 밀가루와 함께 내부에서 자동 처리(UI 비노출).
//   섞기가 시작되면(진행도 > 2%) 맛은 바꿀 수 없다.
import { FLAVORS, setFlavor, setRecipe, addIngredient, recalc } from '../state/dough.js';
import { BY_ID } from '../data/ingredients.js';
import { BOWL_FLOOR, BOWL_INNER_R } from '../render/world.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const NEED = 16;           // 섞임 100%에 필요한 (가중) 이동 거리
const MAX_STEP = 0.5;      // 한 이벤트로 인정하는 최대 이동 (순간이동 방지)
const LOCK_MIX = 0.02;     // 이 이상 섞이면 맛 변경 불가

const STEPS = {
  flour: { icon: '🌾', name: '밀가루', title: '밀가루를 넣으세요.' },
  egg: { icon: '🥚', name: '계란', title: '계란을 넣으세요.' },
  milk: { icon: '🥛', name: '우유', title: '우유를 넣으세요.' },
  butter: { icon: '🧈', name: '버터', title: '버터를 넣으세요.' },
};
const TITLES = { ...Object.fromEntries(Object.entries(STEPS).map(([k, v]) => [k, v.title])), flavor: '어떤 맛으로 만들까요?', mix: '재료를 섞어주세요.' };
const POWDER_BAG = { cocoa: { body: '#8B5A3C', stripe: '#3A2113' }, matcha: { body: '#8DB46A', stripe: '#456B2B' }, berry: { body: '#E895A9', stripe: '#C4476A' } };

const mx = { phase: 'flour', busy: false, drag: null, dirMemory: 0, timers: [], panelKey: '' };

function computePhase(d) {
  if (!d.ingredients.flour) return 'flour';
  if (!d.ingredients.egg) return 'egg';
  if (!d.ingredients.milk) return 'milk';
  if (!d.ingredients.butter) return 'butter';
  if (!d.flavorChosen) return 'flavor';
  return 'mix';
}
function clampBowl(p) { const r = Math.hypot(p.x, p.z); if (r > BOWL_INNER_R) { p.x *= BOWL_INNER_R / r; p.z *= BOWL_INNER_R / r; } return p; }
// 주걱 끝이 닿는 재료 표면 높이 (가루 더미 / 섞인 반죽)
function surfaceH(ctx, x, z) {
  const mv = ctx.world.mixVisual, dm = ctx.world.dough; let h = mv.pileHeightAt(x, z);
  if (dm.mesh.visible) { const { R, H } = dm.dims, r = Math.hypot(x, z) / Math.max(R, 0.1); if (r < 1) h = Math.max(h, H * Math.sqrt(1 - r * r)); }
  return h;
}
const tipY = (ctx, x, z) => BOWL_FLOOR + Math.max(0.06, surfaceH(ctx, x, z) - 0.1);     // 끝이 재료 속에 살짝 잠김

export const mixStage = {
  id: 'mix', name: '재료 섞기',
  view: { look: [0, 1.05, 0.1], pitch: 50, fitW: 4.6 },        // 위에서 비스듬히: 볼의 깊이와 재료의 입체감
  layout: { bowl: true, mix: true },
  title: () => TITLES[mx.phase],

  resetFields(ctx) {
    const d = ctx.state.dough;
    ctx.world.fx.cancelAll(); mx.timers.forEach(clearTimeout); mx.timers = [];
    d.ingredients = {}; d.solids = []; d.mix = 0; d.mixed = false; d.body = null; d.flavor = 'plain'; d.flavorChosen = false;
    recalc(d); ctx.world.mixVisual.reset(); mx.drag = null; mx.busy = false; mx.phase = 'flour';
  },

  hint: ctx => {
    const d = ctx.state.dough;
    if (mx.phase === 'mix') return d.mixed ? '다 섞였어요! 다음으로 가요' : (d.mix <= LOCK_MIX ? '주걱을 원으로 돌려요' : '계속 돌려요');
    if (mx.phase === 'flavor') return '하나만 골라요';
    return mx.busy ? '쏟는 중…' : '아래 버튼을 눌러요';
  },
  meters: () => [],
  canNext: ctx => ctx.state.dough.mixed,
  nextLabel: '반죽하기 →',

  enter(ctx) {
    const d = ctx.state.dough; mx.drag = null; mx.dirMemory = 0; mx.busy = false; mx.panelKey = ''; mx.phase = computePhase(d);
    ctx.world.spatula.visible = mx.phase === 'mix'; ctx.world.leanT.set(0, 0);
    if (mx.phase === 'mix') { ctx.world.toolTarget.set(1.5, BOWL_FLOOR + 1.3, 0.6); ctx.world.spatula.position.copy(ctx.world.toolTarget); }
  },
  exit(ctx) { ctx.world.fx.cancelAll(); mx.timers.forEach(clearTimeout); mx.timers = []; ctx.world.spatula.visible = false; ctx.world.leanT.set(0, 0); mx.drag = null; },

  // ── 재료 투입: 데이터는 자동 수량으로 즉시 반영하고, 3D 연출이 끝나면 다음 재료로 넘어간다 ──
  addStep(ctx, kind) {
    const d = ctx.state.dough, fx = ctx.world.fx, mv = ctx.world.mixVisual;
    if (mx.busy || mx.phase !== kind) return;                       // 현재 재료만, 중복 투입 불가
    mx.busy = true; mx.panelKey = '';
    const done = () => { mx.busy = false; mx.phase = computePhase(d); mx.panelKey = ''; if (mx.phase === 'mix') this.activateSpatula(ctx); };
    if (kind === 'flour') {
      for (let i = 0; i < 3; i++) addIngredient(d, 'flour');
      addIngredient(d, 'sugar'); for (let i = 0; i < 2; i++) addIngredient(d, 'yeast');          // 설탕·이스트: 내부 자동 처리
      fx.play('powder', { key: 'flour', color: '#F5F0E4', amount: 150, bag: { body: '#D9C59B', stripe: '#B9573A' } }, done);
    } else if (kind === 'egg') {
      addIngredient(d, 'egg'); const [x, z] = mv.slot(d.ingredients.egg.order, 1);
      fx.play('egg', { x, z }, done);
    } else if (kind === 'milk') {
      addIngredient(d, 'milk'); fx.play('milk', { key: 'milk', amount: 50 }, done);
    } else if (kind === 'butter') {
      addIngredient(d, 'butter'); const sd = d.solids[d.solids.length - 1], [x, z] = mv.slot(d.ingredients.butter.order, 1);
      sd.scatter = [x, z]; sd.rot = [0, Math.random() * 6.28, 0]; sd.born = performance.now() / 1000;      // 쌓인 재료 위로 떨어져 안착 (DoughMesh)
      mx.timers.push(setTimeout(done, 900));
    }
  },
  // ── 맛 선택: 섞기 시작 전까지만 변경 가능. 플레인은 추가 재료 없음, 그 외는 분말이 볼에 쏟아져 들어간다 ──
  chooseFlavor(ctx, id) {
    const d = ctx.state.dough, fx = ctx.world.fx;
    if (mx.busy || d.mix > LOCK_MIX || !['flavor', 'mix'].includes(mx.phase)) return;
    if (d.flavorChosen && id === d.flavor) return;
    mx.busy = true; mx.panelKey = '';
    const prevMix = d.mix; setFlavor(d, id); d.mix = prevMix; d.flavorChosen = true;                  // 기존 재료는 그대로 (초기화 없음)
    const done = () => { mx.busy = false; mx.phase = 'mix'; mx.panelKey = ''; this.activateSpatula(ctx); };
    const f = FLAVORS[id];
    if (!f.ing) { done(); return; }
    const spec = BY_ID[f.ing], bag = POWDER_BAG[f.ing] || {};
    fx.play('powder', { key: f.ing, color: spec.color, amount: f.taps * spec.unit, scale: 0.62, bag: { ...bag, label: '#FFFFFF' } }, done);
  },
  activateSpatula(ctx) { const w = ctx.world; w.spatula.visible = true; w.toolTarget.set(1.5, BOWL_FLOOR + 1.3, 0.6); w.spatula.position.copy(w.toolTarget); },
  // 테스트/되돌아오기용: 한 번에 자동 투입
  debugFill(ctx, flavor = 'plain') {
    const d = ctx.state.dough; setRecipe(d, flavor); const mv = ctx.world.mixVisual;
    const sd = d.solids.find(s => s.type === 'butter'); if (sd) { const [x, z] = mv.slot(d.ingredients.butter.order, 1); sd.scatter = [x, z]; sd.rot = [0, 1, 0]; }
    mx.phase = 'mix'; mx.busy = false; mx.panelKey = ''; this.activateSpatula(ctx);
  },

  // ── 하단 UI: 지금 필요한 것만 ──
  rebuildPanel(ctx) {
    const d = ctx.state.dough, flavorRow = mx.phase === 'flavor' || (mx.phase === 'mix' && d.mix <= LOCK_MIX);
    const key = `${mx.phase}|${mx.busy}|${flavorRow}`; if (key === mx.panelKey) return; mx.panelKey = key;
    if (mx.phase in STEPS) {
      const s = STEPS[mx.phase];
      ctx.ui.setPanel(el => {
        const row = document.createElement('div'); row.className = 'ing-grid single';
        const b = document.createElement('button'); b.type = 'button'; b.className = 'ing big'; b.dataset.step = mx.phase; b.disabled = mx.busy;
        b.innerHTML = `<span class="ic">${s.icon}</span><span class="nm">${s.name} 넣기</span>`; b.addEventListener('click', () => this.addStep(ctx, mx.phase)); row.appendChild(b); el.appendChild(row);
      });
    } else if (flavorRow) {
      ctx.ui.setPanel(el => {
        const row = document.createElement('div'); row.className = 'ing-grid flavors';
        for (const [id, f] of Object.entries(FLAVORS)) {
          const b = document.createElement('button'); b.type = 'button'; b.className = 'ing big'; b.dataset.flavor = id; b.disabled = mx.busy;
          b.innerHTML = `<span class="ic">${f.icon}</span><span class="nm">${f.name}</span>`; b.addEventListener('click', () => this.chooseFlavor(ctx, id)); row.appendChild(b);
        }
        el.appendChild(row);
      });
    } else ctx.ui.setPanel(null);                                   // 섞기 시작 후: 재료/맛 UI 숨김, 주걱만
  },

  update(dt, ctx) {
    const d = ctx.state.dough; this.rebuildPanel(ctx);
    document.querySelectorAll('#panel [data-flavor]').forEach(b => b.classList.toggle('has', d.flavorChosen && b.dataset.flavor === d.flavor));
    if (mx.phase === 'mix' && !mx.drag) { const t = ctx.engine.time; ctx.world.toolTarget.set(1.5 + Math.sin(t * 1.5) * 0.05, BOWL_FLOOR + 1.3, 0.6); }   // 대기 중 주걱은 볼 가장자리에서 살짝 흔들림
  },

  pointer: {
    down(ctx, e) {
      if (mx.phase !== 'mix' || mx.busy) return;
      const p = ctx.engine.groundAt(ctx.engine.ndc(e), BOWL_FLOOR + 0.6); if (!p) return;
      mx.drag = { prev: clampBowl(p) }; mx.dirMemory = 0;
      ctx.world.toolTarget.set(mx.drag.prev.x, tipY(ctx, mx.drag.prev.x, mx.drag.prev.z), mx.drag.prev.z);
    },
    move(ctx, e) {
      const dr = mx.drag; if (!dr) return;
      const raw = ctx.engine.groundAt(ctx.engine.ndc(e), BOWL_FLOOR + 0.6); if (!raw) return;
      const p = clampBowl(raw), prev = dr.prev, w = ctx.world;
      w.toolTarget.set(p.x, tipY(ctx, p.x, p.z), p.z);
      const dx = p.x - prev.x, dz = p.z - prev.z, dist = Math.hypot(dx, dz);
      if (dist < 0.004) return;                                     // 정지 = 진행 없음
      const lean = Math.min(0.38, dist * 7); w.leanT.set(-lean * dz / dist, lean * dx / dist);     // 이동 방향 반대로 손잡이가 처진다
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
    up(ctx) { mx.drag = null; ctx.world.leanT.set(0, 0); },
  },
};
