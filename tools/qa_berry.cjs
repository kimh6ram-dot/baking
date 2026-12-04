'use strict';
// 딸기 배치 QA: 균일 스케일·방향·안착(파묻힘/뜸)·겹침·크림 위/나중에 짠 크림·스패츌러·저장.  QA_URL=... node tools/qa_berry.cjs
const L = require('./qa_lib.cjs'); const c = L.makeChecker();
(async () => {
  const b = await L.launch();
  for (const shape of ['round', 'heart', 'star', 'square']) {
    console.log('──', shape);
    const a = await L.open(b, { w: 390, h: 844 }), p = a.p;
    await p.evaluate(shape => { __showcase.buildShowcaseBody(__game.ctx, { flavor: 'plain', height: 0.3, radius: 0.95, shape: shape === 'square' ? 'round' : shape, outline: shape === 'square' ? [[-.8,-.8],[.8,-.8],[.8,.8],[-.8,.8]] : null }); __game.state.dough.decor = []; __game.goTo(6, true); }, shape); await p.waitForTimeout(2200);
    const tool = async id => { await p.click(`[data-tool="${id}"]`); await p.waitForTimeout(80); };
    const sc = (x, z) => L.surfScr(p, x, z);
    const tap = async (x, z) => { await a.down(await sc(x, z)); await a.up(); await p.waitForTimeout(130); };
    const drag = async (x0, z0, x1, z1, n = 18) => { await a.down(await sc(x0, z0)); for (let i = 1; i <= n; i++) { await a.move(await sc(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)); await p.waitForTimeout(20); } await a.up(); await p.waitForTimeout(250); };
    // 각 딸기의 모든 정점에서 아래 표면(케이크·크림·판)을 광선으로 재어 파고든 깊이(+)를 구한다. 구현의 높이 격자와 무관한 검사
    const measure = () => p.evaluate(() => {
      const g = __game, dec = g.world.decor, V = g.engine.camera.position.constructor, rc = new (g.engine.ray.constructor)(), down = new V(0, -1, 0), out = [];
      g.world.dough.group.updateMatrixWorld(true); const targets = [g.world.dough.mesh, g.world.paper, ...dec.creamMeshes()];
      for (const e of g.state.dough.decor) { if (e.type !== 'strawberry') continue; const m = dec.map.get(e.id).obj, A = m.geometry.attributes.position, v = new V(); let pen = -9;
        for (let i = 0; i < A.count; i += 5) { v.fromBufferAttribute(A, i).applyMatrix4(m.matrixWorld); rc.set(new V(v.x, v.y + 3, v.z), down); const h = rc.intersectObjects(targets, false)[0]; if (h) pen = Math.max(pen, h.point.y - v.y); }
        const up = new V(0, 1, 0).applyQuaternion(m.quaternion);
        out.push({ id: e.id, s: m.scale.toArray(), upY: up.y, pen, x: m.position.x, y: m.position.y, z: m.position.z, cream: !!e.local }); }
      return out;
    });
    const judge = (list, label) => {
      c.ok(list.length > 0 && list.every(q => q.s.every(v => Math.abs(v - 0.9) < 1e-6)), `${label}: ${list.length}개 모두 크기 0.9 균일`);
      c.ok(list.every(q => q.upY > Math.cos(1.16)), `${label}: 꼭지 방향 위쪽 (최소 ${Math.min(...list.map(q => q.upY)).toFixed(2)})`);
      const mx = Math.max(...list.map(q => q.pen)), mn = Math.min(...list.map(q => q.pen)); c.ok(mx < 0.07 && mn > -0.03, `${label}: 표면에 닿음, 파고든 깊이 ${mn.toFixed(3)} ~ ${mx.toFixed(3)}`);
      let gap = 9; for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) gap = Math.min(gap, Math.hypot(list[i].x - list[j].x, list[i].z - list[j].z)); c.ok(gap > 0.23, `${label}: 딸기 사이 최소 간격 ${gap.toFixed(2)}`);
    };
    if (shape === 'round') {                                  // 평평한 원형: 가장자리 딸기의 끝(꼭지 반대쪽)이 바깥을 향한다
      await tool('strawberry'); for (let k = 0; k < 6; k++) { const t = k / 6 * 6.283; await tap(Math.cos(t) * 0.68, Math.sin(t) * 0.68); }
      const dots = await p.evaluate(() => { const g = __game, V = g.engine.camera.position.constructor; return g.state.dough.decor.filter(e => e.type === 'strawberry').map(e => { const m = g.world.decor.map.get(e.id).obj, up = new V(0, 1, 0).applyQuaternion(m.quaternion); return -(up.x * m.position.x + up.z * m.position.z) / (Math.hypot(up.x, up.z) * Math.hypot(m.position.x, m.position.z)); }); });
      c.ok(dots.length === 6 && dots.every(v => v > 0.8), '가장자리 딸기 끝이 바깥쪽 (' + dots.map(v => v.toFixed(2)).join(' ') + ')');
      await L.shot(p, 'berry_rim'); await p.click('#dc-clear'); await p.waitForTimeout(300);
    }
    await tool('cream'); await drag(-0.55, 0.3, 0.55, 0.3);
    await tool('strawberry'); await tap(0, -0.05); for (const [x, z] of [[-0.55, -0.2], [0.55, -0.2], [0, -0.55], [-0.3, 0.3], [0.3, 0.3], [0.3, 0.32]]) await tap(x, z);
    judge(await measure(), '맨 케이크+크림');
    const before = await measure();
    await tool('cream'); await drag(-0.3, -0.05, 0.3, -0.05); await p.waitForTimeout(300);
    const after = await measure(), mid = after.find(q => q.id === before[0].id);
    c.ok(mid.y > before[0].y + 0.02, `나중에 짠 크림 위로 올라감 (${before[0].y.toFixed(3)} → ${mid.y.toFixed(3)})`); judge(after, '크림 나중');
    await tool('spatula'); for (const z of [-0.2, 0.05, 0.3]) await drag(-0.6, z, 0.6, z); await p.waitForTimeout(500);
    judge(await measure(), '스패츌러 후');
    await tool('strawberry'); await tap(-0.15, 0.55); await tap(1.35, 1.1); judge(await measure(), '펴 바른 뒤·판 위');
    await p.evaluate(() => __game.world.decor.hideBag()); await p.waitForTimeout(500); await L.shot(p, `berry_${shape}_play`);
    const m0 = await measure(); await p.click('#btn-next'); await p.waitForTimeout(1800); await p.click('#btn-save'); await p.waitForSelector('#img-modal:not(.hidden)', { timeout: 30000 });
    const m1 = await measure(); c.ok(JSON.stringify(m0.map(q => [q.id, q.s, +q.y.toFixed(3)])) === JSON.stringify(m1.map(q => [q.id, q.s, +q.y.toFixed(3)])), '결과·저장 화면에서도 크기·위치 동일'); await L.shot(p, `berry_${shape}_save`);
    c.ok(a.errs.length === 0, '페이지 오류 없음 ' + a.errs.join('|')); await p.context().close();
  }
  await b.close(); console.log('fails', c.fails); process.exit(c.fails ? 1 : 0);
})();
