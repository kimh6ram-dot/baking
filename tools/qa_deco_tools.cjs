'use strict';
// 꾸미기 확장: 펜 굵기·색 / 파스텔 크림 색(펴 발라도 유지) / 생일초 안착·완성 화면 점화 / 스패츌러 부피 보존.  QA_URL=... node tools/qa_deco_tools.cjs [W H]
const L = require('./qa_lib.cjs'); const c = L.makeChecker(); const W = +process.argv[2] || 390, H = +process.argv[3] || 844;
(async () => {
  const b = await L.launch(), a = await L.open(b, { w: W, h: H }), p = a.p;
  await p.evaluate(() => { __showcase.buildShowcaseBody(__game.ctx, { flavor: 'plain', height: 0.3, radius: 0.95, shape: 'round', outline: null }); __game.state.dough.decor = []; __game.goTo(6, true); }); await p.waitForTimeout(2000);
  const at = (x, z) => L.surfScr(p, x, z);
  const drag = async pts => { await a.down(await at(...pts[0])); for (const q of pts.slice(1)) await a.move(await at(...q)); await a.up(); await p.waitForTimeout(120); };
  const line = (x0, z0, x1, z1, n = 14) => Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n]);
  const tool = async id => { await p.click(`[data-tool="${id}"]`); await p.waitForTimeout(80); };
  const decor = () => p.evaluate(() => __game.state.dough.decor.map(e => ({ kind: e.kind, type: e.type, r: e.r, color: e.color, n: e.pts && e.pts.length })));
  await L.shot(p, 'dt_ui_pen');
  const box = await p.evaluate(() => [...document.querySelectorAll('#panel button, #nav-left button, #nav-right button')].filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, r.width, r.height]; }));
  console.log('  벗어난 버튼', JSON.stringify(box.filter(r => !(r[0] >= 0 && r[2] <= W && r[3] <= H && r[4] >= 34 && r[5] >= 34)))); c.ok(box.every(r => r[0] >= 0 && r[2] <= W && r[3] <= H && r[4] >= 34 && r[5] >= 34), `도구 버튼이 화면 안, 34px 이상 (${box.length}개)`);
  c.ok(await p.evaluate(() => { const t = document.getElementById('panel').getBoundingClientRect().top; return t > innerHeight * 0.55; }), '도구 영역이 화면의 45% 를 넘지 않음');
  let z = -0.45;
  for (const [size, color] of [['thin', 'choco'], ['mid', 'strawberryPen'], ['thick', 'white'], ['mid', 'matchaPen']]) { await tool('pen'); await p.click(`[data-pensize="${size}"]`); await p.click(`[data-pencolor="${color}"]`); await drag(line(-0.4, z, 0.1, z)); z += 0.17; }
  let d = await decor(); c.ok(d.length === 4 && d[0].r === 0.016 && d[1].r === 0.03 && d[2].r === 0.05, `굵기 3단계 (${d.map(e => e.r).join(', ')})`);
  c.ok(new Set(d.map(e => e.color)).size === 4, '펜 색 4가지');
  // 얇은 펜으로 작은 얼굴 + 판에 작은 글씨
  await p.click('[data-pensize="thin"]'); await p.click('[data-pencolor="choco"]');
  for (const [x0, z0, x1, z1] of [[0.34, -0.28, 0.36, -0.22], [0.52, -0.28, 0.54, -0.22]]) await drag(line(x0, z0, x1, z1, 6));
  await drag(Array.from({ length: 13 }, (_, i) => [0.33 + 0.22 * i / 12, -0.12 + Math.sin(i / 12 * Math.PI) * 0.07]));
  d = await decor(); c.ok(d.length === 7 && d.slice(4).every(e => e.n >= 3), `작은 얼굴 선 (점 ${d.slice(4).map(e => e.n).join('/')})`);
  await p.evaluate(() => __game.world.decor.hideBag()); await p.waitForTimeout(300); await L.shot(p, 'dt_pen');
  await p.click('#dc-clear');

  await tool('cream'); await L.shot(p, 'dt_ui_cream'); z = -0.4;
  for (const id of ['vanilla', 'pink', 'mint', 'lavender']) { await p.click(`[data-creamcolor="${id}"]`); await drag(line(-0.45, z, 0.45, z)); z += 0.27; }
  d = await decor(); c.ok(d.filter(e => e.kind === 'cream').length === 4 && new Set(d.map(e => e.color)).size === 4, `크림 색 4가지 (${d.map(e => e.color).join(' ')})`);
  await p.evaluate(() => __game.world.decor.hideBag()); await p.waitForTimeout(400); await L.shot(p, 'dt_cream');
  await p.click('#dc-clear'); await tool('cream'); for (const [id, zz] of [['pink', -0.45], ['mint', 0.45]]) { await p.click(`[data-creamcolor="${id}"]`); await drag(line(-0.45, zz, 0.45, zz)); }
  await tool('spatula');
  for (const zz of [-0.45, 0.45]) for (let k = 0; k < 2; k++) await drag(line(-0.55, zz, 0.55, zz, 22));
  await p.waitForTimeout(600);
  const ic = await p.evaluate(() => { const i = __game.world.decor.icing, E = 1.62, N = 80, px = 2 * E / N; const at = (x, z) => { const c = i.colorAt(x, z, [0, 0, 0]); return c.map(v => +v.toFixed(2)); }; let nan = 0, m = 0; for (let k = 0; k < i.n; k++) { if (!isFinite(i.C[k]) || !isFinite(i.K[k * 3])) nan++; m += i.C[k]; } return { nan, m, pink: at(0, -0.45), mint: at(0, 0.45) }; });
  c.ok(!ic.nan && ic.m > 1, `펴 바른 크림 ${ic.m.toFixed(1)} (NaN ${ic.nan})`);
  c.ok(ic.pink[0] > ic.pink[1] + 0.2 && ic.mint[1] > ic.mint[0] + 0.15, `펴 발라도 색 유지 분홍 ${ic.pink} 민트 ${ic.mint}`);
  await p.evaluate(() => __game.world.decor.hideBag()); await p.waitForTimeout(400); await L.shot(p, 'dt_spread');

  await tool('candle'); for (const [x, zz] of [[-0.3, 0.14], [0, -0.13], [0.3, 0.14], [0.78, 0]]) { await a.down(await at(x, zz)); await a.up(); await p.waitForTimeout(200); }
  const candles = () => p.evaluate(() => { const g = __game, dec = g.world.decor, T = g.world.dough.mesh.position.constructor, rc = new (g.engine.ray.constructor)(); g.world.dough.group.updateMatrixWorld(true);
    return g.state.dough.decor.filter(e => e.type === 'candle').map(e => { const m = dec.map.get(e.id).obj, w = m.getWorldPosition(new T()); rc.set(new T(w.x + 0.036, 3, w.z), new T(0, -1, 0)); const hit = rc.intersectObjects([g.world.dough.mesh, ...dec.creamMeshes()], false)[0]; return { gap: hit ? +(w.y - hit.point.y).toFixed(3) : null, up: +new T(0, 1, 0).applyQuaternion(m.quaternion).y.toFixed(3), lit: m.userData.flame.visible }; }); });
  let k = await candles(); c.ok(k.length >= 3, `생일초 ${k.length}개`);
  c.ok(k.every(q => q.gap !== null && q.gap > -0.09 && q.gap < 0.04 && q.up > 0.99), `표면에 곧게 안착 (밑면-표면 ${k.map(q => q.gap).join(', ')})`);
  c.ok(k.every(q => !q.lit), '꾸미는 동안에는 불 꺼짐');
  await L.shot(p, 'dt_candle');
  await p.click('#dc-undo'); c.ok((await candles()).length === k.length - 1, '되돌리기로 초 제거');
  await p.click('#btn-next'); await p.waitForTimeout(2600);
  k = await candles(); c.ok(k.every(q => q.lit), '완성 화면에서 불 켜짐'); await L.shot(p, 'dt_result');
  await p.click('#btn-prev'); await p.waitForTimeout(800); k = await candles(); c.ok(k.every(q => !q.lit), '꾸미기로 돌아오면 불 꺼짐');
  c.ok(!a.errs.length, '페이지 오류 없음 ' + a.errs.join('|'));
  await b.close(); console.log('fails', c.fails); process.exit(c.fails ? 1 : 0);
})();
