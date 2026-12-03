'use strict';
// 전체 화면 HUD 레이아웃 캡처: 메인/재료넣기/반죽하기/꾸미기 × 여러 viewport.  QA_URL=... node tools/qa_hud.cjs
const L = require('./qa_lib.cjs'); const c = L.makeChecker(); const path = require('path');
const SIZES = process.env.HUD_SIZES ? process.env.HUD_SIZES.split(',').map(s => s.split('x').map(Number)) : [[1920, 1080], [1366, 768], [768, 1024], [390, 844], [430, 932]];
(async () => {
  const b = await L.launch();
  for (const [w, h] of SIZES) {
    const a = await L.open(b, { w, h, touch: w < 800 }); const p = a.p; const tag = `${w}x${h}`;
    const lay = () => p.evaluate(() => { const W = innerWidth, H = innerHeight, bs = [...document.querySelectorAll('button,a.btn,input')].filter(b => b.offsetParent); const cv = document.getElementById('gl').getBoundingClientRect(); return { sx: document.documentElement.scrollWidth > W + 1 || document.documentElement.scrollHeight > H + 1, out: bs.filter(b => { const r = b.getBoundingClientRect(); return r.left < -1 || r.right > W + 1 || r.bottom > H + 1 || r.top < -1; }).length, cv: [cv.left, cv.top, cv.width, cv.height].map(Math.round), bg: getComputedStyle(document.getElementById('app')).backgroundColor }; });
    await L.shot(p, `hud_${tag}_intro`);
    // 시작은 open() 에서 이미 눌림 → 재료 넣기
    let l = await lay(); c.ok(!l.sx && l.out === 0 && l.cv[2] === w && l.cv[3] === h && l.cv[0] === 0 && l.cv[1] === 0, `${tag} 재료 넣기: 캔버스 전체(${l.cv}) 스크롤 없음 버튼 이탈 ${l.out}`);
    await L.shot(p, `hud_${tag}_ing`);
    // 정확도: 밀가루를 보울 중앙에 → 재료 질량 중심이 화면 포인터 위치에 대응
    const y = await p.evaluate(() => __game.world.fx.planeY); await p.click('[data-step="flour"]'); await p.waitForTimeout(250);
    const q = await a.scr(-0.8, 0.3, y); await a.hover(q); await p.waitForTimeout(250); await a.down(q); await p.waitForTimeout(1200); await a.up(); await p.waitForTimeout(1500);
    const cx = await p.evaluate(() => { const f = __game.world.mixVisual.field; let s = 0, m = 0; for (let i = 0; i < f.n; i++) { const v = f.Fd[i]; s += v; m += v * (((i % 80) + .5) * 0.0405 - 1.62); } return s ? m / s : 9; });
    c.ok(Math.abs(cx - (-0.8)) < 0.45, `${tag} 좌표 정확도: 밀가루 x 중심 ${cx.toFixed(2)} (목표 -0.8)`);
    await p.evaluate(() => __game.stage.debugFill(__game.ctx, 'berry')); await p.waitForTimeout(600);
    await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await p.click('#btn-next'); await p.waitForTimeout(1500);
    l = await lay(); c.ok(!l.sx && l.out === 0, `${tag} 반죽하기 레이아웃 이탈 ${l.out}`); await L.shot(p, `hud_${tag}_dough`);
    await p.evaluate(() => { __game.state.dough.knead = 1; }); await p.click('#btn-next'); await p.waitForTimeout(1000); await p.click('[data-shape="round"]'); await p.waitForTimeout(1200);
    const cv = await (await p.$('#gl')).boundingBox(); await p.mouse.click(cv.x + cv.width / 2, cv.y + cv.height / 2); await p.waitForTimeout(3000);
    await p.click('#btn-next'); await p.waitForTimeout(800); await p.waitForFunction(() => __game.state.dough.bake >= 0.62, null, { timeout: 90000 }); await p.click('#btn-next'); await p.waitForTimeout(2500);
    l = await lay(); c.ok(!l.sx && l.out === 0, `${tag} 꾸미기 레이아웃 이탈 ${l.out}`); await L.shot(p, `hud_${tag}_decor`);
    c.ok(a.errs.length === 0, `${tag} 페이지 오류 없음 ${a.errs.join('|')}`);
    await p.context().close();
  }
  await b.close(); process.exit(c.fails ? 1 : 0);
})();
