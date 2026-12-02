'use strict';
// 맛별(플레인/딸기/말차/초코) 굽기 전·중·후, 꾸미기, 결과 화면 캡처 (+ 플레인 3/4 동일 각도 전후 비교).  node tools/qa_flavors.cjs [plain,berry,matcha,choco]
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.env.QA_URL || 'http://localhost:5173/', FL = (process.argv[2] || 'plain,berry,matcha,choco').split(',');
const shot = (p, n) => p.screenshot({ path: path.join(ROOT, 'screenshot', n + '.png') });
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const f of FL) {
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })).newPage(); p.on('pageerror', e => console.log('PAGEERR', e.message));
    await p.goto(URL); await p.waitForTimeout(800); await p.click('#btn-start'); await p.waitForTimeout(500);
    await p.evaluate(fl => __game.stage.debugFill(__game.ctx, fl), f); await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await p.waitForTimeout(600);
    await p.click('#btn-next'); await p.waitForTimeout(700);
    await p.waitForTimeout(400); await p.evaluate(() => { const f = __game.world.mixVisual.field; for (let r = 0; r < 4; r++) for (let x = -1.0; x <= 1.0; x += 0.3) for (let z = -1.3; z <= 1.3; z += 0.12) f.roll(x, z, 0.12); f.computeStats(__game.state.dough.params.color); __game.state.dough.rollCm = f.thicknessCm(); __game.state.dough.knead = 1; });
    await p.click('#btn-next'); await p.waitForTimeout(900); await p.click('[data-shape="round"]'); await p.waitForTimeout(1200);
    const cv = await (await p.$('#gl')).boundingBox(); await p.mouse.click(cv.x + cv.width / 2, cv.y + cv.height / 2); await p.waitForTimeout(3200);
    await p.click('#btn-next'); await p.waitForTimeout(300);
    const view = () => p.evaluate(() => __game.engine.setView({ look: [0, 0.3, 0.05], pitch: 34, az: 0.5, fitW: 3.4 }));
    await view(); await p.waitForTimeout(1200); await shot(p, `fl_${f}_1_raw`);
    await p.waitForFunction(() => __game.state.dough.bake >= 0.2, null, { timeout: 40000 }); await view(); await shot(p, `fl_${f}_2_baking`);
    await p.waitForFunction(() => __game.state.dough.bake >= 0.62, null, { timeout: 40000 }); await p.waitForTimeout(500); await view(); await p.waitForTimeout(600); await shot(p, `fl_${f}_3_baked`);
    await p.click('#btn-next'); await p.waitForTimeout(1400); await shot(p, `fl_${f}_4_decorate`);
    const D = await p.evaluate(() => { const c = __game.engine.camera, v = c.position.clone().set(0, 0.5, 0).project(c), r = __game.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; });
    await p.mouse.move(D.x - 50, D.y); await p.mouse.down(); for (let i = 1; i < 18; i++) await p.mouse.move(D.x - 50 + i * 6, D.y + Math.sin(i / 2) * 12, { steps: 2 }); await p.mouse.up();
    await p.click('[data-tool="strawberry"]'); await p.mouse.click(D.x + 25, D.y - 28); await p.waitForTimeout(600);
    await p.click('#btn-next'); await p.waitForTimeout(1600); await shot(p, `fl_${f}_5_result`);
    console.log(f, 'ok'); await p.close();
  }
  await b.close();
})();
