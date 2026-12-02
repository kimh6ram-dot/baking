// 인트로(메인 화면) 단계 정의. 제작 단계는 mix / dough / shape / bake / decorate / result 파일에 있다.
export const introStage = {
  id: 'intro', name: '시작', intro: true,
  view: { look: [0, 0.6, 0.2], pitch: 50, fitW: 5.6, sway: 0.28 },
  layout: { bowl: true, mix: true, intro: true },
  hint: () => '', meters: () => [], canNext: () => true, nextLabel: '시작',
  resetFields() {},
};
