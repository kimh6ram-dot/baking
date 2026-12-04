// 1단계(재료 넣기) + 2단계(맛 선택 및 섞기). 두 단계는 같은 상태(mx)와 입력 처리를 공유한다. 재료 4종을 다 넣어도 자동으로 넘어가지 않고, '맛 선택하기 →' 를 눌러야 2단계로 간다.
//   하단 재료 버튼 = "장착": 누르면 재료(봉투/계란/우유팩/버터)가 포인터를 따라다닌다. 볼 위에서 직접 조작해 넣는다.
//     밀가루·우유: 볼 위에서 누르고 있는 동안 쏟아짐(정해진 양까지) / 계란·버터: 볼 위에서 누르면(터치는 손가락을 떼면) 투입
//   순서는 강제하지 않지만 추천 재료(밀가루→계란→우유→버터)를 문구·버튼 강조로 안내한다. 4재료가 모두 완료돼야 맛 선택 → 주걱 활성화.
//   재료 양은 자동(계량 UI 없음). 설탕·이스트는 밀가루와 함께 내부 처리. 섞기가 시작되면(진행도 > 2%) 맛은 바꿀 수 없다.
import { FLAVORS, setFlavor, setRecipe, addIngredient, recalc } from '../state/dough.js';
import { BY_ID } from '../data/ingredients.js';
import * as THREE from 'three';
import { BOWL_FLOOR, BOWL_INNER_R } from '../render/world.js';
import { KMASS } from '../sim/matfield.js';
import { sfx } from '../audio/sfx.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const NEED = 15;           // 섞임 100%에 필요한 (가중) 이동 거리 — 원을 그리며 5~8초 저으면 완성
const MAX_RATE = 7;        // 초당 인정하는 최대 유효 이동량 (너무 빠른 휘젓기로 즉시 완성되는 것 방지)
const MAX_STEP = 0.5;      // 한 이벤트로 인정하는 최대 이동 (순간이동 방지)
const LOCK_MIX = 0.02;     // 이 이상 섞이면 맛 변경 불가
const TOUCH_LIFT = 70;     // 터치: 손가락에 가려지지 않게 재료를 손가락 위쪽(px)에 둔다

const ORDER = ['flour', 'egg', 'milk', 'butter'];
const MATS = {
  flour: { icon: '🌾', name: '밀가루', title: '밀가루를 뿌려주세요', hint: '보울 안에 쏟으세요' },
  egg: { icon: '🥚', name: '계란', title: '계란을 넣어주세요', hint: '보울 위에서 눌러 깨뜨려요' },
  milk: { icon: '🥛', name: '우유', title: '우유를 따라주세요', hint: '보울 안에 따르세요' },
  butter: { icon: '🧈', name: '버터', title: '버터를 넣어주세요', hint: '보울 안에 떨어뜨려요' },
};
const POWDER_BAG = { cocoa: { body: '#8B5A3C', stripe: '#3A2113' }, matcha: { body: '#8DB46A', stripe: '#456B2B' }, berry: { body: '#E895A9', stripe: '#C4476A' } };

// held: 장착 중인 재료 / prog: 가루·우유 진행률(0~1, 1이면 완료) / busy: 투입 연출(계란 깨짐·맛 분말) 진행 중
const mx = { sid: 'ing', readyShown: false, phase: 'ing', held: null, busy: false, drag: null, dirMemory: 0, timers: [], panelKey: '', prog: {}, spatulaOn: false };

