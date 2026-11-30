'use strict';
// 모양 만들기 QA: node tools/qa_shape.cjs
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.env.QA_URL || 'http://localhost:5173/';
const shot = (p, n, clip) => p.screenshot({ path: path.join(ROOT, 'screenshot', n + '.png'), clip });
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5 })).newPage();
  p.on('pageerror', e => console.log('PAGEERR', e.message)); p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('CONSOLE', m.text()); });
  await p.goto(URL); await p.waitForTimeout(800); await p.click('#btn-start');
  for (const id of ['flour', 'flour', 'flour', 'milk', 'milk', 'cocoa', 'choco', 'choco', 'choco', 'raisin']) await p.click(`.ing[data-id="${id}"]`);
  await p.evaluate(() => { __game.state.dough.mix = 1; __game.state.dough.mixed = true; }); await p.waitForTimeout(400);
  await p.click('#btn-next'); await p.waitForTimeout(900);
  await p.evaluate(() => { __game.state.dough.knead = 1; }); await p.click('#btn-next'); await p.waitForTimeout(900);
  // 밀기: 프로그램으로 여러 번 통과시켜 얇게
  await p.evaluate(() => { const b = __game.state.dough.body; for (let pass = 0; pass < 22; pass++) for (let s = 0; s < 30; s++) b.rollAt(-1.8 + s * 0.12, -1.4 + pass * 0.13, 1, 0, 0.1, {}); b.measure(); });
  console.log('rolled cm', await p.evaluate(() => +__game.state.dough.body.thicknessCm.toFixed(2)), 'next', await p.evaluate(() => !document.getElementById('btn-next').disabled));
  const baseN = await p.evaluate(() => __game.state.dough.body.topo.n), chips0 = await p.evaluate(() => __game.state.dough.solids.length);
  await p.click('#btn-next'); await p.waitForTimeout(900);
  console.log('shape stage; icosphere verts', baseN, 'solids', chips0, 'panel buttons', await p.evaluate(() => document.querySelectorAll('#panel [data-shape]').length));
  await shot(p, 's0_rolled');

  const audit = () => p.evaluate(() => {
    const d = __game.state.dough, b = d.body, t = b.topo, I = t.index, edges = new Map();
    for (let k = 0; k < I.length; k += 3) for (const [u, v] of [[I[k], I[k + 1]], [I[k + 1], I[k + 2]], [I[k + 2], I[k]]]) { const key = u + ',' + v; edges.set(key, (edges.get(key) || 0) + 1); }
    let bad = 0; for (const [k, c] of edges) { const [u, v] = k.split(','); if (c !== 1 || edges.get(v + ',' + u) !== 1) bad++; }   // 모든 유향변이 반대 방향과 짝 = 닫힌 방향성 있는 입체
    let nan = 0; for (let i = 0; i < b.P.length; i++) if (!isFinite(b.P[i])) nan++;
    b.volumeAreas(false);
    let maxY = 0, minY = 9; for (let i = 0; i < t.n; i++) { maxY = Math.max(maxY, b.P[i * 3 + 1]); minY = Math.min(minY, b.P[i * 3 + 1]); }
    return { shape: d.shape, verts: t.n, tris: I.length / 3, nonManifoldEdges: bad, nan, V: +b.stats.V.toFixed(3), avgCm: +b.thicknessCm.toFixed(2), maxY: +maxY.toFixed(2), minY: +minY.toFixed(3), solids: d.solids.length };
  });
  const ids = ['round', 'bread', 'heart', 'star', 'bear', 'cat', 'rabbit', 'cloud'];
  for (const id of ids) {
    await p.click(`.ing[data-shape="${id}"]`); await p.waitForTimeout(900);
    console.log(id, JSON.stringify(await audit()));
    await shot(p, 's_' + id, { x: 0, y: 150, width: 390, height: 430 });
  }

  // 자유 그리기
  await p.click('.ing[data-shape="free"]'); await p.waitForTimeout(500);
  console.log('free hint:', await p.evaluate(() => document.getElementById('hint').textContent), '| next disabled:', await p.evaluate(() => document.getElementById('btn-next').disabled));
  const ctr = await p.evaluate(() => { const c = __game.engine.camera, v = c.position.clone().set(0, 0.3, 0).project(c), r = __game.engine.canvas.getBoundingClientRect(); const e = c.position.clone().set(1, 0.3, 0).project(c); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, px: Math.abs((e.x - v.x) / 2 * r.width) }; });
  const toast = () => p.evaluate(() => document.getElementById('toast').textContent);
  const draw = async (pts) => { await p.mouse.move(ctr.x + pts[0][0] * ctr.px, ctr.y + pts[0][1] * ctr.px); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(ctr.x + q[0] * ctr.px, ctr.y + q[1] * ctr.px, { steps: 3 }); };
  // 1) 열린 선
  await draw(Array.from({ length: 20 }, (_, i) => [Math.cos(i / 20 * 4) * 0.7, Math.sin(i / 20 * 4) * 0.7])); await p.waitForTimeout(100);
  const livePathCount = await p.evaluate(() => __game.world.path.mesh.count); await p.mouse.up(); await p.waitForTimeout(200);
  console.log('open path → toast:', await toast(), '| 그리는 중 경로 점 수:', livePathCount, '| applied?', (await audit()).verts === baseN ? 'no(원본)' : 'yes');
  // 2) 너무 작음
  await draw(Array.from({ length: 13 }, (_, i) => [Math.cos(i / 12 * 6.283) * 0.1, Math.sin(i / 12 * 6.283) * 0.1])); await p.mouse.up(); await p.waitForTimeout(200);
  console.log('tiny → toast:', await toast());
  // 3) 자기 교차(8자)
  await draw(Array.from({ length: 41 }, (_, i) => { const t = i / 40 * 6.283; return [Math.sin(t) * 0.8, Math.sin(2 * t) * 0.5]; })); await p.mouse.up(); await p.waitForTimeout(200);
  console.log('figure-eight → toast:', await toast(), '| verts', (await audit()).verts);
  // 4) 정상: 물방울/콩 모양
  await draw(Array.from({ length: 49 }, (_, i) => { const t = i / 48 * 6.283; const r = 0.75 + 0.22 * Math.cos(3 * t) + 0.1 * Math.sin(t); return [Math.cos(t) * r, Math.sin(t) * r]; })); await p.mouse.up(); await p.waitForTimeout(900);
  console.log('free OK', JSON.stringify(await audit())); await shot(p, 's_free', { x: 0, y: 150, width: 390, height: 430 });
  // 5) 반죽 밖까지 그린 큰 도형 → 안쪽으로 맞춤
  await draw(Array.from({ length: 41 }, (_, i) => { const t = i / 40 * 6.283; return [Math.cos(t) * 3.2, Math.sin(t) * 2.4]; })); await p.mouse.up(); await p.waitForTimeout(900);
  console.log('oversize free → auto-fit', JSON.stringify(await audit()));

  // 이후 단계 정상 동작
  await p.click('.ing[data-shape="heart"]'); await p.waitForTimeout(700);
  await p.click('#btn-next'); await p.waitForFunction(() => __game.state.dough.ferment >= 1, null, { timeout: 9000 }); await p.waitForTimeout(500);
  console.log('ferment', JSON.stringify(await audit())); await shot(p, 's_ferment', { x: 0, y: 150, width: 390, height: 430 });
  await p.click('#btn-next'); await p.waitForFunction(() => __game.state.dough.bake >= 0.8, null, { timeout: 12000 }); await shot(p, 's_bake', { x: 0, y: 150, width: 390, height: 430 });
  console.log('bake', JSON.stringify(await audit()));
  await p.click('#btn-next'); await p.waitForTimeout(700);
  await p.click('.ing[data-top="strawberry"]'); await p.mouse.click(ctr.x, ctr.y - 6); await p.mouse.click(ctr.x + 30, ctr.y + 12);
  await p.click('.ing[data-top="pen"]'); await p.mouse.move(ctr.x - 40, ctr.y); await p.mouse.down(); await p.mouse.move(ctr.x + 40, ctr.y + 10, { steps: 12 }); await p.mouse.up();
  await p.waitForTimeout(300); console.log('toppings', await p.evaluate(() => __game.state.dough.toppings.length)); await shot(p, 's_decorate', { x: 0, y: 150, width: 390, height: 430 });
  await p.click('#btn-next'); await p.waitForTimeout(800);
  console.log('result', await p.evaluate(() => ({ stage: __game.state.stageIndex, title: document.getElementById('res-title').textContent })));
  await shot(p, 's_result');

  // 되돌리기: 결과 → ... → 모양 → 밀기
  for (let k = 0; k < 4; k++) { await p.click('#btn-prev'); await p.waitForTimeout(500); }
  console.log('back at stage', await p.evaluate(() => __game.state.stageIndex), JSON.stringify(await audit()));
  await p.click('#btn-prev'); await p.waitForTimeout(700);
  const back = await audit(); console.log('back at roll', await p.evaluate(() => __game.state.stageIndex), JSON.stringify(back), '| 원래 위상 복원:', back.verts === baseN, '| 칩 복원:', back.solids === chips0);
  await b.close();
})();
