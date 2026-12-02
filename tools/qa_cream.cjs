'use strict';
// 꾸미기: 생크림 + 딸기 안착 검수.  node tools/qa_cream.cjs [mouse|touch]
const path = require('path');
const { launch, open, ROOT, makeChecker } = require('./qa_lib.cjs');
const TOUCH = process.argv[2] === 'touch', K = makeChecker(), ok = K.ok;
(async () => {
  const b = await launch(); const a = await open(b, { touch: TOUCH, dsf: 2 }), p = a.p;
  await p.evaluate(() => __game.stage.debugFill(__game.ctx, 'plain')); await p.waitForTimeout(700);
  await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await p.click('#btn-next'); await p.waitForTimeout(1200);
  await p.evaluate(() => { __game.state.dough.knead = 1; }); await p.click('#btn-next'); await p.waitForTimeout(1000); await p.click('[data-shape="round"]'); await p.waitForTimeout(1200);
  const cv = await (await p.$('#gl')).boundingBox(); await p.mouse.click(cv.x + cv.width / 2, cv.y + cv.height / 2); await p.waitForTimeout(3000);
  await p.click('#btn-next'); await p.waitForTimeout(800); await p.waitForFunction(() => __game.state.dough.bake >= 0.62, null, { timeout: 60000 }); await p.click('#btn-next'); await p.waitForTimeout(1600);
  const R = await p.evaluate(() => { const b = __game.state.dough.body; let r = 0; for (let i = 0; i < b.topo.n; i++) if (b.topo.top[i]) r = Math.max(r, Math.hypot(b.P[i * 3], b.P[i * 3 + 2])); return r; });
  const at = (x, z) => p.evaluate(([x, z]) => { const g = __game, c = g.engine.camera, mesh = g.world.dough.mesh; g.world.dough.group.updateMatrixWorld(true); const ray = new (c.position.constructor)(x, 3, z), dir = new (c.position.constructor)(0, -1, 0), rc = new (g.engine.ray.constructor)(ray, dir); const h = rc.intersectObject(mesh, false)[0]; const pt = h ? h.point : ray.set(x, 0.5, z); const v = pt.clone().project(c), r = g.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, y3: pt.y }; }, [x, z]);
  const clip = async n => p.screenshot({ path: path.join(ROOT, 'screenshot', 'cream_' + n + '.png'), clip: { x: 20, y: 180, width: 350, height: 330 } });
  const decor = () => p.evaluate(() => __game.state.dough.decor.map(e => e.kind + (e.pts ? ':' + e.pts.length : '')));
  const tool = id => p.click(`[data-tool="${id}"]`);
  ok(await p.evaluate(() => !!document.querySelector('[data-tool="cream"]') && !document.querySelector('[data-tool="matchaPen"]')), '생크림 버튼이 있다 (말차 펜 자리)');
  // 1) 클릭
  await tool('cream'); await p.waitForTimeout(300); let c = await at(-0.5, 0.2); await a.down(c); await p.waitForTimeout(200); await a.up(); await p.waitForTimeout(500); await clip('1_click');
  ok((await decor()).length === 1, '한 번 클릭 → 생크림 1개');
  const h1 = await p.evaluate(() => { const l = __game.world.decor.creamMeshes()[0]; l.geometry.computeBoundingBox(); const bb = l.geometry.boundingBox; return bb.max.y - bb.min.y; });
  // 2) 길게 누르기
  c = await at(0.5, 0.2); await a.down(c); await p.waitForTimeout(2200); await a.up(); await p.waitForTimeout(500); await clip('2_hold');
  const h2 = await p.evaluate(() => { const m = __game.world.decor.creamMeshes(); const l = m[1]; l.geometry.computeBoundingBox(); const bb = l.geometry.boundingBox; return bb.max.y - bb.min.y; });
  ok(h2 > h1 * 1.25, `길게 누르면 더 높이 쌓임 (${h1.toFixed(2)} → ${h2.toFixed(2)})`);
  // 3) 드래그: 가로 줄
  await a.down(await at(-0.8, -0.45)); for (let i = 1; i <= 30; i++) { await a.move(await at(-0.8 + 1.6 * i / 30, -0.45 + Math.sin(i / 5) * 0.08)); await p.waitForTimeout(15); } await a.up(); await p.waitForTimeout(500); await clip('3_line');
  // 4) 원 그리기
  await a.down(await at(0.0, -0.05 + 0.4)); for (let i = 1; i <= 48; i++) { const t = i / 48 * Math.PI * 2.2, r = 0.42 - i * 0.004; await a.move(await at(Math.sin(t) * r, 0.1 + 0.4 * Math.cos(t) * 0.9)); await p.waitForTimeout(15); } await a.up(); await p.waitForTimeout(500); await clip('4_circle');
  console.log('  크림 bbox', JSON.stringify(await p.evaluate(() => __game.world.decor.creamMeshes().map(m => { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map(v => +v.toFixed(2)); }))));
  // 5) 크림 위에 크림 추가 (첫 도폴 위)
  const before = (await decor()).length; const top = await p.evaluate(() => { const m = __game.world.decor.creamMeshes()[0]; const bb = new (m.geometry.boundingBox.constructor)().setFromObject(m); return { x: (bb.min.x + bb.max.x) / 2, z: (bb.min.z + bb.max.z) / 2 }; });
  c = await at(top.x, top.z); await a.down(c); await p.waitForTimeout(900); await a.up(); await p.waitForTimeout(500); await clip('5_stack');
  const stk = await p.evaluate(() => { const e = __game.state.dough.decor[__game.state.dough.decor.length - 1]; return e.pts[0].p[1]; }); ok((await decor()).length === before + 1 && stk > 0.5, `기존 크림 위에도 쌓임 (새 크림 시작 높이 y=${stk.toFixed(2)}, 빵 윗면보다 높음)`);
  // 6) 딸기: 크림 위 / 빵 중앙 / 가장자리 / 연속
  await tool('strawberry'); await p.waitForTimeout(200); c = await at(top.x, top.z); await a.down(c); await a.up(); await p.waitForTimeout(400);
  await a.down(await at(0.0, 0.0)); await a.up(); await p.waitForTimeout(200); await a.down(await at(R * 0.8, 0.1)); await a.up(); await p.waitForTimeout(200); await a.down(await at(-R * 0.72, -0.3)); await a.up(); await p.waitForTimeout(200); await a.down(await at(0.2, -R * 0.7)); await a.up(); await p.waitForTimeout(500); await clip('6_strawberry');
  // 딸기 접지 검사: 각 딸기의 가장 낮은 점이 놓인 표면의 접평면(법선 방향)에서 얼마나 떨어져 있는가
  const gap = await p.evaluate(() => { const g = __game, L = g.world.decor, V = g.world.dough.group.position.constructor, res = [];
    for (const e of g.state.dough.decor) { if (e.type !== 'strawberry') continue; const m = L.map.get(e.id).obj, s = e.local ? { p: new V(...e.local.p), n: new V(...e.local.n).normalize() } : L.surface(e.bind); m.updateMatrix(); const pos = m.geometry.attributes.position; let low = 1e9;
      for (let i = 0; i < pos.count; i += 2) { const v = new V(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m.matrix); low = Math.min(low, v.sub(s.p).dot(s.n)); } res.push(+low.toFixed(3)); } return res; });
  console.log('  딸기 최저점의 표면 접평면 거리(음수=살짝 눌림):', JSON.stringify(gap)); ok(gap.length >= 3 && gap.every(v => v < 0.005 && v > -0.08), '딸기 모두 표면에 닿아 살짝 눌려 안착 (공중부양/깊은 박힘 없음)');
  // 7) 되돌리기 / 회전 / 저장
  const n0 = (await decor()).length; await p.click('#dc-undo'); await p.waitForTimeout(300); ok((await decor()).length === n0 - 1, '되돌리기 동작');
  await p.click('#btn-next'); await p.waitForTimeout(1600); await p.screenshot({ path: path.join(ROOT, 'screenshot', 'cream_7_result.png') });
  await a.down({ x: 195, y: 400 }); for (let i = 1; i <= 12; i++) { await a.move({ x: 195 + i * 12, y: 400 }); await p.waitForTimeout(20); } await a.up(); await p.waitForTimeout(500); await p.screenshot({ path: path.join(ROOT, 'screenshot', 'cream_8_rotated.png') });
  await p.click('#btn-save'); await p.waitForTimeout(2500); const img = await p.evaluate(() => { const i = document.getElementById('img-prev'); return i && i.src ? i.naturalWidth + 'x' + i.naturalHeight : null; }); ok(!!img, '이미지 저장 (' + img + ')');
  ok(a.errs.length === 0, '페이지 오류 없음 (' + a.errs.length + ')'); console.log(K.fails ? '실패 ' + K.fails : '통과'); await b.close(); process.exit(K.fails ? 1 : 0);
})();
