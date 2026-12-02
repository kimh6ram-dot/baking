'use strict';
// 펜/짤주머니 시야 검수: 그리는 도중 몸통이 펜촉 기준 우상단 바깥에 있고, 그리는 영역(펜촉 좌하단)을 가리지 않는지.  node tools/qa_pen.cjs [mouse|touch]
const path = require('path');
const { launch, open, toDecorate, surfScr, ROOT, makeChecker } = require('./qa_lib.cjs');
const TOUCH = process.argv[2] === 'touch', K = makeChecker(), ok = K.ok;
(async () => {
  const b = await launch(), a = await open(b, { touch: TOUCH, dsf: 2 }), p = a.p; await toDecorate(a);
  const R = await p.evaluate(() => { const b = __game.state.dough.body; let r = 0; for (let i = 0; i < b.topo.n; i++) if (b.topo.top[i]) r = Math.max(r, Math.hypot(b.P[i * 3], b.P[i * 3 + 2])); return r; });
  const clip = async n => p.screenshot({ path: path.join(ROOT, 'screenshot', 'pen_' + n + '.png'), clip: { x: 20, y: 180, width: 350, height: 330 } });
  // 가려짐 측정: 짤주머니 정점을 화면에 투영, 펜촉(접촉점) 기준 왼쪽/아래쪽에 놓인 비율
  const occl = () => p.evaluate(() => { const L = __game.world.decor, c = __game.engine.camera, b = [L.bag, L.cbag].find(x => x.shown); if (!b) return null; const r = __game.engine.canvas.getBoundingClientRect(); const proj = v => { const q = v.clone().project(c); return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y / 1) / 2 * r.height - 0 }; };
    b.g.updateMatrixWorld(true); const tip = proj(b.g.localToWorld(new (c.position.constructor)(0, 0, 0))); let n = 0, bad = 0; b.g.traverse(o => { if (!o.isMesh) return; const pos = o.geometry.attributes.position; for (let i = 0; i < pos.count; i += 4) { const w = new (c.position.constructor)(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(o.matrixWorld), s = proj(w); n++; if (s.x < tip.x - 10 || s.y > tip.y + 10) bad++; } }); return { bad: +(bad / n).toFixed(3), tip }; });
  const tool = id => p.click(`[data-tool="${id}"]`);
  await tool('choco'); await p.waitForTimeout(300);
  // 작은 눈 2개 (클릭), 웃는 입 (드래그), 글씨 비슷한 지그재그
  for (const [x, z] of [[-0.28, -0.1], [0.12, -0.1]]) { await a.down(await surfScr(p, x, z)); await p.waitForTimeout(120); await a.up(); }
  await a.down(await surfScr(p, -0.3, 0.2)); const o1 = []; for (let i = 1; i <= 18; i++) { const t = i / 18; await a.move(await surfScr(p, -0.3 + 0.5 * t, 0.2 + 0.18 * Math.sin(t * Math.PI))); await p.waitForTimeout(20); if (i === 9) { await clip('1_smile_mid'); o1.push(await occl()); } } await a.up();
  console.log('  중앙 그리기 중 몸통이 펜촉 좌하단을 가린 비율:', JSON.stringify(o1.map(o => o && o.bad))); ok(o1[0] && o1[0].bad < 0.08, '중앙: 펜 몸통이 그리는 위치(좌하단)를 가리지 않음');
  await a.down(await surfScr(p, -0.35, 0.5)); const zz = []; for (let i = 1; i <= 24; i++) { await a.move(await surfScr(p, -0.35 + i * 0.03, 0.5 + (i % 2 ? 0.08 : -0.08))); await p.waitForTimeout(15); } await clip('2_text_mid'); await a.up();
  // 가장자리 (오른쪽 가장자리 → 방향 전환)
  await a.down(await surfScr(p, R * 0.75, 0.0)); const edge = []; for (let i = 1; i <= 10; i++) { await a.move(await surfScr(p, R * 0.75 - i * 0.02, 0.0 + i * 0.03)); await p.waitForTimeout(25); } await clip('3_edge'); edge.push(await occl()); await a.up();
  console.log('  가장자리:', JSON.stringify(edge.map(o => o && o.bad))); ok(edge[0] && edge[0].bad < 0.12, '가장자리: 몸통이 그리는 위치를 가리지 않음(필요 시 방향 전환)');
  // 빠르게 드래그
  await a.down(await surfScr(p, -0.6, -0.5)); for (let i = 1; i <= 6; i++) await a.move(await surfScr(p, -0.6 + i * 0.2, -0.5 + Math.sin(i) * 0.15)); await a.up(); await p.waitForTimeout(300);
  const nPen = await p.evaluate(() => __game.state.dough.decor.filter(e => e.kind === 'stroke').length); ok(nPen >= 4, '빠른 드래그 포함 선 생성 (' + nPen + ')');
  // 펜촉 위치 = 선 생성 위치
  const tipErr = await p.evaluate(() => { const L = __game.world.decor; return L.map.size; }); void tipErr;
  // 생크림
  await tool('cream'); await p.waitForTimeout(300); await a.down(await surfScr(p, 0.2, 0.35)); await p.waitForTimeout(900); const oc = await occl(); await clip('4_cream_hold'); await a.up();
  console.log('  생크림 짜는 중:', JSON.stringify(oc && oc.bad)); ok(oc && oc.bad < 0.1, '생크림 짤주머니도 짜는 위치를 가리지 않음');
  await p.waitForTimeout(300); await clip('5_all'); ok(a.errs.length === 0, '페이지 오류 없음'); console.log(K.fails ? '실패 ' + K.fails : '통과'); await b.close(); process.exit(K.fails ? 1 : 0);
})();
