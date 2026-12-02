'use strict';
// 섞기 인터랙션 QA: 주걱 접촉·보울 밖 무효·시간 기반 진행·단계별 외관 캡처.  node tools/qa_stir.cjs [flavor] [mouse|touch]
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.env.QA_URL || 'http://localhost:5173/', FLAVOR = process.argv[2] || 'plain', TOUCH = process.argv[3] === 'touch';
const shot = (p, n) => p.screenshot({ path: path.join(ROOT, 'screenshot', n + '.png') });
let fails = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: TOUCH, isMobile: TOUCH })).newPage();
  const errs = []; p.on('pageerror', e => { errs.push(e.message); console.log('PAGEERR', e.message); });
  await p.goto(URL); await p.waitForTimeout(800); await p.click('#btn-start'); await p.waitForTimeout(1000);
  await p.evaluate(f => __game.stage.debugFill(__game.ctx, f), FLAVOR); await p.waitForTimeout(800);
  const cdp = TOUCH ? await p.context().newCDPSession(p) : null;
  const down = async pt => TOUCH ? cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x, y: pt.y, id: 1 }] }) : (await p.mouse.move(pt.x, pt.y), await p.mouse.down());
  const move = async pt => TOUCH ? cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pt.x, y: pt.y, id: 1 }] }) : p.mouse.move(pt.x, pt.y);
  const up = async () => TOUCH ? cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) : p.mouse.up();
  const wp = (x, z) => p.evaluate(([x, z]) => { const g = __game, c = g.engine.camera, v = c.position.clone().set(x, 0.55, z).project(c), r = g.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }, [x, z]);
  const mixv = () => p.evaluate(() => ({ mix: +__game.state.dough.mix.toFixed(3), mixed: __game.state.dough.mixed, batter: __game.world.mixVisual.batter.active, tipY: +(__game.world.spatula.position.y).toFixed(3) }));
  await shot(p, 'stir_0_before');
  console.log('=== 보울 밖에서 움직이면 진행도 증가 없음 ===');
  const o1 = await wp(3.0, 2.4), o2 = await wp(-3.0, 2.4); await down(o1); for (let i = 1; i <= 30; i++) await move({ x: o1.x + (o2.x - o1.x) * i / 30, y: o1.y + (o2.y - o1.y) * i / 30 }); await up(); let s = await mixv(); ok(s.mix === 0 && !s.batter, `보울 밖 이동: mix ${s.mix}`);
  console.log('=== 원 그리며 저어 실제 소요 시간 측정 (1바퀴 ≈ 1초) ===');
  const R = 0.7; let t0 = Date.now(), caps = { 0.15: 'stir_1_early', 0.35: 'stir_2_streak', 0.55: 'stir_3_gooey', 0.68: 'stir_4_smooth' }, got = {};
  const c0 = await wp(R, 0); await down(c0); let k = 0, fin = false;
  while (!fin && k < 900) {
    const a = k / 40 * Math.PI * 2, q = await wp(Math.cos(a) * R, Math.sin(a) * R * 0.8); await move(q); await p.waitForTimeout(25); k++;
    if (k % 6 === 0) { s = await mixv(); for (const th in caps) if (s.mix >= +th && !got[th]) { got[th] = 1; await shot(p, caps[th]); console.log('   캡처', caps[th], 'mix', s.mix, 'tipY', s.tipY); } fin = s.mixed; }
  }
  await up(); const sec = (Date.now() - t0) / 1000; s = await mixv(); console.log('  경과', sec.toFixed(1), 's, 바퀴', (k / 40).toFixed(1), JSON.stringify(s));
  ok(s.mixed, '유효한 원 그리기로 반죽 완성'); ok(k / 40 >= 4 && k / 40 <= 14, `완성까지 ${(k / 40).toFixed(1)}바퀴 (5~8초 상당: 약 5~10바퀴)`);
  await p.waitForTimeout(1200); await shot(p, 'stir_5_done');
  const after = await p.evaluate(() => ({ flavor: __game.state.dough.flavor, vis: __game.world.dough.mesh.visible, batter: __game.world.mixVisual.batter.mesh.visible })); ok(after.vis && !after.batter, '완성 후 반죽 메시로 인계(재료 필드 숨김)'); ok(after.flavor === FLAVOR || FLAVOR === 'plain', `맛 유지 (${after.flavor})`);
  console.log(errs.length ? '페이지 오류: ' + errs.length : '페이지 오류 없음', '| 실패:', fails); await b.close(); process.exit(fails ? 1 : 0);
})();
