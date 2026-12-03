'use strict';
// 크림을 일부만 바른 경우의 경계 확인(윗면만 / 앞-왼쪽 옆면까지), 메인 화면 대표 케이크.  QA_URL=... node tools/qa_cream_partial.cjs
const path = require('path'); const L = require('./qa_lib.cjs');
(async () => {
  const b = await L.launch(); const p = await (await b.newContext({ viewport: { width: 1000, height: 800 } })).newPage();
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto(process.env.QA_URL || 'http://localhost:5173/'); await p.waitForTimeout(3500); await L.shot(p, 'edge_intro');
  await p.click('#btn-start'); await p.waitForTimeout(900);
  await p.evaluate(() => { __showcase.buildShowcaseBody(__game.ctx); __game.goTo(6, true); }); await p.waitForTimeout(2500);
  const clip = { x: 220, y: 130, width: 560, height: 470 };
  const put = (list) => p.evaluate(list => { const ic = __game.world.decor.icing; ic.setBase(__game.world.dough); const d = __game.state.dough; if (!d.decor.some(e => e.kind === "icing")) d.decor.push({ id: 99999, kind: "icing", before: ic.snapshot(), ver: 0 }); ic.reset(); for (const [x, z, r, m] of list) ic.disc(x, z, r, m); }, list);
  const zoom = n => p.screenshot({ path: path.join(L.ROOT, 'screenshot', n + '.png'), clip });
  await put([[0, 0, 0.5, 22]]); await p.waitForTimeout(500); await zoom('edge_toponly');
  await put([[0, 0, 0.6, 30], [-0.4, 0.55, 0.4, 14]]); await p.waitForTimeout(500); await zoom('edge_oneside');
  await b.close();
})();
