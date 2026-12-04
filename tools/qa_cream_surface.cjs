'use strict';
// 생크림 접지(공중부양)·스패츌러 잔존 형상 검수. 실제 마우스 입력 + 360도 카메라.  QA_URL=... node tools/qa_cream_surface.cjs [seat|spread|all] [모양] [태그]
const L = require('./qa_lib.cjs'); const K = L.makeChecker();
const MODE = process.argv[2] || 'all', SHAPE = process.argv[3] || 'round', TAG = process.argv[4] || 'now';

// ── 페이지 안 도우미 ──
const HELPERS = () => {
  const g = __game, V = g.engine.camera.position.constructor, RC = g.engine.ray.constructor;
  const group = () => g.world.dough.group;
  const toWorld = v => group().localToWorld(v.clone());
  const H = window.__qa = {};
  // 케이크 바깥(방위 az)에서 지정한 위치의 표면 점(로컬)을 찾는다. top: 중심에서 거리 r 인 윗면 / side: 높이 y 의 옆면
  H.point = ({ kind, az, r, y }) => {
    const mesh = g.world.dough.mesh; group().updateMatrixWorld(true); const s = Math.sin(az), c = Math.cos(az), rc = new RC();
    if (kind === 'top') rc.set(toWorld(new V(s * r, 5, c * r)), new V(0, -1, 0));
    else if (kind === 'side') rc.set(toWorld(new V(s * 3, y, c * 3)), new V(-s, 0, -c));
    else rc.set(toWorld(new V(s * r, 5, c * r)), new V(0, -1, 0));
    const hit = rc.intersectObjects([mesh, g.world.paper], false)[0]; return hit ? group().worldToLocal(hit.point.clone()).toArray() : null;
  };
  H.screen = p => { const cam = g.engine.camera, v = toWorld(new V(...p)).project(cam), r = g.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; };
  H.view = (az, pitch, zoom = 1) => { const e = g.engine; e.orbitAz = e.orbitAzT = az; e.orbitPitch = e.orbitPitchT = pitch - e.view.pitch; e.zoom = e.zoomT = zoom; e.direct = true; e.snapCamera(); };
  const doubled = (meshes, fn) => { const mats = meshes.map(m => [m.material, m.material.side]); for (const [m] of mats) m.side = 2; const out = fn(); for (const [m, s] of mats) m.side = s; return out; };
  // 마지막으로 짠 크림의 밑면과 케이크/판 표면 사이의 빈 틈 (접촉점 법선 방향). 이미 짠 크림 위에 짠 것은 아래 크림도 표면으로 본다
  H.gap = (maxR = 0.1) => {
    const d = g.state.dough.decor, e = [...d].reverse().find(x => x.kind === 'cream'), L_ = g.world.decor, mesh = L_.map.get(e.id).obj.children[0]; group().updateMatrixWorld(true);
    const p0 = new V(...e.pts[0].p), n = new V(...e.pts[0].n).normalize();
    const t1 = Math.abs(n.y) < 0.9 ? new V(0, 1, 0).cross(n).normalize() : new V(1, 0, 0).cross(n).normalize(), t2 = n.clone().cross(t1);
    const below = [g.world.dough.mesh, g.world.paper, ...L_.creamMeshes(e.id)];
    let max = 0, sum = 0, cnt = 0, open = 0, deep = 0;
    return doubled([mesh, ...below], () => {
      for (const r of [0, 0.3, 0.6, 0.85, 1].map(f => f * maxR)) for (let k = 0; k < (r ? 12 : 1); k++) {
        const a = k / 12 * 6.283, o = p0.clone().addScaledVector(t1, Math.cos(a) * r).addScaledVector(t2, Math.sin(a) * r).addScaledVector(n, 0.9);
        const rc = new RC(toWorld(o), n.clone().negate().transformDirection(group().matrixWorld));
        const hc = rc.intersectObject(mesh, false).filter(h => h.distance < 1.25); if (!hc.length) continue; const under = hc[hc.length - 1].distance;
        const hs = rc.intersectObjects(below, false)[0]; if (!hs) continue;
        const gap = hs.distance - under; cnt++; if (gap > max) max = gap; if (gap > 0) sum += gap; if (gap > 0.012) open++; if (r === 0 && -gap > deep) deep = -gap;
      }
      return { max: +max.toFixed(3), on: !!e.pts[0].on, p: e.pts[0].p.map(v => +v.toFixed(2)), n_: e.pts[0].n.map(v => +v.toFixed(2)), mean: +(sum / (cnt || 1)).toFixed(3), open: cnt ? +(open / cnt).toFixed(2) : 1, n: cnt, deep: +deep.toFixed(3) };
    });
  };
  // 짠 크림 중 케이크/판 표면에서 th 보다 높이 남아 있는(그려지는) 정점 수
  H.residual = async th => {
    const T = (await import('/node_modules/three/build/three.module.js')), dm = g.world.dough, A = dm.arr, I = dm.topo.index, tt = dm.topo.topTris, tri = new T.Triangle(), q = new T.Vector3(), p = new T.Vector3();
    const tris = []; for (let k = 0; k < tt.length; k++) { const t = tt[k], v = [0, 1, 2].map(j => new T.Vector3().fromArray(A, I[t + j] * 3)); const c = v[0].clone().add(v[1]).add(v[2]).divideScalar(3); tris.push({ v, c, r: Math.max(...v.map(x => x.distanceTo(c))) }); }
    const dist = pt => { let best = Math.max(0, pt.y); for (const t of tris) { if (pt.distanceTo(t.c) - t.r >= best) continue; tri.set(...t.v); tri.closestPointToPoint(pt, q); best = Math.min(best, q.distanceTo(pt)); } return best; };
    let high = 0, total = 0, max = 0, side = 0;
    for (const e of g.state.dough.decor) {
      if (e.kind !== 'cream' || e.absorbedBy) continue; const rec = g.world.decor.map.get(e.id); if (!rec) continue; const geo = rec.obj.children[0].geometry, P = geo.attributes.position.array, idx = geo.index.array, used = new Set();
      for (let i = 0; i < idx.length; i += 3) if (!(idx[i] === idx[i + 1] && idx[i] === idx[i + 2])) { used.add(idx[i]); used.add(idx[i + 1]); used.add(idx[i + 2]); }
      total += P.length / 3;
      for (const v of used) { p.fromArray(P, v * 3); const h = dist(p); if (h > max) max = h; if (h > th) { high++; if (p.y < 0.55) side++; } }
    }
    return { high, lowSide: side, total, max: +max.toFixed(3) };
  };
  H.coat = () => { const I = g.world.decor.icing; return { mass: +(I.mass || 0).toFixed(3) }; };
};

