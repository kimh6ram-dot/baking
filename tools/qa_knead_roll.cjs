'use strict';
// 손 반죽 둥글게 뭉침 + 밀대 펴기 QA:  QA_URL=http://localhost:5302/ node tools/qa_knead_roll.cjs
const L = require('./qa_lib.cjs'); const c = L.makeChecker();
(async () => {
  const b = await L.launch(); const a = await L.open(b, { w: 900, h: 800 }); const p = a.p;
  await p.evaluate(() => __game.stage.debugFill(__game.ctx, 'plain')); await p.waitForTimeout(600);
  await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await p.click('#btn-next'); await p.waitForTimeout(1200);
  await p.evaluate(() => { const f = __game.world.mixVisual.field; f.Dg.fill(0); f.Fd.fill(0); f.L.fill(0); f.Yk.fill(0); f.disc(f.Dg, 0, 0.1, 0.66, 488); __game.state.dough.knead = 0; }); await p.waitForTimeout(300);
  const stats = () => p.evaluate(() => { const f = __game.world.mixVisual.field, N = 80, E = 1.62, PX = 2 * E / N; let A = 0, M = 0, mx = 0, mz = 0, th = 0, maxH = 0, nan = 0; for (let i = 0; i < f.n; i++) { const v = f.Dg[i]; if (!isFinite(v)) nan++; if (v > 0.06) { A++; th += v; } M += v; maxH = Math.max(maxH, v); mx += v * (((i % N) + .5) * PX - E); mz += v * ((((i / N) | 0) + .5) * PX - E); } mx /= M; mz /= M; let I = 0, R2 = 0, rmax = 0, ring = 0; for (let i = 0; i < f.n; i++) { const v = f.Dg[i]; if (v > 0.06) { const r = Math.hypot(((i % N) + .5) * PX - E - mx, (((i / N) | 0) + .5) * PX - E - mz); rmax = Math.max(rmax, r); } } const Req = Math.sqrt(A * PX * PX / Math.PI); return { area: +(A * PX * PX).toFixed(2), thickCm: +(th / Math.max(A, 1) * 5).toFixed(2), maxH: +maxH.toFixed(3), round: +(rmax / Req).toFixed(2), M: +M.toFixed(1), nan, knead: __game.state.dough.knead }; });
  const sc = async (x, z) => a.scr(x, z, 0.15);
  console.log('start', JSON.stringify(await stats())); await L.shot(p, 'kr_0_start');
  console.log('=== 손 반죽: 격하게 끌어 찌그러뜨린 뒤 ===');
  const drag = async (x0, z0, x1, z1, n = 8) => { const q0 = await sc(x0, z0); await a.down(q0); for (let i = 1; i <= n; i++) { const q = await sc(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n); await a.move(q); await p.waitForTimeout(16); } await a.up(); };
  for (const [x0, z0, x1, z1] of [[0.2, 0, 1.5, 0.3], [-0.2, 0, -1.4, -0.3], [0, 0.2, 0.2, 1.3], [0, -0.2, -0.1, -1.2]]) await drag(x0, z0, x1, z1);
  await p.waitForTimeout(300); const s1 = await stats(); console.log('stretched', JSON.stringify(s1)); await L.shot(p, 'kr_1_stretched');
  await p.waitForTimeout(3500); const s2 = await stats(); console.log('release 3.5s', JSON.stringify(s2)); await L.shot(p, 'kr_2_released');
  // 더 치대기
  for (let r = 0; r < 14; r++) { const th = r * 1.05; await drag(Math.cos(th) * 0.3, Math.sin(th) * 0.3, Math.cos(th) * 0.9, Math.sin(th) * 0.9, 6); await drag(Math.cos(th) * 0.9, Math.sin(th) * 0.9, Math.cos(th) * 0.2, Math.sin(th) * 0.2, 6); }
  await p.waitForTimeout(5000); const s3 = await stats(); console.log('kneaded+5s', JSON.stringify(s3)); await L.shot(p, 'kr_3_kneaded');
  c.ok(s2.round < s1.round - 0.02 || s2.round < 1.25, `놓으면 둥글어진다 (원형도 ${s1.round} → ${s2.round})`); c.ok(s3.round < 1.25 && s3.knead > 0.6, `충분히 치대면 둥근 반죽 (원형도 ${s3.round}, knead ${s3.knead})`);
  c.ok(Math.abs(s3.M - s1.M) < 0.5 && s3.nan === 0, `부피 보존 ${s1.M}→${s3.M}`);
  console.log('=== 밀대 ===');
  await p.evaluate(() => { const f = __game.world.mixVisual.field; f.Dg.fill(0); f.disc(f.Dg, 0, 0.1, 0.66, 488); f.rolled = false; __game.state.dough.knead = 0.6; }); await p.waitForTimeout(500);
  await p.click('[data-tool="roll"]'); await p.waitForTimeout(400); const r0 = await stats(); console.log('before roll', JSON.stringify(r0));
  const pass = async (z0, z1) => { const q0 = await sc(0, z0); await a.down(q0); for (let i = 1; i <= 12; i++) { await a.move(await sc(0.0, z0 + (z1 - z0) * i / 12)); await p.waitForTimeout(16); } await a.up(); await p.waitForTimeout(80); };
  for (let k = 1; k <= 5; k++) { await pass(-1.4, 1.4); await pass(1.4, -1.4); if (k === 1 || k === 3 || k === 5) { const s = await stats(); console.log(`roll ${k}왕복`, JSON.stringify(s)); await L.shot(p, 'kr_roll_' + k); } }
  const r5 = await stats(); await p.waitForTimeout(4000); const r6 = await stats(); console.log('roll end+4s', JSON.stringify(r6)); await L.shot(p, 'kr_roll_after_wait');
  c.ok(r5.area > r0.area * 1.5, `5왕복 면적 증가 ${r0.area}→${r5.area}`); c.ok(r5.thickCm < r0.thickCm * 0.7, `두께 감소 ${r0.thickCm}→${r5.thickCm}cm`);
  c.ok(Math.abs(r6.area - r5.area) < r5.area * 0.03 && Math.abs(r6.round - r5.round) < 0.08, `밀대 후 다시 뭉치지 않음 (면적 ${r5.area}→${r6.area}, 원형도 ${r5.round}→${r6.round})`);
  await p.click('#btn-hand').catch(() => {}); await p.click('#btn-next'); await p.waitForTimeout(1500); const sh = await stats(); await L.shot(p, 'kr_shape'); console.log('shape stage', JSON.stringify(sh));
  c.ok(a.errs.length === 0 && r6.nan === 0 && r6.maxH < 1.5, '오류/NaN/돌기 없음 (maxH ' + r6.maxH + ')');
  await b.close(); process.exit(c.fails ? 1 : 0);
})();
