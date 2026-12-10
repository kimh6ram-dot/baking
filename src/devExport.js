// 개발자 전용: 결과 화면에서 지금 보고 있는 케이크의 3D 상태 전체를 main_cake.json 으로 내려받는다. (npm run dev 에서만 불러온다)
import { encodeReplacer } from './mainCake.js';

export function exportMainCake(game) {
  const d = game.state.dough, b = d.body, ic = game.world.decor.icing;
  const { body: _b, creationId, fate, name, ...dough } = d;
  const body = { topo: b.topo, P: b.P, X0: b.X0, sCur: b.sCur, sT: b.sT, Href: b.Href, V0: b.V0 };
  return JSON.stringify({ format: 'ccojik-main-cake', version: 1, dough, body, icing: { ...ic.snapshot(), plate: !!(ic.sig && ic.sig.plate) } }, encodeReplacer);
}

export function mountSaveButton(game) {
  const card = document.querySelector('#result .res-card'); if (!card) return;
  const btn = document.createElement('button'); btn.id = 'btn-dev-save'; btn.type = 'button'; btn.className = 'btn sub wide'; btn.textContent = '3D 데이터 저장 (개발용)';
  btn.addEventListener('click', () => {
    if (!game.state.dough.body) return;
    const url = URL.createObjectURL(new Blob([exportMainCake(game)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'main_cake.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    game.ui.toast('main_cake.json 을 내려받았어요. assets 폴더에 넣으세요');
  });
  card.appendChild(btn);
}
