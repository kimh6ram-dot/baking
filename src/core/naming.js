// 케이크 이름 기본값: 굽기 상태 + 맛. (점수 계산은 제거됨 — 플레이어가 이름을 직접 바꿀 수 있다)
import { bakeState } from './bake.js';
import { FLAVORS } from '../state/dough.js';

const ADJ = { raw: '익지 않은', light: '덜 익은', perfect: '노릇노릇', over: '바싹한', burnt: '새까만' };
export function defaultName(d) {
  const st = bakeState(d.bake || 0);
  return `${ADJ[st.key]} ${FLAVORS[d.flavor || 'plain'].name}${st.key === 'raw' ? ' 반죽' : ' 케이크'}`;
}
