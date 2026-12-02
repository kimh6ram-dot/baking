'use strict';
// ① 이전 단계 이동/재시작 반복 안정성  ② 모바일 터치(싱글/멀티터치, 스크롤 방지)  node tools/qa_nav_touch.cjs
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.env.QA_URL || 'http://localhost:5173/';
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => { errs.push(e.message); console.log('PAGEERR', e.message); });
  await p.goto(URL); await p.waitForTimeout(800);
  const click = sel => p.evaluate(s => document.querySelector(s).click(), sel);
  const st = () => p.evaluate(() => ({ stage: __game.state.stageIndex, step: document.getElementById('step').textContent, verts: __game.state.dough.body ? __game.state.dough.body.topo.n : Math.round(__game.world.mixVisual.field.Dg.reduce((a, b) => a + b, 0)), cm: __game.state.dough.body ? +__game.state.dough.body.thicknessCm.toFixed(2) : +__game.world.mixVisual.field.thicknessCm().toFixed(2), mixed: __game.state.dough.mixed, flavor: __game.state.dough.flavor, decor: __game.state.dough.decor.length, bake: +__game.state.dough.bake.toFixed(2), shape: __game.state.dough.shape }));
  const next = async (w = 800) => { await p.waitForTimeout(350); await click('#btn-next'); await p.waitForTimeout(w); };
  const prev = async (w = 800) => { await p.waitForTimeout(150); await click('#btn-prev'); await p.waitForTimeout(w); };
  const tapCenter = async () => { const c = await (await p.$('#gl')).boundingBox(); await p.touchscreen.tap(c.x + c.width / 2, c.y + c.height / 2); };

  console.log('=== ① 이전 단계 이동 / 재시작 ===');
  await click('#btn-start'); await p.waitForTimeout(900); await p.evaluate(() => __game.stage.debugFill(__game.ctx, 'berry'));
  await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await next();                 // → 반죽하기
  await p.evaluate(() => { const f = __game.world.mixVisual.field; for (let pass = 0; pass < 6; pass++) for (let x = -1.0; x <= 1.0; x += 0.3) for (let z = -1.3; z <= 1.3; z += 0.12) f.roll(x, z, 0.12); __game.state.dough.knead = 1; }); await p.waitForTimeout(400);
  const rolled = await st(); console.log('밀기 후', JSON.stringify(rolled));
  await next(); console.log('모양 단계', JSON.stringify(await st()));
  await click('[data-shape="heart"]'); await p.waitForTimeout(700); await tapCenter(); await p.waitForTimeout(1800); const cut = await st(); console.log('하트 컷', JSON.stringify(cut));
  await prev(); const back1 = await st(); console.log('← 반죽하기로 복귀(밀어 둔 반죽 복원, 원래 위상):', JSON.stringify(back1), '| 두께 같음:', Math.abs(back1.cm - rolled.cm) < 0.1, '| 반죽 필드 복원:', back1.verts > 300);
  // 복귀 후 다시 손/밀대 조작해도 안정적인지
  const op = await p.evaluate(() => { const g = __game, ctx = g.ctx; document.querySelector('#panel [data-tool="hand"]').click(); const R = 1.2; const proj = (x, z) => { const c = g.engine.camera, v = c.position.clone().set(x, 0.2, z).project(c), r = g.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; };
    const ev = (x, y) => ({ clientX: x, clientY: y, getCoalescedEvents: () => [] }); const a = proj(-0.5, 0), c = proj(0.5, 0.3); g.stage.pointer.down(ctx, ev(a.x, a.y)); for (let i = 1; i <= 20; i++) { g.stage.pointer.move(ctx, ev(a.x + (c.x - a.x) * i / 20, a.y + (c.y - a.y) * i / 20)); g.frame(0.016, i); } g.stage.pointer.up(ctx, ev(0, 0)); const ff = g.world.mixVisual.field; let nan = 0; for (let i = 0; i < ff.n; i++) if (!isFinite(ff.Dg[i])) nan++; ff.computeStats(g.state.dough.params.color); return { nan, cm: +ff.thicknessCm().toFixed(2) }; });
  console.log('복귀 후 손 조작', JSON.stringify(op));
  await next(); await click('[data-shape="star"]'); await p.waitForTimeout(700); await tapCenter(); await p.waitForTimeout(1800); console.log('별 컷', JSON.stringify(await st()));
  await next(1200); await p.waitForFunction(() => __game.state.dough.bake >= 0.4, null, { timeout: 30000 }); await next(1000);
  await p.evaluate(() => { const g = __game, L = g.world.decor; document.querySelector('#panel [data-tool="choco"]').click(); const c = g.engine.camera, v = c.position.clone().set(0, 0.3, 0).project(c), r = g.engine.canvas.getBoundingClientRect(), x = r.left + (v.x + 1) / 2 * r.width, y = r.top + (1 - v.y) / 2 * r.height; const ev = (X, Y) => ({ clientX: X, clientY: Y, getCoalescedEvents: () => [] }); g.stage.pointer.down(g.ctx, ev(x - 30, y)); g.stage.pointer.move(g.ctx, ev(x + 30, y + 6)); g.frame(0.016, 1); g.stage.pointer.up(g.ctx, ev(0, 0)); });
  console.log('꾸미기에서 스트로크', JSON.stringify(await st()));
  await prev(); console.log('← 굽기(구운 결과 유지, 재개 없음)', JSON.stringify(await st())); await prev(); console.log('← 모양(꾸미기/굽기 초기화, 컷 유지)', JSON.stringify(await st()));
  await prev(); console.log('← 반죽하기', JSON.stringify(await st())); await prev(); console.log('← 재료 섞기(맛 유지)', JSON.stringify(await st()));
  for (let k = 0; k < 4; k++) { await next(500); await prev(500); }                                                              // 앞뒤 반복
  console.log('앞뒤 4회 반복 후', JSON.stringify(await st()), '| GPU geo/tex:', JSON.stringify(await p.evaluate(() => ({ geo: __game.engine.renderer.info.memory.geometries, tex: __game.engine.renderer.info.memory.textures }))));
  await click('#btn-reset'); await p.waitForTimeout(1200); console.log('다시하기(재료 섞기)', JSON.stringify(await p.evaluate(() => ({ ing: Object.keys(__game.state.dough.ingredients).length, mix: __game.state.dough.mix, flavor: __game.state.dough.flavor }))));

  await p.evaluate(() => __game.stage.debugFill(__game.ctx, 'plain'));      // 새 흐름: 빈 볼에서 시작하므로 터치 섞기 테스트 전에 일괄 채우기
  console.log('=== ② 모바일 터치 ===');
  const cdp = await ctx.newCDPSession(p);
  const touch = async (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) });
  const c = await (await p.$('#gl')).boundingBox(), cx = c.x + c.width / 2, cy = c.y + c.height / 2;
  // 재료 섞기: 터치 드래그(원)로 진행, 제자리 터치는 진행 없음
  await touch('touchStart', [[cx, cy]]); await p.waitForTimeout(300); await touch('touchEnd', []); const m0 = await p.evaluate(() => __game.state.dough.mix);
  for (let turn = 0; turn < 3; turn++) { await touch('touchStart', [[cx + 70, cy]]); for (let i = 1; i <= 50; i++) { const a = i / 50 * Math.PI * 2; await touch('touchMove', [[cx + Math.cos(a) * 70, cy + Math.sin(a) * 56]]); } await touch('touchEnd', []); }
  console.log('터치: 제자리', m0, '→ 원 드래그 3바퀴 mix =', await p.evaluate(() => +__game.state.dough.mix.toFixed(2)), '| 페이지 스크롤 y:', await p.evaluate(() => scrollY), 'x:', await p.evaluate(() => scrollX), '| 문서 스크롤 가능:', await p.evaluate(() => document.documentElement.scrollHeight > innerHeight));
  await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await next(); await p.evaluate(() => { __game.state.dough.knead = 1; });
  // 반죽하기: 터치 누르기/드래그로 높이 변화, 뒤집힘 없음
  const dsum = () => p.evaluate(() => { const f = __game.world.mixVisual.field; let s = 0, n = 0, e = 0; for (let i = 0; i < f.n; i++) { s += f.Dg[i]; if (!isFinite(f.Dg[i])) n++; } return { s: +s.toFixed(1), nan: n }; });
  const before = await dsum();
  await touch('touchStart', [[cx, cy]]); await p.waitForTimeout(1200); for (let i = 1; i <= 30; i++) await touch('touchMove', [[cx + i * 3, cy + Math.sin(i / 4) * 20]]); await touch('touchEnd', []);
  console.log('터치 손 조작: 반죽 질량', before.s, '→', JSON.stringify(await dsum()));
  // 꾸미기 상태까지 빠르게 가서 터치 펜 + 핀치
  await next(); await click('[data-shape="round"]'); await p.waitForTimeout(700); await tapCenter(); await p.waitForTimeout(1800); await next(1200);
  await p.waitForFunction(() => __game.state.dough.bake >= 0.1, null, { timeout: 20000 }); await p.evaluate(() => { __game.state.dough.bake = 0.6; __game.state.dough.ferment = 1; }); await p.waitForTimeout(400); await next(1300);
  await click('[data-tool="choco"]');
  await touch('touchStart', [[cx - 40, cy]]); for (let i = 1; i <= 24; i++) await touch('touchMove', [[cx - 40 + i * 3.5, cy + Math.sin(i / 3) * 18]]); await touch('touchEnd', []);
  const pen = await p.evaluate(() => __game.state.dough.decor.filter(e => e.kind === 'stroke').map(e => e.pts.length)); console.log('터치 펜 스트로크 점 수', JSON.stringify(pen));
  const z0 = await p.evaluate(() => __game.engine.zoomT), n0 = await p.evaluate(() => __game.state.dough.decor.length);
  await touch('touchStart', [[cx - 30, cy], [cx + 30, cy]]); for (let i = 1; i <= 8; i++) await touch('touchMove', [[cx - 30 - i * 8, cy], [cx + 30 + i * 8, cy]]); await touch('touchEnd', []);
  console.log('멀티터치 핀치 줌', z0, '→', await p.evaluate(() => +__game.engine.zoomT.toFixed(2)), '| 핀치 중 장식 추가 없음:', (await p.evaluate(() => __game.state.dough.decor.length)) === n0);
  console.log('스크롤 방지: scrollY =', await p.evaluate(() => scrollY));
  console.log('페이지 오류:', errs.length);
  await b.close();
})();
