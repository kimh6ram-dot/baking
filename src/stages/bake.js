// 4단계: 굽기. 온도/시간 설정 없음. 오븐에 들어가면 자동으로 굽기가 시작되고,
// 시간에 따라 반죽이 부풀고(발효 자동 처리) 색·질감이 변한다. 플레이어는 원하는 순간에 '꺼내기'를 누른다.
// 꺼내는 순간의 색·질감·형태는 d.baked 에 저장되어 꾸미기로 전달된다.
import { bakeState, bakeSeconds, BAKE_MAX } from '../core/bake.js';
import { fermentPotential } from '../core/ferment.js';
import { sfx } from '../audio/sfx.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const bk = { started: false, sec: 10, popped: false, in: null, out: null, go: null, shut: false };
const IN_SLIDE = 0.7, IN_SHUT = 0.4, IN_HOLD = 0.15, IN_FADE = 0.4, OUT_SHOW = 0.15, OUT_OPEN = 0.35, OUT_SLIDE = 0.5, FAR = 3.4;      // 넣기/꺼내기 연출 시간(초)
const ease = x => { const t = clamp(x); return t * t * (3 - 2 * t); };
function resetOven(ctx) { const o = ctx.world.oven; o.setSlide(0); o.setDoor(0, 0); bk.in = bk.out = bk.go = null; }
// 넣기: 트레이가 들어감 → 문이 닫힘 → 문이 투명해지며 안이 보임 → 굽기 시작
function runIn(dt, ctx) {
  const o = ctx.world.oven, t = (bk.in += dt), shutAt = IN_SLIDE + IN_SHUT, fadeAt = shutAt + IN_HOLD;
  o.setSlide(FAR * (1 - ease(t / IN_SLIDE)));
  o.setDoor(1 - ease((t - IN_SLIDE) / IN_SHUT), 1 - ease((t - fadeAt) / IN_FADE));
  if (!bk.shut && t >= shutAt - 0.05) { bk.shut = true; sfx.play('door'); ctx.world.setOven(true); }
  return t >= fadeAt + IN_FADE;
}
// 꺼내기: 문이 나타남 → 열림 → 트레이가 앞으로 나옴 → 다음 단계
function runOut(dt, ctx) {
  const o = ctx.world.oven, t = (bk.out += dt), open = ease((t - OUT_SHOW) / OUT_OPEN);
  o.setDoor(open, ease(t / OUT_SHOW)); o.setSlide(FAR * ease((t - OUT_SHOW - OUT_OPEN * 0.7) / OUT_SLIDE));
  if (!bk.shut && open > 0.1) { bk.shut = true; sfx.play('door'); }
  return t >= OUT_SHOW + OUT_OPEN * 0.7 + OUT_SLIDE + 0.05;
}

export const bakeStage = {
  id: 'bake', name: '굽기',
  view: { look: [0, 0.45, 0.2], pitch: 50, fitW: 5.6 },
  title: '노릇하게 구워주세요',
  layout: { bowl: false, mix: false, tray: true },
  hint: ctx => {
    const d = ctx.state.dough;
    if (!bk.started && !d.baked) return '오븐에 넣는 중…';
    const k = bakeState(d.bake).key;
    return k === 'raw' || k === 'light' ? '굽는 중… 노릇해지면 꺼내요' : k === 'perfect' ? '노릇노릇해졌어요! 꺼내요' : k === 'over' ? '너무 구워지고 있어요!' : '타버렸어요…';
  },
  meters: () => [],
  canNext: ctx => bk.out === null && (bk.started || !!ctx.state.dough.baked), nextLabel: '꺼내기 →',
  // '꺼내기' 를 누르면 이 순간의 굽기를 확정하고, 꺼내는 동작을 보여준 뒤 넘어간다
  takeOut(ctx, go) { bk.out = 0; bk.go = go; bk.shut = false; ctx.ui.hideBakePop(); ctx.world.setOven(false); return true; },
  resetFields: ctx => { const d = ctx.state.dough; d.bake = 0; d.baked = null; d.ferment = 0; d.fermentPotential = 0; },

  enter(ctx) {
    const d = ctx.state.dough, body = d.body;
    d.fermentPotential = fermentPotential(d);                      // 이스트(내부 자동)·치댐 정도에 따른 부풀기 한계
    body.rimTopo = null; body.ensureRim(); body.measure();
    bk.sec = bakeSeconds(body.thicknessCm, d.fermentPotential) * 0.8;
    bk.popped = !!d.baked; ctx.ui.hideBakePop();                   // 적정 굽기 알림은 굽는 동안 딱 한 번만
    resetOven(ctx); bk.shut = false; bk.started = !!d.baked;       // 꾸미기에서 되돌아오면 구운 결과를 그대로 보여준다(굽기 재개 안 함)
    if (!bk.started) { bk.in = 0; ctx.world.oven.setSlide(FAR); ctx.world.oven.setDoor(1, 1); }      // 반죽이 오븐에 들어가는 동작 뒤 자동 시작
    ctx.world.setOven(bk.started);
  },
  exit(ctx) {
    const d = ctx.state.dough; ctx.world.setOven(false); ctx.ui.hideBakePop(); resetOven(ctx);
    if (bk.started && !d.baked) {                                  // 꺼내기: 이 순간의 굽기 결과 저장
      const s = bakeState(d.bake);
      d.baked = { bake: d.bake, state: s.key, label: s.label, rise: (d.ferment || 0) * (d.fermentPotential || 0), color: d.params.color.slice() };
    }
  },
  update(dt, ctx) {
    const d = ctx.state.dough;
    if (bk.out !== null) { if (bk.go && runOut(dt, ctx)) { const go = bk.go; bk.go = null; go(); } return; }
    if (!bk.started && !d.baked) { if (runIn(dt, ctx)) { bk.started = true; bk.in = null; d.bake = 0.0001; ctx.world.setOven(true); } return; }
    if (!d.baked) {
      d.bake = Math.min(BAKE_MAX, d.bake + dt / bk.sec);
      if (!bk.popped && bakeState(d.bake).key === 'perfect') { bk.popped = true; ctx.ui.popBake(); }       // '알맞게 구워짐' 구간에 처음 도달한 순간
      d.ferment = clamp(d.bake / 0.45);                            // 굽기 초반에 자동으로 부푼다 (별도 발효 단계 없음)
    }
  },
};
