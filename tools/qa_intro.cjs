'use strict';
// 메인 화면(대표 케이크) 캡처 + 시작 시 데이터 정리.  QA_URL=... node tools/qa_intro.cjs
const L = require('./qa_lib.cjs'); const c = L.makeChecker();
const SIZES = [[1920, 1080], [1366, 768], [768, 1024], [390, 844], [430, 932]];
(async () => {
  const b = await L.launch();
  for (const [w, h] of SIZES) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 800, isMobile: w < 800 }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(process.env.QA_URL || 'http://localhost:5300/'); await p.waitForTimeout(3500);
    await L.shot(p, `intro_${w}x${h}`);
    const st = await p.evaluate(() => ({ body: !!__game.state.dough.body, decor: __game.state.dough.decor.length, vis: document.getElementById('intro').offsetParent !== null }));
    c.ok(st.body && st.decor > 20 && st.vis, `${w}x${h} 메인: 케이크 body=${st.body} 장식 ${st.decor}`);
    if (w === 1366) { await p.click('#btn-start'); await p.waitForTimeout(1200); const s2 = await p.evaluate(() => ({ body: !!__game.state.dough.body, decor: __game.state.dough.decor.length, stage: __game.state.stageIndex })); c.ok(!s2.body && s2.decor === 0 && s2.stage === 1, `시작 후 데이터 정리 ${JSON.stringify(s2)}`); }
    c.ok(errs.length === 0, '오류 없음 ' + errs.join('|')); await ctx.close();
  }
  await b.close(); process.exit(c.fails ? 1 : 0);
})();
