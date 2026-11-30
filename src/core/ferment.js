// 발효 규칙: 이스트 양과 이전 반죽 상태(치댄 정도, 수분, 당)가 "부풀기 한계(potential)"를 결정한다.
import { amountOf } from '../state/dough.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export function fermentPotential(d) {
  const yeast = amountOf(d, 'yeast');
  const yf = yeast <= 0 ? 0.1 : 0.35 + 0.65 * clamp(yeast / 9);          // 이스트 9g 이상이면 최대
  const kf = 0.75 + 0.25 * clamp(d.knead);                                // 잘 치댈수록 글루텐이 가스를 잘 붙잡는다
  const sf = 1 + 0.12 * clamp(amountOf(d, 'sugar') / 40);                 // 당은 이스트의 먹이
  const wf = 1 - 0.25 * Math.max(0, d.params.softness - 0.7);             // 너무 질척하면 구조가 약해 덜 부푼다
  return clamp(yf * kf * sf * wf, 0.05, 1.15);
}

export function fermentLabel(potential, progress) {
  if (potential < 0.2) return '거의 안 부풀어요';
  if (progress < 0.35) return '부풀기 시작';
  if (progress < 0.8) return '부풀어 오르는 중';
  return potential > 0.7 ? '빵빵하게 부풀었어요' : '조금 부풀었어요';
}
