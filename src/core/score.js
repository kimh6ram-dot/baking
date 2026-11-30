// 결과 점수: 재료 배합 25 + 반죽/섞기 25 + 발효 15 + 굽기 35 = 100점.
// 자유 모양·꾸미기(미적 완성도)는 점수에 반영하지 않는다.
import { amountOf } from '../state/dough.js';
import { bakeState } from './bake.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// 1) 재료 배합 (25): 가루 양 5 + 수분 비율 10 + 이스트 6 + 균형 4
function scoreIngredients(d) {
  const p = d.params, flour = amountOf(d, 'flour'), yeast = amountOf(d, 'yeast'), sugar = amountOf(d, 'sugar'), butter = amountOf(d, 'butter');
  const mixins = amountOf(d, 'choco') + amountOf(d, 'raisin') + amountOf(d, 'cheese');
  const a = 5 * clamp(flour / 100);
  const b = 10 * (1 - clamp(Math.abs(p.hydration - 0.65) / 0.4));                       // 이상적인 수분 비율 0.65 (0.55~0.75 근처)
  const c = yeast <= 0 ? 0 : yeast < 3 ? 6 * yeast / 3 : yeast <= 9 ? 6 : 6 * (1 - clamp((yeast - 9) / 6));
  let e = 4; if (p.total > 0 && mixins / p.total > 0.25) e -= 2; if (sugar > 60) e -= 1; if (butter > 75) e -= 1;
  return Math.max(0, a + b + c + e);
}
// 2) 반죽/섞기 (25): 섞임 10 + 치댐 10 + 밀기 두께 5
function scoreDough(d) {
  const a = d.mixed ? 10 : 10 * clamp(d.mix);
  const b = 10 * clamp(d.knead / 0.9);
  const cm = d.rollCm ?? 1, c = 5 * (1 - clamp((Math.abs(cm - 0.8) - 0.3) / 0.9));       // 0.5~1.1cm 에서 만점
  return a + b + c;
}
// 3) 발효 (15): 실제로 부푼 정도(진행 × 부풀기 한계)
function scoreFerment(d) { const rise = (d.ferment || 0) * (d.fermentPotential || 0); return 15 * Math.pow(clamp(rise / 0.85), 0.9); }
// 4) 굽기 (35): 알맞은 구간(0.5~0.9) 만점 부근, 덜/더 구울수록 감소
function scoreBake(d) {
  const b = d.bake || 0;
  if (b >= 0.5 && b <= 0.9) return 35 - 4 * Math.abs(b - 0.7) / 0.2;
  if (b < 0.5) return 31 * ss(0.1, 0.5, b);
  return 31 * (1 - ss(0.9, 1.3, b)) + 3 * (1 - ss(1.3, 1.6, b));
}

const ADJ = { raw: '익지 않은', light: '덜 익은', perfect: '노릇노릇', over: '바싹한', burnt: '새까만' };
const FLAVORS = [['matcha', '말차'], ['cocoa', '코코아'], ['choco', '초코칩'], ['raisin', '건포도'], ['cheese', '치즈'], ['butter', '버터'], ['egg', '계란']];

// 이름: 재료 구성 + 굽기 상태 기반
export function doughName(d) {
  const st = bakeState(d.bake || 0), parts = FLAVORS.filter(([id]) => amountOf(d, id) > 0).slice(0, 2).map(f => f[1]);
  return `${ADJ[st.key]} ${parts.length ? parts.join(' ') + ' ' : '플레인 '}${st.key === 'raw' ? '반죽' : '빵'}`;
}

const WEAK = {
  ingredients: '물과 가루의 비율, 이스트 양을 조금 더 맞춰보세요.',
  dough: '반죽을 더 충분히 섞고 치대면 좋아져요.',
  ferment: '이스트를 넉넉히 넣고 잘 치대면 더 빵빵하게 부풀어요.',
  bake: '꺼내는 타이밍이 점수를 가장 크게 좌우해요.',
};
export function commentFor(parts, total, key) {
  let base;
  if (key === 'perfect') base = total >= 88 ? '완벽해요! 노릇하게 잘 구워진 최고의 한 판이에요.' : '노릇하게 잘 구워졌어요!';
  else if (key === 'light') base = '조금 덜 익었어요. 조금만 더 구우면 완벽했을 거예요.';
  else if (key === 'raw') base = '아직 익지 않은 생반죽이에요. 오븐에 더 넣어볼까요?';
  else if (key === 'over') base = '조금 지나치게 구워졌어요. 꺼낼 타이밍을 앞당겨 보세요.';
  else base = '새까맣게 탔어요... 다음엔 더 일찍 꺼내요!';
  const ratios = { ingredients: parts.ingredients / 25, dough: parts.dough / 25, ferment: parts.ferment / 15, bake: parts.bake / 35 };
  const [wk, wv] = Object.entries(ratios).sort((a, b) => a[1] - b[1])[0];
  return wv < 0.7 && !(wk === 'bake' && key !== 'perfect') ? `${base} ${WEAK[wk]}` : base;
}

export function scoreResult(d) {
  const parts = { ingredients: scoreIngredients(d), dough: scoreDough(d), ferment: scoreFerment(d), bake: scoreBake(d) };
  const total = Math.round(clamp(parts.ingredients + parts.dough + parts.ferment + parts.bake, 0, 100));
  const st = bakeState(d.bake || 0), grade = total >= 90 ? 'S' : total >= 80 ? 'A' : total >= 65 ? 'B' : total >= 50 ? 'C' : 'D';
  const r = k => Math.round(parts[k] * 10) / 10;
  return {
    score: total, grade, title: doughName(d), comment: commentFor(parts, total, st.key), bakeLabel: st.label,
    parts: { ingredients: r('ingredients'), dough: r('dough'), ferment: r('ferment'), bake: r('bake') },
  };
}
