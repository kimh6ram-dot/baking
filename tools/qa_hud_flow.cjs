'use strict';
// HUD 검수(P13): 단계별 화면 캡처 + 진행 점, 이전 버튼/안내 박스 겹침, 하단 두 줄 좌우 일치, 터치 크기 44px.  QA_URL=... node tools/qa_hud_flow.cjs
const L = require('./qa_lib.cjs'); const c = L.makeChecker();
const SIZES = [[320, 568], [390, 844], [1366, 768]];
(async () => {
  const b = await L.launch();
  for (const [w, h] of SIZES) {
    const tag = `${w}x${h}`, p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(process.env.QA_URL); await p.waitForTimeout(4000); await L.shot(p, `hf_${tag}_0main`);
    const look = async (name, dot) => {
      await p.waitForTimeout(2200);
      const m = await p.evaluate(() => {
        const R = s => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
        const btn = [...document.querySelectorAll('#top button, #bottom button, #result button')].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map(e => { const r = e.getBoundingClientRect(); return { id: e.id || e.textContent.trim(), l: r.left, r: r.right, w: r.width, h: r.height, over: e.scrollWidth - e.clientWidth }; });
        return { prev: R('#btn-prev'), box: R('#hud-center'), panel: R('#panel'), left: R('#nav-left'), next: R('#nav-right'), views: R('#views'), btn, cur: [...document.querySelectorAll('#dots i')].findIndex(i => i.className === 'cur') + 1, dots: R('#dots'), step: !!document.getElementById('step'), insetTop: __game.engine.curInsets.top };
      });
      const bad = m.btn.filter(x => x.w < 43.5 || x.h < 43.5 || x.l < 0 || x.r > w + 0.5 || x.over > 1);
      let ok = !m.step && !bad.length, info = bad.map(x => `${x.id} ${Math.round(x.w)}x${Math.round(x.h)} 넘침${x.over}`).join(', ');
      if (dot) { ok = ok && m.cur === dot && Math.abs((m.dots.l + m.dots.r) / 2 - (m.box.l + m.box.r) / 2) < 1; info += ` 점 ${m.cur}`; }
      if (m.prev && m.box) { if (m.prev.r > m.box.l - 4) { ok = false; info += ' 이전버튼/박스 겹침'; } }
      if (m.panel && m.left && m.next) { const d = Math.max(Math.abs(m.panel.l - m.left.l), Math.abs(m.panel.r - m.next.r)); if (d > 1) { ok = false; info += ` 좌우 어긋남 ${d.toFixed(1)}`; } }
      if (m.views && m.panel && m.views.b > m.panel.t - 4) { ok = false; info += ' 시점버튼/도구 겹침'; }
      c.ok(ok, `${tag} ${name}: ${info || 'ok'}`); await L.shot(p, `hf_${tag}_${name}`);
    };
    await p.click('#btn-start'); await look('1ing', 1);
    await p.click('[data-step="flour"]'); await look('1hold', 1);
    await p.evaluate(() => __game.goTo(2, true)); await look('2flavor', 2);
    await p.click('[data-flavor="choco"]'); await p.waitForTimeout(2500); await look('2mix', 2);
    await p.evaluate(() => { const f = __game.world.mixVisual.field; for (let i = 0; i < f.n; i++) if (f.total(i) > 0) f.Dg[i] += 0; __game.goTo(3, true); }); await look('3knead', 3);
    await p.evaluate(() => __game.goTo(4, true)); await look('4shape', 4);
    await p.evaluate(() => __game.goTo(5, true)); await look('5bake', 5);
    await p.evaluate(() => { __showcase.buildShowcaseBody(__game.ctx); __game.goTo(6, true); }); await look('6deco', 6);
    await p.click('#btn-next'); await look('7result', 0);
    c.ok(!errs.length, tag + ' 페이지 오류 없음 ' + errs.join('|')); await p.context().close();
  }
  await b.close(); console.log('fails', c.fails); process.exit(c.fails ? 1 : 0);
})();
