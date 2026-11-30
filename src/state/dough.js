// 반죽 데이터 모델 + 재료 비율 → 색상/질감/형태 파라미터 계산.
// 모든 단계가 이 하나의 객체(dough)를 참조한다. 화면 전환 시 초기화되지 않는다.
import { BY_ID, MAX_TOTAL, hexToRgb } from '../data/ingredients.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export function createDough() {
  return {
    name: '',          // 플레이어가 직접 지은 빵 이름 (비어 있으면 기본 이름)
    flavorChosen: false, // 맛 선택(재료 4종 투입 후) 완료 여부
    flavor: 'plain',   // 플레인 | 초코 | 말차 | 딸기 (한 가지만)
    ingredients: {},   // id -> { count, amount, order }
    solids: [],        // { type, home:[x,y,z](단위구 좌표), scatter:[x,z], rot, born }
    params: { color: [0.95, 0.91, 0.82], softness: 0.4, firmness: 0.5, hydration: 0, volume: 0, total: 0, flourRatio: 0 },
    mix: 0,            // 0~1 섞인 정도
    mixed: false,
    knead: 0,
    roll: 0,
    shape: 'round',
    ferment: 0,
    bake: 0,           // 0~1.6 (0.5~0.9 알맞게 구움, 이후 지나치게 구움/탄 상태)
    fermentPotential: 0, // 이스트·치댐 등으로 정해지는 부풀기 한계
    baked: null,       // 꺼내기 시점의 굽기 결과 { bake, state, label, rise, color }
    decor: [],         // 꾸미기 데이터 { id, kind: stroke|item|dust, ... } — 반죽 데이터와 함께 저장
    rollCm: 1,         // 밀기 후 평균 두께(cm) — 점수용
    seed: Math.random(),
  };
}

export function totalAmount(d) {
  let t = 0; for (const k in d.ingredients) t += d.ingredients[k].amount; return t;
}
export const amountOf = (d, id) => (d.ingredients[id] ? d.ingredients[id].amount : 0);
export function liquidAmount(d) {
  let t = 0; for (const k in d.ingredients) if (BY_ID[k].kind === 'liquid') t += d.ingredients[k].amount; return t;
}

// 재료 비율 → 연속 파라미터 (이미지 교체 없음)
export function recalc(d) {
  let flour = 0, wet = 0, total = 0, wsum = 0;
  const c = [0, 0, 0];
  for (const id in d.ingredients) {
    const s = BY_ID[id], a = d.ingredients[id].amount;
    total += a; wet += a * s.wet;
    if (id === 'flour') flour = a;
    const w = a * s.tint, rgb = hexToRgb(s.color);
    c[0] += rgb[0] * w; c[1] += rgb[1] * w; c[2] += rgb[2] * w; wsum += w;
  }
  const p = d.params;
  p.color = wsum > 0 ? [c[0] / wsum, c[1] / wsum, c[2] / wsum] : [0.95, 0.91, 0.82];
  p.total = total; p.volume = total;
  p.hydration = flour > 0 ? wet / flour : (wet > 0 ? 2 : 0);
  p.softness = total === 0 ? 0.35 : ss(0.35, 1.0, p.hydration);        // 수분↑ → 부드럽고 질척
  p.flourRatio = total > 0 ? flour / total : 0;
  p.firmness = clamp((p.flourRatio - 0.4) / 0.4) * (1 - 0.5 * p.softness); // 강력분 비율↑ → 단단
  return p;
}

export function textureLabel(d) {
  const p = d.params;
  if (p.total === 0) return '-';
  if (!d.ingredients.flour) return '가루가 필요해요';
  if (p.hydration < 0.4) return '퍽퍽하고 단단해요';
  if (p.hydration < 0.8) return '알맞아요';
  return '질척하고 부드러워요';
}

function rand(rng) { return rng.v = (rng.v * 16807) % 2147483647, rng.v / 2147483647; }

