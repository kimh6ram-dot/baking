// 발효: 외곽선·형태는 유지한 채, 중심부가 더 크게 솟아오르며 가장자리가 둥글게 부푼다 (DoughBody.render 의 돔 프로파일).
// 부풀기 한계는 이스트 양과 이전 반죽 상태(치댐·수분·당)로 정해진다 (core/ferment.js).
import { fermentPotential, fermentLabel } from '../core/ferment.js';
import { amountOf } from '../state/dough.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const fe = { ratio: 1, baseV: 1, tick: 0 };
const FERMENT_SECONDS = 6;

export const fermentStage = {
  id: 'ferment', name: '발효',
  view: { look: [0, 0.3, 0.2], pitch: 50, fitW: 6.2 },
  layout: { bowl: false, mix: false },
  hint: ctx => {
    const d = ctx.state.dough, pot = d.fermentPotential ?? 0;
    if (amountOf(d, 'yeast') <= 0) return d.ferment >= 1 ? '이스트가 없어서 거의 부풀지 않았어요' : '이스트가 없어서 거의 부풀지 않아요';
    return d.ferment >= 1 ? `${fermentLabel(pot, 1)}! 다음 단계로 가요` : '반죽이 따뜻한 곳에서 부풀고 있어요 (화면을 눌러 서두를 수 있어요)';
  },
  meters: ctx => {
    const d = ctx.state.dough;
    return [
      { label: '발효', value: d.ferment, text: `${Math.floor(d.ferment * 100)}%` },
      { label: '부피', value: clamp((fe.ratio - 1) / 1.2), text: `${Math.round(fe.ratio * 100)}%` },
    ];
  },
  canNext: ctx => ctx.state.dough.ferment >= 1, nextLabel: '굽기 →',
  resetFields: ctx => { const d = ctx.state.dough; d.ferment = 0; d.fermentPotential = 0; },
  enter(ctx) {
    const d = ctx.state.dough, body = d.body;
    d.fermentPotential = fermentPotential(d);
    body.rimTopo = null; body.ensureRim();                       // 현재 외곽 기준으로 림 거리(돔 프로파일) 계산
    body.measure(); fe.baseV = Math.max(1e-4, body.stats.V); fe.ratio = 1; fe.tick = 0;
  },
  update(dt, ctx) {
    const d = ctx.state.dough; d.ferment = clamp(d.ferment + dt / FERMENT_SECONDS);
    if ((fe.tick++ % 6) === 0 && d.body) fe.ratio = d.body.volumeOf(ctx.world.dough.arr) / fe.baseV;     // 실제 정점 메시 부피 비율
  },
  pointer: { down(ctx) { const d = ctx.state.dough; d.ferment = clamp(d.ferment + 0.06); } },
};
