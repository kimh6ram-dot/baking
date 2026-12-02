// 4단계: 굽기. 온도/시간 설정 없음. 오븐에 들어가면 자동으로 굽기가 시작되고,
// 시간에 따라 반죽이 부풀고(발효 자동 처리) 색·질감이 변한다. 플레이어는 원하는 순간에 '꺼내기'를 누른다.
// 꺼내는 순간의 색·질감·형태는 d.baked 에 저장되어 꾸미기로 전달된다.
import { bakeState, bakeSeconds, BAKE_MAX } from '../core/bake.js';
import { fermentPotential } from '../core/ferment.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const bk = { started: false, sec: 10, delay: 0, popped: false };

export const bakeStage = {
  id: 'bake', name: '굽기',
  view: { look: [0, 0.45, 0.2], pitch: 50, fitW: 5.6 },
  title: '노릇하게 구워주세요.',
  layout: { bowl: false, mix: false, tray: true },
  hint: ctx => {
    const d = ctx.state.dough;
    if (!bk.started && !d.baked) return '오븐에 넣는 중…';
    const k = bakeState(d.bake).key;
    return k === 'raw' || k === 'light' ? '굽는 중… 노릇해지면 꺼내요' : k === 'perfect' ? '노릇노릇해졌어요! 꺼내요' : k === 'over' ? '너무 구워지고 있어요!' : '타버렸어요…';
  },
  meters: () => [],
  canNext: ctx => bk.started || !!ctx.state.dough.baked, nextLabel: '꺼내기 →',
  resetFields: ctx => { const d = ctx.state.dough; d.bake = 0; d.baked = null; d.ferment = 0; d.fermentPotential = 0; },

  enter(ctx) {
    const d = ctx.state.dough, body = d.body;
    d.fermentPotential = fermentPotential(d);                      // 이스트(내부 자동)·치댐 정도에 따른 부풀기 한계
    body.rimTopo = null; body.ensureRim(); body.measure();
    bk.sec = bakeSeconds(body.thicknessCm, d.fermentPotential) * 0.8;
    bk.popped = !!d.baked; ctx.ui.hideBakePop();                   // 적정 굽기 알림은 굽는 동안 딱 한 번만
    bk.started = false; bk.delay = 0.7;                            // 반죽이 오븐으로 들어간 뒤 자동 시작
    if (d.baked) { bk.started = true; bk.delay = 0; }              // 꾸미기에서 되돌아오면 구운 결과를 그대로 보여준다(굽기 재개 안 함)
    ctx.world.setOven(bk.started);
  },
  exit(ctx) {
    const d = ctx.state.dough; ctx.world.setOven(false); ctx.ui.hideBakePop();
    if (bk.started && !d.baked) {                                  // 꺼내기: 이 순간의 굽기 결과 저장
      const s = bakeState(d.bake);
      d.baked = { bake: d.bake, state: s.key, label: s.label, rise: (d.ferment || 0) * (d.fermentPotential || 0), color: d.params.color.slice() };
    }
  },
  update(dt, ctx) {
    const d = ctx.state.dough;
    if (!bk.started && !d.baked) { bk.delay -= dt; if (bk.delay <= 0) { bk.started = true; d.bake = 0.0001; ctx.world.setOven(true); } return; }
    if (!d.baked) {
      d.bake = Math.min(BAKE_MAX, d.bake + dt / bk.sec);
      if (!bk.popped && bakeState(d.bake).key === 'perfect') { bk.popped = true; ctx.ui.popBake(); }       // '알맞게 구워짐' 구간에 처음 도달한 순간
      d.ferment = clamp(d.bake / 0.45);                            // 굽기 초반에 자동으로 부푼다 (별도 발효 단계 없음)
    }
  },
};
