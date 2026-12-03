'use strict';
// 계란 깨기 검수: 시간별 캡처, 좌우 대칭 분리, 낙하 위치, 투명 흰자, 껍데기 제거, 소요 시간.  QA_URL=... node tools/qa_egg_crack.cjs [pc|m]
const L = require('./qa_lib.cjs'), path = require('path'); const c = L.makeChecker(); const MODE = process.argv[2] || 'm';
(async () => {
  const b = await L.launch(), a = await L.open(b, MODE === 'pc' ? { w: 1366, h: 768 } : { w: 390, h: 844, touch: true }), p = a.p;
  const py = await p.evaluate(() => __game.world.fx.planeY), AT = [0.45, -0.25];
  const at = (x, z) => a.scr(x, z, py, a.touch ? 70 : 0);
  await p.click('[data-step="egg"]'); await p.waitForTimeout(600); await a.hover(await at(...AT)); await p.waitForTimeout(500);
  const mid = await a.scr(AT[0], AT[1], py - 0.9), clip = { x: Math.max(0, mid.x - 170), y: Math.max(0, mid.y - 190), width: 340, height: 400 };
  // 애니메이션 시간을 직접 진행시켜 정확한 시점을 캡처한다
  await a.down(await at(...AT)); await p.waitForTimeout(700);                       // 계란이 조준 위치까지 따라온 뒤 멈춘다
  await p.evaluate(() => { const fx = __game.world.fx; window.__up = fx.update.bind(fx); fx.update = () => {}; });
  await a.up(); await p.waitForTimeout(300);
  let t = 0, dur = 0; const rec = [];
  const step = to => p.evaluate(([from, to]) => { const fx = __game.world.fx; for (let s = from; s < to - 1e-6; s += 1 / 60) window.__up(1 / 60); const an = fx.anims[0]; if (!an) return null; const g = fx.group.children.find(o => o.type === 'Group' && o.children.length === 3); if (!g) return null; const [r, l] = g.children; return { t: an.t, rx: r.position.x, lx: l.position.x, ry: r.position.y, ly: l.position.y, rr: r.rotation.z, lr: l.rotation.z, gz: g.rotation.z, gy: g.position.y }; }, [t, to]);
  for (const [to, n] of [[0.14, '0turn'], [0.34, '1hit'], [0.5, '2crack'], [0.68, '3open'], [0.84, '4pour'], [0.96, '5fall'], [1.14, '6land'], [1.32, '7lift'], [1.46, '8gone']]) { rec.push([n, await step(to)]); t = to; await p.waitForTimeout(120); await p.screenshot({ path: path.join(L.ROOT, 'screenshot', `crack_${MODE}_${n}.png`), clip }); }
  dur = await p.evaluate(() => { let n = 0; while (__game.world.fx.anims.length && n < 200) { window.__up(1 / 60); n++; } return n / 60; });
  await p.evaluate(() => { __game.world.fx.update = window.__up; }); await p.waitForTimeout(1800);
  await p.screenshot({ path: path.join(L.ROOT, 'screenshot', `crack_${MODE}_9settled.png`), clip }); await L.shot(p, `crack_${MODE}_full`);
  const open = rec.filter(([, r]) => r && r.t > 0.55 && r.t < 1.05).map(x => x[1]);
  c.ok(open.length > 0 && open.every(r => Math.abs(r.rx + r.lx) < 1e-6 && Math.abs(r.ry - r.ly) < 1e-6 && Math.abs(r.rr + r.lr) < 1e-6 && Math.abs(r.gz) < 1e-6), '좌우 대칭으로 벌어짐(위아래 차이·회전 없음)');
  c.ok(1.46 + dur <= 1.62, `전체 시간 ${(1.46 + dur).toFixed(2)}초`);
  const s = await p.evaluate(() => { const f = __game.world.mixVisual.field; let yk = 0, ew = 0, l = 0; for (let i = 0; i < f.n; i++) { yk += f.Yk[i]; ew += f.Ew[i]; l += f.L[i]; } const y = f.yolks[0]; return { yk: +yk.toFixed(2), ew: +ew.toFixed(2), l: +l.toFixed(2), y: y && [+y.x.toFixed(2), +y.z.toFixed(2)], white: f.white.visible, meshes: __game.world.fx.group.children.filter(o => o.visible && o.type !== 'InstancedMesh').length }; });
  c.ok(s.y && Math.hypot(s.y[0] - AT[0], s.y[1] - AT[1]) < 0.15, `깨뜨린 위치에 안착: 노른자 ${s.y} (조준 ${AT})`);
  c.ok(Math.abs(s.yk - 10) < 0.5 && Math.abs(s.l - 30) < 1 && s.ew > 27 && s.white, `투입량 유지(노른자 ${s.yk}, 흰자 ${s.l}), 투명 흰자 ${s.ew}`);
  // 섞으면 노른자가 터지고 흰자가 풀린다
  const m = await p.evaluate(() => { const f = __game.world.mixVisual.field, y = f.yolks[0]; const c0 = [y.x, y.z]; for (let k = 0; k < 420; k++) { const g = k * 0.22, r = 0.25 + 0.55 * ((k % 60) / 60), x = c0[0] * (k < 60 ? 1 : 0) + Math.cos(g) * (k < 60 ? 0.1 : r), z = c0[1] * (k < 60 ? 1 : 0) + Math.sin(g) * (k < 60 ? 0.1 : r); f.push(x, z, -Math.sin(g) * 0.12, Math.cos(g) * 0.12, { R: 0.55 }); f.update({}, 0.03); } let ew = 0; for (let i = 0; i < f.n; i++) ew += f.Ew[i]; return { yolks: f.yolks.length, ew: +ew.toFixed(2) }; });
  c.ok(m.yolks === 0 && m.ew < s.ew * 0.4, `저으면 노른자 터짐·흰자 풀림 (노른자 ${m.yolks}, 흰자 ${s.ew} → ${m.ew})`);
  c.ok(!a.errs.length, '페이지 오류 없음 ' + a.errs.join('|'));
  await b.close(); console.log('fails', c.fails); process.exit(c.fails ? 1 : 0);
})();
