'use strict';
// 배포된 사이트 스모크 테스트: node tools/qa_live.cjs [URL]
const path = require('path'), fs = require('fs'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.argv[2] || 'https://kimh6ram-dot.github.io/baking/';
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5 })).newPage();
  const errs = [], failed = []; p.on('pageerror', e => errs.push(e.message)); p.on('requestfailed', r => failed.push(r.url())); p.on('response', r => { if (r.status() >= 400) failed.push(r.status() + ' ' + r.url()); });
  await p.goto(URL, { waitUntil: 'load' }); await p.waitForTimeout(1500);
  console.log('URL', p.url(), '| game ready:', await p.evaluate(() => !!window.__game), '| title:', await p.title());
  await p.screenshot({ path: path.join(ROOT, 'screenshot', 'live_intro.png') });
  await p.click('#btn-start'); for (const id of ['flour', 'flour', 'milk', 'yeast']) await p.click(`.ing[data-id="${id}"]`); await p.waitForTimeout(500);
  console.log('stage', await p.evaluate(() => __game.state.stageIndex), 'total', await p.evaluate(() => __game.state.dough.params.total));
  // 결과 화면까지 빠르게 이동 후 이미지 생성
  await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; });
  await p.click('#btn-next'); await p.waitForTimeout(500); await p.evaluate(() => { __game.state.dough.knead = 1; __game.goTo(3); }); await p.waitForTimeout(500);
  await p.evaluate(() => { const b = __game.state.dough.body; for (let pass = 0; pass < 22; pass++) for (let s = 0; s < 30; s++) b.rollAt(-1.8 + s * 0.12, -1.4 + pass * 0.13, 1, 0, 0.1, {}); b.measure(); });
  await p.click('#btn-next'); await p.waitForTimeout(500); await p.click('.ing[data-shape="heart"]'); await p.waitForTimeout(600);
  await p.click('#btn-next'); await p.waitForTimeout(500); await p.evaluate(() => { __game.state.dough.ferment = 1; }); await p.click('#btn-next'); await p.waitForTimeout(700);
  await p.click('.btn.tool'); await p.evaluate(() => { __game.state.dough.bake = 0.7; }); await p.waitForTimeout(300); await p.click('#btn-next'); await p.waitForTimeout(900);
  await p.click('.ing[data-tool="choco"]'); const c = await p.evaluate(() => { const cm = __game.engine.camera, v = cm.position.clone().set(0, 0.2, 0).project(cm), r = __game.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; });
  await p.mouse.move(c.x - 40, c.y); await p.mouse.down(); await p.mouse.move(c.x + 40, c.y + 8, { steps: 8 }); await p.mouse.up();
  await p.click('#btn-next'); await p.waitForTimeout(1200); await p.click('#btn-save'); await p.waitForSelector('#img-modal:not(.hidden)', { timeout: 20000 });
  console.log('result:', await p.evaluate(() => document.getElementById('res-title').textContent + ' ' + document.getElementById('res-score').textContent + '점'), '| 저장 이미지:', await p.evaluate(async () => { const e = document.getElementById('img-prev'); await e.decode(); return e.naturalWidth + 'x' + e.naturalHeight; }));
  await p.screenshot({ path: path.join(ROOT, 'screenshot', 'live_result.png') });
  console.log('page errors:', errs, '| failed requests:', failed.filter(u => !/pretendard|jsdelivr/.test(u)));
  await b.close();
})();
