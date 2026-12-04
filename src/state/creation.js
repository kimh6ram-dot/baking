// 완성한 케이크의 상태. 전시하기와 잘라서 먹기는 서로 배타적이며, 모든 변경은 이 함수를 거친다.
//   completed → exhibition_pending → exhibited      (실패하면 pending → completed)
//   completed → eating → consumed
const NEXT = {
  completed: ['exhibition_pending', 'eating'],
  exhibition_pending: ['exhibited', 'completed'],
  exhibited: [],
  eating: ['consumed'],
  consumed: [],
};

// 완성 시점에 한 번 ID 를 붙인다(같은 케이크는 계속 같은 ID)
export function ensureCreation(d) {
  if (!d.creationId) { d.creationId = crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16)); d.fate = 'completed'; }
  return d.creationId;
}
export const canTransition = (d, to) => !!(NEXT[d.fate] || []).includes(to);
export function transition(d, to) {
  if (!canTransition(d, to)) return false;
  d.fate = to; return true;
}
// 전시·먹기를 시작한 케이크는 꾸미기를 다시 고칠 수 없다
export const isSealed = d => !!d.fate && d.fate !== 'completed';
