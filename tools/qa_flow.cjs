'use strict';
// 전체 흐름 회귀: 재료→섞기→반죽(손/밀대)→모양(원형·하트·별·자유)→굽기→꾸미기(펜·생크림·딸기)→결과(회전·저장·공유)→다시 만들기, 작은 폰 레이아웃.  node tools/qa_flow.cjs [mouse|touch]
const { launch, open, toDecorate, surfScr, shot, makeChecker } = require('./qa_lib.cjs');
const TOUCH = process.argv[2] === 'touch', K = makeChecker(), ok = K.ok;
const layout = p => p.evaluate(() => { const bs = [...document.querySelectorAll('button')].filter(b => b.offsetParent), W = innerWidth, H = innerHeight; return { overflow: bs.filter(b => { const r = b.getBoundingClientRect(); return r.right > W + 1 || r.bottom > H + 1 || r.left < -1; }).length, scrollX: document.documentElement.scrollWidth > W, scrollY: document.documentElement.scrollHeight > H + 1 }; });
(async () => {
  const b = await launch();
  for (const [w, h] of [[390, 844], [360, 640]]) {
    const a = await open(b, { touch: TOUCH, w, h }), p = a.p; console.log(`=== ${w}x${h} ===`);
    await p.evaluate(() => __game.stage.debugFill(__game.ctx, 'berry')); await p.waitForTimeout(700); ok((await layout(p)).overflow === 0, '섞기 화면 레이아웃(버튼 잘림 없음)');
    await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await p.click('#btn-next'); await p.waitForTimeout(1200);
    const ext = () => a.info(); const i0 = await ext();
    const gp = (x, z) => a.scr(x, z, 0.32);
    await a.down(await gp((i0.ext.x0 + i0.ext.x1) / 2 + 0.2, (i0.ext.z0 + i0.ext.z1) / 2)); for (let i = 1; i <= 16; i++) await a.move(await gp((i0.ext.x0 + i0.ext.x1) / 2 + 0.2 + i * 0.05, (i0.ext.z0 + i0.ext.z1) / 2 + i * 0.01)); await a.up(); await p.waitForTimeout(300);
    const i1 = await ext(); ok(i1.ext.x1 > i0.ext.x1 + 0.05 || i1.ext.x0 !== i0.ext.x0, '손으로 잡고 끌기: 형태가 바뀜'); ok((await layout(p)).overflow === 0 && !(await layout(p)).scrollY, '반죽하기 레이아웃');
    await p.evaluate(() => { __game.state.dough.knead = 1; });
    await p.click('[data-tool="roll"]'); await p.waitForTimeout(300); for (let pass = 0; pass < 4; pass++) { const x = -0.6 + pass * 0.4; await a.down(await a.scr(x, -1.0, 0.12)); for (let k = 1; k <= 14; k++) await a.move(await a.scr(x, -1.0 + 2.0 * k / 14, 0.12)); await a.up(); }
    ok((await ext()).thick < i1.thick, '밀대로 펴기: 얇아짐'); await p.click('#btn-next'); await p.waitForTimeout(1200); ok(await p.evaluate(() => !!__game.state.dough.body), '모양 단계: 3D 반죽으로 확정');
    for (const sh of ['heart', 'star']) { await p.click(`[data-shape="${sh}"]`); await p.waitForTimeout(1000); const cv = await (await p.$('#gl')).boundingBox(); await p.mouse.click(cv.x + cv.width / 2, cv.y + cv.height / 2); await p.waitForTimeout(3000); ok(await p.evaluate(s => __game.state.dough.shape === s, sh), `${sh} 모양 찍기`); }
    await p.click('[data-shape="free"]'); await p.waitForTimeout(500); { const cv = await (await p.$('#gl')).boundingBox(), cx = cv.x + cv.width / 2, cy = cv.y + cv.height * 0.5; await a.down({ x: cx + 60, y: cy }); for (let i = 1; i <= 40; i++) { const t = i / 40 * Math.PI * 2; await a.move({ x: cx + Math.cos(t) * 60 * (1 + 0.2 * Math.sin(3 * t)), y: cy + Math.sin(t) * 45 }); } await a.up(); await p.waitForTimeout(2500); ok(await p.evaluate(() => __game.state.dough.shape === 'free' && !!__game.state.dough.shapeOutline), '자유 모양 그리기'); }
    await p.click('#btn-next'); await p.waitForTimeout(800); await p.waitForFunction(() => __game.state.dough.bake >= 0.62, null, { timeout: 60000 }); ok(await p.evaluate(() => __game.state.dough.bake > 0.5), '굽기'); await p.click('#btn-next'); await p.waitForTimeout(1500);
    ok(await p.evaluate(() => !!document.querySelector('[data-tool="cream"]')), '꾸미기: 생크림 도구'); ok((await layout(p)).overflow === 0, '꾸미기 레이아웃');
    await p.click('[data-tool="choco"]'); await a.down(await surfScr(p, -0.2, 0)); for (let i = 1; i <= 10; i++) await a.move(await surfScr(p, -0.2 + i * 0.04, 0.02 * i)); await a.up(); await p.click('[data-tool="cream"]'); await a.down(await surfScr(p, 0.2, 0.2)); await p.waitForTimeout(500); await a.up(); await p.click('[data-tool="strawberry"]'); await a.down(await surfScr(p, 0.0, -0.2)); await a.up(); await p.waitForTimeout(300);
    ok(await p.evaluate(() => __game.state.dough.decor.length >= 3), '펜·생크림·딸기 장식');
    await p.click('#btn-next'); await p.waitForTimeout(1500); ok((await layout(p)).overflow === 0, '결과 레이아웃'); await shot(p, `flow_result_${w}`);
    await p.click('#btn-save'); await p.waitForTimeout(2500); ok(await p.evaluate(() => { const i = document.getElementById('img-prev'); return !!(i && i.src && i.naturalWidth >= 1000); }), '이미지 저장'); await p.click('#img-close'); await p.waitForTimeout(300);
    await p.click('#btn-again'); await p.waitForTimeout(1200); ok(await p.evaluate(() => __game.state.stageIndex === 0 && !__game.state.dough.body && Object.keys(__game.state.dough.ingredients).length === 0), '다시 만들기: 초기화');
    ok(a.errs.length === 0, '페이지 오류 없음 (' + a.errs.length + ')'); await p.close();
  }
  console.log(K.fails ? '실패 ' + K.fails : '통과'); await b.close(); process.exit(K.fails ? 1 : 0);
})();
