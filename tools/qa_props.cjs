'use strict';
// 밀가루 포대·우유팩 외형 확인(들고 있을 때 / 보울 위에서 쏟을 때, PC·모바일).  QA_URL=... node tools/qa_props.cjs
const path = require('path'); const L = require('./qa_lib.cjs');
(async () => {
  const b = await L.launch();
  for (const [tag, w, h] of [['pc', 1000, 800], ['m', 390, 844]]) {
    const a = await L.open(b, { w, h }); const p = a.p; await p.waitForTimeout(1200);
    for (const kind of ['flour', 'milk']) {
      await p.click(`[data-step="${kind}"]`); await p.waitForTimeout(300);
      const q = await a.scr(0.75, 0.9, 1.6); await p.mouse.move(q.x, q.y); await p.waitForTimeout(1500); await L.shot(p, `prop_${tag}_${kind}_hold`);
      const o = await a.scr(0.25, 0.2, 1.6); await p.mouse.move(o.x, o.y); await p.waitForTimeout(500); await L.shot(p, `prop_${tag}_${kind}_over`);
      await p.mouse.down(); await p.waitForTimeout(1500); await L.shot(p, `prop_${tag}_${kind}_pour`); await p.mouse.up(); await p.waitForTimeout(700);
      console.log(tag, kind, await p.evaluate(() => JSON.stringify(__game.state.dough.ingredients && Object.keys(__game.state.dough.ingredients))));
    }
    if (a.errs.length) console.log('errors', a.errs);
    await p.context().close();
  }
  await b.close();
})();