const isDone = (d, k) => !!d.ingredients[k] && !(k in mx.prog && mx.prog[k] < 1);
const recommended = d => ORDER.find(k => !isDone(d, k)) || null;
const allDone = d => ORDER.every(k => isDone(d, k));
function computePhase(d) { if (mx.sid === 'ing') return 'ing'; return d.flavorChosen ? 'mix' : 'flavor'; }      // 1단계는 항상 재료 넣기, 2단계는 맛 선택 → 섞기
function clampBowl(p) { const r = Math.hypot(p.x, p.z); if (r > BOWL_INNER_R) { p.x *= BOWL_INNER_R / r; p.z *= BOWL_INNER_R / r; } return p; }
// 주걱 끝이 닿는 재료 표면 높이 (가루 더미 / 섞인 반죽)
function surfaceH(ctx, x, z) { return ctx.world.mixVisual.pileHeightAt(x, z); }      // 위치 기반 재료 높이장의 표면
const tipY = (ctx, x, z) => BOWL_FLOOR + Math.max(0.05, surfaceH(ctx, x, z) - 0.06);     // 끝이 재료 표면에 닿아 살짝 잠김(공중에 뜨지 않음)
// 포인터 → 재료가 떠 있는 높이 평면 위의 월드 좌표 (터치는 손가락 위쪽)
function heldPoint(ctx, e) {
  const ev = { clientX: e.clientX, clientY: e.clientY - (e.pointerType === 'touch' ? TOUCH_LIFT : 0) };
  return ctx.engine.groundAt(ctx.engine.ndc(ev), ctx.world.fx.planeY);
}