async function setup(b, shape) {
  const a = await L.open(b, { w: 390, h: 844 }), p = a.p;
  await p.evaluate(() => __game.stage.debugFill(__game.ctx, 'plain')); await p.waitForTimeout(700);
  await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await p.click('#btn-next'); await p.waitForTimeout(1200);
  await p.evaluate(() => { __game.state.dough.knead = 1; }); await p.click('#btn-next'); await p.waitForTimeout(1000);
  await p.click(`[data-shape="${shape}"]`); await p.waitForTimeout(1200);
  const cv = await (await p.$('#gl')).boundingBox(); await p.mouse.click(cv.x + cv.width / 2, cv.y + cv.height / 2); await p.waitForTimeout(3000);
  await p.click('#btn-next'); await p.waitForTimeout(800); await p.waitForFunction(() => __game.state.dough.bake >= 0.62, null, { timeout: 90000 }); await p.click('#btn-next'); await p.waitForFunction(() => __game.state.stageIndex === 6, null, { timeout: 30000 }); await p.waitForTimeout(1500);
  await p.evaluate(HELPERS);
  return a;
}
const view = async (p, az, pitch, zoom) => { await p.evaluate(([a, b, c]) => __qa.view(a, b, c), [az, pitch, zoom || 1]); await p.waitForTimeout(250); };
const screenOf = (p, spec) => p.evaluate(s => { const q = __qa.point(s); return q && __qa.screen(q); }, spec);
const tool = (p, id) => p.click(`[data-tool="${id}"]`);
const shot = (p, n) => p.screenshot({ path: require('path').join(L.ROOT, 'screenshot', `cs_${TAG}_${SHAPE}_${n}.png`), clip: { x: 0, y: 150, width: 390, height: 440 } });

