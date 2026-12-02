'use strict';
// 보울 이탈 / 반죽 돌기 QA:  QA_URL=http://localhost:5199/ node tools/qa_overflow.cjs
const L = require('./qa_lib.cjs'); const c = L.makeChecker();
(async () => {
  const b = await L.launch(); const a = await L.open(b, { w: 1000, h: 800 }); const p = a.p;
  const pY = () => p.evaluate(() => __game.world.fx.planeY);
  const outside = () => p.evaluate(() => { const f = __game.world.mixVisual.field, N = 80, E = 1.62, PX = 2 * E / N; let out = 0, nan = 0, maxR = 0; for (let i = 0; i < f.n; i++) { const t = f.total(i); if (!isFinite(t)) nan++; if (t > 0.012) { const r = Math.hypot(((i % N) + .5) * PX - E, (((i / N) | 0) + .5) * PX - E); maxR = Math.max(maxR, r); if (r > 1.55) out += t; } } return { out: +out.toFixed(3), maxR: +maxR.toFixed(3), nan }; });
  const pour = async (kind, x, z, ms) => { await p.click(`[data-step="${kind}"]`); await p.waitForTimeout(250); const y = await pY(); const q = await a.scr(x, z, y); await a.hover(q); await p.waitForTimeout(300); await a.down(q); await p.waitForTimeout(ms); await a.up(); await p.waitForTimeout(300); };
  console.log('=== 가장자리 밀가루 (좌/우/앞/뒤) ===');
  await pour('flour', -1.4, 0, 1500); let o = await outside(); c.ok(o.out === 0 && o.nan === 0, `좌측 가장자리: 보울 밖 질량 ${o.out}, 최대반경 ${o.maxR}`);
  await L.shot(p, 'ov_flour_left');
  await p.evaluate(() => { const g = __game; g.stage && 0; });
  // 이후는 필드 API 로 직접 극단 투입
  console.log('=== 필드 API: 가장자리 극단 투입 ===');
  await p.evaluate(() => { const f = __game.world.mixVisual.field; f.reset(); for (const [x, z] of [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6], [1.2, 1.2], [3, 3]]) { f.addFlour(x, z, 60); f.addMilk(x, z, 40); f.addEgg(x, z); } for (let k = 0; k < 300; k++) f.update({}, 0.016); });
  o = await outside(); c.ok(o.out === 0 && o.nan === 0, `극단 투입 후 보울 밖 질량 ${o.out}, 최대반경 ${o.maxR}`);
  const hb = await p.evaluate(() => { const f = __game.world.mixVisual.field; let m = 0, mx = 0; for (let i = 0; i < f.n; i++) { m = Math.max(m, f.L[i]); mx = Math.max(mx, f.Fd[i]); } return { L: m, Fd: mx }; });
  c.ok(hb.L < 0.5, `액체 최대 두께 ${hb.L.toFixed(3)} (원뿔 없음)`);
  console.log('=== 주걱으로 벽 방향 밀기 ===');
  await p.evaluate(() => { const f = __game.world.mixVisual.field; f.reset(); f.seedDemo(); for (let k = 0; k < 150; k++) { const t = k / 150 * 40; f.push(Math.cos(t) * 1.0, Math.sin(t) * 1.0, Math.cos(t + 1.5) * 0.4 + 0.3, Math.sin(t + 1.5) * 0.4, { R: 0.45, gain: 0.7 }); f.update({}, 0.016); } for (let k = 0; k < 40; k++) f.push(1.3, 0, 0.4, 0, { R: 0.45, gain: 0.7 }); });
  o = await outside(); c.ok(o.out === 0 && o.nan === 0, `벽 방향 밀기 후 밖 질량 ${o.out}`);
  console.log('=== 반죽 돌기 스트레스 (board 모드 drag) ===');
  const sp = await p.evaluate(() => { const f = __game.world.mixVisual.field; f.reset(); f.mode = 'board'; f.disc(f.Dg, 0, 0, 0.8, 90); for (let k = 0; k < 60; k++) f.update({}, 0.016); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; let mxs = 0, nan = 0;
    for (let k = 0; k < 600; k++) { const x = (rnd() - .5) * 1.6, z = (rnd() - .5) * 1.6, vx = (rnd() - .5) * 0.5, vz = (rnd() - .5) * 0.5; f.drag(x, z, vx, vz); f.update({}, 0.016); if (k % 20 === 0) { for (let i = 0; i < f.n; i++) { const v = f.Dg[i]; if (!isFinite(v)) nan++; mxs = Math.max(mxs, v); } } }
    // 돌기: 이웃 평균보다 0.2 이상 솟은 셀 수
    let spikes = 0, N = 80; for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const q = j * N + i, h = f.Dg[q]; if (h < 0.1) continue; const m = (f.Dg[q - 1] + f.Dg[q + 1] + f.Dg[q - N] + f.Dg[q + N]) / 4; if (h - m > 0.2) spikes++; }
    let tot = 0; for (let i = 0; i < f.n; i++) tot += f.Dg[i]; f.mode = 'bowl'; return { mxs, nan, spikes, tot }; });
  c.ok(sp.nan === 0 && sp.spikes === 0, `랜덤 격한 드래그 600회: 최대높이 ${sp.mxs.toFixed(2)}, 돌기 ${sp.spikes}, NaN ${sp.nan}, 총량 ${sp.tot.toFixed(1)}`);
  c.ok(a.errs.length === 0, '페이지 오류 없음');
  await b.close(); process.exit(c.fails ? 1 : 0);
})();
