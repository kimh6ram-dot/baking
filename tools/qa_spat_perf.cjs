'use strict';
// 스패츌러 조작 시 처리 시간(포인터 이벤트 1건, 크림 갱신 1회)과 크림 총량 추적.  QA_URL=... node tools/qa_spat_perf.cjs
const L = require('./qa_lib.cjs');
(async () => {
  const b = await L.launch(); const a = await L.open(b, { w: 1000, h: 800 }); const p = a.p;
  await p.evaluate(() => { __showcase.buildShowcaseBody(__game.ctx); __game.goTo(6, true); }); await p.waitForTimeout(2500);
  const scr = (x, z) => L.surfScr(p, x, z);
  await p.click('[data-tool="cream"]'); for (const [x, z] of [[0, 0], [0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45], [0.35, 0.35], [-0.35, 0.35], [-0.35, -0.35], [0.35, -0.35]]) { const q = await scr(x, z); await a.down(q); await p.waitForTimeout(600); await a.up(); await p.waitForTimeout(60); }
  await p.click('[data-tool="spatula"]'); await p.waitForTimeout(500);
  // 이벤트 처리 시간: 핸들러를 직접 호출해 동기 비용만 측정
  const pts = []; for (let k = 0; k < 5; k++) for (let i = 0; i <= 24; i++) pts.push(await scr(-0.6 + 1.2 * (k % 2 ? 24 - i : i) / 24, -0.4 + k * 0.2));
  const r = await p.evaluate(pts => {
    const g = __game, st = g.stage, ctx = g.ctx, ev = q => ({ clientX: q.x, clientY: q.y, pointerType: 'mouse' }), D = g.world.decor, ic = D.icing;
    const total = () => { let C = 0; for (let i = 0; i < ic.n; i++) C += ic.C[i]; const top = new Map(); for (const e of g.state.dough.decor) { if (e.kind !== 'cream') continue; const rec = D.map.get(e.id); if (!rec) continue; for (const [q, h] of ic.creamHeights(rec.obj.children[0].geometry.userData.orig)) if (!(e.flat && e.flat[q])) top.set(q, Math.max(h, top.get(q) || 0)); } let piped = 0; for (const [q, h] of top) piped += Math.max(0, h - ic.C[q]); return [+(C + ic.load + piped).toFixed(1), +C.toFixed(1), +ic.load.toFixed(1), +piped.toFixed(1)]; };
    const t0 = total(); let move = 0, upd = 0, n = 0, worst = 0; const log = [];
    for (let k = 0; k < 5; k++) {
      st.pointer.down(ctx, ev(pts[k * 25]));
      for (let i = 1; i <= 24; i++) { let a = performance.now(); st.pointer.move(ctx, ev(pts[k * 25 + i])); let b = performance.now(); st.update(0.016, ctx); g.world.decor.sync(g.state.dough.decor); g.world.decor.update(0.016); const c = performance.now(); move += b - a; upd += c - b; worst = Math.max(worst, c - a); n++; }
      st.pointer.up(ctx, ev(pts[k * 25 + 24])); g.world.decor.sync(g.state.dough.decor); g.world.decor.update(0.016); log.push(total());
    }
    return { moveMs: +(move / n).toFixed(1), updateMs: +(upd / n).toFixed(1), worstMs: +worst.toFixed(1), t0, log };
  }, pts);
  console.log(JSON.stringify(r)); if (a.errs.length) console.log(a.errs);
  await b.close();
})();
