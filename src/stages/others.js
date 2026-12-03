// 인트로(메인 화면) 단계 정의. 제작 단계는 mix / dough / shape / bake / decorate / result 파일에 있다.
// 메인 화면은 실제 게임 장면(작업대·종이) 위에 실제 제작 경로로 구운 탱탱한 원형 빵을 올려 두고 제목/시작 버튼만 HUD 로 얹는다.
import { buildShowcase } from '../showcase.js';

export const introStage = {
  id: 'intro', name: '시작', intro: true,
  view: { look: [0, 0.3, 0.2], pitch: 55, fitW: 4.5, sway: 0.18 },
  layout: { bowl: false, mix: false, paper: true },
  hint: () => '', meters: () => [], canNext: () => true, nextLabel: '시작',
  resetFields() {},
  enter(ctx) {
    const d = ctx.state.dough;
    if (!d.body) buildShowcase(ctx);                                    // 대표 빵(굽기 완료, 장식 없음)
    ctx.world.dough.group.rotation.y = 0;
  },
};
