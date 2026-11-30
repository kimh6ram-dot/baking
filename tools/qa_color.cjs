'use strict';
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const out = [];
  for (const [name, ids] of [['cocoa', ['flour','flour','flour','milk','milk','cocoa','cocoa']], ['matcha', ['flour','flour','flour','milk','milk','matcha','matcha']], ['wet', ['flour','milk','milk','water','water','egg']], ['stiff', ['flour','flour','flour','flour','flour','flour','water']]]) {
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })).newPage();
    await p.goto('http://localhost:4173/'); await p.waitForTimeout(400); await p.click('#btn-start');
    for (const id of ids) await p.click(`.ing[data-id="${id}"]`);
    await p.evaluate(() => { __game.state.dough.mix = 1; __game.state.dough.mixed = true; }); await p.waitForTimeout(900);
    await p.screenshot({ path: path.join(ROOT, 'screenshot', 'c_' + name + '.png'), clip: { x: 0, y: 90, width: 390, height: 380 } }); out.push(name);
  }
  await b.close(); console.log(out);
})();
