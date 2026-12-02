'use strict';
// 위치 기반 재료·섞기·반죽 물리 검증 (테스트 A~E).  node tools/qa_physics.cjs [A,B,C,D,E] [mouse|touch]
const { launch, open, shot, makeChecker } = require('./qa_lib.cjs');
const WHICH = (process.argv[2] || 'A,B,C,D,E').split(','), TOUCH = process.argv[3] === 'touch', K = makeChecker(), ok = K.ok;
const PLANE = p => p.evaluate(() => __game.world.fx.planeY);

// 재료를 장착하고 (x,z) 위에서 누른 채 target(진행률)까지 쏟는다. 반환 후 손을 뗀다.
async function pour(a, kind, x, z, target = 1, move = null) {
  const { p } = a, py = await PLANE(p), at = (xx, zz) => a.scr(xx, zz, py, a.touch ? 70 : 0);
  if (!(await p.evaluate(k => __game.world.fx.heldKind === k, kind))) { await p.click(`[data-step="${kind}"]`); await p.waitForTimeout(350); }
  await a.hover(await at(x, z)); await p.waitForTimeout(250); await a.down(await at(x, z)); await p.waitForTimeout(300);
  let guard = 0, i = 0;
  while (guard++ < 400) {
    const pr = await p.evaluate(() => { const h = __game.world.fx.held; return h ? h.prog : 1; }); if (pr >= target) break;
    if (move) { i++; const t = (i % 40) / 40; await a.move(await at(move.x0 + (move.x1 - move.x0) * t, move.z0 + (move.z1 - move.z0) * t)); }
    await p.waitForTimeout(40);
  }
  await a.up(); await p.waitForTimeout(500);
}
const frac = (v, side) => v.sum > 0 ? v[side] / v.sum : 0;

