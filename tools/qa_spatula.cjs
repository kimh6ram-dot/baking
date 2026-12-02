'use strict';
// 아이싱 스패출러 검수: 짠 크림을 밀어 펴 바르기(양 보존·면적↑·두께↓·방향), 적은 양/많은 양, 위에 장식, 되돌리기·초기화, 저장.  node tools/qa_spatula.cjs [mouse|touch]
const path = require('path');
const { launch, open, toDecorate, surfScr, ROOT, makeChecker } = require('./qa_lib.cjs');
const TOUCH = process.argv[2] === 'touch', K = makeChecker(), ok = K.ok;
(async () => {
  const b = await launch(), a = await open(b, { touch: TOUCH, dsf: 2 }), p = a.p; await toDecorate(a);
  const R = await p.evaluate(() => { const bd = __game.state.dough.body; let r = 0; for (let i = 0; i < bd.topo.n; i++) if (bd.topo.top[i]) r = Math.max(r, Math.hypot(bd.P[i * 3], bd.P[i * 3 + 2])); return r; });
  const clip = async n => p.screenshot({ path: path.join(ROOT, 'screenshot', 'spat_' + n + '.png'), clip: { x: 20, y: 150, width: 350, height: 360 } });
  const tool = id => p.click(`[data-tool="${id}"]`);
  const ic = () => p.evaluate(() => { const I = __game.world.decor.icing, N = 80; let m = 0, area = 0, mx = 0, cxs = 0, czs = 0, left = 0, right = 0; for (let q = 0; q < I.n; q++) { const c = I.C[q]; m += c; if (c > 0.012) area++; if (c > mx) mx = c; const x = ((q % N) + 0.5) * (3.24 / N) - 1.62; cxs += c * x; czs += c * (((q / N) | 0) + 0.5) * (3.24 / N) - c * 1.62; if (x < 0) left += c; else right += c; } return { mass: +m.toFixed(2), area, max: +mx.toFixed(3), cx: m ? +(cxs / m).toFixed(3) : 0, cz: m ? +(czs / m).toFixed(3) : 0, left: +left.toFixed(2), right: +right.toFixed(2), vis: I.mesh.visible }; });
  const drag = async (x0, z0, x1, z1, n = 24) => { await a.down(await surfScr(p, x0, z0)); for (let i = 1; i <= n; i++) { await a.move(await surfScr(p, x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)); await p.waitForTimeout(16); } await a.up(); await p.waitForTimeout(300); };
  ok(await p.evaluate(() => !!document.querySelector('[data-tool="spatula"]') && !document.querySelector('[data-tool="white"]')), '화이트펜 자리에 스패출러 버튼');
  // 1) 한쪽에 크림을 길게 짜고 → 반대쪽으로 밀어 바르기
  await tool('cream'); await a.down(await surfScr(p, -0.6, -0.1)); for (let i = 1; i <= 16; i++) { await a.move(await surfScr(p, -0.6 + i * 0.03, -0.1 + i * 0.012)); await p.waitForTimeout(18); } await p.waitForTimeout(700); await a.up(); await p.waitForTimeout(300); await clip('1_piped');
  const nCream = await p.evaluate(() => __game.state.dough.decor.filter(e => e.kind === 'cream').length);
  await tool('spatula'); await p.waitForTimeout(200); await drag(-0.65, -0.1, 0.55, 0.1); await clip('2_spread');
  let s1 = await ic(); console.log('  펴 바른 뒤:', JSON.stringify(s1)); ok(s1.vis && s1.mass > 3, '짜 놓은 크림이 두께 높이장으로 옮겨짐 (질량 ' + s1.mass + ')'); ok(await p.evaluate(() => __game.state.dough.decor.filter(e => e.kind === 'cream' && !e.absorbedBy).length === 0), '흡수된 크림 메시는 사라짐 (' + nCream + '개)');
  ok(s1.cx > -0.15, '스패출러 진행 방향(오른쪽)으로 크림이 밀려감 (무게중심 x ' + s1.cx + ')'); ok(s1.max < 0.75, '두껍던 크림이 눌려 얇아짐 (최대 두께 ' + s1.max + ')');
  // 2) 질량 보존: 더 문질러도 총량 유지, 면적은 늘고 두께는 줄고 표면이 매끄러워짐
  const m0 = s1.mass, a0 = s1.area; for (let k = 0; k < 3; k++) await drag(-0.7, 0.0 + k * 0.08, 0.7, 0.0 + k * 0.08); await clip('3_rubbed'); const s2 = await ic();
  console.log('  반복 문지른 뒤:', JSON.stringify(s2)); ok(s2.mass <= m0 + 0.01 && s2.mass > m0 * 0.6, `총량 유지(가장자리 밖으로 밀려난 것만 감소) (${m0} → ${s2.mass})`); ok(s2.area >= a0 * 0.95, `면적 증가/유지 (${a0} → ${s2.area})`); ok(s2.max <= s1.max + 0.02, `두께 감소/유지 (${s1.max} → ${s2.max})`);
  // 3) 스패출러가 지나가지 않은 곳의 크림은 기존 형태 유지: 한쪽에 새로 짠 크림은 그대로
  await tool('cream'); await a.down(await surfScr(p, 0.4, -0.5)); await p.waitForTimeout(500); await a.up(); await p.waitForTimeout(300); const before = await p.evaluate(() => __game.world.decor.creamMeshes().length);
  await tool('spatula'); await drag(-0.6, 0.45, -0.1, 0.45); const after = await p.evaluate(() => __game.world.decor.creamMeshes().length); ok(after === before, '지나가지 않은 크림은 그대로 유지 (메시 ' + before + '→' + after + ')');
  // 4) 적은 양/많은 양
  const sOne = await ic(); ok(sOne.area < 1200, '적은 양은 작은 영역만 덮임 (면적 ' + sOne.area + '셀)');
  // 5) 위에 추가 꾸미기: 초코펜, 딸기, 생크림 추가
  const cc = await ic(); await tool('choco'); await a.down(await surfScr(p, cc.cx - 0.1, cc.cz)); for (let i = 1; i <= 8; i++) await a.move(await surfScr(p, cc.cx - 0.1 + i * 0.03, cc.cz)); await a.up(); await tool('strawberry'); await a.down(await surfScr(p, cc.cx, cc.cz)); await a.up(); await p.waitForTimeout(300); await clip('4_decorated');
  ok(await p.evaluate(() => __game.state.dough.decor.some(e => e.kind === 'stroke' && e.pts.some(q => q.local)) && __game.state.dough.decor.some(e => e.type === 'strawberry' && e.local)), '크림 위에도 초코펜·딸기가 최상단 표면에 올라감');
  // 6) 되돌리기 / 초기화
  const nOps = await p.evaluate(() => __game.state.dough.decor.length); await p.click('#dc-undo'); await p.click('#dc-undo'); await p.waitForTimeout(300); await p.click('#dc-undo'); await p.waitForTimeout(300);
  const ud = await ic(); const st = await p.evaluate(() => ({ n: __game.state.dough.decor.length, iops: __game.state.dough.decor.filter(e => e.kind === 'icing').length })); console.log('  되돌리기 후:', JSON.stringify({ ud, st, nOps }));
  while ((await p.evaluate(() => __game.state.dough.decor.length)) > 0) { await p.click('#dc-undo'); await p.waitForTimeout(120); }
  const u0 = await ic(); const cr = await p.evaluate(() => __game.world.decor.creamMeshes().length); ok(u0.mass < 0.01 && !u0.vis, '모두 되돌리면 펴 바른 크림이 완전히 사라짐'); ok(cr === 0, '처음 짜 놓은 크림 메시는 되돌리면 복원되지 않음(짜기까지 되돌린 상태) — ' + cr);
  // 다시: 짜기→펴기→되돌리기(펴기만) → 크림 복원
  await tool('cream'); await a.down(await surfScr(p, -0.2, -0.2)); await p.waitForTimeout(500); await a.up(); const c0 = await p.evaluate(() => __game.world.decor.creamMeshes().length); await tool('spatula'); await drag(-0.4, -0.2, 0.3, -0.1); ok((await ic()).vis, '다시 펴 바름'); await p.click('#dc-undo'); await p.waitForTimeout(400); ok(!(await ic()).vis && (await p.evaluate(() => __game.world.decor.creamMeshes().length)) === c0, '펴 바르기만 되돌리면 짜 놓은 크림이 되살아남');
  await tool('spatula'); await drag(-0.4, -0.2, 0.3, -0.1); await p.click('#dc-clear'); await p.waitForTimeout(400); ok(!(await ic()).vis && (await p.evaluate(() => __game.state.dough.decor.length)) === 0, '초기화: 펴 바른 크림 포함 모두 삭제');
  // 7) 결과: 회전·저장
  await tool('cream'); await a.down(await surfScr(p, -0.3, 0)); for (let i = 1; i <= 14; i++) await a.move(await surfScr(p, -0.3 + i * 0.045, 0.01 * i)); await a.up(); await tool('spatula'); await drag(-0.35, 0, 0.4, 0.1); await p.click('#btn-next'); await p.waitForTimeout(1600); await p.screenshot({ path: path.join(ROOT, 'screenshot', 'spat_5_result.png') });
  await p.click('#btn-save'); await p.waitForTimeout(2300); ok(await p.evaluate(() => { const i = document.getElementById('img-prev'); return !!(i && i.src && i.naturalWidth >= 1000); }), '이미지 저장'); ok(a.errs.length === 0, '페이지 오류 없음 (' + a.errs.length + ')'); console.log(K.fails ? '실패 ' + K.fails : '통과'); await b.close(); process.exit(K.fails ? 1 : 0);
})();
