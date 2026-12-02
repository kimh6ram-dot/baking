'use strict';
// 반응형 검수: 해상도별로 메인→재료→반죽→모양→굽기→꾸미기→결과 캡처, 스크롤/잘림/캔버스 비율/포인터 좌표 정확도 확인.  node tools/qa_responsive.cjs [w1xh1,w2xh2,...]
const { launch, open, toDecorate, surfScr, shot, makeChecker } = require('./qa_lib.cjs');
const K = makeChecker(), ok = K.ok;
const SIZES = (process.argv[2] || '390x844,430x932,768x1024,1366x768,1920x1080,2560x1440').split(',').map(s => s.split('x').map(Number));
const metrics = p => p.evaluate(() => { const W = innerWidth, H = innerHeight, bs = [...document.querySelectorAll('button, input')].filter(b => b.offsetParent), clipped = bs.filter(b => { const r = b.getBoundingClientRect(); return r.right > W + 1 || r.bottom > H + 1 || r.left < -1 || r.top < -1; }).map(b => b.id || b.textContent.trim());
  const cv = document.getElementById('gl'), r = cv.getBoundingClientRect(), v = document.getElementById('view').getBoundingClientRect(), g = __game;
  const rs = g.engine.renderer.getSize({ set(a, b) { this.x = a; this.y = b; return this; } });
  return { W, H, scrollY: document.documentElement.scrollHeight > H + 1 || document.body.scrollHeight > H + 1, scrollX: document.documentElement.scrollWidth > W + 1, clipped, viewW: Math.round(v.width), viewH: Math.round(v.height), viewShare: +(v.width / W).toFixed(2), canvasOK: Math.abs(rs.x - r.width) < 1.5 && Math.abs(rs.y - r.height) < 1.5, aspectOK: Math.abs(g.engine.camera.aspect - r.width / r.height) < 0.01 }; });
