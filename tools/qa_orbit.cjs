'use strict';
// 꾸미기 360도 회전 QA: 두 손가락/우클릭 회전, 확대 범위, 회전 중 장식 미생성, 회전 후 도구 정확도, 결과 저장.  QA_URL=... node tools/qa_orbit.cjs [m|pc]
const path = require('path'); const L = require('./qa_lib.cjs'); const c = L.makeChecker(); const MODE = process.argv[2] || 'm';
(async () => {
  const touch = MODE === 'm', b = await L.launch(), a = await L.open(b, touch ? { w: 390, h: 844, touch: true } : { w: 1366, h: 768 }), p = a.p;
  await p.evaluate(() => { __showcase.buildShowcaseBody(__game.ctx); __game.state.dough.decor = []; __game.goTo(6, true); }); await p.waitForTimeout(2500);
  const cdp = touch ? await p.context().newCDPSession(p) : null;
  const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  const box = await (await p.$('#gl')).boundingBox(), CX = box.x + box.width / 2, CY = box.y + box.height * 0.45;
  const cam = () => p.evaluate(() => { const g = __game, v = g.engine.camera.position, lx = v.x - 0, lz = v.z - 0.2, ly = v.y - 0.2, d = Math.hypot(lx, ly, lz); return { x: +v.x.toFixed(2), y: +v.y.toFixed(2), z: +v.z.toFixed(2), az: Math.round(Math.atan2(lx, lz) * 180 / Math.PI), pitch: Math.round(Math.asin(ly / d) * 180 / Math.PI), d: +d.toFixed(2), n: g.state.dough.decor.length, azT: g.engine.orbitAzT }; });
  const tool = async id => { await p.click(`[data-tool="${id}"]`); await p.waitForTimeout(100); };
  // 회전: 손가락 두 개(또는 우클릭)를 dx,dy 픽셀 이동
  const rotate = async (dx, dy, { first = 20 } = {}) => {
    if (touch) {
      const A = [CX - 60, CY], B = [CX + 60, CY];
      await T('touchStart', [[...A, 1]]); await p.waitForTimeout(first); await T('touchStart', [[...A, 1], [...B, 2]]);
      for (let i = 1; i <= 12; i++) await T('touchMove', [[A[0] + dx * i / 12, A[1] + dy * i / 12, 1], [B[0] + dx * i / 12, B[1] + dy * i / 12, 2]]);
      await T('touchEnd', [[B[0] + dx, B[1] + dy, 2]]); await T('touchEnd', []);
    } else { await p.mouse.move(CX, CY); await p.mouse.down({ button: 'right' }); await p.mouse.move(CX + dx, CY + dy, { steps: 12 }); await p.mouse.up({ button: 'right' }); }
    await p.waitForTimeout(700);
  };
  const azTo = async deg => { const cur = (await cam()).az; let d = ((deg - cur + 540) % 360) - 180; while (Math.abs(d) > 2) { const step = Math.max(-80, Math.min(80, d)); await rotate(-step * Math.PI / 180 / 0.0095, 0); d = ((deg - (await cam()).az + 540) % 360) - 180; if (Math.abs(step) < 5) break; } };

  c.ok(!(await p.$('#views')) && (await p.$$('[data-view]')).length === 0, '앞쪽/위쪽/뒤쪽 버튼과 컨테이너 없음');
  const hint = await p.textContent('#hint'); c.ok(hint === (touch ? '두 손가락으로 화면을 돌려보세요' : '우클릭 드래그로 화면을 돌려보세요'), `안내: ${hint}`);
  const c0 = await cam(); c.ok(c0.az === 0 && Math.abs(c0.pitch - 60) <= 2, `시작 시점 az ${c0.az} pitch ${c0.pitch}`);

  for (const t of ['choco', 'cream', 'spatula', 'strawberry', 'sprinkle']) { await tool(t); await rotate(150, 40, { first: 30 }); await rotate(-90, -40, { first: 120 }); }
  let s = await cam(); c.ok(s.n === 0, `도구 5종을 든 채 회전해도 장식 0개 (${s.n})`);
  // 360도
  const a0 = (await cam()).azT; for (let i = 0; i < 5; i++) await rotate(-170, 0); s = await cam(); c.ok(Math.abs(s.azT - a0) > Math.PI * 2, `수평 ${Math.round(Math.abs(s.azT - a0) * 180 / Math.PI)}도 연속 회전`);
  await rotate(0, 600); await rotate(0, 600); s = await cam(); c.ok(s.pitch >= 84 && s.pitch <= 89, `윗면 시점 pitch ${s.pitch}`); await L.shot(p, `orb_${MODE}_top`);
  await rotate(0, -600); await rotate(0, -600); s = await cam(); c.ok(s.pitch >= 17 && s.pitch <= 20 && s.y > 1, `낮은 시점 제한 pitch ${s.pitch}, 높이 ${s.y}`); await L.shot(p, `orb_${MODE}_low`);
  const d1 = (await cam()).d; await rotate(0, 150); const d2 = (await cam()).d; c.ok(Math.abs(d1 - d2) < 0.15, `상하 회전 중 거리 일정 (${d1} → ${d2})`);
  // 확대/축소
  const pinch = async (from, to) => { if (touch) { await T('touchStart', [[CX - from, CY, 1]]); await T('touchStart', [[CX - from, CY, 1], [CX + from, CY, 2]]); for (let i = 1; i <= 10; i++) { const r = from + (to - from) * i / 10; await T('touchMove', [[CX - r, CY, 1], [CX + r, CY, 2]]); } await T('touchEnd', []); } else { await p.mouse.move(CX, CY); await p.mouse.wheel(0, to > from ? -3000 : 3000); } await p.waitForTimeout(800); };
  await pinch(20, 180); const zin = await cam(); await pinch(180, 10); const zout = await cam(); c.ok(zin.d < d2 * 0.8 && zout.d > zin.d * 1.8 && zin.d >= 3.3, `확대 ${zin.d} / 축소 ${zout.d}`);
  await pinch(60, 85); s = await cam(); c.ok(s.n === 0, `확대·축소 중 장식 0개`);

  // 우클릭 / 두 손가락 후 남은 손가락
  await tool('choco');
  if (touch) {
    await T('touchStart', [[CX - 40, CY, 1]]); await T('touchStart', [[CX - 40, CY, 1], [CX + 40, CY, 2]]); await T('touchEnd', [[CX + 40, CY, 2]]);
    for (let i = 0; i < 10; i++) await T('touchMove', [[CX - 40 + i * 8, CY + i * 3, 1]]); await p.waitForTimeout(200);
    s = await cam(); c.ok(s.n === 0, `한 손가락을 먼저 떼도 남은 손가락으로 그려지지 않음 (${s.n})`); await T('touchEnd', []);
  } else {
    await p.mouse.move(CX, CY); await p.mouse.down(); await p.mouse.down({ button: 'right' }); await p.mouse.move(CX + 60, CY, { steps: 5 }); await p.mouse.up({ button: 'right' }); await p.mouse.move(CX + 100, CY + 30, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(300);
    s = await cam(); c.ok(s.n === 0, `왼쪽을 누른 채 우클릭 회전 후 남은 왼쪽으로 그려지지 않음 (${s.n})`);
    c.ok(await p.evaluate(() => { const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); document.getElementById('gl').dispatchEvent(ev); return ev.defaultPrevented; }), '캔버스 컨텍스트 메뉴 차단');
  }
  // 오래 그린 선은 두 번째 손가락이 닿아도 남는다
  if (touch) {
    await T('touchStart', [[CX - 30, CY, 1]]); for (let i = 0; i < 8; i++) { await T('touchMove', [[CX - 30 + i * 8, CY, 1]]); await p.waitForTimeout(60); } await T('touchStart', [[CX + 26, CY, 1], [CX + 90, CY + 60, 2]]); await T('touchEnd', []); await p.waitForTimeout(300);
    s = await cam(); c.ok(s.n === 1, `한참 그린 선은 회전으로 넘어가도 유지 (${s.n})`); await p.click('#dc-undo');
  }

  // 회전 후 정확도: 화면의 한 점을 누르면 그 점의 실제 표면(케이크/판)에 놓인다
  const target = (x, y, z) => p.evaluate(([x, y, z]) => { const g = __game, cm = g.engine.camera; cm.updateMatrixWorld(); const V = cm.position.constructor, v = new V(x, y, z).project(cm), r = g.engine.canvas.getBoundingClientRect(); const hit = g.engine.pick({ x: v.x, y: v.y }, [g.world.dough.mesh, g.world.paper]); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, hit: hit && { p: hit.point.toArray(), plate: hit.object === g.world.paper } }; }, [x, y, z]);
  const placed = () => p.evaluate(() => { const g = __game, e = g.state.dough.decor[g.state.dough.decor.length - 1]; if (!e) return null; const bd = e.kind === 'stroke' ? e.pts[0] : e.kind === 'cream' ? { local: { p: e.pts[0].p, n: e.pts[0].n } } : (e.bind || { local: e.local }); const sf = g.world.decor.surface(bd); return { p: g.world.dough.group.localToWorld(sf.p.clone()).toArray(), kind: e.kind, surf: e.surf || 'cake', n: sf.n.toArray(), pts: e.pts ? e.pts.length : 0, json: JSON.stringify(e.pts || e.bind || e.local) }; });
  const press = async (q, drag) => { await a.down(q); await p.waitForTimeout(60); if (drag) for (let i = 1; i <= 14; i++) { await a.move({ x: q.x + drag[0] * i / 14, y: q.y + drag[1] * i / 14 }); await p.waitForTimeout(25); } await a.up(); await p.waitForTimeout(350); };
  await pinch(100, 60);
  const dist = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
  for (const az of [0, 90, 180, -90]) {
    await azTo(az); await rotate(0, 600); await rotate(0, -90);
    for (const id of ['choco', 'cream', 'strawberry']) {
      await tool(id); const q = await target(0.35, 0.5, -0.2); const n0 = (await cam()).n; await press(q); const g = await placed();
      c.ok(!!g && (await cam()).n > n0 && q.hit && dist(g.p, q.hit.p) < 0.12, `az ${az} ${id}: 누른 점과 놓인 점 오차 ${g && q.hit ? dist(g.p, q.hit.p).toFixed(3) : '-'}`);
      await p.click('#dc-undo'); await p.waitForTimeout(100);
    }
  }
  // 케이크 뒷면(옆) 생크림 · 측면 스패출러 · 판 뒤쪽 글씨
  await azTo(180); await p.evaluate(() => 0); await rotate(0, -600); await rotate(0, 90);
  const side = await p.evaluate(() => { const g = __game, m = g.world.dough.mesh, cm = g.engine.camera; m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox, V = cm.position.constructor, r = g.engine.canvas.getBoundingClientRect(); const v = g.world.dough.group.localToWorld(new V((bb.min.x + bb.max.x) / 2, bb.max.y * 0.55, bb.min.z + 0.03)).project(cm); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; });
  await tool('cream'); const n1 = (await cam()).n; await press({ x: side.x - 40, y: side.y }, [80, 0]); let g = await placed();
  c.ok((await cam()).n > n1 && g.kind === 'cream' && g.surf === 'cake' && g.p[2] < -0.4, `케이크 뒷면에 생크림 (z ${g && g.p[2].toFixed(2)}, 법선 y ${g && g.n[1].toFixed(2)}, 점 ${g && g.pts})`); await L.shot(p, `orb_${MODE}_back_cream`);
  const keep = (await placed()).json;
  await tool('spatula'); await press({ x: side.x - 40, y: side.y - 8 }, [80, 0]); await L.shot(p, `orb_${MODE}_side_spatula`);
  c.ok(a.errs.length === 0, '측면 스패출러 오류 없음');
  await azTo(180); await rotate(0, 600); await rotate(0, -60);
  await tool('choco'); const q = await target(0, 0.123, -1.35); await press(q, [60, 0]); g = await placed();
  c.ok(g.kind === 'stroke' && g.surf === 'plate' && g.p[2] < -1.0 && g.pts > 3, `판 뒤쪽에 글씨 (z ${g.p[2].toFixed(2)}, 점 ${g.pts})`); await L.shot(p, `orb_${MODE}_back_plate`);
  // 회전해도 장식은 그대로 + 한 손가락/두 손가락 반복 전환
  const snap = () => p.evaluate(() => JSON.stringify(__game.state.dough.decor.map(e => e.pts || e.bind || e.local || e.items || e.id)));
  const before = await snap(), nb = (await cam()).n; for (let i = 0; i < 4; i++) await rotate(100, 20 * (i % 2 ? 1 : -1)); c.ok((await snap()) === before, '회전해도 놓은 장식의 위치·방향 불변');
  await tool('strawberry'); for (let i = 0; i < 3; i++) { await press(await target(-0.5 + i * 0.45, 0.5, 0.15)); await rotate(80, 0); } s = await cam(); c.ok(s.n === nb + 3, `한 손가락 ↔ 회전 반복: 딸기 3개만 추가 (${s.n - nb})`);
  void keep;
  await p.click('#btn-next'); await p.waitForTimeout(2200); s = await cam(); c.ok(Math.abs(s.az - 29) <= 3, `결과 화면은 기존 3/4 시점 (az ${s.az})`);
  await p.click('#btn-save'); await p.waitForSelector('#img-modal:not(.hidden)', { timeout: 20000 }); c.ok(await p.$eval('#img-prev', e => e.naturalWidth >= 1080), '결과 이미지 저장'); await p.click('#img-close');
  await p.click('#btn-prev'); await p.waitForTimeout(1800); s = await cam(); c.ok(s.az === 0 && Math.abs(s.pitch - 60) <= 2, `꾸미기 재진입: 정면 (az ${s.az} pitch ${s.pitch})`);
  c.ok(a.errs.length === 0, '페이지 오류 없음 ' + a.errs.join('|'));
  await b.close(); console.log('fails', c.fails); process.exit(c.fails ? 1 : 0);
})();
