// 굽기: 오븐 안에서 시간에 따라 표면 색(재료색 기반)·질감(기공/갈라짐/노릇한 얼룩)이 실시간으로 변한다.
// 플레이어가 '꺼내기'를 누르는 순간의 색·질감·형태를 d.baked 에 저장하고 꾸미기 단계로 넘긴다.
import { bakeState, bakeSeconds, BAKE_MAX } from '../core/bake.js';

const bk = { started: false, sec: 12 };

export const bakeStage = {
  id: 'bake', name: '굽기',
  view: { look: [0, 0.5, 0.2], pitch: 48, fitW: 6.3 },
  layout: { bowl: false, mix: false, tray: true },
  hint: ctx => {
    if (!bk.started) return '“굽기 시작”을 눌러 오븐에 넣어요';
    return bakeState(ctx.state.dough.bake).hint;
  },
  meters: ctx => {
    const b = ctx.state.dough.bake; if (!bk.started) return [];
    const s = bakeState(b); return [{ label: '굽기 상태', value: Math.min(1, b / BAKE_MAX), text: s.label }];
  },
  canNext: () => bk.started, nextLabel: '꺼내기 →',
  resetFields: ctx => { const d = ctx.state.dough; d.bake = 0; d.baked = null; },
  enter(ctx) {
    const d = ctx.state.dough, body = d.body;
    body.measure();
    const rise = (d.ferment || 0) * (d.fermentPotential || 0);
    bk.sec = bakeSeconds(body.thicknessCm, rise);               // 두꺼울수록/많이 부풀수록 오래 걸린다
    bk.started = !!d.baked || d.bake > 0;                       // 꾸미기에서 되돌아오면 구운 결과를 그대로 보여준다(굽기 재개 안 함)
    ctx.world.setOven(bk.started);
    this.refreshButton(ctx);
  },
  refreshButton(ctx) { ctx.ui.setToolButton(bk.started ? null : '🔥 굽기 시작', false, () => this.start(ctx)); },
  start(ctx) {
    const d = ctx.state.dough; bk.started = true; d.bake = 0.0001; ctx.world.setOven(true);
    ctx.ui.toast('오븐에 넣었어요!'); this.refreshButton(ctx);
  },
  exit(ctx) {
    const d = ctx.state.dough; ctx.world.setOven(false);
    if (bk.started && !d.baked) {                                // 꺼내기: 이 순간의 굽기 결과 저장
      const s = bakeState(d.bake);
      d.baked = { bake: d.bake, state: s.key, label: s.label, rise: (d.ferment || 0) * (d.fermentPotential || 0), color: d.params.color.slice() };
    }
    ctx.ui.setToolButton(null);
  },
  update(dt, ctx) {
    const d = ctx.state.dough;
    if (bk.started && !d.baked) d.bake = Math.min(BAKE_MAX, d.bake + dt / bk.sec);
  },
};
