'use strict';
// 판 위 꾸미기 QA: 케이크 위/판 위 각각 펜·생크림·딸기·스프링클, 케이크↔판 선 분리, 판 바깥 불가, 스패출러 밀기, 되돌리기·초기화, 결과 화면·저장 이미지.  QA_URL=... node tools/qa_plate.cjs
const L = require('./qa_lib.cjs'); const c = L.makeChecker();
(async () => {
  const b = await L.launch(); const a = await L.open(b, { w: 1000, h: 800 }); const p = a.p;
  await p.evaluate(() => { __showcase.buildShowcaseBody(__game.ctx); __game.goTo(6, true); }); await p.waitForTimeout(2500);
  const W = (x, z) => a.scr(x, z, 0.125);                     // 판 위 점의 화면 좌표
  const S = (x, z) => L.surfScr(p, x, z);                     // 케이크 표면 점
  const tool = async id => { await p.click(`[data-tool="${id}"]`); await p.waitForTimeout(100); };
  const drag = async (pts, f, hold = 0) => { const q0 = await f(...pts[0]); await a.down(q0); if (hold) await p.waitForTimeout(hold); for (const [x, z] of pts.slice(1)) { const q = await f(...z === undefined ? [x] : [x, z]); await p.mouse.move(q.x, q.y, { steps: 3 }); await p.waitForTimeout(16); } await a.up(); await p.waitForTimeout(80); };
  const dec = () => p.evaluate(() => __game.state.dough.decor.map(e => ({ k: e.kind, t: e.type, s: e.surf || 'cake', n: (e.pts || e.items || []).length, y: e.kind === 'item' && e.local ? e.local.p[1] : undefined, out: e.out })));
  await L.shot(p, 'pl_0');
  // 판 위: 초코펜 글씨(가로선 + 곡선), 케이크 위: 초코펜 선
  await tool('choco');
  await drag([[-1.5, 1.3], [-1.0, 1.3], [-0.5, 1.45], [0, 1.3], [0.5, 1.3], [1.0, 1.45]], W);
  await drag([[-0.3, 0.1], [0.3, 0.1], [0.3, -0.3]], S);
  // 케이크 → 판 으로 이어서 한 번에 드래그(선이 분리되어야 함)
  const sA = await S(0.55, 0.3), wB = await W(0.55, 1.2); await a.down(sA); await p.mouse.move((sA.x + wB.x) / 2, (sA.y + wB.y) / 2, { steps: 8 }); await p.mouse.move(wB.x, wB.y, { steps: 8 }); await a.up(); await p.waitForTimeout(100);
  let d = await dec(); const strokes = d.filter(e => e.k === 'stroke');
  c.ok(strokes.some(s => s.s === 'plate') && strokes.some(s => s.s === 'cake'), `펜: 판 선 ${strokes.filter(s => s.s === 'plate').length}개 / 케이크 선 ${strokes.filter(s => s.s === 'cake').length}개`);
  c.ok(await p.evaluate(() => { const D = __game.state.dough.decor.filter(e => e.kind === 'stroke'); return D.every(e => { let sk = null; return e.pts.every(q => { const k = q.local && q.local.p[1] < 0.02 ? 'plate' : 'cake'; if (sk && sk !== k) return false; sk = k; return true; }); }); }), '한 선 안에 케이크/판 점이 섞이지 않음(공중 연결 없음)');
  // 판 바깥(작업대) 불가: 판 밖 나무 위
  const before = (await dec()).length; await tool('strawberry'); const out = await a.scr(3.4, 2.6, 0.12); await a.down(out); await a.up(); await p.waitForTimeout(100);
  c.ok((await dec()).length === before, '판 바깥(나무 작업대) 에는 딸기가 놓이지 않음');
  // 딸기: 판 위 4개 + 케이크 위 1개
  for (const [x, z] of [[-1.4, -1.0], [-0.7, -1.2], [1.3, -0.9], [1.5, 0.5]]) { const q = await W(x, z); await a.down(q); await a.up(); await p.waitForTimeout(80); }
  { const q = await S(0.0, -0.2); await a.down(q); await a.up(); await p.waitForTimeout(80); }
  d = await dec(); const berries = d.filter(e => e.t === 'strawberry');
  c.ok(berries.filter(e => e.s === 'plate').length === 4 && berries.filter(e => e.s === 'cake').length >= 1, `딸기: 판 ${berries.filter(e => e.s === 'plate').length} / 케이크 ${berries.filter(e => e.s === 'cake').length}`);
  c.ok(berries.filter(e => e.s === 'plate').every(e => e.y < 0.02), '판 위 딸기 높이(local y) = 판 표면');
  // 생크림: 판 위 도폴 3개 + 줄 1개, 케이크 위 1개
  await tool('cream'); for (const [x, z] of [[-1.0, -1.35], [0.0, -1.35], [1.0, -1.35]]) { const q = await W(x, z); await a.down(q); await p.waitForTimeout(500); await a.up(); await p.waitForTimeout(80); }
  await drag([[-1.7, 0.2], [-1.7, 0.7], [-1.6, 1.0]], W); { const q = await S(-0.3, 0.3); await a.down(q); await p.waitForTimeout(400); await a.up(); }
  d = await dec(); const creams = d.filter(e => e.k === 'cream'); c.ok(creams.filter(e => e.s === 'plate').length >= 4 && creams.some(e => e.s === 'cake'), `생크림: 판 ${creams.filter(e => e.s === 'plate').length} / 케이크 ${creams.filter(e => e.s === 'cake').length}`);
  // 스프링클: 판 위
  await tool('sprinkle'); { const q = await W(1.2, 1.2); await a.down(q); await p.mouse.move(q.x + 40, q.y + 10, { steps: 6 }); await a.up(); }
  d = await dec(); c.ok(d.some(e => e.k === 'dust' && e.n > 0), '스프링클: 판 위에도 뿌려짐');
  await L.shot(p, 'pl_1');
  // 스패출러: 판 위 도폴을 밀어 편다
  const c0 = await p.evaluate(() => JSON.stringify(__game.state.dough.decor.filter(e => e.kind === 'cream' && e.surf === 'plate').map(e => e.pts[0].p)));
  await tool('spatula'); await drag([[-1.3, -1.35], [-0.3, -1.35], [0.5, -1.35], [1.3, -1.35]], W);
  const c1 = await p.evaluate(() => JSON.stringify(__game.state.dough.decor.filter(e => e.kind === 'cream' && e.surf === 'plate').map(e => e.pts[0].p)));
  c.ok(c0 !== c1, '스패출러: 판 위 크림이 밀려 이동');
  await L.shot(p, 'pl_2');
  // 되돌리기: 스패출러 되돌림 → 크림 위치 복원
  await p.click('#dc-undo'); await p.waitForTimeout(150); const c2 = await p.evaluate(() => JSON.stringify(__game.state.dough.decor.filter(e => e.kind === 'cream' && e.surf === 'plate').map(e => e.pts[0].p)));
  c.ok(c2 === c0, '되돌리기: 스패출러로 민 크림 위치 복원');
  // 결과 화면: 판 위 장식 유지 + 저장 이미지
  const n0 = (await dec()).length; await p.click('#btn-next'); await p.waitForTimeout(2200); await L.shot(p, 'pl_3');
  c.ok((await dec()).length === n0 && await p.evaluate(() => __game.world.decor.group.children.length > 5), '결과 화면: 판 위 장식 유지');
  await p.click('#btn-save'); await p.waitForTimeout(3000);
  c.ok(await p.evaluate(() => { const i = document.getElementById('img-prev'); return !!(i && i.src && i.naturalWidth >= 1000); }), '이미지 저장 생성');
  await p.evaluate(() => { const i = document.getElementById('img-prev'); const cv = document.createElement('canvas'); cv.width = i.naturalWidth; cv.height = i.naturalHeight; cv.getContext('2d').drawImage(i, 0, 0); window.__png = cv.toDataURL('image/png'); });
  require('fs').writeFileSync(require('path').join(L.ROOT, 'screenshot', 'pl_saved.png'), Buffer.from((await p.evaluate(() => window.__png)).split(',')[1], 'base64'));
  await p.click('#img-close'); await p.waitForTimeout(300);
  // 초기화
  await p.click('#btn-prev'); await p.waitForTimeout(1500); await p.click('#dc-clear'); await p.waitForTimeout(300); c.ok((await dec()).length === 0, '모두 지우기: 판 위 장식 포함 초기화');
  c.ok(a.errs.length === 0, '페이지 오류 없음 ' + a.errs.join('|'));
  await b.close(); process.exit(c.fails ? 1 : 0);
})();
