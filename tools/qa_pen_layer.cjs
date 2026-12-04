'use strict';
// 초콜릿 펜이 딸기 펜 위에 보이는지(그리는 순서 무관) 위에서 본 교차점으로 확인.  QA_URL=... node tools/qa_pen_layer.cjs
const L = require('./qa_lib.cjs'); const c = L.makeChecker();
(async () => {
  const b = await L.launch(), a = await L.open(b, { w: 390, h: 844 }), p = a.p;
  await p.evaluate(() => { __showcase.buildShowcaseBody(__game.ctx); __game.state.dough.decor = []; __game.goTo(6, true); }); await p.waitForTimeout(2000);
  const scr = (x, z) => p.evaluate(([x, z]) => { const g = __game, cm = g.engine.camera; cm.updateMatrixWorld(); const v = new cm.position.constructor(x, 0.5, z).project(cm), r = g.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }, [x, z]);
  const line = async (x0, z0, x1, z1) => { await a.down(await scr(x0, z0)); for (let i = 1; i <= 16; i++) await a.move(await scr(x0 + (x1 - x0) * i / 16, z0 + (z1 - z0) * i / 16)); await a.up(); await p.waitForTimeout(200); };
  const pen = async id => { await p.click('[data-tool="pen"]'); await p.click(`[data-pencolor="${id}"]`); await p.waitForTimeout(80); };
  // 왼쪽 교차: 딸기 → 초코,  오른쪽 교차: 초코 → 딸기
  await pen('strawberryPen'); await line(-0.55, 0, -0.1, 0); await pen('choco'); await line(-0.32, -0.25, -0.32, 0.25); await line(0.32, -0.25, 0.32, 0.25); await pen('strawberryPen'); await line(0.1, 0, 0.55, 0);
  await p.evaluate(() => __game.world.decor.hideBag()); await p.waitForTimeout(400); await L.shot(p, 'pen_layer');
  const top = await p.evaluate(() => {
    const g = __game, dec = g.world.decor, V = g.engine.camera.position.constructor, rc = new (g.engine.ray.constructor)(); g.world.dough.group.updateMatrixWorld(true);
    const meshes = []; for (const [, rec] of dec.map) rec.obj.traverse(o => { if (o.isMesh) meshes.push(o); });
    const world = e => e.pts.map(b => g.world.dough.group.localToWorld(dec.surface(b).p.clone())), strokes = g.state.dough.decor.filter(e => e.kind === 'stroke');
    const chocos = strokes.filter(e => e.color === '#3A2113').map(world), pinks = strokes.filter(e => e.color !== '#3A2113').map(world);
    return chocos.map(cs => { let best = null; for (const u of cs) for (const ps of pinks) for (const v of ps) { const d = Math.hypot(u.x - v.x, u.z - v.z); if (!best || d < best.d) best = { d, x: u.x, z: u.z }; }
      let choco = 0, n = 0; for (const dx of [-0.012, 0, 0.012]) for (const dz of [-0.012, 0, 0.012]) { rc.set(new V(best.x + dx, 3, best.z + dz), new V(0, -1, 0)); const h = rc.intersectObjects(meshes, false)[0]; if (h) { n++; if (h.object.material.color.getHexString() === '3a2113') choco++; } } return { choco, n, d: +best.d.toFixed(3) }; });
  });
  c.ok(top[0].n > 0 && top[0].choco / top[0].n >= 0.8, `딸기 위에 나중에 그린 초코가 위 (${top[0].choco}/${top[0].n})`);
  c.ok(top[1].n > 0 && top[1].choco / top[1].n >= 0.8, `초코 위에 나중에 딸기를 그려도 초코가 위 (${top[1].choco}/${top[1].n})`);
  c.ok(!a.errs.length, '페이지 오류 없음');
  await b.close(); console.log('fails', c.fails); process.exit(c.fails ? 1 : 0);
})();
