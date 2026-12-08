'use strict';
// 밀대 방향 QA: 위아래로 밀면 세로(z)로, 좌우로 밀면 가로(x)로 펴지는지.  QA_URL=http://localhost:5300/ node tools/qa_roll_dir.cjs
const L = require('./qa_lib.cjs'), K = L.makeChecker();
(async () => {
  const b = await L.launch();
  for (const mode of ['vertical', 'horizontal', 'mixed']) {
    const a = await L.open(b, {}), p = a.p;
    await p.evaluate(() => __game.stage.debugFill(__game.ctx, 'plain')); await p.waitForTimeout(700);
    await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await p.click('#btn-next'); await p.waitForTimeout(1200);
    await p.evaluate(() => { const f = __game.world.mixVisual.field; f.Dg.fill(0); f.Fd.fill(0); f.L.fill(0); f.Yk.fill(0); f.disc(f.Dg, 0, 0.1, 0.66, 488); __game.state.dough.knead = 0.6; f.rolled = false; }); await p.waitForTimeout(500);
    await p.click('[data-tool="roll"]'); await p.waitForTimeout(400);
    const ext = () => p.evaluate(() => { const f = __game.world.mixVisual.field, N = 80, E = 1.62, PX = 2 * E / N; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, M = 0, nan = 0; for (let i = 0; i < f.n; i++) { const v = f.Dg[i]; if (!isFinite(v)) nan++; M += v; if (v > 0.06) { const x = ((i % N) + .5) * PX - E, z = (((i / N) | 0) + .5) * PX - E; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } } return { w: +(x1 - x0).toFixed(2), d: +(z1 - z0).toFixed(2), M: +M.toFixed(1), nan, yaw: +__game.world.toolYawTarget.toFixed(2), th: +__game.world.mixVisual.field.thicknessCm().toFixed(2) }; });
    const sc = (x, z) => a.scr(x, z, 0.15);
    const stroke = async (pts) => { await a.down(await sc(...pts[0])); for (let i = 1; i < pts.length; i++) { await a.move(await sc(...pts[i])); await p.waitForTimeout(16); } };
    const line = (x0, z0, x1, z1, n = 14) => Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n]);
    const s0 = await ext(); let yawSeen = [];
    for (let k = 0; k < 5; k++) {
      if (mode !== 'horizontal') { await stroke(line(0, -1.3, 0, 1.3)); yawSeen.push((await ext()).yaw); await a.up(); await stroke(line(0, 1.3, 0, -1.3)); await a.up(); }
      if (mode !== 'vertical') { await stroke(line(-1.3, 0, 1.3, 0)); yawSeen.push((await ext()).yaw); await a.up(); await stroke(line(1.3, 0, -1.3, 0)); await a.up(); }
    }
    await p.waitForTimeout(300); const s1 = await ext(); console.log(mode, JSON.stringify(s0), '→', JSON.stringify(s1), 'yaw', yawSeen.join(','));
    await L.shot(p, 'rolldir_' + mode);
    K.ok(s1.nan === 0 && Math.abs(s1.M - s0.M) < 0.5, mode + ': 부피 보존·NaN 없음');
    if (mode === 'vertical') K.ok(s1.d - s0.d > 0.5 && s1.d - s0.d > (s1.w - s0.w) * 1.8, `세로로 밀면 세로로 늘어남 (${s0.d}→${s1.d} / 가로 ${s0.w}→${s1.w})`);
    if (mode === 'horizontal') K.ok(s1.w - s0.w > 0.5 && s1.w - s0.w > (s1.d - s0.d) * 1.8, `가로로 밀면 가로로 늘어남 (${s0.w}→${s1.w} / 세로 ${s0.d}→${s1.d})`);
    if (mode === 'mixed') K.ok(s1.w - s0.w > 0.4 && s1.d - s0.d > 0.4, `섞어 밀면 양쪽 모두 늘어남 (${s0.w}→${s1.w}, ${s0.d}→${s1.d})`);
    if (mode === 'horizontal') K.ok(yawSeen.every(y => Math.abs(y - 1.57) < 0.05), '가로로 밀 때 밀대가 세로로 돌아감 (yaw ' + yawSeen[0] + ')');
    await a.p.close();
  }
  await b.close(); K.done && K.done();
})();