(async () => {
  const b = await launch();
  if (WHICH.includes('A')) {
    console.log('=== 테스트 A: 밀가루 투입 위치 ===');
    let a = await open(b, { touch: TOUCH }); await pour(a, 'flour', -0.9, 0.0); let i = await a.info(); await shot(a.p, 'phys_A1_left');
    console.log('  왼쪽만:', JSON.stringify(i.Fd)); ok(i.Fd.cx < -0.35 && frac(i.Fd, 'left') > 0.85, `왼쪽에 뿌리면 왼쪽에 쌓임 (무게중심 x ${i.Fd.cx}, 왼쪽 ${(frac(i.Fd, 'left') * 100).toFixed(0)}%)`);
    ok(i.Fd.max < 1.0, `가루 더미가 보울 높이를 넘지 않음 (최대 ${i.Fd.max})`);
    ok(i.Fd.sum > 200 && i.Fd.sum < 330, `질량이 필요량대로 (${i.Fd.sum}, 목표 ≈268)`); ok(i.Fd.nan === 0, 'NaN 없음'); await a.p.close();
    a = await open(b, { touch: TOUCH }); await pour(a, 'flour', 0.9, 0.1); i = await a.info(); await shot(a.p, 'phys_A2_right');
    console.log('  오른쪽만:', JSON.stringify(i.Fd)); ok(i.Fd.cx > 0.35 && frac(i.Fd, 'right') > 0.85, `오른쪽에 뿌리면 오른쪽에 쌓임 (x ${i.Fd.cx})`); await a.p.close();
    a = await open(b, { touch: TOUCH }); await pour(a, 'flour', -0.9, -0.4, 0.3); await pour(a, 'flour', 0.9, 0.5, 0.6); i = await a.info(); await shot(a.p, 'phys_A3_multi');
    console.log('  나누어 뿌리기:', JSON.stringify(i.Fd)); ok(frac(i.Fd, 'left') > 0.3 && frac(i.Fd, 'right') > 0.3, `두 곳에 나누어 쌓임 (왼쪽 ${(frac(i.Fd, 'left') * 100).toFixed(0)}% / 오른쪽 ${(frac(i.Fd, 'right') * 100).toFixed(0)}%)`);
    const valley = await a.p.evaluate(() => { const f = __game.world.mixVisual.field, N = 80, E = 1.62, PX = 2 * E / N; let L = [0, 0, 0], R = [0, 0, 0]; for (let p = 0; p < f.n; p++) { const x = (p % N + 0.5) * PX - E, z = ((p / N | 0) + 0.5) * PX - E, h = f.Fd[p]; if (x < 0 && h > L[0]) L = [h, x, z]; if (x >= 0 && h > R[0]) R = [h, x, z]; } let mn = 9; for (let t = 0.25; t <= 0.75; t += 0.05) mn = Math.min(mn, f.heightAt(L[1] + (R[1] - L[1]) * t, L[2] + (R[2] - L[2]) * t)); return [L[0], mn, R[0], L[1], L[2]].map(v => +v.toFixed(3)); });
    ok(valley[1] < Math.min(valley[0], valley[2]) * 0.5, `두 더미 사이는 낮다 (더미 ${valley[0]}/${valley[2]}, 사이 ${valley[1]})`);
    const lx = valley[3], lz = valley[4]; await pour(a, 'flour', -0.9, -0.4, 1); const i2 = await a.info(); const h2 = await a.p.evaluate(([x, z]) => __game.world.mixVisual.field.heightAt(x, z), [lx, lz]);
    ok(h2 > valley[0] * 1.1, `같은 위치에 계속 뿌리면 높이 증가 (${valley[0]} → ${h2.toFixed(3)})`); await a.p.close();
    a = await open(b, { touch: TOUCH }); await pour(a, 'flour', -0.8, 0, 1, { x0: -0.8, z0: -0.5, x1: 0.8, z1: 0.5 }); i = await a.info(); await shot(a.p, 'phys_A4_path');
    ok(i.ext.x1 - i.ext.x0 > 1.2, `이동 경로를 따라 분포 (가로 범위 ${(i.ext.x1 - i.ext.x0).toFixed(2)})`); await a.p.close();
  }
  if (WHICH.includes('B')) {
    console.log('=== 테스트 B: 우유 위치 ===');
    let a = await open(b, { touch: TOUCH }); await pour(a, 'milk', -0.95, 0.1); let i = await a.info(); await shot(a.p, 'phys_B1_left');
    console.log('  왼쪽:', JSON.stringify(i.L)); ok(i.L.cx < -0.4 && frac(i.L, 'left') > 0.8, `왼쪽에 부으면 왼쪽에서 퍼짐 (x ${i.L.cx})`); ok(i.L.sum > 90 && i.L.sum < 140, `액체량 (${i.L.sum}, 목표 ≈122)`); await a.p.close();
    a = await open(b, { touch: TOUCH }); await a.p.evaluate(() => { const f = __game.world.mixVisual.field; f.addFlour(0, 0, 268); for (let k = 0; k < 40; k++) f.update({}, 0.05); __game.state.dough.ingredients = __game.state.dough.ingredients; });
    const hBefore = await a.p.evaluate(() => __game.world.mixVisual.field.heightAt(0, 0)); await pour(a, 'milk', 0.05, 0.0); i = await a.info(); await shot(a.p, 'phys_B2_onflour');
    const ring = await a.p.evaluate(() => { const f = __game.world.mixVisual.field; let near = 0, far = 0; const N = 80, E = 1.62, PX = 2 * E / N; for (let p = 0; p < f.n; p++) { const r = Math.hypot((p % N + 0.5) * PX - E, (((p / N) | 0) + 0.5) * PX - E); if (r < 0.5) near += f.L[p]; else far += f.L[p]; } return { near: +near.toFixed(1), far: +far.toFixed(1) }; });
    console.log('  밀가루 위:', JSON.stringify(ring)); ok(ring.far > 15, `밀가루 더미 위에 부은 우유가 주변으로 흘러나감 (밖 ${ring.far}, 안 ${ring.near})`); await a.p.close();
    a = await open(b, { touch: TOUCH }); await pour(a, 'milk', -0.8, -0.6, 1, { x0: -0.8, z0: -0.6, x1: 0.8, z1: 0.6 }); i = await a.info(); await shot(a.p, 'phys_B3_move');
    ok(i.ext.x1 - i.ext.x0 > 1.0, `용기를 움직이며 부으면 경로를 따라 퍼짐 (가로 ${(i.ext.x1 - i.ext.x0).toFixed(2)})`);
    ok(await a.p.evaluate(() => { const g = __game.world.fx.stream; return !g.mesh.visible; }), '다 부은 뒤 줄기 사라짐'); await a.p.close();
  }

  // ───────── 공통: 섞기/반죽 준비 ─────────
  const SP_Y = 0.84, BOARD = 0.12 + 0.2;
  const fill = async (a, flavor = 'plain') => { await a.p.evaluate(f => __game.stage.debugFill(__game.ctx, f), flavor); await a.p.waitForTimeout(900); };
  const sp = (a, x, z) => a.scr(x, z, SP_Y);
  const circle = async (a, r, turns, dir = 1, cxw = 0, czw = 0.05, steps = 36) => { await a.down(await sp(a, cxw + r, czw)); for (let i = 1; i <= steps * turns; i++) { const t = dir * i / steps * Math.PI * 2; await a.move(await sp(a, cxw + Math.cos(t) * r, czw + Math.sin(t) * r * 0.9)); await a.p.waitForTimeout(12); } await a.up(); };
  const line = async (a, x0, z0, x1, z1, n = 28) => { await a.down(await sp(a, x0, z0)); for (let i = 1; i <= n; i++) await a.move(await sp(a, x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)); await a.up(); };
  const mass = async a => a.p.evaluate(() => { const f = __game.world.mixVisual.field, N = 80, E = 1.62, PX = 2 * E / N; let s = 0, mx = 0, mz = 0; for (let p = 0; p < f.n; p++) { const v = f.Fd[p] + f.L[p] + f.Dg[p]; s += v; mx += v * ((p % N + 0.5) * PX - E); mz += v * (((p / N | 0) + 0.5) * PX - E); } for (const b of f.butter) { const m = b.vol * 58; s += m; mx += m * b.x; mz += m * b.z; } return { s, cx: mx / s, cz: mz / s }; });
  const butterAng = a => a.p.evaluate(() => { const b = __game.world.mixVisual.field.butter[0]; return b ? { x: b.x, z: b.z, ang: Math.atan2(b.z - 0.05, b.x) } : null; });
  const angDiff = (a0, a1) => { let d = a1 - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

  if (WHICH.includes('C')) {
    console.log('=== 테스트 C: 주걱으로 재료 섞기 ===');
    let a = await open(b, { touch: TOUCH }); await fill(a); const m0 = await mass(a); await shot(a.p, 'phys_C0_start');
    for (let k = 0; k < 3; k++) await line(a, -0.8, 0.1, 0.8, 0.1); await a.p.waitForTimeout(500); let m1 = await mass(a); await shot(a.p, 'phys_C1_pushright');
    ok(m1.cx - m0.cx > 0.04, '오른쪽으로 밀면 재료가 오른쪽으로 이동 (무게중심 x ' + m0.cx.toFixed(3) + ' → ' + m1.cx.toFixed(3) + ')'); ok(Math.abs(m1.s - m0.s) / m0.s < 0.03, '질량 보존 (' + m0.s.toFixed(1) + ' → ' + m1.s.toFixed(1) + ')'); await a.p.close();
    a = await open(b, { touch: TOUCH }); await fill(a); const n0 = await mass(a); for (let k = 0; k < 3; k++) await line(a, 0.8, 0.1, -0.8, 0.1); await a.p.waitForTimeout(500); const n1 = await mass(a);
    ok(n0.cx - n1.cx > 0.04, '왼쪽으로 밀면 왼쪽으로 이동 (x ' + n0.cx.toFixed(3) + ' → ' + n1.cx.toFixed(3) + ')'); await a.p.close();
    a = await open(b, { touch: TOUCH }); await fill(a); const b0 = await butterAng(a); await circle(a, 0.5, 2, 1); await a.p.waitForTimeout(300); const b1 = await butterAng(a); await a.p.close();
    a = await open(b, { touch: TOUCH }); await fill(a); await circle(a, 0.5, 2, -1); await a.p.waitForTimeout(300); const b2 = await butterAng(a); await a.p.close();
    const dcw = angDiff(b0.ang, b1.ang), dccw = angDiff(b0.ang, b2.ang);
    ok(Math.abs(dcw) > 0.15 && Math.abs(dccw) > 0.15 && Math.sign(dcw) !== Math.sign(dccw), '시계/반시계 방향대로 재료가 회전 (버터 위치 각도 변화 ' + dcw.toFixed(2) + ' vs ' + dccw.toFixed(2) + ' rad)');
    a = await open(b, { touch: TOUCH }); await fill(a); for (let k = 0; k < 8; k++) await circle(a, 0.3, 1, 1, -0.55, 0.05); await a.p.waitForTimeout(300);
    const side = await a.p.evaluate(() => { const f = __game.world.mixVisual.field, N = 80, E = 1.62, PX = 2 * E / N; let dl = 0, dr = 0, fr = 0, fl = 0; for (let p = 0; p < f.n; p++) { const x = (p % N + 0.5) * PX - E; if (x < 0) { dl += f.Dg[p]; fl += f.Fd[p]; } else { dr += f.Dg[p]; fr += f.Fd[p]; } } return { dl, dr, fl, fr, mix: __game.state.dough.mix }; }); await shot(a.p, 'phys_C3_oneside');
    console.log('  한쪽만:', JSON.stringify(side, (k, v) => typeof v === 'number' ? +v.toFixed(1) : v)); ok(side.dl > side.dr * 2 && side.mix < 0.9, '한쪽만 섞으면 반대쪽은 그대로 (반죽 왼 ' + side.dl.toFixed(0) + ' / 오 ' + side.dr.toFixed(0) + ', 진행도 ' + side.mix.toFixed(2) + ')'); await a.p.close();
    a = await open(b, { touch: TOUCH }); await fill(a); await circle(a, 0.45, 3, 1); await a.p.waitForTimeout(150); const snapA = await a.p.evaluate(() => Array.from(__game.world.mixVisual.field.Dg, (v, i) => v + __game.world.mixVisual.field.Fd[i] + __game.world.mixVisual.field.L[i] + __game.world.mixVisual.field.Yk[i])); await a.p.waitForTimeout(1500);
    const snapB = await a.p.evaluate(() => Array.from(__game.world.mixVisual.field.Dg, (v, i) => v + __game.world.mixVisual.field.Fd[i] + __game.world.mixVisual.field.L[i] + __game.world.mixVisual.field.Yk[i])); let df = 0, tt = 0; for (let i = 0; i < snapA.length; i++) { df += Math.abs(snapA[i] - snapB[i]); tt += snapA[i]; }
    ok(df / Math.max(tt, 1) < 0.12, '주걱을 멈추면 재료도 멈춤 (1.5초간 변화 ' + (df / Math.max(tt, 1) * 100).toFixed(1) + '%)'); await a.p.close();
    a = await open(b, { touch: TOUCH }); await fill(a); let laps = 0; const t0 = Date.now(); while (laps < 30 && !(await a.p.evaluate(() => __game.state.dough.mixed))) { await circle(a, 0.5, 1, 1); laps++; if (laps % 2 === 0) console.log('    lap', laps, JSON.stringify(await a.p.evaluate(() => { const f = __game.world.mixVisual.field; return { q: +f.stats.q.toFixed(2), mix: +__game.state.dough.mix.toFixed(2), simT: +f.t.toFixed(1) }; }))); if (laps === 2) await shot(a.p, 'phys_C5_early'); if (laps === 4) await shot(a.p, 'phys_C5_mid'); if (laps === 6) await shot(a.p, 'phys_C5_late'); }
    const done = await a.p.evaluate(() => ({ mixed: __game.state.dough.mixed, mesh: __game.world.dough.mesh.visible, st: __game.world.mixVisual.field.stats, t: __game.world.mixVisual.field.t })); console.log('  완료 상태', JSON.stringify(done.st, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v), '시뮬레이션 시간', done.t.toFixed(1), 's'); await a.p.waitForTimeout(600); await shot(a.p, 'phys_C5_done');
    ok(done.mixed, '원 그리며 저어 반죽 완성 (' + laps + '바퀴, ' + ((Date.now() - t0) / 1000).toFixed(0) + '초(에뮬레이션))'); ok(laps >= 3 && laps <= 16, '완성까지 ' + laps + '바퀴 (너무 짧거나 길지 않음)'); ok(!done.mesh, '중앙에 새 구체(반죽 메시)가 생기지 않음 — 높이장이 그대로 반죽'); await a.p.close();
  }
  if (WHICH.includes('D') || WHICH.includes('E')) {
    const toDough = async () => { const a = await open(b, { touch: TOUCH }); await fill(a); await a.p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await a.p.waitForTimeout(500); await a.p.click('#btn-next'); await a.p.waitForTimeout(1500); return a; };
    const gp = (a, x, z) => a.scr(x, z, BOARD);
    const hAt = (a, x, z) => a.p.evaluate(([x, z]) => __game.world.mixVisual.field.heightAt(x, z), [x, z]);
    const drag = async (a, x0, z0, x1, z1, n = 30) => { await a.down(await gp(a, x0, z0)); for (let i = 1; i <= n; i++) await a.move(await gp(a, x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)); await a.p.waitForTimeout(100); await a.up(); await a.p.waitForTimeout(500); };
    if (WHICH.includes('D')) {
      console.log('=== 테스트 D: 자유 반죽 변형 ===');
      const a = await toDough(); let i0 = await a.info(); console.log('  시작:', JSON.stringify({ ext: i0.ext, thick: i0.thick, Dg: i0.Dg.sum })); await shot(a.p, 'phys_D0_start');
      const cx0 = (i0.ext.x0 + i0.ext.x1) / 2, cz0 = (i0.ext.z0 + i0.ext.z1) / 2, hb = await hAt(a, cx0, cz0);
      await a.down(await gp(a, cx0, cz0)); await a.p.waitForTimeout(1300); const hp = await hAt(a, cx0, cz0); await shot(a.p, 'phys_D1_press'); await a.up(); await a.p.waitForTimeout(1500); const hr = await hAt(a, cx0, cz0); const i1 = await a.info();
      ok(hp < hb - 0.03, '중심을 누르면 움푹 들어감 (' + hb.toFixed(3) + ' → ' + hp.toFixed(3) + ')'); ok(hr > hp + 0.005 && hr < hb, '손을 떼면 일부만 복원(탄성) + 일부는 영구 (' + hp.toFixed(3) + ' → ' + hr.toFixed(3) + ')');
      ok(Math.abs(i1.Dg.sum - i0.Dg.sum) / i0.Dg.sum < 0.01, '질량 보존 (' + i0.Dg.sum + ' → ' + i1.Dg.sum + ')');
      const e0 = i1.ext; await drag(a, e0.x0 + 0.1, cz0, e0.x0 - 0.8, cz0); const i2 = await a.info(); await shot(a.p, 'phys_D2_left');
      ok(i2.ext.x0 < e0.x0 - 0.25, '왼쪽 끝을 잡아당기면 왼쪽으로 늘어남 (x0 ' + e0.x0.toFixed(2) + ' → ' + i2.ext.x0.toFixed(2) + ')');
      const e1 = i2.ext; await drag(a, e1.x1 - 0.1, cz0, e1.x1 + 0.8, cz0); const i3 = await a.info(); await shot(a.p, 'phys_D3_right');
      ok(i3.ext.x1 > e1.x1 + 0.25, '오른쪽 끝을 잡아당기면 오른쪽으로 늘어남 (x1 ' + e1.x1.toFixed(2) + ' → ' + i3.ext.x1.toFixed(2) + ')');
      const asp = (i3.ext.x1 - i3.ext.x0) / Math.max(0.1, i3.ext.z1 - i3.ext.z0); ok(asp > 1.35, '길쭉한 형태가 됨 (가로/세로 ' + asp.toFixed(2) + ')');
      const e2 = i3.ext; await drag(a, (e2.x0 + e2.x1) / 2, e2.z0 + 0.1, (e2.x0 + e2.x1) / 2 + 0.5, e2.z0 - 0.5); const i4 = await a.info(); await shot(a.p, 'phys_D4_irregular');
      ok(i4.ext.z0 < e2.z0 - 0.15, '위쪽으로 밀면 위쪽으로 밀림 (z0 ' + e2.z0.toFixed(2) + ' → ' + i4.ext.z0.toFixed(2) + ')');
      await a.p.waitForTimeout(1500); const i5 = await a.info(); ok(Math.abs(i5.ext.x0 - i4.ext.x0) < 0.06 && Math.abs(i5.ext.x1 - i4.ext.x1) < 0.06, '손을 놓은 뒤에도 변형 유지 (원형 복원 없음)');
      await a.p.click('[data-tool="roll"]'); await a.p.waitForTimeout(400); await a.p.click('[data-tool="hand"]'); await a.p.waitForTimeout(400); const i6 = await a.info(); ok(Math.abs(i6.ext.x0 - i5.ext.x0) < 0.03 && Math.abs(i6.Dg.sum - i5.Dg.sum) < 0.5, '손↔밀대 전환 후에도 형태 유지');
      await a.p.click('[data-tool="roll"]'); await a.p.waitForTimeout(300); const t0 = (await a.info()).thick;
      for (let pass = 0; pass < 6; pass++) { const x = -0.9 + pass * 0.35; await a.down(await a.scr(x, -1.2, 0.12)); for (let k = 1; k <= 20; k++) await a.move(await a.scr(x, -1.2 + 2.4 * k / 20, 0.12)); await a.up(); }
      const i7 = await a.info(); ok(i7.thick < t0 - 0.15, '밀대로 펴면 얇아짐 (' + t0 + 'cm → ' + i7.thick + 'cm, 최소 약 1.2cm)'); await shot(a.p, 'phys_D5_rolled');
      await a.p.click('#btn-next'); await a.p.waitForTimeout(1500); await shot(a.p, 'phys_D6_shape');
      console.log('  외곽선', await a.p.evaluate(() => { const p = __game.world.mixVisual.field.lastPoly; if (!p) return null; let x0 = 9, x1 = -9; for (const q of p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); } return { n: p.length, x0, x1 }; }));
      const body = await a.p.evaluate(() => { const b = __game.state.dough.body; let x0 = 9, x1 = -9, z0 = 9, z1 = -9; for (let i = 0; i < b.topo.n; i++) if (b.topo.top[i]) { x0 = Math.min(x0, b.P[i * 3]); x1 = Math.max(x1, b.P[i * 3]); z0 = Math.min(z0, b.P[i * 3 + 2]); z1 = Math.max(z1, b.P[i * 3 + 2]); } return { x0, x1, z0, z1 }; });
      const pe = await a.p.evaluate(() => { const p = __game.world.mixVisual.field.lastPoly; let x0 = 9, x1 = -9, z0 = 9, z1 = -9; for (const q of p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); } return { x0, x1, z0, z1 }; });
      const asp2 = (body.x1 - body.x0) / (body.z1 - body.z0); ok(Math.abs((body.x1 - body.x0) - (pe.x1 - pe.x0)) < 0.3 && Math.abs(asp2 - (pe.x1 - pe.x0) / (pe.z1 - pe.z0)) < 0.12 && Math.abs(asp2 - 1) > 0.1, '모양 단계로 플레이어가 만든(길쭉한) 반죽 형태가 그대로 전달 (외곽선 가로 ' + (pe.x1 - pe.x0).toFixed(2) + ' / 3D 반죽 ' + (body.x1 - body.x0).toFixed(2) + ', 가로/세로 ' + asp2.toFixed(2) + ')');
      await a.p.close();
    }
    if (WHICH.includes('E')) {
      console.log('=== 테스트 E: 안정성 ===');
      const a = await toDough(); const i0 = await a.info(); const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
      for (let r = 0; r < 12; r++) { let x = (rnd() - 0.5) * 1.2, z = (rnd() - 0.5) * 1.0; await a.down(await gp(a, x, z)); for (let k = 0; k < 30; k++) { x += (rnd() - 0.5) * 0.7; z += (rnd() - 0.5) * 0.7; await a.move(await gp(a, Math.max(-1.5, Math.min(1.5, x)), Math.max(-1.5, Math.min(1.5, z)))); } await a.up(); }
      let ie = await a.info(); for (let r = 0; r < 20; r++) { const e = ie.ext, ang = rnd() * 6.28, ex = (e.x0 + e.x1) / 2 + Math.cos(ang) * (e.x1 - e.x0) / 2 * 0.9, ez = (e.z0 + e.z1) / 2 + Math.sin(ang) * (e.z1 - e.z0) / 2 * 0.9; await drag(a, ex, ez, ex + Math.cos(ang) * 0.6, ez + Math.sin(ang) * 0.6, 12); ie = await a.info(); }
      const i1 = await a.info(); await shot(a.p, 'phys_E1_stress'); const nan = ['Fd', 'L', 'Dg', 'Yk'].reduce((s, k) => s + i1[k].nan, 0);
      ok(nan === 0, 'NaN/Infinity 없음'); ok(Math.abs(i1.Dg.sum - i0.Dg.sum) / i0.Dg.sum < 0.03, '반복 드래그 후에도 질량 보존 (' + i0.Dg.sum + ' → ' + i1.Dg.sum + ')'); ok(i1.Dg.max < 2.5 && i1.ext.x1 < 1.6 && i1.ext.x0 > -1.6, '높이/범위 폭주 없음 (최대 높이 ' + i1.Dg.max + ', x ' + i1.ext.x0.toFixed(2) + '~' + i1.ext.x1.toFixed(2) + ')');
      await a.p.click('#btn-next'); await a.p.waitForTimeout(1500); await a.p.click('[data-shape="round"]').catch(() => {}); await a.p.waitForTimeout(1200);
      const cv = await (await a.p.$('#gl')).boundingBox(); await a.p.mouse.click(cv.x + cv.width / 2, cv.y + cv.height / 2); await a.p.waitForTimeout(3200);
      await a.p.click('#btn-next'); await a.p.waitForTimeout(800); await a.p.waitForFunction(() => __game.state.dough.bake >= 0.62, null, { timeout: 60000 }); await a.p.click('#btn-next'); await a.p.waitForTimeout(1500); await a.p.click('#btn-next'); await a.p.waitForTimeout(1800); await shot(a.p, 'phys_E2_result');
      await a.p.click('#btn-save'); await a.p.waitForTimeout(2500); const img = await a.p.evaluate(() => { const i = document.getElementById('img-prev'); return i && i.src ? i.naturalWidth + 'x' + i.naturalHeight : null; }); ok(!!img, '최종 굽기·결과 이미지 저장 (' + img + ')');
      ok(a.errs.length === 0, '페이지 오류 없음 (' + a.errs.length + ')'); await a.p.close();
    }
  }
  console.log(K.fails ? '실패: ' + K.fails : '모든 항목 통과'); await b.close(); process.exit(K.fails ? 1 : 0);
})();
