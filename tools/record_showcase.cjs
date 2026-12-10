'use strict';
// 메인 화면 대표 케이크 기록: 실제 꾸미기 화면에서 실제 마우스 입력(생크림 짜기·드래그, 초코펜, 딸기, 생일초)으로 케이크를 꾸미고,
// 그때 게임이 만든 장식 데이터(d.decor)를 src/showcaseData.js 로 저장한다.   QA_URL=http://localhost:5173/ node tools/record_showcase.cjs [write]
const fs = require('fs'), path = require('path'); const L = require('./qa_lib.cjs');
const WRITE = process.argv[2] === 'write', TAU = Math.PI * 2;
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, between = (a, b) => a + rnd() * (b - a);     // 사람 손처럼 매번 조금씩 다르지만 항상 같은 결과
const sleep = (p, ms) => p.waitForTimeout(ms);

// 필기체 "Happy" 획 (단위: 높이 1 = 대문자, y 위쪽). 오른쪽 기둥에서 a-p-p-y 까지 한 획으로 이어진다
const HAPPY = (() => {
  const shear = pts => pts.map(([x, y]) => [x + 0.24 * y, y]), P = [[1.3, 0.4], [1.42, 0.52], [1.4, 0.2], [1.32, -0.2], [1.27, -0.52], [1.34, -0.22], [1.42, 0.2], [1.56, 0.52], [1.78, 0.45], [1.8, 0.2], [1.64, 0.03], [1.46, 0.14], [1.66, 0.1], [1.82, 0.22], [1.98, 0.42]];
  const p2 = P.slice(1).map(([x, y]) => [x + 0.9, y]);
  const run = [[0.62, 1.0], [0.6, 0.55], [0.54, 0.15], [0.6, 0.0], [0.78, 0.14], [0.92, 0.42], [0.78, 0.5], [0.68, 0.3], [0.75, 0.08], [0.92, 0.1], [1.0, 0.4], [1.0, 0.1], [1.06, 0.0], [1.2, 0.12],
    ...P, ...p2.slice(0, -1), [3.42, 0.5], [3.57, 0.3], [3.52, 0.1], [3.74, 0.0], [3.94, 0.12], [4.1, 0.5], [4.02, 0.1], [3.82, -0.35], [3.58, -0.56], [3.38, -0.46], [3.48, -0.3]];
  return [shear([[0.04, 0.62], [0.12, 1.0], [0.26, 1.04], [0.22, 0.6], [0.12, 0.2], [0.05, -0.02]]), shear([[0.04, 0.48], [0.3, 0.6], [0.58, 0.5]]), shear(run)];
})();