async function click(a, spec, ms = 120, pitch = 50) {
  await view(a.p, spec.az, pitch); const c = await screenOf(a.p, spec); if (!c) return false;
  await a.down(c); await a.p.waitForTimeout(ms); await a.up(); await a.p.waitForTimeout(350); return true;
}

async function seat(b) {
  const a = await setup(b, SHAPE), p = a.p; await tool(p, 'cream');
  const PI = Math.PI, spots = [
    ['윗면 중앙', { kind: 'top', az: 0, r: 0.05 }], ['윗면 가장자리(앞)', { kind: 'top', az: 0.5, r: 0.55 }], ['둥근 모서리(앞)', { kind: 'side', az: -0.5, y: 0.8 }],
    ['측면(앞)', { kind: 'side', az: 0.1, y: 0.45 }], ['측면 하단', { kind: 'side', az: 0.8, y: 0.2 }], ['뒤쪽 모서리', { kind: 'side', az: PI, y: 0.75 }],
    ['오른쪽 측면', { kind: 'side', az: PI / 2, y: 0.5 }], ['왼쪽 측면', { kind: 'side', az: -PI / 2, y: 0.6 }], ['판 위', { kind: 'plate', az: 0.2, r: 1.35 }],
  ];
  for (const [name, spec] of spots) {
    const before = await p.evaluate(() => __game.state.dough.decor.length);
    await click(a, spec, 120, spec.kind === 'side' ? 28 : 50);
    if ((await p.evaluate(() => __game.state.dough.decor.length)) === before) { K.ok(false, name + ': 크림이 생성되지 않음'); continue; }
    const r = await p.evaluate(() => __qa.gap()); K.ok(r.n > 5 && r.max <= 0.015 && r.deep <= 0.045, `${name}: 밑면 빈 틈 최대 ${r.max} · 평균 ${r.mean} · 중심이 표면 아래로 묻힌 깊이 ${r.deep}` + (r.max > 0.015 ? JSON.stringify(r) : ''));
  }
  // 길게 눌러 쌓기: 바닥 위치 유지
  await view(p, 0, 55); let c = await screenOf(p, { kind: 'top', az: -2.2, r: 0.35 }); await a.down(c); await p.waitForTimeout(150);
  const base0 = await p.evaluate(() => JSON.stringify([...__game.state.dough.decor].pop().pts[0])); await p.waitForTimeout(1800); await a.up(); await p.waitForTimeout(400);
  K.ok(base0 === await p.evaluate(() => { const q = { ...[...__game.state.dough.decor].pop().pts[0] }; const o = JSON.parse(JSON.stringify(q)); return JSON.stringify(o); }).then(s => { const x = JSON.parse(s), y = JSON.parse(base0); return JSON.stringify({ ...x, k: y.k }); }), '길게 눌러도 바닥 위치·방향 유지');
  let r = await p.evaluate(() => __qa.gap()); K.ok(r.max <= 0.015, `길게 쌓은 크림 밑면 틈 ${r.max}` + JSON.stringify(r));
  // 크림 위에 크림
  await click(a, { kind: 'top', az: 0, r: 0.07 }, 400, 55); r = await p.evaluate(() => __qa.gap()); K.ok(r.max <= 0.03, `크림 위에 짠 크림 틈 ${r.max}` + JSON.stringify(r));
  // 가장자리를 따라 드래그
  await view(p, 2.45, 40); const path = []; for (let i = 0; i <= 14; i++) path.push(await screenOf(p, { kind: 'side', az: 2.0 + i * 0.065, y: 0.68 }));      // 다른 크림이 없는 뒤쪽 오른편
  await a.down(path[0]); for (const q of path.slice(1)) { await a.move(q); await p.waitForTimeout(60); } await a.up(); await p.waitForTimeout(500);
  const rr = await p.evaluate(() => { const e = [...__game.state.dough.decor].pop(), V = __game.engine.camera.position.constructor; const keep = e.pts; let worst = 0, deep = 0; for (let i = 1; i < keep.length - 1; i++) { e.pts = keep.slice(i); const r = __qa.gap(0.11 * keep[i].k * 0.5); worst = Math.max(worst, r.max); deep = Math.max(deep, __qa.gap(0.001).deep); } e.pts = keep; return { worst, deep, n: keep.length }; });
  K.ok(rr.n > 1 && rr.worst <= 0.02 && rr.deep <= 0.05, `모서리 드래그 줄(점 ${rr.n}) 밑면 틈 최대 ${rr.worst} · 묻힌 깊이 ${rr.deep}`);
  const sig = () => p.evaluate(() => __game.state.dough.decor.filter(e => e.kind === 'cream').map(e => { const g = __game.world.decor.map.get(e.id).obj.children[0].geometry.attributes.position.array; let s = 0; for (let i = 0; i < g.length; i++) s += g[i] * ((i % 7) + 1); return +s.toFixed(2); }).join());
  const s0 = await sig(); for (const [az, name] of [[0, 'seat_front'], [Math.PI / 2, 'seat_right'], [Math.PI, 'seat_back'], [-Math.PI / 2, 'seat_left']]) { await view(p, az, 22); await shot(p, name); }
  await view(p, 0, 60); await tool(p, 'pen'); await tool(p, 'spatula'); await p.waitForTimeout(200);
  K.ok(s0 === await sig(), '카메라 회전·도구 전환 후에도 크림 형태·위치 불변');
  K.ok(a.errs.length === 0, '페이지 오류 없음 ' + a.errs.join('|'));
}

