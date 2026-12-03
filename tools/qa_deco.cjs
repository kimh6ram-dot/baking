'use strict';
// 꾸미기 검증: 펜 연속성/표면 밀착/굵기, 토핑 배치 규칙, 반복 배치·되돌리기·메모리.  node tools/qa_deco.cjs
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.env.QA_URL || 'http://localhost:5173/';
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })).newPage();
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto(URL); await p.waitForTimeout(800); await p.click('#btn-start'); await p.waitForTimeout(500); await p.evaluate(() => __game.stage.debugFill(__game.ctx, 'plain'));
  await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await p.click('#btn-next'); await p.waitForTimeout(700);
  await p.evaluate(() => { __game.state.dough.knead = 1; }); await p.click('#btn-next'); await p.waitForTimeout(700);
  await p.click('[data-shape="round"]'); await p.waitForTimeout(700); { const c = await (await p.$('#gl')).boundingBox(); await p.mouse.click(c.x + c.width / 2, c.y + c.height / 2); } await p.waitForTimeout(1800);
  await p.click('#btn-next'); await p.waitForTimeout(800); await p.waitForFunction(() => __game.state.dough.bake > 0.05, null, { timeout: 8000 });
  await p.evaluate(() => { __game.state.dough.bake = 0.6; __game.state.dough.ferment = 1; }); await p.waitForTimeout(500); await p.click('#btn-next'); await p.waitForTimeout(1300);
  console.log('stage', await p.evaluate(() => __game.state.stageIndex), '(5=꾸미기)');
  await p.evaluate(() => {
    const g = __game, ctx = g.ctx; const H = window.H = { t: 0 };
    H.proj = (x, y, z) => { const c = g.engine.camera, v = c.position.clone().set(x, y, z).project(c), r = g.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; };
    H.ev = (x, y) => ({ clientX: x, clientY: y, getCoalescedEvents: () => [] });
    H.frame = (dt = 0.016) => { H.t += dt; g.frame(dt, H.t); };
    H.tool = id => { document.querySelector(`#panel [data-tool="${id}"]`).click(); H.frame(); };
    H.stroke = (pts, frames = 1) => { const st = g.stage; st.pointer.down(ctx, H.ev(pts[0][0], pts[0][1])); for (let i = 1; i < pts.length; i++) { st.pointer.move(ctx, H.ev(pts[i][0], pts[i][1])); for (let k = 0; k < frames; k++) H.frame(); } st.pointer.up(ctx, H.ev(0, 0)); H.frame(); };
    H.tap = (x, y) => { const st = g.stage; st.pointer.down(ctx, H.ev(x, y)); H.frame(); st.pointer.up(ctx, H.ev(x, y)); H.frame(); };
    const b = g.state.dough.body; let R = 0, cx = 0, cz = 0, n = 0; for (let i = 0; i < b.topo.n; i++) if (b.topo.top[i] && b.P[i * 3 + 1] > 0.03) { cx += b.P[i * 3]; cz += b.P[i * 3 + 2]; n++; } cx /= n; cz /= n;
    for (let i = 0; i < b.topo.n; i++) if (b.topo.top[i] && b.P[i * 3 + 1] > 0.03) R = Math.max(R, Math.hypot(b.P[i * 3] - cx, b.P[i * 3 + 2] - cz)); H.R = R; H.cx = cx; H.cz = cz;
  });
  const info = await p.evaluate(() => ({ R: +H.R.toFixed(2), cx: +H.cx.toFixed(2), cz: +H.cz.toFixed(2) })); console.log('bread', JSON.stringify(info));

  console.log('=== 펜: 빠른 손글씨(큰 간격 이동) ===');
  const res = await p.evaluate(() => {
    H.tool('choco'); const out = [], R = H.R * 0.62, cx = H.cx, cz = H.cz, rng = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    // 글자 비슷한 획 12개: 지그재그 + 곡선, 점 사이 간격이 큼(빠른 드래그)
    for (let k = 0; k < 12; k++) {
      const pts = []; const n = 14 + Math.floor(rng() * 10), ox = (rng() - 0.5) * R * 1.4, oz = (rng() - 0.5) * R * 1.4;
      for (let i = 0; i < n; i++) { const t = i / (n - 1); const x = cx + ox + (t - 0.5) * R * 0.9, z = cz + oz + Math.sin(t * 9 + k) * R * 0.25; const s = H.proj(x, 0.3, z); pts.push([s.x, s.y]); }
      H.stroke(pts);
    }
    const L = __game.world.decor, d = __game.state.dough, strokes = d.decor.filter(e => e.kind === 'stroke');
    let maxGap = 0, pts = 0, lowest = 9, highest = -9, bad = 0;
    for (const e of strokes) {
      pts += e.pts.length; let prev = null;
      for (const bnd of e.pts) { const s = L.surface(bnd); if (prev) maxGap = Math.max(maxGap, prev.distanceTo(s.p)); prev = s.p.clone(); }
      // 튜브 정점의 표면 대비 높이 (가장 가까운 바인딩점의 법선 기준)
      const rec = L.map.get(e.id); if (!rec) { bad++; continue; }
      const tube = rec.obj.children.find(c => c.geometry && c.geometry.type === 'TubeGeometry'); if (!tube) continue;
      const pos = tube.geometry.attributes.position, sf = e.pts.map(bnd => L.surface(bnd, new tube.position.constructor(), new tube.position.constructor()));
      for (let i = 0; i < pos.count; i += 13) {
        const v = tube.position.clone().set(pos.getX(i), pos.getY(i), pos.getZ(i)); if (![v.x, v.y, v.z].every(isFinite)) { bad++; continue; }
        let best = 1e9, bi = 0; sf.forEach((q, k) => { const dd = q.p.distanceTo(v); if (dd < best) { best = dd; bi = k; } });
        const h = v.clone().sub(sf[bi].p).dot(sf[bi].n); lowest = Math.min(lowest, h); highest = Math.max(highest, h);
      }
    }
    return { strokes: strokes.length, storedPoints: pts, maxGapBetweenStoredPoints: +maxGap.toFixed(3), radius: 0.045, tubeLowestVsSurface: +lowest.toFixed(3), tubeHighestVsSurface: +highest.toFixed(3), badVerts: bad };
  });
  console.log(JSON.stringify(res));
  console.log('  → 점 간격 ≤0.06(끊김 없음):', res.maxGapBetweenStoredPoints <= 0.06, '| 묻힘 ≤ 반지름:', res.tubeLowestVsSurface >= -0.05, '| 뜸 ≤ 2.2r:', res.tubeHighestVsSurface <= 0.1);
  // 빵 바깥으로 지나가는 선: 바깥 구간엔 그려지지 않는다
  const out = await p.evaluate(() => { const n0 = __game.state.dough.decor.length, R = H.R, a = H.proj(H.cx - R - 1, 0.3, H.cz), c = H.proj(H.cx + R + 1, 0.3, H.cz), pts = []; for (let i = 0; i <= 40; i++) pts.push([a.x + (c.x - a.x) * i / 40, a.y + (c.y - a.y) * i / 40]); H.stroke(pts); const e = __game.state.dough.decor[n0]; let maxR = 0; for (const bnd of e.pts) { const s = __game.world.decor.surface(bnd); maxR = Math.max(maxR, Math.hypot(s.p.x - H.cx, s.p.z - H.cz)); } return { added: __game.state.dough.decor.length - n0, maxRadiusOfPoints: +maxR.toFixed(2), breadRadius: +R.toFixed(2) }; });
  console.log('빵을 완전히 가로질러 그은 선 →', JSON.stringify(out), '(선의 모든 점이 빵 반경 안)');
  console.log('짤주머니 표시 중/후:', await p.evaluate(() => { const L = __game.world.decor; const st = __game.stage, a = H.proj(H.cx, 0.3, H.cz); st.pointer.down(__game.ctx, H.ev(a.x, a.y)); H.frame(); const shown = L.bag.g.visible; st.pointer.up(__game.ctx, H.ev(0, 0)); H.frame(); return { whileDown: shown, afterUp: L.bag.g.visible }; }));

  console.log('=== 토핑 반복 배치 ===');
  const top = await p.evaluate(() => {
    const d = __game.state.dough, L = __game.world.decor, before = d.decor.length; let attempts = 0; const rng = (() => { let s = 11; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    for (const t of ['strawberry', 'chip', 'blueberry']) { H.tool(t); for (let i = 0; i < 20; i++) { const a = rng() * 6.283, r = rng() * (H.R + 1.2); const s = H.proj(H.cx + Math.cos(a) * r, 0.3, H.cz + Math.sin(a) * r); H.tap(s.x, s.y); attempts++; } }
    const items = d.decor.slice(before).filter(e => e.kind === 'item');
    let sideOrOut = 0, minNy = 9, floating = 0, maxR = 0;
    for (const e of items) { const s = L.surface(e.bind); minNy = Math.min(minNy, s.n.y); if (s.n.y < 0.3) sideOrOut++; maxR = Math.max(maxR, Math.hypot(s.p.x - H.cx, s.p.z - H.cz)); }
    return { taps: attempts, itemsPlaced: items.length, minNormalY: +minNy.toFixed(2), onSideWall: sideOrOut, farthestFromCenter: +maxR.toFixed(2), breadRadius: +H.R.toFixed(2), meshes: L.group.children.length };
  });
  console.log(JSON.stringify(top), '→ 옆면 배치 0:', top.onSideWall === 0, '| 모두 빵 위:', top.farthestFromCenter <= top.breadRadius + 0.02);
  console.log('스프링클:', await p.evaluate(() => { H.tool('sprinkle'); const a = H.proj(H.cx - 0.6, 0.3, H.cz), c = H.proj(H.cx + 0.6, 0.3, H.cz), pts = []; for (let i = 0; i <= 25; i++) pts.push([a.x + (c.x - a.x) * i / 25, a.y + (c.y - a.y) * i / 25]); H.stroke(pts); return __game.world.decor.counts(); }));

  console.log('=== 되돌리기/초기화/메모리 ===');
  const mem = await p.evaluate(() => { const r = __game.engine.renderer.info.memory, d = __game.state.dough, before = { geo: r.geometries, items: d.decor.length }; let undo = 0; while (d.decor.length) { document.getElementById('dc-undo').click(); undo++; H.frame(); if (undo > 400) break; } H.frame(); H.frame(); return { before, undoClicks: undo, remaining: d.decor.length, geoAfter: r.geometries, children: __game.world.decor.group.children.length, counts: __game.world.decor.counts() }; });
  console.log(JSON.stringify(mem));
  await b.close();
})();
