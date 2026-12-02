// 결과: 완성된 빵을 3D 로 감상(드래그 회전·핀치 확대, 더블탭으로 시점 초기화) + 이름 입력 + 저장/공유/다시 만들기만 제공한다.
import { defaultName } from '../core/naming.js';
import { fitViewFor } from './decorate.js';

const rs = { lastX: 0, lastY: 0, down: false, lastTap: 0 };

export const resultStage = {
  id: 'result', name: '완성', result: true, zoom: true, keepView: true,
  title: '완성!',
  view: { look: [0, 0.3, 0.2], pitch: 36, az: 0.5, fitW: 5.6 },      // 3/4 시점: 측면과 두께가 보이게
  layout: { bowl: false, mix: false, paper: true },
  hint: () => '돌려서 구경해요',
  meters: () => [], canNext: () => false, nextLabel: '',
  resetFields() {},
  enter(ctx) {
    const d = ctx.state.dough;
    ctx.engine.setView({ look: [0, 0.36, 0.05], pitch: 34, az: 0.5, fitW: fitViewFor(d.body, 1.0) * 1.05 / 1.2 });      // 약 20% 확대, 빵이 화면 중앙
    ctx.world.dough.group.rotation.y = 0; rs.down = false;
    ctx.onResult({ title: d.name || defaultName(d) });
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
