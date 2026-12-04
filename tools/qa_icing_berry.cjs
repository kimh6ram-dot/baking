'use strict';
// P5/P6 검수: 아이싱(펴 바르기·장식 크림) + 딸기 방향.  QA_URL=... node tools/qa_icing_berry.cjs
const path = require('path');
const { launch, open, toDecorate, surfScr, ROOT, makeChecker } = require('./qa_lib.cjs');
const K = makeChecker(), ok = K.ok;
(async () => {
  const b = await launch(), a = await open(b, { dsf: 2 }), p = a.p; await toDecorate(a);
  const clip = n => p.screenshot({ path: path.join(ROOT, 'screenshot', 'ib_' + n + '.png'), clip: { x: 20, y: 150, width: 350, height: 360 } });
  const tool = id => p.click(`[data-tool="${id}"]`);
  const drag = async (x0, z0, x1, z1, n = 20) => { await a.down(await surfScr(p, x0, z0)); for (let i = 1; i <= n; i++) { await a.move(await surfScr(p, x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)); await p.waitForTimeout(14); } await a.up(); await p.waitForTimeout(200); };
  const ic = () => p.evaluate(() => { const I = __game.world.decor.icing; let m = 0, ar = 0, mx = 0; for (let q = 0; q < I.n; q++) { m += I.C[q]; if (I.C[q] > 0.012) ar++; mx = Math.max(mx, I.C[q]); } return { mass: +m.toFixed(1), area: ar, max: +mx.toFixed(3) }; });
  // 크림 여러 줄 → 스패출러로 넓게
  await tool('cream'); for (const z of [-0.5, -0.1, 0.3]) await drag(-0.7, z, 0.7, z, 18); await clip('1_piped');
  await tool('spatula'); await p.waitForTimeout(150);
  await a.down(await surfScr(p, -0.6, -0.4)); await a.move(await surfScr(p, -0.2, -0.4)); await clip('2_spatula_contact'); await a.up();
  for (let k = 0; k < 6; k++) await drag(-0.8, -0.55 + k * 0.2, 0.8, -0.55 + k * 0.2, 22);
  const s1 = await ic(); console.log(JSON.stringify(s1)); await clip('3_spread');
  const m1 = s1.mass; for (let k = 0; k < 4; k++) await drag(0.8, -0.5 + k * 0.3, -0.8, -0.5 + k * 0.3, 22); const s2 = await ic(); console.log(JSON.stringify(s2)); await clip('4_smooth');
  ok(s2.mass <= m1 + 0.01, `스패출러만으로 크림이 늘지 않음 (${m1} → ${s2.mass})`); ok(s2.max < 0.5, '두께 최대 ' + s2.max);
  // 장식 크림
  await tool('cream'); for (const [x, z] of [[0, 0], [-0.4, 0.2], [0.4, 0.2], [0, -0.4]]) { await a.down(await surfScr(p, x, z)); await p.waitForTimeout(450); await a.up(); await p.waitForTimeout(150); } await clip('5_dollops');
  // 딸기: 중앙 / 가장자리 여러 방향
  await tool('strawberry'); const R = 0.62; const pts = [[0, 0.05]]; for (let k = 0; k < 7; k++) { const t = k / 7 * 6.283; pts.push([Math.cos(t) * R, Math.sin(t) * R]); }
  for (const [x, z] of pts) { await a.down(await surfScr(p, x, z)); await a.up(); await p.waitForTimeout(120); }
  await clip('6_berries'); const snap = () => p.evaluate(() => JSON.stringify(__game.state.dough.decor.filter(e => e.type === 'strawberry').map(e => [e.out, e.tilt])));
  const s0 = await snap(); console.log(s0);
  await p.mouse.move(100, 300); await tool('cream'); await drag(0.2, 0.5, 0.4, 0.55, 6); await p.waitForTimeout(200);
  ok((await snap()) === s0, '딸기 방향값은 배치 후 불변');
  const info = JSON.parse(s0); ok(info.every(x => x[1] >= 0.64 && x[1] <= 0.96), '딸기 기울기 37~54도');
  ok(info.slice(1).every((x, i) => { const t = i / 7 * 6.283; return x[0][0] * Math.cos(t) + x[0][1] * Math.sin(t) > 0.5; }), '가장자리 딸기 방향 = 케이크 바깥쪽');
  await p.evaluate(() => __game.engine.orbitBy && 0); await p.click('#btn-next'); await p.waitForTimeout(1500); await p.screenshot({ path: path.join(ROOT, 'screenshot', 'ib_7_result.png') });
  await p.click('#btn-save'); await p.waitForSelector('#img-modal:not(.hidden)', { timeout: 60000 }); await p.waitForTimeout(300); ok(await p.evaluate(() => { const i = document.getElementById('img-prev'); return !!(i && i.src && i.naturalWidth >= 1000); }), '저장 이미지 생성');
  await p.screenshot({ path: path.join(ROOT, 'screenshot', 'ib_8_saved.png') });
  ok(a.errs.length === 0, '페이지 오류 없음'); console.log(K.fails ? '실패 ' + K.fails : '통과'); await b.close();
})();