// 화면의 케이크 영역을 가로·세로로 문지른다 (실제 마우스)
async function rub(a, az, pitch) {
  const p = a.p; await view(p, az, pitch);
  const box = await p.evaluate(() => { const g = __game, A = g.world.dough.arr; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < A.length; i += 3) { const q = __qa.screen([A[i], A[i + 1], A[i + 2]]); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); } return { x0, x1, y0, y1 }; });
  const stroke = async (from, to) => { await a.down(from); for (let i = 1; i <= 10; i++) { await a.move({ x: from.x + (to.x - from.x) * i / 10, y: from.y + (to.y - from.y) * i / 10 }); await p.waitForTimeout(85); } await a.up(); await p.waitForTimeout(90); };
  const W = box.x1 - box.x0, Hh = box.y1 - box.y0;
  for (let i = 0; i < 8; i++) { const y = box.y0 + Hh * (0.1 + 0.88 * i / 7); const pts = [{ x: box.x0 - 4, y }, { x: box.x1 + 4, y }]; if (i % 2) pts.reverse(); await stroke(...pts); }
  for (let i = 0; i < 5; i++) { const x = box.x0 + W * (0.12 + 0.76 * i / 4); const pts = [{ x, y: box.y0 }, { x, y: box.y1 + 4 }]; if (i % 2) pts.reverse(); await stroke(...pts); }
}

