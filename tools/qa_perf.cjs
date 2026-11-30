'use strict';
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await p.goto(process.env.QA_URL || 'http://localhost:5173/'); await p.waitForTimeout(600); await p.click('#btn-start');
  for (const id of ['flour', 'flour', 'milk', 'choco']) await p.click(`.ing[data-id="${id}"]`);
  await p.evaluate(() => { __game.state.dough.mix = 1; __game.state.dough.mixed = true; }); await p.click('#btn-next'); await p.waitForTimeout(800);
  console.log(await p.evaluate(() => {
    const b = __game.state.dough.body, t = f => { const s = performance.now(); for (let i = 0; i < 100; i++) f(i); return +((performance.now() - s) / 100).toFixed(3); };
    return { verts: b.P.length / 3, tris: 8820, pressAt_ms: t(i => b.pressAt(0.2, 0.1, { dt: 0.016 })), dragAt_ms: t(i => b.dragAt(0.1, 0.1, 0.05, 0.02, { phase: i })), rollAt_ms: t(i => b.rollAt(0, 0, 1, 0, 0.1, {})), step_ms: t(() => b.step(0.016)),
      meshUpdate_ms: t(() => __game.world.dough.update(__game.state.dough, 0.016, 1)) };
  }));
  await b.close();
})();
