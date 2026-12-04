// 반죽하기 안정성: 마구 주무르기·원 그리기·밀기 후 주무르기에서 뿔(주변보다 급격히 솟은 곳)과 구멍(반죽에 둘러싸인 빈 곳)을 센다.
//   QA_URL=http://localhost:5300/ node tools/qa_dough.cjs [tag]
const L = require('./qa_lib.cjs');
const TAG = process.argv[2] || 'now';
(async () => {
  const c = L.makeChecker(), b = await L.launch(), a = await L.open(b), p = a.p;
  await p.evaluate(() => __game.stage.debugFill(__game.ctx, 'berry')); await p.waitForTimeout(700);
  await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await p.click('#btn-next'); await p.waitForTimeout(3500);
  const stat = () => p.evaluate(() => {
    const f = __game.world.mixVisual.field, N = 80, D = f.Dg; let mass = 0, spike = 0, worst = 0, holes = 0, max = 0;
    for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) {
      const q = j * N + i, h = D[q]; mass += h; max = Math.max(max, h);
      let s = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (di || dj) s += D[q + dj * N + di];
      const ex = h - s / 8; if (ex > worst) worst = ex; if (ex > 0.12) spike++;
      if (h < 0.05) { let around = 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let k = 1; k <= 8; k++) { const x = i + di * k, y = j + dj * k; if (x < 0 || y < 0 || x >= N || y >= N) break; if (D[y * N + x] > 0.07) { around++; break; } } if (around === 4) holes++; }
    }
    return { mass: +mass.toFixed(1), max: +max.toFixed(3), worst: +worst.toFixed(3), spike, holes };
  });
  const shot = n => L.shot(p, `dough_${TAG}_${n}`);
  const drag = async (pts, wait = 30) => { await a.down(await a.scr(pts[0][0], pts[0][1], 0.3)); for (const q of pts.slice(1)) { await a.move(await a.scr(q[0], q[1], 0.3)); await p.waitForTimeout(wait); } await a.up(); await p.waitForTimeout(150); };
  const line = (x0, z0, x1, z1, n = 8) => Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n]);
  const center = () => p.evaluate(() => { const bb = __game.world.mixVisual.field.bnd; return [(bb.x0 + bb.x1) / 2, (bb.z0 + bb.z1) / 2]; });
  let worstSpike = 0, worstHole = 0;
  const watch = async tag => { const s = await stat(); worstSpike = Math.max(worstSpike, s.spike); worstHole = Math.max(worstHole, s.holes); console.log(tag, JSON.stringify(s)); return s; };
  const start = await watch('start'); await shot('0_start');
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 24; k++) { const [x, z] = await center(); const a0 = rnd() * 6.28; await drag(line(x + (rnd() - 0.5) * 0.4, z + (rnd() - 0.5) * 0.4, x + Math.cos(a0) * 1.1, z + Math.sin(a0) * 1.1, 5), 20); if (k % 8 === 7) await watch('random' + k); }
  await shot('1_random');
  for (let k = 0; k < 3; k++) { const [x, z] = await center(); await drag(Array.from({ length: 40 }, (_, i) => [x + Math.cos(i / 40 * 12.56) * (0.2 + 0.3 * k * 0.5), z + Math.sin(i / 40 * 12.56) * (0.2 + 0.3 * k * 0.5)]), 20); await watch('circle' + k); }
  await shot('2_circle');
  await p.click('[data-tool="roll"]');
  for (let k = 0; k < 8; k++) { const [x, z] = await center(); await drag(line(x, z - 1, x, z + 1, 8), 30); }
  await watch('rolled'); await shot('3_rolled');
  await p.click('[data-tool="hand"]');
  for (let k = 0; k < 3; k++) { const [x, z] = await center(); await drag(Array.from({ length: 40 }, (_, i) => [x + Math.cos(i / 40 * 12.56) * 0.5, z + Math.sin(i / 40 * 12.56) * 0.5]), 20); await watch('circleAfterRoll' + k); }
  await shot('4_after_roll');
  // 얇게 민 반죽을 바깥으로 거칠게 잡아당기기 (영상의 찢김 상황)
  await p.click('[data-tool="roll"]');
  for (let k = 0; k < 14; k++) { const [x, z] = await center(); const s = k % 2 ? 1 : -1; await drag(line(x + (k % 3 - 1) * 0.3, z - s * 1.2, x + (k % 3 - 1) * 0.3, z + s * 1.2, 10), 30); }
  await watch('rolledThin'); await shot('4b_thin');
  await p.click('[data-tool="hand"]');
  for (let k = 0; k < 30; k++) { const [x, z] = await center(); const a0 = rnd() * 6.28, sx = x + (rnd() - 0.5) * 0.8, sz = z + (rnd() - 0.5) * 0.8; await drag(line(sx, sz, sx + Math.cos(a0) * 1.4, sz + Math.sin(a0) * 1.4, k % 3 ? 3 : 12), 16); if (k % 6 === 5) { await watch('pull' + k); await shot('4c_pull' + k); } }
  // 촘촘한 마우스 이동(고주사율 마우스처럼)으로 길게 끌고 돌리기: 잡은 채(떼기 전) 측정
  for (let k = 0; k < 10; k++) {
    const [x, z] = await center(); const a0 = rnd() * 6.28;
    const pts = k % 2 ? Array.from({ length: 90 }, (_, i) => [x + Math.cos(i / 30 * 6.28) * 0.35, z + Math.sin(i / 30 * 6.28) * 0.35]) : line(x - Math.cos(a0) * 0.4, z - Math.sin(a0) * 0.4, x + Math.cos(a0) * 1.2, z + Math.sin(a0) * 1.2, 70);
    await a.down(await a.scr(pts[0][0], pts[0][1], 0.3)); for (const q of pts.slice(1)) await a.move(await a.scr(q[0], q[1], 0.3));
    await watch('dense' + k); if (k === 4 || k === 8) await shot('4d_dense' + k); await a.up(); await p.waitForTimeout(150);
  }
  await p.waitForTimeout(3000); const end = await watch('released'); await shot('5_released');
  c.ok(worstSpike === 0, `뿔 모양 돌기 없음 (최대 ${worstSpike}칸)`);
  c.ok(worstHole <= 12, `반죽 안 구멍 거의 없음 (최대 ${worstHole}칸)`);
  c.ok(Math.abs(end.mass - start.mass) / start.mass < 0.03, `부피 보존 (${start.mass} → ${end.mass})`);
  c.ok(!a.errs.length, '페이지 오류 없음');
  await b.close(); process.exit(c.fails ? 1 : 0);
})();