async function spread(b, color) {
  const a = await setup(b, SHAPE), p = a.p, PI = Math.PI; await tool(p, 'cream'); await p.click(`[data-creamcolor="${color}"]`);
  // 윗면 줄 + 옆면 도폴 + 옆면 줄 + 하단
  await view(p, 0, 70); for (const r of [0.28, 0.5]) { const path = []; for (let i = 0; i <= 12; i++) path.push(await screenOf(p, { kind: 'top', az: -PI + i * PI / 6, r })); await a.down(path[0]); for (const q of path.slice(1)) { await a.move(q); await p.waitForTimeout(60); } await a.up(); await p.waitForTimeout(300); }
  for (let k = 0; k < 8; k++) await click(a, { kind: 'side', az: k * PI / 4, y: k % 2 ? 0.2 : 0.55 }, 120, 28);
  await view(p, 0, 28); { const path = []; for (let i = 0; i <= 10; i++) path.push(await screenOf(p, { kind: 'side', az: -0.55 + i * 0.11, y: 0.35 })); await a.down(path[0]); for (const q of path.slice(1)) { await a.move(q); await p.waitForTimeout(60); } await a.up(); await p.waitForTimeout(300); }
  await view(p, 0, 45); await shot(p, color + '_1_piped'); await view(p, PI, 25); await shot(p, color + '_1_piped_back');
  const r0 = await p.evaluate(() => __qa.residual(0.075));
  const sig = () => p.evaluate(() => __game.state.dough.decor.filter(e => e.kind === 'cream').map(e => { const g = __game.world.decor.map.get(e.id).obj.children[0].geometry.attributes.position.array; let s = 0; for (let i = 0; i < g.length; i++) s += g[i] * ((i % 7) + 1); return +s.toFixed(2); }).join());
  const s0 = await sig(); await view(p, 0, 50); await tool(p, 'spatula'); const c = await screenOf(p, { kind: 'top', az: 0, r: 0.3 }); await p.mouse.move(c.x, c.y); await p.mouse.move(c.x + 40, c.y, { steps: 5 }); await p.waitForTimeout(300); await a.down(c); await a.up(); await p.waitForTimeout(300);
  K.ok(s0 === await sig(), '선택·이동·클릭만으로는 크림 형태 불변');
  const stages = [];
  for (let pass = 0; pass < 2; pass++) {
    for (const [az, pitch] of [[0, 62], [0, 24], [PI / 2, 24], [PI, 24], [-PI / 2, 24], [PI, 62]]) await rub(a, az, pitch);
    stages.push(await p.evaluate(() => __qa.residual(0.075))); await view(p, 0, 45); await shot(p, `${color}_2_rub${pass + 1}`);
  }
  console.log('  짠 직후', JSON.stringify(r0), '\n  1차 문지름', JSON.stringify(stages[0]), '\n  2차 문지름', JSON.stringify(stages[1]));
  K.ok(stages[1].high <= r0.high * 0.02, `표면 위 0.075 넘게 남은 짠 크림 정점 ${r0.high} → ${stages[0].high} → ${stages[1].high}`);
  K.ok(stages[1].lowSide <= 10, `측면·하단 잔존 정점 ${stages[1].lowSide}`);
  for (const [az, n] of [[0, 'front'], [PI / 2, 'right'], [PI, 'back'], [-PI / 2, 'left']]) { await view(p, az, 22); await shot(p, `${color}_3_${n}`); }
  await view(p, 0, 70); await shot(p, color + '_3_top');
  await p.click('#btn-next'); await p.waitForTimeout(2200); await p.screenshot({ path: require('path').join(L.ROOT, 'screenshot', `cs_${TAG}_${SHAPE}_${color}_4_result.png`) });
  await p.click('#btn-save'); await p.waitForSelector('#img-modal:not(.hidden)', { timeout: 60000 }); await p.waitForTimeout(500);
  const url = await p.evaluate(async () => { const i = document.getElementById('img-prev'); const bl = await (await fetch(i.src)).blob(); return new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(bl); }); });
  require('fs').writeFileSync(require('path').join(L.ROOT, 'screenshot', `cs_${TAG}_${SHAPE}_${color}_5_saved.png`), Buffer.from(url.split(',')[1], 'base64'));
  K.ok(a.errs.length === 0, '페이지 오류 없음 ' + a.errs.join('|'));
}

