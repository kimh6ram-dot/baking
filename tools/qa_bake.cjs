'use strict';
// 발효/굽기 QA: node tools/qa_bake.cjs  (dev 5173)
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.env.QA_URL || 'http://localhost:5173/';
const shot = (p, n, clip) => p.screenshot({ path: path.join(ROOT, 'screenshot', n + '.png'), clip });
const CLIP = { x: 0, y: 130, width: 390, height: 470 };
let browser;
async function toFerment(ids, shape, knead = 1) {
  const p = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5 })).newPage();
  p.on('pageerror', e => console.log('PAGEERR', e.message)); p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('CONSOLE', m.text()); });
  await p.goto(URL); await p.waitForTimeout(700); await p.click('#btn-start');
  for (const id of ids) await p.click(`.ing[data-id="${id}"]`);
  await p.evaluate(() => { __game.state.dough.mix = 1; __game.state.dough.mixed = true; }); await p.waitForTimeout(300);
  await p.click('#btn-next'); await p.waitForTimeout(700);
  await p.evaluate(k => { __game.state.dough.knead = k; }, knead);
  await p.evaluate(() => { __game.goTo(3); }); await p.waitForTimeout(700);
  await p.evaluate(() => { const b = __game.state.dough.body; for (let pass = 0; pass < 22; pass++) for (let s = 0; s < 30; s++) b.rollAt(-1.8 + s * 0.12, -1.4 + pass * 0.13, 1, 0, 0.1, {}); b.measure(); });
  await p.click('#btn-next'); await p.waitForTimeout(700);
  if (shape) { await p.click(`.ing[data-shape="${shape}"]`); await p.waitForTimeout(700); }
  await p.click('#btn-next'); await p.waitForTimeout(700);
  return p;
}
const fermInfo = p => p.evaluate(() => {
  const d = __game.state.dough, b = d.body, arr = __game.world.dough.arr, P = b.P, E = b.E, top = b.topo.top, dome = b.dome, n = b.topo.n;
  let rimMove = 0, hi = [0, 0], mid = [0, 0], lo = [0, 0], maxY = 0;
  for (let i = 0; i < n; i++) {
    if (!top[i]) continue; const y0 = P[i * 3 + 1] + E[i * 3 + 1], y1 = arr[i * 3 + 1]; maxY = Math.max(maxY, y1);
    const dx = Math.hypot(arr[i * 3] - P[i * 3] - E[i * 3], arr[i * 3 + 2] - P[i * 3 + 2] - E[i * 3 + 2]); rimMove = Math.max(rimMove, dx);
    if (y0 > 0.08) { const r = y1 / y0, dm = dome[i]; const bin = dm > 0.85 ? hi : dm > 0.35 ? mid : lo; bin[0] += r; bin[1]++; }
  }
  return { ferment: +d.ferment.toFixed(2), potential: +d.fermentPotential.toFixed(2), horizMove: +rimMove.toFixed(5), yScale_center: +(hi[0] / Math.max(1, hi[1])).toFixed(2), yScale_mid: +(mid[0] / Math.max(1, mid[1])).toFixed(2), yScale_nearEdge: +(lo[0] / Math.max(1, lo[1])).toFixed(2), maxY: +maxY.toFixed(2), volRatio: +(b.volumeOf(arr) / b.stats.V).toFixed(2) };
});
(async () => {
  browser = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const base = ['flour', 'flour', 'flour', 'milk', 'milk'];
  console.log('=== ferment ===');
  for (const [name, ids, shape, knead] of [['yeast9+kneaded(heart)', [...base, 'yeast', 'yeast', 'yeast', 'sugar'], 'heart', 1], ['no yeast', base, null, 1], ['yeast3', [...base, 'yeast'], null, 1], ['yeast9+not kneaded', [...base, 'yeast', 'yeast', 'yeast'], null, 0]]) {
    const p = await toFerment(ids, shape, knead);
    await p.evaluate(() => { __game.state.dough.ferment = 0; }); await p.waitForTimeout(500);
    const side = name.startsWith('yeast9+kneaded');
    if (side) { await p.evaluate(() => __game.engine.setView({ look: [0, 0.3, 0.2], pitch: 14, fitW: 5.2 }, true)); await p.waitForTimeout(300); await shot(p, 'b_ferm0', CLIP); }
    await p.evaluate(() => { __game.state.dough.ferment = 0.5; }); await p.waitForTimeout(500);
    if (side) await shot(p, 'b_ferm50', CLIP);
    await p.evaluate(() => { __game.state.dough.ferment = 1; }); await p.waitForTimeout(600);
    console.log(name, JSON.stringify(await fermInfo(p)));
    if (side) { await shot(p, 'b_ferm100', CLIP); await p.evaluate(() => __game.engine.setView({ look: [0, 0.3, 0.2], pitch: 50, fitW: 6.2 }, true)); await p.waitForTimeout(300); await shot(p, 'b_ferm100_top', CLIP); }
    console.log('  hint:', await p.evaluate(() => document.getElementById('hint').textContent), '| meters:', await p.evaluate(() => document.getElementById('meters').innerText.replace(/\n/g, ' ')));
    await p.context().close();
  }

  console.log('=== bake colors per ingredient ===');
  const cases = [['plain', [...base, 'yeast', 'yeast']], ['matcha', [...base, 'yeast', 'yeast', 'matcha', 'matcha', 'matcha']], ['cocoa', [...base, 'yeast', 'yeast', 'cocoa', 'cocoa', 'cocoa', 'cocoa']]];
  for (const [name, ids] of cases) {
    const p = await toFerment(ids, null, 1);
    await p.evaluate(() => { __game.state.dough.ferment = 1; }); await p.waitForTimeout(400);
    await p.click('#btn-next'); await p.waitForTimeout(900);
    console.log(name, 'entered bake | hint before start:', await p.evaluate(() => document.getElementById('hint').textContent), '| take-out disabled:', await p.evaluate(() => document.getElementById('btn-next').disabled));
    if (name === 'plain') await shot(p, 'b_oven_ready', CLIP);
    await p.click('.btn.tool'); await p.waitForTimeout(300);
    const rows = [];
    for (const b of [0.0001, 0.3, 0.7, 1.05, 1.4]) {
      await p.evaluate(b => { __game.state.dough.baked = null; __game.state.dough.bake = b; }, b); await p.waitForTimeout(450);
      const info = await p.evaluate(() => { const m = __game.world.dough, c = m.col, top = m.topo.top; let r = 0, g = 0, bl = 0, k = 0; for (let i = 0; i < m.topo.n; i++) if (top[i]) { r += c[i * 3]; g += c[i * 3 + 1]; bl += c[i * 3 + 2]; k++; } return { rgb: [r / k, g / k, bl / k].map(v => +v.toFixed(2)), meter: document.getElementById('meters').innerText.replace(/\n/g, ' '), bake: +__game.state.dough.bake.toFixed(2) }; });
      rows.push(info); await shot(p, `b_${name}_${String(Math.round(b * 100)).padStart(3, '0')}`, CLIP);
    }
    console.log(name + '\n   ' + rows.map(c => `${c.bake} -> rgb(${c.rgb.join(',')}) [${c.meter}]`).join('\n   '));
    await p.context().close();
  }

  console.log('=== take out -> decorate ===');
  const p = await toFerment([...base, 'yeast', 'yeast', 'sugar'], 'heart', 1);
  await p.evaluate(() => { __game.state.dough.ferment = 1; }); await p.waitForTimeout(300); await p.click('#btn-next'); await p.waitForTimeout(800);
  await p.click('.btn.tool'); await p.waitForFunction(() => __game.state.dough.bake >= 0.55, null, { timeout: 30000 });
  console.log('while baking:', await p.evaluate(() => document.getElementById('meters').innerText.replace(/\n/g, ' ')), '| take-out enabled', await p.evaluate(() => !document.getElementById('btn-next').disabled));
  await shot(p, 'b_baking_live', CLIP);
  await p.click('#btn-next'); await p.waitForTimeout(900);
  const saved = await p.evaluate(() => { const d = __game.state.dough; return { stage: __game.state.stageIndex, baked: d.baked, bake: +d.bake.toFixed(3), verts: d.body.topo.n }; });
  console.log('decorate entered', JSON.stringify(saved));
  await p.waitForTimeout(1500);
  console.log('bake value frozen during decorate:', await p.evaluate(() => +__game.state.dough.bake.toFixed(3)) === saved.bake);
  const ctr = await p.evaluate(() => { const c = __game.engine.camera, v = c.position.clone().set(0, 0.3, 0).project(c), r = __game.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; });
  await p.click('.ing[data-top="strawberry"]'); await p.mouse.click(ctr.x, ctr.y - 6); await p.mouse.click(ctr.x + 30, ctr.y + 10);
  console.log('toppings', await p.evaluate(() => __game.state.dough.toppings.length)); await shot(p, 'b_decorate', CLIP);
  await p.click('#btn-prev'); await p.waitForTimeout(800);
  console.log('back to bake: no start button =', await p.evaluate(() => !document.querySelector('.btn.tool')), '| bake kept =', await p.evaluate(() => +__game.state.dough.bake.toFixed(3)) === saved.bake);
  await p.click('#btn-prev'); await p.waitForTimeout(800);
  console.log('back to ferment: bake reset =', await p.evaluate(() => __game.state.dough.bake === 0 && __game.state.dough.baked === null), '| ferment kept =', await p.evaluate(() => __game.state.dough.ferment));
  await browser.close();
})();
