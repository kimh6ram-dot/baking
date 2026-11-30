'use strict';
// 반죽 변형 안정성 스트레스 테스트: node tools/stress_dough.cjs  (dev 서버 5173)
// 실제 단계 핸들러(pointer.down/move/up + update)를 합성 이벤트로 매우 공격적으로 호출하고 메시 건강도를 측정한다.
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.env.QA_URL || 'http://localhost:5173/';
const shot = (p, n) => p.screenshot({ path: path.join(ROOT, 'screenshot', n + '.png') });

(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })).newPage();
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto(URL); await p.waitForTimeout(800); await p.click('#btn-start'); await p.waitForTimeout(1200); await p.evaluate(() => __game.stage.debugFill(__game.ctx, 'plain'));
  await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await p.click('#btn-next'); await p.waitForTimeout(900);

  // 페이지 안에 하네스 설치
  await p.evaluate(() => {
    const H = window.H = {};
    const g = __game, ctx = g.ctx, body = () => g.state.dough.body;
    H.t = 0; H.rng = (() => { let s = 12345; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    H.rest = null;
    H.captureRest = () => { { const b = body(), I = b.topo.index, P = b.P, m = new Map(); for (let t = 0; t < I.length; t += 3) for (const [u, v] of [[I[t], I[t + 1]], [I[t + 1], I[t + 2]], [I[t + 2], I[t]]]) { const k = u < v ? u * 100000 + v : v * 100000 + u; if (!m.has(k)) m.set(k, Math.hypot(P[u * 3] - P[v * 3], P[u * 3 + 2] - P[v * 3 + 2])); } H.restXZ = m; } const b = body(), I = b.topo.index, P = b.P, m = new Map(); for (let t = 0; t < I.length; t += 3) for (const [u, v] of [[I[t], I[t + 1]], [I[t + 1], I[t + 2]], [I[t + 2], I[t]]]) { const k = u < v ? u * 100000 + v : v * 100000 + u; if (!m.has(k)) m.set(k, Math.hypot(P[u * 3] - P[v * 3], P[u * 3 + 1] - P[v * 3 + 1], P[u * 3 + 2] - P[v * 3 + 2])); } H.rest = m; };
    H.metrics = () => {
      const b = body(), P = b.P, E = b.E, t = b.topo, I = t.index, n = t.n; let nan = 0, maxY = 0, minY = 9, ext = 0, maxXZ = 0;
      for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) if (!isFinite(P[i * 3 + k]) || !isFinite(E[i * 3 + k])) nan++; const y = P[i * 3 + 1] + E[i * 3 + 1]; maxY = Math.max(maxY, y); minY = Math.min(minY, y); maxXZ = Math.max(maxXZ, Math.abs(P[i * 3]), Math.abs(P[i * 3 + 2])); }
      // 윗면 삼각형 뒤집힘 (xz 투영 면적 부호)
      let flipped = 0, topT = 0; for (let q = 0; q < t.topTris.length; q++) { const k = t.topTris[q], a = I[k] * 3, bb = I[k + 1] * 3, c = I[k + 2] * 3; const ny = (P[bb + 2] - P[a + 2]) * (P[c] - P[a]) - (P[bb] - P[a]) * (P[c + 2] - P[a + 2]); topT++; if (ny <= 1e-7) flipped++; }
      // 윗면 간선: 수평(xz) 길이의 초기 대비 배율 + 최대 경사(스파이크성)  (림의 수직 벽 간선은 제외)
      let maxStretch = 0, over3 = 0, maxSlope = 0; const seen = new Set();
      for (let q = 0; q < I.length; q += 3) for (const [u, v] of [[I[q], I[q + 1]], [I[q + 1], I[q + 2]], [I[q + 2], I[q]]]) { if (!t.top[u] || !t.top[v]) continue; const k = u < v ? u * 100000 + v : v * 100000 + u; if (seen.has(k)) continue; seen.add(k); const xz = Math.hypot(P[u * 3] - P[v * 3], P[u * 3 + 2] - P[v * 3 + 2]), r0 = H.restXZ && H.restXZ.get(k); if (r0 > 0.02) { const s2 = xz / r0; if (s2 > maxStretch) maxStretch = s2; if (s2 > 3) over3++; } if (xz > 1e-3) maxSlope = Math.max(maxSlope, Math.abs(P[u * 3 + 1] - P[v * 3 + 1]) / xz); }
      // 스파이크: 이웃 평균 대비 높이 차
      let spike = 0; for (let i = 0; i < n; i++) { if (!t.top[i]) continue; let s = 0, c = 0; for (let k = t.nStart[i]; k < t.nStart[i + 1]; k++) { const j = t.nList[k]; if (t.top[j]) { s += P[j * 3 + 1]; c++; } } if (c) spike = Math.max(spike, Math.abs(P[i * 3 + 1] - s / c)); }
      b.volumeAreas(false); const arr = g.world.dough.arr; let arrNaN = 0, arrMaxY = 0; for (let i = 0; i < arr.length; i++) if (!isFinite(arr[i])) arrNaN++; for (let i = 1; i < arr.length; i += 3) arrMaxY = Math.max(arrMaxY, arr[i]);
      return { nan, arrNaN, maxY: +maxY.toFixed(2), arrMaxY: +arrMaxY.toFixed(2), minY: +minY.toFixed(3), maxXZ: +maxXZ.toFixed(2), flipped, topTris: topT, maxStretchXZ: +maxStretch.toFixed(2), topEdgesOver3x: over3, maxSlope: +maxSlope.toFixed(2), spike: +spike.toFixed(2), volRatio: +(b.stats.V / b.V0).toFixed(3), cm: +b.thicknessCm.toFixed(2) };
    };
    H.proj = (x, y, z) => { const c = g.engine.camera, v = c.position.clone().set(x, y, z).project(c), r = g.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; };
    H.ev = (x, y) => ({ clientX: x, clientY: y, movementX: 0, movementY: 0, getCoalescedEvents: () => [] });
    H.frame = (dt = 0.016) => { H.t += dt; g.frame(dt, H.t); };
    // 실제 스테이지 핸들러로 한 번의 스와이프 (점 간 간격 = speed 월드 단위, 매 이벤트 사이에 프레임 1회)
    H.swipe = (x0, z0, x1, z1, speed = 0.4, y = 0.3, frames = 1) => {
      const st = g.stage, a = H.proj(x0, y, z0), len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(len / speed));
      st.pointer.down(ctx, H.ev(a.x, a.y));
      for (let i = 1; i <= n; i++) { const f = i / n, s = H.proj(x0 + (x1 - x0) * f, y, z0 + (z1 - z0) * f); st.pointer.move(ctx, H.ev(s.x, s.y)); for (let k = 0; k < frames; k++) H.frame(); }
      st.pointer.up(ctx, H.ev(0, 0)); H.frame();
    };
    H.hold = (x, z, frames, y = 0.3) => { const st = g.stage, a = H.proj(x, y, z); st.pointer.down(ctx, H.ev(a.x, a.y)); for (let i = 0; i < frames; i++) H.frame(); st.pointer.up(ctx, H.ev(0, 0)); H.frame(); };
    H.tool = id => { document.querySelector(`#panel [data-tool="${id}"]`).click(); H.frame(); };
    H.radius = () => { const b = body(), P = b.P; let r = 0; for (let i = 0; i < b.topo.n; i++) if (b.topo.top[i] && P[i * 3 + 1] > 0.03) r = Math.max(r, Math.hypot(P[i * 3], P[i * 3 + 2])); return r; };
  });
  await p.evaluate(() => { H.captureRest(); });
  const M = label => p.evaluate(l => ({ label: l, ...H.metrics() }), label);
  const results = [await M('초기')];

  console.log('--- A. 손: 빠른 반복 드래그 (속도 0.4~1.2/이벤트) ---');
  await p.evaluate(() => { H.tool('hand'); for (let i = 0; i < 150; i++) { const r = H.rng, R = 1.4; H.swipe((r() - 0.5) * 2 * R, (r() - 0.5) * 2 * R, (r() - 0.5) * 2 * R, (r() - 0.5) * 2 * R, 0.4 + r() * 0.8, 0.3, 1); } });
  results.push(await M('A 드래그150')); await shot(p, 'stress_A');
  console.log('--- B. 가장자리 반복 누르기 ---');
  await p.evaluate(() => { H.tool('hand'); const R = H.radius(); for (let i = 0; i < 80; i++) { const a = H.rng() * 6.283; H.hold(Math.cos(a) * R * 0.92, Math.sin(a) * R * 0.92, 30 + Math.floor(H.rng() * 60)); } });
  results.push(await M('B 가장자리80')); await shot(p, 'stress_B');
  console.log('--- C. 손/밀대 반복 전환 ---');
  await p.evaluate(() => { for (let i = 0; i < 30; i++) { H.tool(i % 2 ? 'hand' : 'roll'); const r = H.rng; H.swipe((r() - 0.5) * 3, -1.4 + r() * 2.8, (r() - 0.5) * 3, -1.4 + r() * 2.8, 0.5, 0.3, 1); } });
  results.push(await M('C 전환30')); await shot(p, 'stress_C');
  console.log('--- D. 밀대로 최소 두께까지 ---');
  await p.evaluate(() => { H.tool('roll'); for (let pass = 0; pass < 60; pass++) { const R = Math.max(1.5, H.radius()); const x = -R + (pass % 12) / 11 * 2 * R; H.swipe(x, -R * 1.2, x, R * 1.2, 0.5, 0.3, 1); } });
  results.push(await M('D 밀기60'));
  await shot(p, 'stress_D');
  for (const r of results) console.log(JSON.stringify(r));
  await b.close();
})();