// 재료 추가. 반환: { ok, reason }
export function addIngredient(d, id) {
  const s = BY_ID[id];
  const e = d.ingredients[id] || { count: 0, amount: 0, order: s.hidden ? 99 : Object.keys(d.ingredients).filter(k => !BY_ID[k].hidden).length };   // 슬롯 순서는 눈에 보이는 재료 기준
  if (e.amount + s.unit > s.max) return { ok: false, reason: `${s.name}은(는) 더 넣을 수 없어요` };
  if (totalAmount(d) + s.unit > MAX_TOTAL) return { ok: false, reason: '볼이 가득 찼어요' };
  e.count++; e.amount += s.unit; d.ingredients[id] = e;

  if (s.kind === 'solid') {
    const n = s.solid.count;
    for (let i = 0; i < n; i++) {
      // 단위구 위의 임의 방향. 절반은 표면, 절반은 내부에 분포 (위쪽 반구 위주)
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      let v = [r * Math.cos(th), Math.abs(u) * 0.9 + 0.05, r * Math.sin(th)];
      const surface = Math.random() < 0.5;
      const k = surface ? 0.95 + Math.random() * 0.05 : 0.2 + Math.random() * 0.62;
      const L = Math.hypot(...v); v = v.map(x => (x / L) * k);
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * 0.95;
      d.solids.push({ type: id, home: v, scatter: [Math.cos(a) * rr, Math.sin(a) * rr], rot: [Math.random() * 6, Math.random() * 6, Math.random() * 6], born: performance.now() / 1000 });
    }
  }
  d.mix *= 0.7;           // 새 재료가 들어가면 섞인 정도가 줄어든다
  d.mixed = false;
  recalc(d);
  return { ok: true };
}

// ── 간소화: 기본 재료(밀가루·우유·계란·버터)는 적절한 양으로 자동 제공, 설탕·이스트는 내부에서 자동 처리, 플레이어는 '맛'만 고른다 ──
export const FLAVORS = {
  plain: { name: '플레인', icon: '🍞', ing: null },
  choco: { name: '초코', icon: '🍫', ing: 'cocoa', taps: 3 },
  matcha: { name: '말차', icon: '🍵', ing: 'matcha', taps: 3 },
  berry: { name: '딸기', icon: '🍓', ing: 'berry', taps: 3 },
};
const BASE_RECIPE = [['flour', 3], ['milk', 1], ['egg', 1], ['butter', 1], ['sugar', 1], ['yeast', 2]];
export const VISIBLE_BASE = ['flour', 'milk', 'egg', 'butter'];

export function setRecipe(d, flavor = d.flavor || 'plain') {
  d.ingredients = {}; d.solids = []; d.flavor = flavor; d.mix = 0; d.mixed = false;
  for (const [id, n] of BASE_RECIPE) for (let i = 0; i < n; i++) addIngredient(d, id);
  const f = FLAVORS[flavor]; if (f.ing) for (let i = 0; i < f.taps; i++) addIngredient(d, f.ing);
  d.mix = 0; d.flavorChosen = true; recalc(d);
}
// 맛 변경: 이전 맛 재료를 빼고 새 맛 재료를 넣는다 (섞임이 조금 풀려 다시 섞어야 함)
export function setFlavor(d, flavor) {
  if (flavor === d.flavor) return false;
  for (const f of Object.values(FLAVORS)) if (f.ing) delete d.ingredients[f.ing];
  let k = 0; for (const id in d.ingredients) if (!BY_ID[id].hidden) d.ingredients[id].order = k++;       // 슬롯 순서 재정렬 (보이는 재료만)
  d.flavor = flavor; const f = FLAVORS[flavor];
  if (f.ing) for (let i = 0; i < f.taps; i++) addIngredient(d, f.ing);
  if (d.mix > 0.7) d.mix = 0.7; d.mixed = false; recalc(d);
  return true;
}
