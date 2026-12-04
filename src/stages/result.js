// 결과: 완성된 빵을 3D 로 감상(드래그 회전·핀치 확대, 더블탭으로 시점 초기화) + 이름 입력 + 저장/공유/다시 만들기만 제공한다.
import { defaultName } from '../core/naming.js';
import { fitViewFor } from './decorate.js';

const rs = { lastX: 0, lastY: 0, down: false, lastTap: 0 };
// 판 위에 꾸민 장식(글씨·크림·딸기·스프링클)이 화면/저장 이미지에서 잘리지 않도록 가장 먼 장식까지의 반경
function plateExtent(d) {
  let r = 0; const add = p => { if (p) r = Math.max(r, Math.hypot(p[0], p[2] - 0.0)); };
  for (const e of d.decor || []) {
    if (e.kind === 'dust') { for (const it of e.items) if (it.surf === 'plate' && it.bind && it.bind.local) add(it.bind.local.p); continue; }
    if (e.surf !== 'plate') continue;
    if (e.kind === 'item' && e.local) add(e.local.p); else if (e.kind === 'cream') for (const q of e.pts) add(q.p); else if (e.kind === 'stroke') for (const q of e.pts) if (q.local) add(q.local.p);
  }
  return r;
}

export const resultStage = {
  id: 'result', name: '완성', result: true, zoom: true, keepView: true,
  title: '완성!',
  view: { look: [0, 0.3, 0.2], pitch: 36, az: 0.5, fitW: 5.6 },      // 3/4 시점: 측면과 두께가 보이게
  layout: { bowl: false, mix: false, paper: true },
  hint: () => '구경해요',
  meters: () => [], canNext: () => false, nextLabel: '',
  resetFields() {},
  exit(ctx) { ctx.world.decor.setLit(false); },
  enter(ctx) {
    const d = ctx.state.dough;
    ctx.engine.setView({ look: [0, 0.36, 0.05], pitch: plateExtent(d) > 0 ? 46 : 36, az: plateExtent(d) > 0 ? 0.25 : 0.5, fitW: Math.max(fitViewFor(d.body, 1.0) * 1.05 / 1.2, plateExtent(d) > 0 ? (plateExtent(d) + 0.3) * 2.1 : 0) });      // 약 20% 확대, 빵이 화면 중앙
    ctx.world.dough.group.rotation.y = 0; rs.down = false;
    ctx.world.decor.setLit(true);      // 생일초를 올렸다면 불을 켠다
    ctx.onResult({ title: d.name || defaultName(d) });
    if (ctx.forward) ctx.ui.celebrate('케이크 완성!', 'finish');
  },
  pointer: {
    down(ctx, e) {
      const now = performance.now(); if (now - rs.lastTap < 300) ctx.engine.resetOrbit();      // 더블탭: 처음 시점으로
      rs.lastTap = now; rs.down = true; rs.lastX = e.clientX; rs.lastY = e.clientY;
    },
    move(ctx, e) {                       // 커스텀 궤도 회전: 좌우=회전, 상하=기울기 (범위 제한은 엔진에서)
      if (!rs.down) return; const dx = e.clientX - rs.lastX, dy = e.clientY - rs.lastY; rs.lastX = e.clientX; rs.lastY = e.clientY;
      ctx.engine.orbitBy(-dx * 0.011, dy * 0.3);
    },
    up() { rs.down = false; },
  },
};