// 월드 → 화면 → 다시 월드: 포인터 좌표 정확도
const pointerErr = p => p.evaluate(() => { const g = __game, e = g.engine, r = e.canvas.getBoundingClientRect(); let m = 0; for (const [x, z] of [[0, 0], [0.8, 0.5], [-0.9, -0.6], [1.1, -0.2]]) { const v = e.camera.position.clone().set(x, 0.3, z).project(e.camera), cx = r.left + (v.x + 1) / 2 * r.width, cy = r.top + (1 - v.y) / 2 * r.height, w = e.groundAt(e.ndc({ clientX: cx, clientY: cy }), 0.3); m = Math.max(m, Math.hypot(w.x - x, w.z - z)); } return m; });
(async () => {
  const b = await launch();
  for (const [w, h] of SIZES) {
    const tag = `${w}x${h}`; console.log('=== ' + tag + ' ===');
    const a = await open(b, { w, h }), p = a.p; await p.goto(require('./qa_lib.cjs').URL || 'http://localhost:5173/').catch(() => {}); await p.waitForTimeout(1200);
    let m = await metrics(p); await shot(p, `resp_${tag}_1_intro`); ok(!m.scrollY && !m.scrollX && m.clipped.length === 0, '메인: 스크롤/잘림 없음 ' + JSON.stringify(m.clipped));
    await p.click('#btn-start'); await p.waitForTimeout(1200); m = await metrics(p); await shot(p, `resp_${tag}_2_mix`); ok(!m.scrollY && !m.scrollX && m.clipped.length === 0, `재료 화면: 스크롤/잘림 없음 (플레이 영역 ${m.viewW}x${m.viewH}, 가로 점유 ${m.viewShare})`); ok(m.canvasOK && m.aspectOK, '캔버스 크기·카메라 aspect 일치 (늘어남 없음)'); const pe = await pointerErr(p); ok(pe < 0.02, `포인터→월드 좌표 오차 ${pe.toFixed(4)}`);
    if (w >= 1024) { const side = await p.evaluate(() => { const v = document.getElementById('view').getBoundingClientRect(), s = document.getElementById('bottom').getBoundingClientRect(), W = innerWidth; return { viewFrac: +(v.width / (s.right - v.left)).toFixed(2), sideLeft: s.left > v.right }; }); ok(side.sideLeft && side.viewFrac > 0.72 && side.viewFrac < 0.84, `왼쪽 플레이 ${(side.viewFrac * 100).toFixed(0)}% / 오른쪽 사이드 ${(100 - side.viewFrac * 100).toFixed(0)}%`); }
    // 물리 조작이 좌표 오차 없이 되는지: 재료 장착 → 보울 왼쪽에 밀가루 뿌리기
    if (w >= 1024 || w === 390) {
      const py = await p.evaluate(() => __game.world.fx.planeY); await p.click('[data-step="flour"]'); await p.waitForTimeout(300); const pt = await a.scr(-0.8, 0, py); await a.hover(pt); await p.waitForTimeout(250); await a.down(pt);
      await p.waitForFunction(() => __game.world.fx.held && __game.world.fx.held.prog > 0.4, null, { timeout: 30000 }).catch(() => {}); await a.up(); await p.waitForTimeout(500); const i = await a.info(); ok(i.Fd.cx < -0.3, `사이드 UI가 있어도 클릭 위치(왼쪽)에 밀가루가 쌓임 (x ${i.Fd.cx})`);
    }
    await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; __game.stage.debugFill && 0; }); await p.evaluate(() => __game.world.mixVisual.field.seedDemo()); await p.click('#btn-next'); await p.waitForTimeout(1500); m = await metrics(p); await shot(p, `resp_${tag}_3_dough`); ok(!m.scrollY && m.clipped.length === 0, '반죽 화면: 스크롤/잘림 없음');
    await p.evaluate(() => { __game.state.dough.knead = 1; }); await p.click('#btn-next'); await p.waitForTimeout(1000); await p.click('[data-shape="round"]'); await p.waitForTimeout(1200); const cv = await (await p.$('#gl')).boundingBox(); await p.mouse.click(cv.x + cv.width / 2, cv.y + cv.height / 2); await p.waitForTimeout(2800); m = await metrics(p); await shot(p, `resp_${tag}_4_shape`); ok(!m.scrollY && m.clipped.length === 0, '모양 화면: 스크롤/잘림 없음');
    await p.click('#btn-next'); await p.waitForTimeout(800); await p.waitForFunction(() => __game.state.dough.bake >= 0.55, null, { timeout: 60000 }); await shot(p, `resp_${tag}_5_bake`); await p.click('#btn-next'); await p.waitForTimeout(1600); m = await metrics(p); await shot(p, `resp_${tag}_6_decorate`); ok(!m.scrollY && m.clipped.length === 0, '꾸미기 화면: 스크롤/잘림 없음 ' + JSON.stringify(m.clipped));
    await p.click('[data-tool="choco"]'); await a.down(await surfScr(p, -0.2, 0)); for (let k = 1; k <= 10; k++) await a.move(await surfScr(p, -0.2 + k * 0.05, 0.02 * k)); await a.up(); const dn = await p.evaluate(() => __game.state.dough.decor.length); ok(dn === 1, '꾸미기: 펜 드로잉 (좌표 정확)');
    await p.click('#btn-next'); await p.waitForTimeout(1800); m = await metrics(p); await shot(p, `resp_${tag}_7_result`); ok(!m.scrollY && m.clipped.length === 0, '결과 화면: 스크롤/잘림 없음');
    await p.click('#btn-save'); await p.waitForTimeout(2200); const img = await p.evaluate(() => { const i = document.getElementById('img-prev'); return i && i.src ? [i.naturalWidth, i.naturalHeight] : null; }); ok(img && img[0] === 1080 && img[1] === 1920, '저장 이미지는 세로 공유 규격 유지 ' + JSON.stringify(img)); await p.click('#img-close');
    // 리사이즈해도 진행 상태 유지
    const st0 = await p.evaluate(() => __game.state.stageIndex); await p.setViewportSize({ width: h > w ? 1366 : 390, height: h > w ? 768 : 844 }); await p.waitForTimeout(800); const st1 = await p.evaluate(() => [__game.state.stageIndex, __game.state.dough.decor.length]); ok(st1[0] === st0 && st1[1] === 1, '창 크기/방향을 바꿔도 진행 상태 유지'); await shot(p, `resp_${tag}_8_resized`);
    ok(a.errs.length === 0, '페이지 오류 없음'); await p.close();
  }
  console.log(K.fails ? '실패 ' + K.fails : '통과'); await b.close(); process.exit(K.fails ? 1 : 0);
})();