const base = {
  view: { look: [0, 1.05, 0.1], pitch: 50, fitW: 4.95 },        // 위에서 비스듬히: 볼의 깊이와 재료의 입체감
  layout: { bowl: true, mix: true },
  title: ctx => {
    if (mx.phase === 'mix') return '주걱으로 섞어주세요';
    if (mx.phase === 'flavor') return '어떤 맛으로 만들까요?';
    return mx.held ? MATS[mx.held].title : '재료를 넣어주세요';
  },

  fullReset(ctx) {
    const d = ctx.state.dough; delete d.fieldMixStart;
    ctx.world.fx.cancelAll(); mx.timers.forEach(clearTimeout); mx.timers = [];
    d.ingredients = {}; d.solids = []; d.mix = 0; d.mixed = false; d.body = null; d.flavor = 'plain'; d.flavorChosen = false;
    recalc(d); ctx.world.mixVisual.reset(); mx.drag = null; mx.busy = false; mx.held = null; mx.prog = {}; mx.phase = mx.sid === 'mix' ? 'flavor' : 'ing'; mx.spatulaOn = false; mx.panelKey = ''; mx.readyShown = false;
  },

  hint: ctx => {
    const d = ctx.state.dough;
    if (mx.phase === 'mix') return d.mixed ? '다 섞였어요! 다음 단계로' : (d.mix <= LOCK_MIX ? '맛은 섞기 전까지 바꿀 수 있어요' : '계속 돌려요');
    if (mx.phase === 'flavor') return '하나만 골라요';
    if (mx.held) return MATS[mx.held].hint;
    const r = recommended(d); return r ? `${MATS[r].name}! 아래에서 고르세요` : (allDone(d) ? '아래 맛 선택하기 버튼을 눌러요' : '');
  },
  meters: () => [],

  enter(ctx) {
    const d = ctx.state.dough; mx.sid = this.id; mx.drag = null; mx.dirMemory = 0; mx.busy = false; mx.held = null; mx.panelKey = ''; mx.spatulaOn = false;
    if (mx.sid === 'ing') { if (!Object.keys(mx.prog).length || allDone(d)) { mx.prog = {}; for (const k of ORDER) if (d.ingredients[k]) mx.prog[k] = 1; } mx.readyShown = allDone(d); }       // 되돌아와도 이미 넣은 재료는 완료 상태로 (중복 투입 없음)
    else { mx.prog = {}; if (ctx.forward || !d.fieldMixStart) d.fieldMixStart = ctx.world.mixVisual.field.snapshot(); }       // 맛 선택 직전 상태 저장(이전 단계로 돌아갈 때 복원)
    mx.phase = computePhase(d); ctx.world.spatula.visible = false; ctx.world.leanT.set(0, 0);
  },
  exit(ctx) { ctx.world.fx.cancelAll(); mx.timers.forEach(clearTimeout); mx.timers = []; ctx.world.spatula.visible = false; ctx.world.leanT.set(0, 0); mx.drag = null; mx.held = null; mx.spatulaOn = false; ctx.ui.setToolButton(null); },

  // ── 재료 장착 / 해제 (버튼). 같은 버튼을 다시 누르면 해제 ──
  toggleHeld(ctx, kind) {
    const d = ctx.state.dough;
    if (mx.busy || mx.phase !== 'ing' || isDone(d, kind)) return;
    if (mx.held === kind) { this.unequip(ctx); return; }
    mx.held = kind; mx.panelKey = ''; const fx = ctx.world.fx, mv = ctx.world.mixVisual;
    const finish = () => { mx.held = null; mx.panelKey = ''; };
    if (kind === 'flour') {
      fx.equip('flour', {
        key: 'flour', amount: 150, rate: 55, pps: 120, color: '#F5F0E4', size: [0.013, 0.011], progress: mx.prog.flour || 0,
        onStart: () => { if (!d.ingredients.flour) { for (let i = 0; i < 3; i++) addIngredient(d, 'flour'); addIngredient(d, 'sugar'); for (let i = 0; i < 2; i++) addIngredient(d, 'yeast'); mx.prog.flour = 0; } },   // 설탕·이스트: 내부 자동 처리
        onProgress: f => { mx.prog.flour = f; }, onDone: () => { mx.prog.flour = 1; finish(); },
      });
    } else if (kind === 'milk') {
      fx.equip('milk', {
        key: 'milk', amount: 50, rate: 22, pps: 170, color: '#F9F9F5', size: [0.024, 0.012], progress: mx.prog.milk || 0,
        onStart: () => { if (!d.ingredients.milk) { addIngredient(d, 'milk'); mx.prog.milk = 0; } },
        onProgress: f => { mx.prog.milk = f; }, onDone: () => { mx.prog.milk = 1; finish(); },
      });
    } else if (kind === 'egg') {
      fx.equip('egg', {
        onUse: from => {
          addIngredient(d, 'egg'); const [x, z] = mv.field.clampPos(from.x, from.z);                // 실제로 놓은 위치에 떨어진다
          mx.held = null; mx.busy = true; mx.panelKey = '';
          fx.play('egg', { x: x - 0.1, z: z - 0.15, from }, () => { mx.busy = false; mx.panelKey = ''; });
        },
      });
    } else if (kind === 'butter') {
      fx.equip('butter', {
        yaw: Math.random() * 6.28,
        onLand: (x, z) => {
          addIngredient(d, 'butter'); const sd = d.solids[d.solids.length - 1];
          sd.scatter = [x, z]; sd.rot = [0, Math.random() * 6.28, 0]; sd.born = performance.now() / 1000 - 5; mv.field.addButter(x, z, sd);       // 떨어진 그 자리에 놓이고, 이후 주걱에 밀리며 녹는다
          mx.busy = false; mx.panelKey = '';
        },
      });
    }
  },
  unequip(ctx) { ctx.world.fx.unequip(); mx.held = null; mx.panelKey = ''; },

  // ── 맛 선택: 섞기 시작 전까지만 변경 가능. 플레인은 추가 재료 없음, 그 외는 분말이 볼에 쏟아져 들어간다 ──
  chooseFlavor(ctx, id) {
    const d = ctx.state.dough, fx = ctx.world.fx;
    if (mx.busy || d.mix > LOCK_MIX || !['flavor', 'mix'].includes(mx.phase)) return;
    if (d.flavorChosen && id === d.flavor) return;
    mx.busy = true; mx.panelKey = '';
    const prevMix = d.mix, fld = ctx.world.mixVisual.field; fld.removeFlavor();                         // 이전 맛 분말(색 농도+가루)을 제거
    setFlavor(d, id); d.mix = prevMix; d.flavorChosen = true;                  // 기존 재료는 그대로 (초기화 없음)
    const done = () => { mx.busy = false; mx.phase = 'mix'; mx.panelKey = ''; };
    const f = FLAVORS[id];
    if (!f.ing) { done(); return; }
    const spec = BY_ID[f.ing], bag = POWDER_BAG[f.ing] || {}; { const c = new THREE.Color(spec.color).getRGB({}, THREE.SRGBColorSpace); fld.flavorColor = [c.r, c.g, c.b]; }
    fx.play('powder', { key: f.ing, color: spec.color, amount: f.taps * spec.unit, scale: 0.62, bag: { ...bag, label: '#FFFFFF' } }, done);
  },
  activateSpatula(ctx) { const w = ctx.world; w.spatula.visible = true; w.toolTarget.set(1.5, BOWL_FLOOR + 1.3, 0.6); w.spatula.position.copy(w.toolTarget); mx.spatulaOn = true; },
  // 테스트/되돌아오기용: 한 번에 자동 투입
  debugFill(ctx, flavor = 'plain') {
    const d = ctx.state.dough; setRecipe(d, flavor); const mv = ctx.world.mixVisual;
    mv.field.seedDemo(); const f0 = FLAVORS[flavor]; if (f0 && f0.ing) { const c = new THREE.Color(BY_ID[f0.ing].color).getRGB({}, THREE.SRGBColorSpace); mv.field.flavorColor = [c.r, c.g, c.b]; mv.field.addFlour(0.1, -0.1, 24, true); }
    const sd = d.solids.find(s => s.type === 'butter'); if (sd) { sd.scatter = [0.45, -0.3]; sd.rot = [0, 1, 0]; sd.born = performance.now() / 1000 - 5; mv.field.addButter(0.45, -0.3, sd); }
    ctx.world.fx.cancelAll(); mx.held = null; mx.prog = {}; mx.phase = 'mix'; mx.busy = false; mx.panelKey = '';
    if (mx.sid === 'ing') ctx.game.goTo(2, true);        // 1단계에서 호출되면 2단계(섞기)로 이동
    this.activateSpatula(ctx);
  },

  // 첫 조작 안내: 재료를 들면 놓을 자리, 주걱이 켜지면 원 그리기
  guide(ctx) {
    const d = ctx.state.dough;
    if (mx.phase === 'ing') return mx.held && !mx.busy ? { type: 'drop', x: 0, y: BOWL_FLOOR + 0.4, z: 0, r: 0.8 } : null;
    return mx.phase === 'mix' && !mx.busy && !d.mixed ? { type: 'circle', x: 0, y: BOWL_FLOOR + 0.4, z: 0, r: 1.0 } : null;
  },

  // ── 하단 UI: 재료 4개(장착 선택) / 맛 선택 / (섞기 중) 없음 ──
  rebuildPanel(ctx) {
    const d = ctx.state.dough, flavorRow = mx.phase === 'flavor' || (mx.phase === 'mix' && d.mix <= LOCK_MIX);
    const rec = recommended(d), key = `${mx.phase}|${mx.busy}|${mx.held}|${rec}|${ORDER.map(k => +isDone(d, k)).join('')}|${flavorRow}|${d.flavor}`; if (key === mx.panelKey) return; mx.panelKey = key;
    if (mx.phase === 'ing') {
      ctx.ui.setPanel(el => {
        const row = document.createElement('div'); row.className = 'ing-grid mats';
        for (const k of ORDER) {
          const m = MATS[k], done = isDone(d, k), b = document.createElement('button'); b.type = 'button'; b.dataset.step = k;
          b.className = 'ing big' + (done ? ' done' : '') + (mx.held === k ? ' sel' : '') + (!mx.held && rec === k ? ' rec' : '');
          b.disabled = done || (mx.busy && mx.held !== k);
          b.innerHTML = `<span class="ic">${done ? '✓' : m.icon}</span><span class="nm">${m.name}</span>`;
          b.addEventListener('click', () => this.toggleHeld(ctx, k)); row.appendChild(b);
        }
        el.appendChild(row);
      });
    } else if (flavorRow) {
      ctx.ui.setPanel(el => {
        const row = document.createElement('div'); row.className = 'ing-grid flavors';
        for (const [id, f] of Object.entries(FLAVORS)) {
          const b = document.createElement('button'); b.type = 'button'; b.className = 'ing big' + (d.flavorChosen && id === d.flavor ? ' sel' : ''); b.dataset.flavor = id; b.disabled = mx.busy;
          b.innerHTML = `<span class="ic">${f.icon}</span><span class="nm">${f.name}</span>`; b.addEventListener('click', () => this.chooseFlavor(ctx, id)); row.appendChild(b);
        }
        el.appendChild(row);
      });
    } else ctx.ui.setPanel(null);                                   // 섞기 시작 후: 재료/맛 UI 숨김, 주걱만
  },

  update(dt, ctx) {
    const d = ctx.state.dough; if (!mx.busy) mx.phase = computePhase(d);
    if (mx.sid === 'ing' && !mx.readyShown && allDone(d) && !mx.busy && !mx.held && !ctx.world.fx.busy) { mx.readyShown = true; ctx.ui.celebrate('재료 준비 완료!'); }       // 자동 전환 없이 화면 유지 + 중앙 알림
    this.rebuildPanel(ctx);
    if (mx.phase === 'mix' && !mx.spatulaOn) this.activateSpatula(ctx);           // 재료를 모두 넣고 맛까지 정해야 주걱 활성화
    if (mx.phase !== 'mix' && ctx.world.spatula.visible) { ctx.world.spatula.visible = false; mx.spatulaOn = false; }
    { const f = ctx.world.mixVisual.field; if (f.stirred && !d.mixed) { d.mix = Math.max(d.mix, 0.03, f.stats.mix); if (d.mix >= 0.995) { d.mix = 1; d.mixed = true; ctx.ui.celebrate('잘 섞었어요!'); } } }       // 섞임 정도 = 실제 재료 혼합 상태(젖은 반죽 비율·색 균질도)
    if (mx.phase === 'mix' && !mx.drag) { const t = ctx.engine.time; ctx.world.toolTarget.set(1.5 + Math.sin(t * 1.5) * 0.05, BOWL_FLOOR + 1.3, 0.6); }   // 대기 중 주걱은 볼 가장자리에서 살짝 흔들림
  },

  pointer: {
    // 마우스 이동(버튼 안 누른 상태): 장착한 재료가 커서를 따라다닌다
    hover(ctx, e) {
      if (mx.phase !== 'ing' || !mx.held || e.pointerType === 'touch') return;
      const p = heldPoint(ctx, e); if (p) ctx.world.fx.aim(p.x, p.z);
    },
    down(ctx, e) {
      const fx = ctx.world.fx;
      if (mx.phase === 'ing') {
        if (!mx.held || mx.busy) return;
        const p = heldPoint(ctx, e); if (p) fx.aim(p.x, p.z); fx.press(true); mx.drag = { held: true }; return;
      }
      if (mx.phase !== 'mix' || mx.busy) return;
      const p = ctx.engine.groundAt(ctx.engine.ndc(e), BOWL_FLOOR + 0.6); if (!p) return;
      mx.drag = { prev: clampBowl(p), t: performance.now() }; mx.dirMemory = 0;
      ctx.world.toolTarget.set(mx.drag.prev.x, tipY(ctx, mx.drag.prev.x, mx.drag.prev.z), mx.drag.prev.z);
    },
    move(ctx, e) {
      const dr = mx.drag; if (!dr) return;
      if (dr.held) { const p = heldPoint(ctx, e); if (p) ctx.world.fx.aim(p.x, p.z); return; }
      const raw = ctx.engine.groundAt(ctx.engine.ndc(e), BOWL_FLOOR + 0.6); if (!raw) return;
      const inBowl = Math.hypot(raw.x, raw.z) <= BOWL_INNER_R * 1.02, p = clampBowl(raw), prev = dr.prev, w = ctx.world, now = performance.now(), dtE = clamp((now - (dr.t || now)) / 1000, 0.008, 0.1); dr.t = now;
      w.toolTarget.set(p.x, tipY(ctx, p.x, p.z), p.z);
      const dx = p.x - prev.x, dz = p.z - prev.z, dist = Math.hypot(dx, dz);
      if (dist < 0.004) return;                                     // 정지 = 진행 없음
      const lean = Math.min(0.38, dist * 7); w.leanT.set(-lean * dz / dist, lean * dx / dist);     // 이동 방향 반대로 손잡이가 처진다
      const d = ctx.state.dough; dr.prev = p;
      if (d.params.total === 0) return;
      const mvv = w.mixVisual, f = mvv.field, touching = inBowl && (mvv.contactAt(p.x, p.z) || mvv.contactAt(prev.x, prev.z));     // 재료에 실제로 닿은 이동만 인정(공중·볼 밖·빈 바닥은 무효)
      if (!touching) return;
      sfx.play('stir', 0.5 + dist * 5);                      // 세게 저을수록 조금 크게
      f.push(p.x, p.z, dx, dz, { R: 0.45, gain: 0.7 });                                      // 접촉한 재료만 이동 방향으로 밀린다(보존 이송)
      if (!d.mixed) d.mix = Math.max(d.mix, 0.03);
    },
    up(ctx, e) {
      const dr = mx.drag; mx.drag = null; ctx.world.leanT.set(0, 0);
      if (!dr || !dr.held) return;
      const fx = ctx.world.fx; fx.press(false);
      if (mx.held === 'egg' || mx.held === 'butter') {               // 계란·버터는 볼 위에서만 유효 (손가락/버튼을 뗄 때 투입)
        if (e && e.clientX != null) { const p = heldPoint(ctx, e); if (p) fx.aim(p.x, p.z); }
        if (!fx.heldOver) { ctx.ui.toast('보울 안에 놓아주세요'); return; }
        fx.useHeld();
        if (mx.held === 'butter') { mx.held = null; mx.busy = true; mx.panelKey = ''; }
      }
    },
    cancel(ctx) { mx.drag = null; ctx.world.fx.press(false); ctx.world.leanT.set(0, 0); },
  },
};

