'use strict';
// HUD 여백 검수: 메인·재료 넣기·꾸미기 화면에서 가장자리 여백, 겹침, 화면 밖 넘침을 재고 캡처한다.  QA_URL=... node tools/qa_hud_margins.cjs
const L = require('./qa_lib.cjs'); const c = L.makeChecker();
const SIZES = [[320, 568], [375, 667], [390, 844], [430, 932], [768, 1024], [1366, 768], [1920, 1080]];
const measure = (p, sel) => p.evaluate(sel => sel.flatMap(s => [...document.querySelectorAll(s)]).filter(e => e.offsetParent !== null || getComputedStyle(e).position === 'absolute').map(e => { const r = e.getBoundingClientRect(); return { id: e.id || e.dataset.tool || e.dataset.step || e.className, l: r.left, t: r.top, r: r.right, b: r.bottom }; }).filter(r => r.r > r.l && r.b > r.t), sel);
(async () => {
  const b = await L.launch();
  for (const [w, h] of SIZES) {
    const tag = `${w}x${h}`, p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(process.env.QA_URL); await p.waitForTimeout(4000);
    const check = async (name, sel) => {
      const R = await measure(p, sel), top = Math.min(...R.map(r => r.t)), bottom = h - Math.max(...R.map(r => r.b)), left = Math.min(...R.map(r => r.l)), right = w - Math.max(...R.map(r => r.r));
      const over = []; for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) if (Math.min(R[i].r, R[j].r) - Math.max(R[i].l, R[j].l) > 0.5 && Math.min(R[i].b, R[j].b) - Math.max(R[i].t, R[j].t) > 0.5) over.push(R[i].id + '/' + R[j].id);
      c.ok(top >= 15 && bottom >= 19 && left >= 15 && right >= 15 && !over.length, `${tag} ${name}: 여백 위 ${Math.round(top)} 아래 ${Math.round(bottom)} 좌 ${Math.round(left)} 우 ${Math.round(right)}${over.length ? ' 겹침 ' + over : ''}`);
      await L.shot(p, `hud_${name}_${tag}`);
    };
    const GAME = ['#btn-prev', '#hud-center', '#dots', '#views button', '#panel button', '#btn-reset', '#tool-slot button', '#btn-next'];
    await check('main', ['#intro .intro-title', '#btn-start']);
    await p.click('#btn-start'); await p.waitForTimeout(2000); await check('ingredient', GAME);
    await p.evaluate(() => { __showcase.buildShowcaseBody(__game.ctx); __game.goTo(6, true); }); await p.waitForTimeout(2500); await check('decorate', GAME);
    c.ok(!errs.length, tag + ' 페이지 오류 없음 ' + errs.join('|')); await p.context().close();
  }
  await b.close(); console.log('fails', c.fails); process.exit(c.fails ? 1 : 0);
})();
