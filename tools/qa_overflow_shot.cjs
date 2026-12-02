'use strict';
const L = require('./qa_lib.cjs');
(async () => {
  const b = await L.launch(); const a = await L.open(b, { w: 1000, h: 800 }); const p = a.p;
  const pour = async (kind, x, z, ms, tag) => { await p.click(`[data-step="${kind}"]`); await p.waitForTimeout(250); const y = await p.evaluate(() => __game.world.fx.planeY); const q = await a.scr(x, z, y); await a.hover(q); await p.waitForTimeout(300); await a.down(q); await p.waitForTimeout(ms); if (tag) await L.shot(p, tag); await a.up(); await p.waitForTimeout(1200); };
  await pour('flour', 0, 1.35, 1100); await pour('flour', 1.3, 0.2, 900);
  await pour('milk', 1.2, 0.9, 1500, 'ov_milk_edge_pouring'); await p.waitForTimeout(1500); await L.shot(p, 'ov_milk_edge_after');
  console.log(await p.evaluate(() => JSON.stringify(__game.world.mixVisual.field.stats)));
  await b.close();
})();
