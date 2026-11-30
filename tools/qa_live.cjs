'use strict';
// 배포된 사이트 스모크 테스트: node tools/qa_live.cjs [URL]
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.argv[2] || 'https://kimh6ram-dot.github.io/baking/';
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5 })).newPage();
  const errs = [], failed = []; p.on('pageerror', e => errs.push(e.message)); p.on('requestfailed', r => failed.push(r.url())); p.on('response', r => { if (r.status() >= 400) failed.push(r.status() + ' ' + r.url()); });
  await p.goto(URL, { waitUntil: 'load' }); await p.waitForTimeout(1500);
  console.log('URL', p.url(), '| game ready:', await p.evaluate(() => !!window.__game), '| title:', await p.title());
  await p.screenshot({ path: path.join(ROOT, 'screenshot', 'live_intro.png') });
  const next = async () => { await p.click('#btn-next'); await p.waitForTimeout(800); };
  await p.click('#btn-start'); await p.waitForTimeout(1200);
  // 실제 투입 순서 확인(밀가루→계란→우유→버터→맛): 버튼을 차례로 눌러 연출이 끝날 때까지 기다린다
  for (const k of ['flour', 'egg', 'milk', 'butter']) { await p.click('[data-step="' + k + '"]'); await p.waitForFunction(() => !__game.world.fx.busy && !/쏟는/.test(document.getElementById('hint').textContent), null, { timeout: 20000 }); await p.waitForTimeout(300); }
  await p.click('[data-flavor="matcha"]'); await p.waitForFunction(() => !__game.world.fx.busy && __game.state.dough.flavorChosen, null, { timeout: 20000 }); await p.waitForTimeout(500);
  await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await next();                 // 1 재료 섞기
  await p.evaluate(() => { __game.state.dough.knead = 1; }); await next();                                              // 2 반죽하기
  await p.click('[data-shape="heart"]'); await p.waitForTimeout(900); { const c = await (await p.$('#gl')).boundingBox(); await p.mouse.click(c.x + c.width / 2, c.y + c.height / 2); } await p.waitForTimeout(2200); await next();   // 커터 터치 → 찍힘                                     // 3 모양 만들기
  await p.waitForFunction(() => __game.state.dough.bake >= 0.4, null, { timeout: 30000 }); await next();               // 4 굽기 (자동 시작)
  await p.click('[data-tool="choco"]'); const c = await p.evaluate(() => { const cm = __game.engine.camera, v = cm.position.clone().set(0, 0.2, 0).project(cm), r = __game.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; });
  await p.mouse.move(c.x - 30, c.y); await p.mouse.down(); await p.mouse.move(c.x + 30, c.y + 8, { steps: 8 }); await p.mouse.up(); await next();   // 5 꾸미기
  await p.waitForTimeout(800); await p.fill('#res-name', '말차 하트 빵'); await p.click('#btn-save'); await p.waitForSelector('#img-modal:not(.hidden)', { timeout: 20000 });
  console.log('step:', await p.evaluate(() => document.getElementById('step').textContent), '| 저장 이미지:', await p.evaluate(async () => { const e = document.getElementById('img-prev'); await e.decode(); return e.naturalWidth + 'x' + e.naturalHeight; }));
  await p.screenshot({ path: path.join(ROOT, 'screenshot', 'live_result.png') });
  console.log('page errors:', errs, '| failed requests:', failed.filter(u => !/pretendard|jsdelivr/.test(u)));
  await b.close();
})();