// 6단계 중 1단계: 재료 넣기
export const ingStage = {
  ...base, id: 'ing', name: '재료 넣기',
  canNext: ctx => allDone(ctx.state.dough) && !mx.busy && !mx.held && !ctx.world.fx.busy,
  nextLabel: '맛 선택하기 →',
  resetFields(ctx) { this.fullReset(ctx); },
};
// 2단계: 맛 선택 및 섞기. 이전 단계로 돌아가면 맛·섞임만 되돌리고(재료는 그대로) 재료가 중복 투입되지 않는다.
export const mixStage = {
  ...base, id: 'mix', name: '맛 선택 및 섞기',
  canNext: ctx => ctx.state.dough.mixed,
  nextLabel: '반죽하기 →',
  resetFields(ctx) {
    const d = ctx.state.dough, f = ctx.world.mixVisual.field;
    ctx.world.fx.cancelAll(); mx.timers.forEach(clearTimeout); mx.timers = [];
    if (d.fieldMixStart) { f.restore(d.fieldMixStart); for (const b of f.butter) b.sd.melt = 1 - b.vol; }
    for (const fl of Object.values(FLAVORS)) if (fl.ing) delete d.ingredients[fl.ing];
    d.flavor = 'plain'; d.flavorChosen = false; d.mix = 0; d.mixed = false; d.body = null; f.flavorColor = [0.6, 0.7, 0.4]; recalc(d);
    mx.drag = null; mx.busy = false; mx.held = null; mx.phase = 'flavor'; mx.spatulaOn = false; mx.panelKey = ''; mx.sid = 'mix'; ctx.world.spatula.visible = false;
  },
};
