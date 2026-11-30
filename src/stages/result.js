// 결과: 같은 3D 모델(재료·모양·굽기·꾸미기 유지)을 나무 작업대 위에서 돌려보고, 점수/이름/코멘트와 저장·공유를 제공한다.
import { scoreResult } from '../core/score.js';
import { fitViewFor } from './decorate.js';

const rs = { lastX: 0, lastY: 0, down: false };

export const resultStage = {
  id: 'result', name: '완성', result: true, zoom: true, keepView: true,
  view: { look: [0, 0.3, 0.2], pitch: 50, fitW: 5.6 },
  layout: { bowl: false, mix: false },
  hint: () => '드래그해서 돌려보고, 두 손가락으로 확대·축소해요',
  meters: () => [], canNext: () => false, nextLabel: '',
  resetFields() {},
  enter(ctx) {
    const d = ctx.state.dough;
    ctx.engine.setView({ look: [0, 0.3, 0.2], pitch: 50, fitW: fitViewFor(d.body, 1.6) });
    ctx.world.dough.group.rotation.y = 0; rs.down = false;
    ctx.onResult(scoreResult(d));
  },
  pointer: {
    down(ctx, e) { rs.down = true; rs.lastX = e.clientX; rs.lastY = e.clientY; },
    move(ctx, e) {                       // 커스텀 궤도 회전: 좌우=회전, 상하=기울기 (범위 제한은 엔진에서)
      if (!rs.down) return; const dx = e.clientX - rs.lastX, dy = e.clientY - rs.lastY; rs.lastX = e.clientX; rs.lastY = e.clientY;
      ctx.engine.orbitBy(-dx * 0.011, dy * 0.3);
    },
    up() { rs.down = false; },
  },
};
