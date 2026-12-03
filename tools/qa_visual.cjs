'use strict';
// 시각 점검: 실제 포인터 조작으로 단계별 화면을 캡처 (screenshot/v_*.png).  node tools/qa_visual.cjs [flavor]
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.env.QA_URL || 'http://localhost:5173/', FLAVOR = process.argv[2] || 'berry';
const shot = (p, n) => p.screenshot({ path: path.join(ROOT, 'screenshot', n + '.png') });
const scr = (p, x, y, z) => p.evaluate(([x, y, z]) => { const c = __game.engine.camera, v = c.position.clone().set(x, y, z).project(c), r = __game.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }, [x, y, z]);
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })).newPage();
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto(URL); await p.waitForTimeout(800); await p.click('#btn-start'); await p.waitForTimeout(500);
  await p.evaluate(f => __game.stage.debugFill(__game.ctx, f), FLAVOR); await p.waitForTimeout(1800); await shot(p, 'v1_mix_start');
  const cv = await (await p.$('#gl')).boundingBox(), cx = cv.x + cv.width / 2, cy = cv.y + cv.height / 2;
  const circle = async (r, turns) => { await p.mouse.move(cx + r, cy); await p.mouse.down(); for (let i = 0; i <= 60 * turns; i++) { const a = i / 60 * 2 * Math.PI; await p.mouse.move(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.8); } await p.mouse.up(); };
  await circle(60, 0.6); await p.waitForTimeout(100); await shot(p, 'v1_mix_mid');
  for (let k = 0; k < 8 && !(await p.evaluate(() => __game.state.dough.mixed)); k++) await circle(60, 1);
  await p.waitForTimeout(250); await shot(p, 'v1_mix_gather'); await p.waitForTimeout(1200); await shot(p, 'v1_mix_done');
  await p.click('#btn-next'); await p.waitForTimeout(900);
  const C = await scr(p, 0, 0.2, 0), px = await p.evaluate(() => { const c = __game.engine.camera, a = c.position.clone().set(0, 0.2, 0).project(c), q = c.position.clone().set(1, 0.2, 0).project(c), r = __game.engine.canvas.getBoundingClientRect(); return Math.abs((q.x - a.x) / 2 * r.width); });
  await p.mouse.move(C.x + px * 0.3, C.y); await p.mouse.down(); await p.waitForTimeout(900); await shot(p, 'v2_hand_press'); await p.mouse.up();
  for (let k = 0; k < 5; k++) { await p.mouse.move(C.x - px * 0.5, C.y + (k - 2) * 12); await p.mouse.down(); await p.mouse.move(C.x + px * 0.5, C.y + (k - 2) * 12 + 6, { steps: 12 }); await p.mouse.up(); }
  await p.waitForTimeout(300); await shot(p, 'v2_hand_kneaded');
  await p.click('[data-tool="roll"]'); await p.waitForTimeout(500);
  for (let pass = 0; pass < 6; pass++) { const a = await scr(p, -1.0 + pass * 0.4, 0.1, -1.8), c2 = await scr(p, -1.0 + pass * 0.4, 0.1, 1.8); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(c2.x, c2.y, { steps: 22 }); if (pass === 3) { await shot(p, 'v2_roll_mid'); } await p.mouse.up(); }
  await p.waitForTimeout(500); await shot(p, 'v2_rolled');
  await p.click('#btn-next'); await p.waitForTimeout(900);
  await p.click('[data-shape="heart"]'); await p.waitForTimeout(1300); await shot(p, 'v3_cutter_hover');
  await p.mouse.click(cx, cy);
  await p.waitForFunction(() => __game.world.cutterFx.cutter && __game.world.cutterFx.cutter.phase === 'press', null, { timeout: 5000 }).catch(() => {}); await shot(p, 'v3_cutter_press');
  await p.waitForFunction(() => !!__game.world.cutterFx.scrap, null, { timeout: 8000 }).catch(() => {}); await shot(p, 'v3_scrap');
  await p.waitForTimeout(500); await shot(p, 'v3_scrap2'); await p.waitForTimeout(1800); await shot(p, 'v3_shape_done');
  await p.click('#btn-next'); await p.waitForTimeout(1500); await shot(p, 'v4_bake_start');
  await p.waitForFunction(() => __game.state.dough.bake >= 0.3, null, { timeout: 25000 }); await shot(p, 'v4_bake_mid');
  await p.waitForFunction(() => __game.state.dough.bake >= 0.62, null, { timeout: 25000 }); await shot(p, 'v4_bake_done');
  await p.click('#btn-next'); await p.waitForTimeout(1300); await shot(p, 'v5_decorate_blank');
  const D = await scr(p, 0, 0.3, 0);
  const wave = Array.from({ length: 40 }, (_, i) => [D.x - 60 + i * 3, D.y - 10 + Math.sin(i / 3) * 14]);
  await p.mouse.move(wave[0][0], wave[0][1]); await p.mouse.down(); for (let i = 1; i < 28; i++) await p.mouse.move(wave[i][0], wave[i][1], { steps: 2 }); await p.waitForTimeout(120); await shot(p, 'v5_pen_bag'); for (let i = 28; i < 40; i++) await p.mouse.move(wave[i][0], wave[i][1], { steps: 2 }); await p.mouse.up();
  await p.click('[data-tool="white"]'); await p.mouse.move(D.x - 50, D.y + 28); await p.mouse.down(); await p.mouse.move(D.x + 50, D.y + 30, { steps: 8 }); await p.mouse.up();
  await p.click('[data-tool="strawberry"]'); await p.mouse.click(D.x - 30, D.y - 36); await p.click('[data-tool="chip"]'); await p.mouse.click(D.x + 25, D.y - 30); await p.mouse.click(D.x + 55, D.y + 5);
  await p.click('[data-tool="blueberry"]'); await p.mouse.click(D.x - 55, D.y + 5); await p.click('[data-tool="sprinkle"]'); await p.mouse.move(D.x - 40, D.y + 50); await p.mouse.down(); await p.mouse.move(D.x + 40, D.y + 50, { steps: 10 }); await p.mouse.up();
  await p.waitForTimeout(400); await shot(p, 'v5_decorated');
  await p.click('#btn-next'); await p.waitForTimeout(2200); await shot(p, 'v6_result');
  await b.close();
})();