// 부분 도포: 닿지 않은 장식은 그대로, 크림 양은 보존, 되돌리기/다른 도구/추가 짜기
async function keep(b) {
  const a = await setup(b, SHAPE), p = a.p; await tool(p, 'cream'); await view(p, 0, 55);
  await click(a, { kind: 'top', az: -Math.PI / 2, r: 0.4 }, 300, 55); await click(a, { kind: 'top', az: Math.PI / 2, r: 0.4 }, 300, 55); await click(a, { kind: 'plate', az: 0.9, r: 1.5 }, 300, 55);
  const geo = i => p.evaluate(i => { const e = __game.state.dough.decor.filter(x => x.kind === 'cream')[i], g = __game.world.decor.map.get(e.id).obj.children[0].geometry, A = g.attributes.position.array; let s = 0; for (let k = 0; k < A.length; k++) s += A[k] * ((k % 7) + 1); return { s: +s.toFixed(3), k: e.k ? +(e.k.reduce((x, y) => x + y, 0) / e.k.length).toFixed(3) : 1 }; }, i);
  const state = async () => [await geo(0), await geo(1), await geo(2)];
  const total = () => p.evaluate(() => { const I = __game.world.decor.icing; let rest = 0; for (const e of __game.state.dough.decor) { if (e.kind !== 'cream') continue; const U = __game.world.decor.map.get(e.id).obj.children[0].geometry.userData; if (!U.ref) continue; const k = e.k || []; let left = 0; for (let v = 0; v < U.ref.h.length; v++) left += U.ref.h[v] * (k.length ? k[v] : 1); rest += U.ref.vol * left / U.ref.sum - U.ref.vol; } return { skin: I.mass + I.load + I.pload, removed: -rest }; });
  const s0 = await state(); await view(p, 0, 55); await tool(p, 'spatula');
  const stroke = async (r0, r1) => { await view(p, 0, 55); const from = await screenOf(p, { kind: 'top', az: -Math.PI / 2, r: r0 }), to = await screenOf(p, { kind: 'top', az: -Math.PI / 2, r: r1 }); await a.down(from); for (let i = 1; i <= 10; i++) { await a.move({ x: from.x + (to.x - from.x) * i / 10, y: from.y + (to.y - from.y) * i / 10 }); await p.waitForTimeout(85); } await a.up(); await p.waitForTimeout(300); };
  await stroke(0.62, 0.15); const s1 = await state(); await shot(p, 'keep_1');
  K.ok(s1[0].k < 0.9 && s1[1].s === s0[1].s && s1[2].s === s0[2].s, `지나간 크림만 눌림 (왼쪽 남은 높이 ${s1[0].k}, 오른쪽·판 크림 그대로)`);
  await stroke(0.15, 0.62); const s2 = await state(); K.ok(s2[0].k < s1[0].k, `다시 문지를수록 더 낮아짐 ${s1[0].k} → ${s2[0].k}`);
  const t = await total(); K.ok(t.removed > 0 && Math.abs(t.skin - t.removed) / t.removed < 0.05, `크림 양 보존: 짠 크림에서 줄어든 ${t.removed.toFixed(4)} ≈ 펴 바른 크림 ${t.skin.toFixed(4)}`);
  await tool(p, 'pen'); await tool(p, 'cream'); await p.waitForTimeout(200); K.ok(JSON.stringify(s2) === JSON.stringify(await state()), '도구를 바꿔도 상태 유지');
  const m0 = (await total()).skin; await click(a, { kind: 'top', az: 0, r: 0.3 }, 200, 55); K.ok(Math.abs((await total()).skin - m0) < 1e-6 && JSON.stringify(s2) === JSON.stringify(await state()), '도포 후 크림을 더 짜도 기존 크림층 그대로');
  for (let i = 0; i < 3; i++) { await p.click('#dc-undo'); await p.waitForTimeout(250); }
  K.ok(JSON.stringify(s0) === JSON.stringify(await state()) && (await total()).skin < 1e-6, '되돌리기: 짠 크림 모양·펴 바른 크림 원상 복원');
  K.ok(a.errs.length === 0, '페이지 오류 없음 ' + a.errs.join('|'));
}

(async () => {
  const b = await L.launch();
  try {
    if (MODE === 'keep' || MODE === 'all') { console.log('[C] 보존', SHAPE); await keep(b); }
    if (MODE === 'seat' || MODE === 'all') { console.log('[A] 접지', SHAPE); await seat(b); }
    if (MODE === 'spread' || MODE === 'all') { const color = process.env.QA_COLOR || 'pink'; console.log('[B] 도포', SHAPE, color); await spread(b, color); }
  } finally { await b.close(); }
  console.log('fails', K.fails); process.exit(K.fails ? 1 : 0);
})();
