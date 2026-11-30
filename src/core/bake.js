// 굽기 상태 구분. bake 값: 0 = 생반죽, 1.0 = 한창 노릇, 1.6 = 완전히 탐
export const BAKE_STATES = [
  { key: 'raw',     max: 0.2,  label: '익지 않음',     hint: '아직 익지 않은 반죽이에요' },
  { key: 'light',   max: 0.5,  label: '조금 익음',     hint: '조금 익었어요. 조금 더 구워볼까요?' },
  { key: 'perfect', max: 0.9,  label: '알맞게 구워짐', hint: '노릇하게 잘 구워졌어요! 꺼낼 타이밍이에요' },
  { key: 'over',    max: 1.2,  label: '지나치게 구워짐', hint: '지나치게 구워지고 있어요!' },
  { key: 'burnt',   max: 9,    label: '탔어요',        hint: '탔어요...' },
];
export const BAKE_MAX = 1.6;

export function bakeState(b) {
  for (const s of BAKE_STATES) if (b < s.max) return s;
  return BAKE_STATES[BAKE_STATES.length - 1];
}
// 두께가 두꺼울수록(부풀수록) 오래 굽는다 → bake 1.0 까지 걸리는 초
export function bakeSeconds(thicknessCm, rise) {
  return Math.min(20, Math.max(10, 9 + 2.2 * thicknessCm * (1 + rise)));
}
