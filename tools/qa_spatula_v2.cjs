'use strict';
// 스패출러 검수(P7): 선택만으로 형태 불변, 누르지 않은 이동·클릭 불변, 접촉 영역만 변형, 부피 보존, 헤드 관통/사라짐 없음, 전면 도포, 시점 전환, 재작업, 되돌리기.
// QA_URL=http://localhost:5300/ node tools/qa_spatula_v2.cjs
const path = require('path'); const L = require('./qa_lib.cjs'); const c = L.makeChecker();
(async () => {
  const b = await L.launch(); const a = await L.open(b, { w: 1000, h: 800 }); const p = a.p;
  await p.evaluate(() => { __showcase.buildShowcaseBody(__game.ctx); __game.goTo(6, true); }); await p.waitForTimeout(2500);
  const scr = (x, z) => L.surfScr(p, x, z);
  const tool = async id => { await p.click(`[data-tool="${id}"]`); await p.waitForTimeout(150); };
  const view = async id => { await p.evaluate(id => { const e = __game.engine, az = id === 'back' ? Math.PI : 0, pitch = id === 'top' ? 82 : id === 'back' ? 55 : 60; e.orbitBy(az - e.orbitAzT, (pitch - 60) - e.orbitPitchT); }, id); await p.waitForTimeout(900); };
  const clip = { x: 220, y: 130, width: 560, height: 470 };
  const shot = n => p.screenshot({ path: path.join(L.ROOT, 'screenshot', 'sp_' + n + '.png'), clip });
  // 크림 상태 지문 + 총량(두께층 + 실린 크림 + 아직 눌리지 않은 짠 크림)
  const state = () => p.evaluate(() => {
    const g = __game, D = g.world.decor, ic = D.icing, top = new Map(); let hash = 0, piped = 0, C = 0, flat = 0, below = 0;
    for (let i = 0; i < ic.n; i++) C += ic.C[i];
    for (const e of g.state.dough.decor) { if (e.kind !== 'cream') continue; const rec = D.map.get(e.id); if (!rec) continue; const geo = rec.obj.children[0].geometry, P = geo.attributes.position.array, O = geo.userData.orig;
      for (let i = 0; i < P.length; i++) { hash = (hash + P[i] * ((i % 97) + 1)) % 100000; if (i % 3 === 1 && O[i] - P[i] > 1e-4) below++; }
      for (const [q, h] of ic.creamHeights(O)) if (!(e.flat && e.flat[q])) top.set(q, Math.max(h, top.get(q) || 0)); flat += e.flat ? Object.keys(e.flat).length : 0; }
    for (const [q, h] of top) piped += Math.max(0, h - ic.C[q]);
    return { hash: +hash.toFixed(3), C: +C.toFixed(2), load: +ic.load.toFixed(2), piped: +piped.toFixed(2), total: +(C + ic.load + piped).toFixed(2), flat, moved: below };
  });
  // 헤드 상태: 보임 여부 + 칼날 정점 중 표면 아래로 들어간 비율(위에서 수직 레이)
  const head = () => p.evaluate(() => {
    const g = __game, D = g.world.decor, s = D.sbag; if (!s.g.visible) return { visible: false };
    s.g.updateMatrixWorld(true); const blade = s.g.children[0], P = blade.geometry.attributes.position, V = g.engine.camera.position.constructor, rc = new (g.engine.ray.constructor)(), tg = [g.world.dough.mesh, g.world.paper, ...D.creamMeshes()];
    let n = 0, pen = 0, worst = 0; for (let i = 0; i < P.count; i += 2) { const v = new V(P.getX(i), P.getY(i), P.getZ(i)); if (v.y > 0.55) continue; v.applyMatrix4(blade.matrixWorld); rc.set(new V(v.x, 6, v.z), new V(0, -1, 0)); const h = rc.intersectObjects(tg, false)[0]; if (!h) continue; n++; const d = h.point.y - v.y; if (d > 0.02) { pen++; worst = Math.max(worst, d); } }
    const q = new V(0, 0, 0).applyMatrix4(s.g.matrixWorld).project(g.engine.camera), t = new V(0, 0.64, 0).applyMatrix4(s.g.children[1].matrixWorld).project(g.engine.camera);
    return { visible: true, n, pen, worst: +worst.toFixed(3), onscreen: Math.max(Math.abs(q.x), Math.abs(q.y), Math.abs(t.x), Math.abs(t.y)) < 1, up: +new V(0, 0, 1).applyQuaternion(s.g.quaternion).y.toFixed(2) };
  });
  const heads = [];
  const drag = async (pts, rec = true) => { await a.down(await scr(...pts[0])); for (const q of pts.slice(1)) { const s = await scr(...q); await p.mouse.move(s.x, s.y, { steps: 3 }); await p.waitForTimeout(30); if (rec) heads.push(await head()); } await a.up(); await p.waitForTimeout(150); };
  const line = (x0, z0, x1, z1, n = 8) => Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n]);

  // 1) 소용돌이로 짜기 + 별도 장식
  await tool('cream'); const spiral = Array.from({ length: 60 }, (_, i) => { const t = i / 59 * Math.PI * 4, r = 0.08 + 0.34 * i / 59; return [Math.cos(t) * r, Math.sin(t) * r]; }); await drag(spiral, false);
  { const q = await scr(0.05, -0.6); await a.down(q); await p.waitForTimeout(600); await a.up(); } await p.waitForTimeout(600); await shot('1_piped');
  const s0 = await state();
  // 2~3) 선택만
  await tool('spatula'); await p.waitForTimeout(500); await shot('2_selected'); const s1 = await state();
  c.ok(s1.hash === s0.hash && s1.C === s0.C, `스패출러 선택만: 크림 불변 (${s0.hash}/${s0.C} → ${s1.hash}/${s1.C})`);
  // 4~5) 누르지 않고 이동, 클릭만
  for (const [x, z] of spiral.filter((_, i) => i % 6 === 0)) { const q = await scr(x, z); await p.mouse.move(q.x, q.y, { steps: 3 }); await p.waitForTimeout(60); heads.push(await head()); }
  await shot('3_hover'); const s2 = await state(); c.ok(s2.hash === s0.hash && s2.C === s0.C && (await head()).visible, '누르지 않고 이동: 도구만 따라가고 크림 불변');
  { const q = await scr(0.2, 0.1); await a.down(q); await p.waitForTimeout(300); await a.up(); await p.waitForTimeout(300); } const s3 = await state(); c.ok(s3.hash === s0.hash && s3.C === s0.C, '클릭만: 크림 불변');
  await tool('choco'); await tool('spatula'); const s4 = await state(); c.ok(s4.hash === s0.hash && s4.C === s0.C, '다른 도구 → 다시 스패출러: 불변');
  // 6~7) 한쪽만
  await drag(line(0.05, 0.3, 0.45, 0.3)); await shot('4_oneside'); const s5 = await state();
  c.ok(s5.flat > 0 && s5.hash !== s0.hash, `한쪽 드래그: 닿은 칸 ${s5.flat}개 눌림`);
  c.ok(await p.evaluate(() => { const D = __game.world.decor, e = __game.state.dough.decor.find(q => q.kind === 'cream'), geo = D.map.get(e.id).obj.children[0].geometry, P = geo.attributes.position.array, O = geo.userData.orig; for (let v = 0; v < O.length; v += 3) if (O[v + 2] < -0.05 && Math.abs(P[v + 1] - O[v + 1]) > 1e-4) return false; return true; }), '지나가지 않은 반대쪽 크림은 원래 모양');
  c.ok(Math.abs(s5.total - s0.total) < s0.total * 0.12, `부피 보존: ${s0.total} → ${s5.total}`);
  await p.click('#dc-undo'); await p.waitForTimeout(500); const u = await state(); c.ok(u.hash === s0.hash && u.C === s0.C && u.flat === 0, '되돌리기: 짠 크림 모양까지 복원');
  // 8) 윗면 전체
  await tool('cream'); for (const [x, z] of [[0, 0], [0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.35], [0.35, 0.35], [-0.35, 0.35], [-0.35, -0.35], [0.35, -0.35]]) { const q = await scr(x, z); await a.down(q); await p.waitForTimeout(600); await a.up(); await p.waitForTimeout(60); }
  await p.waitForTimeout(500); const f0 = await state(); await tool('spatula'); await view('top');
  for (let k = 0; k < 7; k++) await drag(line(-0.62, -0.55 + k * 0.18, 0.62, -0.55 + k * 0.18)); await shot('5_top1'); const f1 = await state();
  for (let k = 0; k < 7; k++) await drag(line(-0.55 + k * 0.18, 0.62, -0.55 + k * 0.18, -0.62)); await shot('6_top2'); const f2 = await state();
  c.ok(Math.abs(f2.total - f0.total) < f0.total * 0.15, `전면 도포 부피 보존: ${f0.total} → ${f1.total} → ${f2.total}`);
  const rough = () => p.evaluate(() => { const ic = __game.world.decor.icing; let s = 0, n = 0, mx = 0; for (let q = 81; q < ic.n - 81; q++) { if (ic.C[q] < 0.012) continue; mx = Math.max(mx, ic.C[q]); for (const r of [q + 1, q + 80]) if (ic.C[r] >= 0.012) { s += Math.abs(ic.C[q] - ic.C[r]); n++; } } return { diff: +(s / Math.max(1, n)).toFixed(4), max: +mx.toFixed(3) }; });
  const r1 = await rough(); for (let k = 0; k < 7; k++) await drag(line(0.62, -0.55 + k * 0.18, -0.62, -0.55 + k * 0.18), false); const r2 = await rough();
  c.ok(r2.diff <= r1.diff * 1.1 && r2.max < 0.3, `반복할수록 고르게: 이웃 높이차 ${r1.diff} → ${r2.diff}, 최대 두께 ${r2.max}`);
  // 9, 11) 측면·하단 + 앞/뒤 시점
  for (const v of ['front', 'back']) { await view(v); const s = v === 'back' ? -1 : 1; for (let k = 0; k < 9; k++) { const g = (k / 8) * Math.PI + (v === 'back' ? Math.PI : 0); await drag(line(Math.cos(g) * 0.35, Math.sin(g) * 0.35, Math.cos(g) * 0.84, Math.sin(g) * 0.84, 6)); } await drag(Array.from({ length: 17 }, (_, i) => { const g = (i / 16) * Math.PI + (v === 'back' ? Math.PI : 0); return [Math.cos(g) * 0.78, Math.sin(g) * 0.78]; })); const q = await scr(0.1, 0.5 * s); await p.mouse.move(q.x, q.y); await p.waitForTimeout(300); await L.shot(p, 'sp_7_' + v); }
  // 12) 추가로 짜고 다시 펴 바르기
  await view('front'); await tool('cream'); await drag(line(-0.3, 0, 0.3, 0, 10), false); await p.waitForTimeout(400); const g0 = await state(); await tool('spatula'); await shot('8_repipe'); await drag(line(-0.45, 0, 0.45, 0)); await drag(line(0.45, 0.08, -0.45, 0.08)); await shot('9_respread'); const g1 = await state();
  c.ok(g1.flat > 0 && Math.abs(g1.total - g0.total) < g0.total * 0.12, `추가 크림 다시 펴기: ${g0.total} → ${g1.total}`);
  const vis = heads.filter(h => h.visible), pen = vis.filter(h => h.pen > h.n * 0.1);
  c.ok(vis.length >= heads.length * 0.98, `조작 중 도구 표시 ${vis.length}/${heads.length}`);
  c.ok(pen.length <= vis.length * 0.05, `헤드가 10% 넘게 파묻힌 프레임 ${pen.length}/${vis.length} (최대 깊이 ${Math.max(0, ...vis.map(h => h.worst))})`);
  c.ok(vis.every(h => h.onscreen), `머리·손잡이 끝이 화면 안 ${vis.filter(h => h.onscreen).length}/${vis.length}`);
  c.ok(vis.every(h => h.up > 0.2), `넓은 면이 위/바깥을 향함(뒤집힘 없음), 최소 ${Math.min(...vis.map(h => h.up))}`);
  // 13) 결과
  await p.click('#btn-next'); await p.waitForTimeout(2500); await L.shot(p, 'sp_10_result');
  c.ok(a.errs.length === 0, '페이지 오류 없음 ' + a.errs.join('|'));
  await b.close(); console.log('fails', c.fails); process.exit(c.fails ? 1 : 0);
})();
