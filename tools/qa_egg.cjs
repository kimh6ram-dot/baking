'use strict';
// 계란 깨기 연출 검수: 여러 번 깨서 단계별(충격→균열→파단→벌어짐→낙하) 캡처.  node tools/qa_egg.cjs [n] [mouse|touch]
const { launch, open, shot, makeChecker } = require('./qa_lib.cjs');
const N = +(process.argv[2] || 3), TOUCH = process.argv[3] === 'touch', K = makeChecker();
(async () => {
  const b = await launch();
  for (let n = 0; n < N; n++) {
    const a = await open(b, { touch: TOUCH, dsf: 2 }), p = a.p, py = await p.evaluate(() => __game.world.fx.planeY), at = (x, z) => a.scr(x, z, py, a.touch ? 70 : 0);
    await p.click('[data-step="egg"]'); await p.waitForTimeout(400); await a.hover(await at(0.1, 0.1)); await p.waitForTimeout(300);
    await a.down(await at(0.1, 0.1)); await p.waitForTimeout(80); await a.up();
    const clip = { x: 40, y: 250, width: 310, height: 300 };
    for (const [t, name] of [[0.34, 'impact'], [0.7, 'crack'], [0.98, 'split'], [1.14, 'open'], [1.3, 'fall']]) {
      await p.waitForFunction(tt => { const a = __game.world.fx.anims[0]; return !a || a.t >= tt; }, t, { timeout: 20000 }).catch(() => {});
      await p.screenshot({ path: require('path').join(require('./qa_lib.cjs').ROOT, 'screenshot', `egg${n}_${name}.png`), clip });
    }
    await p.waitForFunction(() => !__game.world.fx.busy, null, { timeout: 12000 }); await p.waitForTimeout(400);
    const y = await p.evaluate(() => { const f = __game.world.mixVisual.field; return f.Yk.reduce((a, b) => a + b, 0); }); K.ok(y > 8, `계란 ${n + 1}: 노른자가 떨어진 위치에 놓임 (Yk ${y.toFixed(1)})`); K.ok(a.errs.length === 0, '페이지 오류 없음'); await p.close();
  }
  console.log(K.fails ? '실패 ' + K.fails : '통과'); await b.close(); process.exit(K.fails ? 1 : 0);
})();
