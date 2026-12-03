'use strict';
// 1단계 "직접 들고 넣기" 검증: 장착 → 포인터 따라다님 → 볼 위/밖 조작 → 완료 → 맛 → 주걱 활성화 → 섞기 → 다음 단계.  node tools/qa_hold.cjs [mouse|touch] [flavor]
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.env.QA_URL || 'http://localhost:5173/', MODE = process.argv[2] || 'mouse', FLAVOR = process.argv[3] || 'matcha', TOUCH = MODE === 'touch';
const shot = (p, n) => p.screenshot({ path: path.join(ROOT, 'screenshot', n + '.png') });
let fails = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: TOUCH, isMobile: TOUCH })).newPage();
  const errs = []; p.on('pageerror', e => { errs.push(e.message); console.log('PAGEERR', e.message, (e.stack || '').split(String.fromCharCode(10)).slice(0, 3).join(' | ')); });
  await p.goto(URL); await p.waitForTimeout(800); await p.click('#btn-start'); await p.waitForTimeout(1200);
  const cdp = TOUCH ? await p.context().newCDPSession(p) : null;
  // 월드 좌표(재료가 떠 있는 평면) → 화면 좌표 (터치는 재료가 손가락 70px 위에 오므로 보정)
  const scr = (x, z) => p.evaluate(([x, z, lift]) => { const g = __game, c = g.engine.camera, y = g.world.fx.planeY, v = c.position.clone().set(x, y, z).project(c), r = g.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height + lift }; }, [x, z, TOUCH ? 70 : 0]);
  const S = () => p.evaluate(() => { const d = __game.state.dough, fx = __game.world.fx; return { title: document.getElementById('title').textContent, hint: document.getElementById('hint').textContent, btns: [...document.querySelectorAll('#panel button')].map(x => x.dataset.step + ':' + (x.className.match(/sel|done|rec/g) || []).join('+') + (x.disabled ? '(off)' : '')), held: fx.heldKind, ing: Object.keys(d.ingredients).filter(k => !['sugar', 'yeast'].includes(k)), spatula: __game.world.spatula.visible, next: !document.getElementById('btn-next').disabled, parts: fx.parts.n, tool: document.getElementById('tool-slot').textContent }; });
  const down = async pt => TOUCH ? cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x, y: pt.y, id: 1 }] }) : (await p.mouse.move(pt.x, pt.y), await p.mouse.down());
  const move = async pt => TOUCH ? cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pt.x, y: pt.y, id: 1 }] }) : p.mouse.move(pt.x, pt.y, { steps: 3 });
  const up = async () => TOUCH ? cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) : p.mouse.up();
  const click = async step => p.click(`[data-step="${step}"]`);

  console.log('=== 시작: 빈 볼, 재료 버튼은 즉시 투입하지 않는다 ===');
  let s = await S(); console.log(JSON.stringify(s)); ok(s.ing.length === 0 && s.held === null && !s.spatula, '빈 볼, 아무것도 장착 안 됨, 주걱 비활성'); ok(s.btns[0].includes('rec'), '밀가루 추천 강조'); ok(!s.next, '다음 비활성');
  await shot(p, `h_${MODE}_0`);

  console.log('=== 밀가루: 버튼=장착(자동 투입 없음) ===');
  await click('flour'); await p.waitForTimeout(500); s = await S(); ok(s.held === 'flour' && s.ing.length === 0, '장착만 됨, 재료 0'); console.log(' ', s.title, '|', s.hint, '|', s.tool);
  // 볼 밖에서 눌러도 안 떨어진다
  let out = await scr(2.9, 0.4); await down(out); await p.waitForTimeout(700); s = await S(); ok(s.parts === 0 && s.ing.length === 0, '볼 밖에서 누르면 가루 안 떨어짐'); await up();
  // 해제/재장착
  await click('flour'); await p.waitForTimeout(200); s = await S(); ok(s.held === null, '같은 버튼 다시 → 해제'); await click('flour'); await p.waitForTimeout(300);
  // 볼 위에서 누르고 있기 + 살짝 움직여 뿌리기
  const c0 = await scr(0, 0); await down(c0); await p.waitForTimeout(1300);
  s = await S(); const prog1 = await p.evaluate(() => { const v = __game.world.mixVisual.field.Fd.reduce((a, b) => a + b, 0) / 1.79; __game.world.fx.held.o.rate = 4; return v; }); await shot(p, `h_${MODE}_flour_a`); ok(s.parts > 5, `볼 위에서 누르면 가루 입자 연속 낙하 (입자 ${s.parts})`);
    for (let i = 0; i < 3; i++) { await move(await scr(Math.cos(i * 2) * 0.9, Math.sin(i * 2) * 0.7)); await p.waitForTimeout(60); }
  await shot(p, `h_${MODE}_flour_b`); ok(prog1 > 0 && prog1 < 150, `쏟는 중 쌓이는 양 증가 (${prog1 && prog1.toFixed(0)}/150)`);
  await up(); await p.waitForTimeout(200); s = await S(); ok(s.held === 'flour' && s.ing.includes('flour'), '손 떼면 중단(미완료 유지)');
  await p.evaluate(() => { __game.world.fx.held.o.rate = 55; }); await down(await scr(0, 0)); await p.waitForFunction(() => __game.state.dough.ingredients.flour && !__game.world.fx.held, null, { timeout: 12000 }); await up(); await p.waitForTimeout(700);
  await p.waitForTimeout(800); const cap = await p.evaluate(() => __game.world.mixVisual.field.Fd.reduce((a, b) => a + b, 0) / 1.79); ok(Math.abs(cap - 150) < 12, `필요량에서 자동 종료, 초과 불가 (${cap})`);
  s = await S(); console.log(' ', JSON.stringify(s.btns), s.title); ok(s.btns[0].includes('done') && s.held === null, '밀가루 완료 표시(✓/비활성), 장착 해제'); ok(s.btns[1].includes('rec'), '다음 추천: 계란');
  await shot(p, `h_${MODE}_flour_done`);

  console.log('=== 계란: 볼 밖에서는 안 깨지고, 볼 위에서만 깨진다 ===');
  await click('egg'); await p.waitForTimeout(400);
  out = await scr(2.9, 0.2); await down(out); await up(); await p.waitForTimeout(600); s = await S(); ok(s.held === 'egg' && !s.ing.includes('egg'), '볼 밖 클릭: 깨지지 않음'); await shot(p, `h_${MODE}_egg_held`);
  const e0 = await scr(0.2, 0.1); await down(e0); await p.waitForTimeout(150); await up();
  await p.waitForTimeout(550); await shot(p, `h_${MODE}_egg_crack`); await p.waitForTimeout(500); await shot(p, `h_${MODE}_egg_split`);
  s = await S(); ok(s.ing.includes('egg'), '볼 위 클릭: 계란 투입'); await p.waitForFunction(() => !__game.world.fx.busy, null, { timeout: 8000 }); await p.waitForTimeout(400);
  s = await S(); ok(s.btns[1].includes('done'), '계란 완료'); await click('egg').catch(() => {});

  console.log('=== 우유 ===');
  await click('milk'); await p.waitForTimeout(400); const m0 = await scr(0, 0.2); await down(m0); await p.waitForTimeout(900); await shot(p, `h_${MODE}_milk`); s = await S(); ok(await p.evaluate(() => __game.world.fx.stream.mesh.visible), '우유 줄기 표시');
  await p.waitForFunction(() => __game.state.dough.ingredients.milk && !__game.world.fx.held, null, { timeout: 12000 }); await up(); await p.waitForTimeout(600); s = await S(); ok(s.btns[2].includes('done'), '우유 완료');

  console.log('=== 버터 ===');
  await click('butter'); await p.waitForTimeout(400); s = await S(); ok(s.held === 'butter', '버터 장착'); await shot(p, `h_${MODE}_butter_held`);
  const bo = await scr(2.9, 0.2); await down(bo); await up(); await p.waitForTimeout(500); s = await S(); ok(!s.ing.includes('butter') && s.held === 'butter', '볼 밖 클릭: 투입 안 됨');
  await down(await scr(-0.4, 0.3)); await up(); await p.waitForTimeout(250); await shot(p, `h_${MODE}_butter_fall`);
  await p.waitForFunction(() => __game.state.dough.ingredients.butter && !__game.world.fx.busy, null, { timeout: 8000 }); await p.waitForTimeout(500);
  const bt = await p.evaluate(() => { const d = __game.state.dough, m = __game.world.dough.solidMeshes[0], mv = __game.world.mixVisual, sd = d.solids[0], pile = mv.pileHeightAt(sd.scatter[0], sd.scatter[1]); return { y: m.position.y, pile, ok: m.position.y >= pile + 0.09 && m.position.y - 0.1 <= pile + 0.12 }; });
  ok(bt.ok, `버터가 쌓인 재료 위에 안착 (y ${bt.y.toFixed(3)} / 표면 ${bt.pile.toFixed(3)})`);
  await shot(p, `h_${MODE}_butter_done`);

  console.log('=== 맛 선택 → 주걱 ===');
  s = await S(); console.log(' ', s.title, '|', s.hint); ok(s.next && !s.spatula, '4재료 후 맛 선택하기 활성, 주걱은 아직 비활성'); await p.click('#btn-next'); await p.waitForTimeout(900);
  await shot(p, `h_${MODE}_flavor`); await p.click(`[data-flavor="${FLAVOR}"]`); await p.waitForFunction(() => !__game.world.fx.busy, null, { timeout: 12000 }); await p.waitForTimeout(600);
  s = await S(); console.log(' ', s.title, '|', s.hint); ok(s.spatula && s.title.includes('섞어'), '주걱 활성 + "주걱으로 섞어주세요"');
  const cv = await (await p.$('#gl')).boundingBox(), cx = cv.x + cv.width / 2, cy = cv.y + cv.height * 0.58;
  const circle = async (r, turns) => { await down({ x: cx + r, y: cy }); for (let i = 1; i <= 36 * turns; i++) { const a = i / 36 * Math.PI * 2; await move({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r * 0.7 }); } await up(); };
  for (let k = 0; k < 30 && !(await p.evaluate(() => __game.state.dough.mixed)); k++) { await circle(80, 1); if (k === 1) await shot(p, `h_${MODE}_stir`); }
  console.log('   mix', await p.evaluate(() => { const g = __game; return JSON.stringify({ mix: g.state.dough.mix, st: g.world.mixVisual.field.stats, hint: document.getElementById('hint').textContent }); }));
  await p.waitForTimeout(1200); s = await S(); ok(s.next, '섞기 완료 → 다음 활성'); await shot(p, `h_${MODE}_mixed`);
  const before = await p.evaluate(() => ({ flavor: __game.state.dough.flavor, solids: __game.state.dough.solids.length, total: __game.state.dough.params.total }));
  await p.click('#btn-next'); await p.waitForTimeout(1200);
  const after = await p.evaluate(() => ({ step: __game.stage.name, verts: Math.round(__game.world.mixVisual.field.Dg.reduce((a, b) => a + b, 0)), flavor: __game.state.dough.flavor, solids: __game.state.dough.solids.length }));
  console.log(' ', JSON.stringify(before), '→', JSON.stringify(after)); ok(after.verts > 300 && after.flavor === before.flavor && after.solids === before.solids, '반죽 단계로 데이터 전달');
  console.log(errs.length ? '페이지 오류: ' + errs.length : '페이지 오류 없음', '| 실패 항목:', fails); await b.close(); process.exit(fails ? 1 : 0);
})();