(async () => {
  const b = await L.launch(); const a = await L.open(b, { w: 1000, h: 800 }); const p = a.p;
  await p.evaluate(async () => { const m = await import('/src/showcase.js'); window.__sc = m; m.buildShowcaseBody(__game.ctx, m.SHOWCASE_BODY); __game.goTo(6, true); }); await sleep(p, 2500);
  await p.evaluate(() => { const g = __game, d = g.state.dough; d.decor = [__sc.frostShowcase(g.ctx)]; });                     // 바탕 크림
  const cen = await p.evaluate(() => __game.world.decor.icing.cen), [cx, cz] = cen;
  const tool = async id => { await p.click(`[data-tool="${id}"]`); await sleep(p, 150); };
  const pen = a;                                                                                         // 입력 도우미(a.down/move/up)
  // 윗면 (x,z) → 화면 (여러 점을 한 번에)
  const topScr = pts => p.evaluate(pts => pts.map(([x, z]) => { const g = __game, c = g.engine.camera, V = c.position.constructor, rc = new (g.engine.ray.constructor)(new V(x, 4, z), new V(0, -1, 0)); g.world.dough.group.updateMatrixWorld(true); const h = rc.intersectObjects([g.world.dough.mesh, g.world.decor.icing.mesh], false)[0]; const pt = h ? h.point : new V(x, 0.8, z), v = pt.clone().project(c), r = g.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }), pts);
  // 옆면 (각도 a, 케이크 높이 y) → 화면: 바깥에서 수평으로 쏜 레이가 닿는 점
  const sideScr = pts => p.evaluate(([pts, cx, cz]) => pts.map(([a, y]) => { const g = __game, c = g.engine.camera, V = c.position.constructor, dm = g.world.dough, ca = Math.cos(a), sa = Math.sin(a); dm.group.updateMatrixWorld(true);
    const o = dm.group.localToWorld(new V(cx + ca * 4, y, cz + sa * 4)), rc = new (g.engine.ray.constructor)(o, new V(-ca, 0, -sa)), h = rc.intersectObjects([dm.mesh, g.world.decor.icing.mesh], false)[0]; if (!h) return null;
    const v = h.point.clone().project(c), r = g.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }), [pts, cx, cz]);
  const lastK = () => p.evaluate(() => { const d = __game.state.dough.decor, e = d[d.length - 1]; return e && e.kind === 'cream' ? e.pts[e.pts.length - 1].k : 0; });
  // 눌러서 쌓기: 지정한 높이(k)가 될 때까지 누르고 있다가 뗀다
  const dollop = async (pt, k) => { await a.move(pt); await a.down(pt); const t0 = Date.now(); while ((await lastK()) < k && Date.now() - t0 < 5000) await sleep(p, 40); await a.up(); await sleep(p, 60); };
  // 천천히 드래그
  const drag = async (pts, ms = 45) => { const ok = pts.filter(Boolean); if (ok.length < 2) return; await a.move(ok[0]); await a.down(ok[0]); for (const q of ok.slice(1)) { await p.mouse.move(q.x, q.y, { steps: 2 }); await sleep(p, ms); } await a.up(); await sleep(p, 80); };
  const stroke = async (screen, ms = 14) => { await a.move(screen[0]); await a.down(screen[0]); for (const q of screen.slice(1)) { await p.mouse.move(q.x, q.y, { steps: 2 }); await sleep(p, ms); } await a.up(); await sleep(p, 60); };
  const orbit = async (dAz, dPitch) => { await p.evaluate(([x, y]) => __game.engine.orbitBy(x, y), [dAz, dPitch]); await sleep(p, 900); };

  // ── 1) 초코펜 "Happy" (기본 시점) ──
  await tool('pen'); const SC = 0.19, SY = 0.3, X0 = -4.42 * SC / 2, BASE = 0.04;
  for (const line of HAPPY) {
    const w = []; for (let k = 0; k < line.length - 1; k++) { const [ax, ay] = line[k], [bx, by] = line[k + 1], n = Math.max(1, Math.ceil(Math.hypot((bx - ax) * SC, (by - ay) * SY) / 0.03)); for (let t = k ? 1 : 0; t <= n; t++) { const u = t / n; w.push([cx + X0 + (ax + (bx - ax) * u) * SC, cz + BASE - (ay + (by - ay) * u) * SY]); } }
    await stroke(await topScr(w));
  }
  // ── 2) 윗가장자리 생크림(눌러 쌓기) ──
  await tool('cream'); const NT = 19;
  for (let i = 0; i < NT; i++) { const an = i / NT * TAU + between(-0.05, 0.05), r = 0.97 + between(-0.02, 0.02); await dollop((await topScr([[cx + Math.cos(an) * r, cz + Math.sin(an) * r]]))[0], between(1.08, 1.22)); }
  // ── 3) 딸기 6개 + 생일초 2개 ──
  await tool('strawberry'); const H = Math.PI / 2; const BER = [[3 * H - 0.9, 0.66], [3 * H + 0.9, 0.66], [0.04, 0.7], [Math.PI - 0.04, 0.7], [H - 0.5, 0.64], [H + 0.5, 0.64]];
  for (const [an, r] of BER) { const q = (await topScr([[cx + Math.cos(an) * r, cz + Math.sin(an) * r]]))[0]; await a.move(q); await a.down(q); await sleep(p, 90); await a.up(); await sleep(p, 120); }
  await tool('candle'); for (const [x, z] of [[-0.1, -0.62], [0.12, -0.64]]) { const q = (await topScr([[cx + x, cz + z]]))[0]; await a.move(q); await a.down(q); await sleep(p, 90); await a.up(); await sleep(p, 120); }
  await L.shot(p, 'rec_top');

  // ── 4) 옆면: 시점을 낮추고 한 바퀴 돌며 (소용돌이 · U자 줄 · 바닥 테두리) ──
  await orbit(0, -30); await tool('cream');
  const Y_SW = 0.5, NS = 8, NB = 24, ROT = [];
  const swirlA = i => Math.PI / 2 + i / NS * TAU + 0.2, baseA = i => Math.PI / 2 + i / NB * TAU;
  const sector = an => { const k = Math.round((((an - Math.PI / 2) % TAU) + TAU) % TAU / (Math.PI / 3)) % 6; return k; };
  const jobs = [];
  for (let i = 0; i < NB; i++) { const an = baseA(i) + between(-0.02, 0.02); jobs.push({ s: sector(an), run: async () => { const q = (await sideScr([[an, 0.11 + between(-0.015, 0.015)]]))[0]; if (q) await dollop(q, between(1.0, 1.15)); } }); }
  for (let i = 0; i < NS; i++) {
    const an = swirlA(i) + between(-0.03, 0.03), y0 = Y_SW + between(-0.03, 0.03), Rs = 1.3, N = 30;
    jobs.push({ s: sector(an), run: async () => {          // 안에서 바깥으로 감기는 소용돌이
      const w = []; for (let t = 0; t <= N; t++) { const f = t / N, ph = f * TAU * 1.5 + i, rad = 0.01 + 0.125 * f; w.push([an + rad * Math.cos(ph) / Rs, y0 + rad * Math.sin(ph) * 0.95]); }
      await drag(await sideScr(w), 12); } });
    const a0 = an + 0.15 / Rs, a1 = swirlA(i + 1) - 0.15 / Rs + between(-0.02, 0.02);
    jobs.push({ s: sector((a0 + a1) / 2), run: async () => {          // 소용돌이 사이의 짧은 U자
      const w = []; for (let t = 0; t <= 9; t++) { const u = t / 9; w.push([a0 + (a1 - a0) * u, y0 - 0.02 - 0.09 * Math.sin(Math.PI * u) * (1 + between(-0.1, 0.1))]); }
      await drag(await sideScr(w), 12); } });
  }
  for (let k = 0; k < 6; k++) { const c = Math.PI / 2 + k * Math.PI / 3; const cur = await p.evaluate(() => __game.engine.orbitAzT); await orbit((Math.PI / 2 - c) - cur, 0); for (const j of jobs.filter(j => j.s === k)) await j.run(); await L.shot(p, 'rec_side' + k); }
  await orbit(0, 0); await p.evaluate(() => __game.engine.resetOrbit()); await sleep(p, 1200); await L.shot(p, 'rec_done');
  const out = await p.evaluate(() => __game.state.dough.decor.filter(e => e.kind !== 'icing'));
  const kinds = {}; for (const e of out) kinds[e.kind] = (kinds[e.kind] || 0) + 1; console.log('decor', out.length, kinds, 'errs', a.errs);
  if (WRITE) { fs.writeFileSync(path.join(L.ROOT, 'src', 'showcaseData.js'), ['// tools/record_showcase.cjs 가 실제 꾸미기 도구(마우스 입력)로 케이크를 꾸미며 기록한 장식 데이터', 'export const SHOWCASE = ' + JSON.stringify({ decor: out }) + ';', ''].join('\n')); console.log('wrote showcaseData.js'); }
  await b.close();
})();
