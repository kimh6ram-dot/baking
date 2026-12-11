// 잘라서 먹기: 꾸민 케이크를 실제 마우스로 자르고(두 번), 조각을 한 입씩 눌러 모두 먹는다.
//   QA_URL=http://localhost:5300/ node tools/qa_eat.cjs [모양] [맛] [touch]
const L = require('./qa_lib.cjs'); const c = L.makeChecker();
const SHAPE = process.argv[2] || 'round', FLAVOR = process.argv[3] || 'plain', TOUCH = process.argv[4] === 'touch', TAG = `eat_${SHAPE}_${FLAVOR}${TOUCH ? '_touch' : ''}`;
(async () => {
  const b = await L.launch(), a = await L.open(b, { touch: TOUCH }), p = a.p;
  await p.evaluate(f => __game.stage.debugFill(__game.ctx, f), FLAVOR); await p.waitForTimeout(700);
  await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await p.click('#btn-next'); await p.waitForTimeout(4000);
  await p.click('[data-tool="roll"]'); for (let k = 0; k < 5; k++) { await a.down(await a.scr(0, -1, 0.3)); for (let i = 1; i <= 8; i++) await a.move(await a.scr(0, -1 + i / 4, 0.3)); await a.up(); }
  await p.evaluate(() => { __game.state.dough.knead = 1; }); await p.click('#btn-next'); await p.waitForTimeout(1200);
  const cv = await (await p.$('#gl')).boundingBox(), mid = { x: cv.x + cv.width / 2, y: cv.y + cv.height / 2 };
  if (SHAPE === 'free') {
    await p.click('[data-shape="free"]'); await p.waitForTimeout(800);
    const pts = Array.from({ length: 25 }, (_, i) => { const t = i / 24 * 6.283, r = 0.55 + 0.12 * Math.sin(t * 3); return [Math.cos(t) * r, Math.sin(t) * r]; });
    await a.down(await a.scr(pts[0][0], pts[0][1], 0.45)); for (const q of pts.slice(1)) { await a.move(await a.scr(q[0], q[1], 0.45)); await p.waitForTimeout(40); } await a.up();
  } else { await p.click(`[data-shape="${SHAPE}"]`); await p.waitForTimeout(1500); await a.down(mid); await a.up(); }
  await p.waitForTimeout(3500);
  await p.click('#btn-next'); await p.waitForTimeout(800); await p.waitForFunction(() => __game.state.dough.bake >= 0.62, null, { timeout: 90000 }); await p.click('#btn-next'); await p.waitForFunction(() => __game.state.stageIndex === 6, null, { timeout: 30000 }); await p.waitForTimeout(1500);
  const at = (x, z) => L.surfScr(p, x, z);
  const drag = async (pts) => { await a.down(await at(...pts[0])); for (const q of pts.slice(1)) { await a.move(await at(...q)); await p.waitForTimeout(60); } await a.up(); await p.waitForTimeout(300); };
  const line = (x0, z0, x1, z1) => Array.from({ length: 9 }, (_, i) => [x0 + (x1 - x0) * i / 8, z0 + (z1 - z0) * i / 8]);
  await drag(line(-0.35, -0.25, 0.35, -0.25));                                              // 펜 (잘리는 경계를 가로지름)
  await p.click('[data-tool="cream"]'); await drag(line(-0.35, 0.1, 0.35, 0.1));
  await p.click('[data-tool="spatula"]'); await drag(line(-0.4, 0.1, 0.1, 0.1));
  await p.click('[data-tool="strawberry"]'); await a.down(await at(0.25, 0.3)); await a.up(); await p.waitForTimeout(300);
  await a.down(await at(-0.25, 0.3)); await a.up(); await p.waitForTimeout(300);
  await p.click('[data-tool="candle"]'); await a.down(await at(0, -0.05)); await a.up(); await p.waitForTimeout(300);
  await p.click('[data-tool="sprinkle"]'); await drag(line(-0.3, -0.4, 0.3, -0.4));
  await p.click('[data-tool="strawberry"]'); await a.down(await a.scr(1.35, 0.5, 0.05)); await a.up(); await p.waitForTimeout(400);      // 판 장식
  const decor = await p.evaluate(() => __game.state.dough.decor.map(e => e.kind + (e.surf === 'plate' ? '@판' : '')).join(','));
  await p.click('#btn-next'); await p.waitForSelector('#result:not(.hidden)', { timeout: 30000 }); await p.waitForTimeout(1200);
  await L.shot(p, TAG + '_0_result');
  const before = await p.evaluate(() => JSON.stringify({ decor: __game.state.dough.decor, P: Array.from(__game.state.dough.body.P).slice(0, 60) }));
  await p.click('#btn-eat'); await p.click('#confirm-yes'); await p.waitForTimeout(1800);
  const dbg = () => p.evaluate(() => { const d = __game.stage.debug(); return d && { pieces: d.pieces, eating: d.eating, cuts: d.cuts, finished: d.finished, cutting: d.cutting }; });
  c.ok((await p.evaluate(() => __game.state.dough.fate)) === 'eating' && (await dbg()).pieces === 1, `먹기 시작 (장식: ${decor})`); await L.shot(p, TAG + '_1_start');
  const title = () => p.evaluate(() => document.getElementById('title').textContent);
  c.ok((await title()) === '케이크를 잘라주세요.', '안내 문구');
  // 월드 좌표(절단 높이)에 선 긋기
  const cutLine = async (x0, z0, x1, z1) => {
    const y = await p.evaluate(() => __game.stage.debug().cutY);
    await a.down(await a.scr(x0, z0, y)); for (let i = 1; i <= 6; i++) await a.move(await a.scr(x0 + (x1 - x0) * i / 6, z0 + (z1 - z0) * i / 6, y));
    await L.shot(p, TAG + '_2_guide'); await a.up();
    await p.waitForFunction(() => !__game.stage.debug().cutting, null, { timeout: 40000 }); await p.waitForTimeout(1200);
  };
  const center = await p.evaluate(() => { const l = __game.stage.debug().list[0].box; return [(l.min.x + l.max.x) / 2, (l.min.z + l.max.z) / 2, (l.max.x - l.min.x) / 2, (l.max.z - l.min.z) / 2]; });
  const [cx, cz, rx, rz] = center;
  await cutLine(cx + 0.02, cz - rz - 0.35, cx + 0.02, cz + rz + 0.35);
  let s = await dbg(); c.ok(s.pieces >= 2 && s.cuts === 1, `첫 번째 자르기 → ${s.pieces}조각`);
  await cutLine(cx - rx - 0.35, cz + 0.03, cx + rx + 0.35, cz + 0.03);
  s = await dbg(); c.ok(s.pieces >= 4 && s.cuts === 2, `두 번째 자르기 → ${s.pieces}조각`);
  // 메시 점검: 유한값, 각 조각에 단면이 있음
  const mesh = await p.evaluate(() => { const D = __game.stage.debug(); let nan = 0, caps = 0, tris = 0; for (const pc of D.list) { pc.group.traverse(o => { if (!o.isMesh) return; const P = o.geometry.attributes.position.array; for (const v of P) if (!Number.isFinite(v)) nan++; tris += (o.geometry.index ? o.geometry.index.count : P.length / 3) / 3; if (o.material.map && o.material.map.isCanvasTexture) caps++; }); } return { nan, caps, tris: Math.round(tris), roles: D.list.map(pc => [...new Set(pc.parts.map(q => q.role))].join('+')) }; });
  c.ok(!mesh.nan && mesh.caps >= 2, `조각 메시 정상 ${JSON.stringify(mesh)}`);
  await L.shot(p, TAG + '_3_cut');
  await p.evaluate(() => { __game.engine.orbitBy(1.2, -10); }); await p.waitForTimeout(1200); await L.shot(p, TAG + '_4_orbit');
  await p.evaluate(() => { __game.engine.orbitBy(2.2, 0); }); await p.waitForTimeout(1200); await L.shot(p, TAG + '_4b_orbit');
  await p.evaluate(() => __game.engine.resetOrbit()); await p.waitForTimeout(1200);
  // 먹기: 조각을 하나씩 누른다
  await p.click('[data-eat="eat"]');
  const aim = () => p.evaluate(() => {
    const D = __game.stage.debug(), e = __game.engine, r = e.canvas.getBoundingClientRect(), V = e.camera.position.constructor; D.root.updateMatrixWorld(true);
    const pc = D.list[0], pts = []; pc.group.traverse(o => { if (!o.isMesh) return; const P = o.geometry.attributes.position, n = Math.max(1, Math.floor(P.count / 60)); for (let i = 0; i < P.count; i += n) pts.push(new V().fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld)); });
    pts.sort((p, q) => q.y - p.y); const mid = pc.box.getCenter(new V()).add(pc.offset);
    for (const q of [mid.clone().setY(pc.box.max.y), ...pts]) {
      const t = q.clone().lerp(mid, 0.2).project(e.camera); e.ray.setFromCamera({ x: t.x, y: t.y }, e.camera);
      const h = e.ray.intersectObjects(D.list.map(v => v.group), true)[0]; if (!h) continue; let o = h.object; while (o && !o.userData.piece) o = o.parent;
      const x = r.left + (t.x + 1) / 2 * r.width, y = r.top + (1 - t.y) / 2 * r.height; if (o && o.userData.piece === pc && document.elementFromPoint(x, y) === e.canvas) return { x, y };
    }
    return null;
  });
  const total = (await dbg()).pieces; let ate = 0, taps = [];
  const tris = () => p.evaluate(() => { const pc = __game.stage.debug().list[0]; let n = 0, nan = 0; pc.group.traverse(o => { if (!o.isMesh) return; for (const v of o.geometry.attributes.position.array) if (!Number.isFinite(v)) nan++; }); const b = pc.box; return { nan, size: (b.max.x - b.min.x) * (b.max.z - b.min.z), bites: pc.bites || 0 }; });
  for (let i = 0; i < total; i++) {
    const n = (await dbg()).pieces; let k = 0;
    while ((await dbg()).pieces === n && k < 8) {
      const q = await aim(); if (!q) break; await a.down(q); await a.up(); await p.waitForTimeout(700); k++;
      if ((await dbg()).pieces === n) { const m = await tris(); if (m.nan) c.ok(false, '베어 문 메시에 NaN'); if (i === 0) await L.shot(p, TAG + '_5_bite' + k); }
    }
    taps.push(k); if ((await dbg()).pieces === n - 1) ate++;
    await p.waitForFunction(() => !__game.stage.debug().eating, null, { timeout: 40000 });
    if (i === 0) { c.ok((await dbg()).pieces === total - 1, '하나를 먹어도 나머지는 남음'); await L.shot(p, TAG + '_6_rest'); }
  }
  c.ok(taps.every(k => k >= 2 && k <= 5), `조각마다 여러 입 ${taps.join(',')}`);
  c.ok(ate === total, `조각 ${ate}/${total}개 먹음`);
  await p.waitForFunction(() => __game.stage.debug().finished, null, { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(600); await L.shot(p, TAG + '_7_done');
  const end = await p.evaluate(() => ({ fate: __game.state.dough.fate, title: document.getElementById('title').textContent, btns: [...document.querySelectorAll('#panel button')].map(b => b.textContent) }));
  c.ok(end.fate === 'consumed' && end.title === '잘 먹었습니다!' && end.btns.join() === '다시 만들기,케이크 전시장 구경하기', '완료 화면 ' + JSON.stringify(end));
  await p.evaluate(() => __game.exhibit()); c.ok((await p.evaluate(() => __game.state.dough.fate)) === 'consumed', '먹은 케이크는 전시 불가');
  c.ok(before === await p.evaluate(() => JSON.stringify({ decor: __game.state.dough.decor, P: Array.from(__game.state.dough.body.P).slice(0, 60) })), '원본 케이크 데이터는 그대로');
  await p.locator('#panel button', { hasText: '다시 만들기' }).click(); await p.waitForTimeout(1500);
  c.ok(await p.evaluate(() => __game.state.stageIndex === 0 && !document.getElementById('app').classList.contains('in-eat') && __game.world.dough.group.visible && !__game.world.noContact), '다시 만들기 → 메인 (먹기 장면 정리됨)');
  c.ok(!a.errs.length, '페이지 오류 없음 ' + a.errs.join('|'));
  await b.close(); console.log('fails', c.fails); process.exit(c.fails ? 1 : 0);
})();
