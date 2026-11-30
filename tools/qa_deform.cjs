'use strict';
// 정점 변형 QA: node tools/qa_deform.cjs  (dev 서버 5173 또는 preview 4173)
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.env.QA_URL || 'http://localhost:5173/';
const shot = (p, n) => p.screenshot({ path: path.join(ROOT, 'screenshot', n + '.png') });
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5 })).newPage();
  p.on('pageerror', e => console.log('PAGEERR', e.message)); p.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  await p.goto(URL); await p.waitForTimeout(800); await p.click('#btn-start');
  for (const id of ['flour', 'flour', 'flour', 'milk', 'milk', 'choco', 'choco', 'raisin']) await p.click(`.ing[data-id="${id}"]`);
  await p.evaluate(() => { __game.state.dough.mix = 1; __game.state.dough.mixed = true; });
  await p.waitForTimeout(500);
  const toScreen = (x, y, z) => p.evaluate(([x, y, z]) => { const c = __game.engine.camera, v = c.position.clone().set(x, y, z).project(c), r = __game.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }, [x, y, z]);
  const info = () => p.evaluate(() => { const b = __game.state.dough.body; if (!b) return null; b.volumeAreas(false); const P = b.P; let bad = 0, maxY = 0; for (let i = 0; i < P.length; i++) { if (!isFinite(P[i])) bad++; } for (let i = 1; i < P.length; i += 3) maxY = Math.max(maxY, P[i]); return { V: +b.stats.V.toFixed(3), V0: +b.V0.toFixed(3), ratio: +(b.stats.V / b.V0).toFixed(3), avgCm: +b.thicknessCm.toFixed(2), maxY: +maxY.toFixed(2), bad }; });
  await p.click('#btn-next'); await p.waitForTimeout(1200);       // → 치대기 (freeze)
  console.log('frozen', await info()); await shot(p, 'd0_frozen');

  // 비접촉 영역 불변 검증용 스냅샷
  const before = await p.evaluate(() => Array.from(__game.state.dough.body.P));
  const R = await p.evaluate(() => __game.world.dough.dims.R);
  const c = await toScreen(R * 0.45, 0.5, 0.0);
  await p.mouse.move(c.x, c.y); await p.mouse.down(); await p.waitForTimeout(1800); await shot(p, 'd1_pressed');
  console.log('pressed(hold)', await info());
  await p.mouse.up(); await p.waitForTimeout(900); await shot(p, 'd2_released');
  console.log('released', await info());
  const far = await p.evaluate(([before, cx]) => { const P = __game.state.dough.body.P; let maxFar = 0, maxNear = 0; for (let i = 0; i < P.length / 3; i++) { const d = Math.hypot(before[i * 3] - cx, before[i * 3 + 2]); const m = Math.hypot(P[i * 3] - before[i * 3], P[i * 3 + 1] - before[i * 3 + 1], P[i * 3 + 2] - before[i * 3 + 2]); if (d > 1.8) maxFar = Math.max(maxFar, m); else maxNear = Math.max(maxNear, m); } return { maxFar: +maxFar.toFixed(4), maxNear: +maxNear.toFixed(3) }; }, [before, R * 0.45]);
  console.log('far-from-contact max move (0이어야 함):', far);

  // 드래그
  const a1 = await toScreen(-R * 0.4, 0.5, 0.1), a2 = await toScreen(R * 0.4, 0.5, 0.3);
  await p.mouse.move(a1.x, a1.y); await p.mouse.down(); await p.mouse.move(a2.x, a2.y, { steps: 40 }); await p.mouse.up(); await p.waitForTimeout(800);
  await shot(p, 'd3_dragged'); console.log('dragged', await info());
  for (let k = 0; k < 6; k++) { await p.mouse.move(a1.x, a1.y + k * 6); await p.mouse.down(); await p.mouse.move(a2.x, a2.y - k * 4, { steps: 30 }); await p.mouse.up(); }
  await p.waitForTimeout(600); console.log('after more kneading', await info(), 'knead', await p.evaluate(() => __game.state.dough.knead));
  await p.evaluate(() => { __game.state.dough.knead = 1; }); await p.waitForTimeout(300);

  // 밀기
  await p.click('#btn-next'); await p.waitForTimeout(1200); console.log('roll start', await info()); await shot(p, 'd4_roll0');
  const chipsBefore = await p.evaluate(() => __game.world.dough.solidMeshes.filter((m, i) => __game.state.dough.solids[i].type === 'choco').slice(0, 3).map(m => m.position.toArray().map(v => +v.toFixed(2))));
  const cy = await toScreen(0, 0.3, 0);
  // 반죽 왼쪽 절반만 1회 밀기 → 오른쪽(안 지난 곳)이 평평해지면 안 됨
  const rl = await p.evaluate(() => __game.state.dough.body.P.slice()); const pre = Array.from(rl);
  const s1 = await toScreen(-R * 1.3, 0.1, -0.9), s2 = await toScreen(-R * 1.3, 0.1, 0.9);
  await p.mouse.move(s1.x, s1.y); await p.mouse.down(); await p.mouse.move(s2.x, s2.y, { steps: 30 }); await p.mouse.up(); await p.waitForTimeout(500);
  await shot(p, 'd5_roll1pass'); console.log('1 pass', await info());
  const untouched = await p.evaluate(([pre, R]) => { const P = __game.state.dough.body.P; let far = 0, near = 0; const x0 = -1.3 * R - 1.1, x1 = -1.3 * R + 1.1; for (let i = 0; i < P.length / 3; i++) { const x = pre[i * 3], z = pre[i * 3 + 2]; const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(Math.abs(z) - 1.0, 0); const d = Math.hypot(dx, dz); const m = Math.abs(P[i * 3 + 1] - pre[i * 3 + 1]) + Math.hypot(P[i * 3] - pre[i * 3], P[i * 3 + 2] - pre[i * 3 + 2]); if (d > 1.3) far = Math.max(far, m); else near = Math.max(near, m); } return { 경로에서_1_3이상_떨어진_정점_최대변화: +far.toFixed(4), 경로_근처_최대변화: +near.toFixed(3) }; }, [pre, R]);
  console.log('roll 1 pass locality:', untouched);
  // 전체 밀기
  for (let pass = 0; pass < 9; pass++) {
    const zs = -1.3 + pass * 0.33, xa = await toScreen(-2.4, 0.1, zs), xb = await toScreen(2.4, 0.1, zs);
    await p.mouse.move(xa.x, xa.y); await p.mouse.down(); await p.mouse.move(xb.x, xb.y, { steps: 30 }); await p.mouse.up();
    if (pass === 4) { await p.waitForTimeout(300); await shot(p, 'd6_roll_mid'); console.log('mid', await info()); }
  }
  await p.waitForTimeout(600); await shot(p, 'd7_rolled'); console.log('rolled', await info(), 'meter:', await p.evaluate(() => document.getElementById('meters').innerText.replace(/\n/g, ' ')));
  const chipsAfter = await p.evaluate(() => __game.world.dough.solidMeshes.filter((m, i) => __game.state.dough.solids[i].type === 'choco').slice(0, 3).map(m => m.position.toArray().map(v => +v.toFixed(2))));
  console.log('chips before', JSON.stringify(chipsBefore), '\nchips after ', JSON.stringify(chipsAfter));
  console.log('next enabled', await p.evaluate(() => !document.getElementById('btn-next').disabled));

  // 단계 전환 후에도 반죽 유지 + 되돌리기
  await p.evaluate(() => { window.__sig = Array.from(__game.state.dough.body.P.slice(0, 60)).join(); });
  await p.click('#btn-next'); await p.waitForTimeout(900);
  console.log('shape stage keeps verts:', await p.evaluate(() => Array.from(__game.state.dough.body.P.slice(0, 60)).join() === window.__sig));
  await p.click('.ing[data-shape="star"]'); await p.waitForTimeout(900); await shot(p, 'd8_star');
  await p.click('#btn-prev'); await p.waitForTimeout(900);
  console.log('back to roll keeps rolled dough:', await p.evaluate(() => Array.from(__game.state.dough.body.P.slice(0, 60)).join() === window.__sig), await info());
  await b.close();
})();
