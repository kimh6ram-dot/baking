'use strict';
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const shot = (p, n) => p.screenshot({ path: path.join(ROOT, 'screenshot', n + '.png') });
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: false });
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('PAGEERR', e.message)); p.on('console', m => { if (['error', 'warning'].includes(m.type())) console.log('CONSOLE', m.text()); });
  await p.goto('http://localhost:4173/'); await p.waitForTimeout(800);
  await shot(p, 'm0_intro');
  await p.click('#btn-start'); await p.waitForTimeout(900); await shot(p, 'm1_empty');
  const st = () => p.evaluate(() => { const d = __game.state.dough; return { mix: +d.mix.toFixed(3), mixed: d.mixed, total: d.params.total, soft: +d.params.softness.toFixed(2), firm: +d.params.firmness.toFixed(2), col: d.params.color.map(x => +x.toFixed(2)), solids: d.solids.length }; });
  const tap = id => p.click(`.ing[data-id="${id}"]`);
  await tap('flour'); await tap('flour'); await tap('flour'); await p.waitForTimeout(200); await shot(p, 'm2_flour_fall');
  await p.waitForTimeout(700);
  await tap('milk'); await tap('milk'); await tap('egg'); await tap('butter'); await tap('cocoa'); await tap('choco'); await tap('raisin'); await tap('cheese'); await tap('sugar'); await tap('yeast');
  // 길게 누르기
  const bb = await (await p.$('.ing[data-id="water"]')).boundingBox();
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down(); await p.waitForTimeout(900); await p.mouse.up();
  await p.waitForTimeout(900); await shot(p, 'm3_all_unmixed'); console.log('added', await st());
  // 주걱 없이 드래그: 진행 없어야 함
  const view = await (await p.$('#gl')).boundingBox(); const cx = view.x + view.width / 2, cy = view.y + view.height / 2;
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 40, cy + 20, { steps: 8 }); await p.mouse.up();
  console.log('drag w/o spatula', (await st()).mix);
  await p.click('.btn.tool'); await p.waitForTimeout(500);
  // 클릭 연타: 진행 없어야 함
  for (let i = 0; i < 20; i++) await p.mouse.click(cx + 30, cy + 10);
  console.log('after 20 clicks', (await st()).mix);
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.waitForTimeout(500); await p.mouse.up(); console.log('after hold-still', (await st()).mix);
  // 원 그리기
  const circle = async (turns, r) => { await p.mouse.move(cx + r, cy); await p.mouse.down(); const n = 60 * turns; for (let i = 0; i <= n; i++) { const a = i / 60 * 2 * Math.PI; await p.mouse.move(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.8); } await p.mouse.up(); };
  await circle(1, 70); console.log('1 turn', (await st()).mix); await shot(p, 'm4_mixing1');
  await circle(1, 70); console.log('2 turns', (await st()).mix); await shot(p, 'm5_mixing2');
  for (let k = 0; k < 6 && !(await st()).mixed; k++) await circle(1, 70);
  await p.waitForTimeout(500); console.log('done', await st()); await shot(p, 'm6_mixed');
  console.log('next enabled', await p.evaluate(() => !document.getElementById('btn-next').disabled));
  await b.close();
})();
