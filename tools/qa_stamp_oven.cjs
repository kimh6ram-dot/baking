'use strict';
// 성형 틀(원하는 위치에 찍기) · 오븐 넣기/꺼내기 동작.  QA_URL=... node tools/qa_stamp_oven.cjs [touch]
const L = require('./qa_lib.cjs'); const c = L.makeChecker(); const touch = process.argv[2] === 'touch';
(async () => {
  const b = await L.launch(); const a = await L.open(b, { w: 390, h: 844, touch }); const p = a.p;
  await p.evaluate(() => __game.stage.debugFill(__game.ctx, 'plain')); await p.waitForTimeout(700);
  await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await p.click('#btn-next'); await p.waitForTimeout(1500);
  await p.click('[data-tool="roll"]'); for (let n = 0; n < 4; n++) { await a.down(await a.scr(0, 1.1, 0.12)); for (let k = 1; k <= 20; k++) await a.move(await a.scr(0, 1.1 - 2.2 * (k <= 10 ? k / 10 : (20 - k) / 10), 0.12)); await a.up(); }
  await p.click('#btn-next'); await p.waitForTimeout(1200);
  const info = () => p.evaluate(() => { const d = __game.state.dough, o = d.shapeOutline; if (!o) return null; let x0 = 9, x1 = -9, z0 = 9, z1 = -9; for (const [x, z] of o) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return { id: d.shape, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0 }; });
  const cutter = () => p.evaluate(() => { const c = __game.world.cutterFx.cutter; return c ? { x: c.mesh.position.x, z: c.mesh.position.z, phase: c.phase } : null; });
  const stamp = async (id, x, z) => { await p.click(`[data-shape="${id}"]`); await p.waitForTimeout(700); const q = await a.scr(x, z, 0.3); await a.down(q); await a.up(); await p.waitForTimeout(1500); return info(); };
  await p.click('[data-shape="heart"]'); await p.waitForTimeout(700);
  c.ok((await info()) === null && (await cutter()).phase === 'hover', '모양 버튼 = 틀만 들기(자동으로 찍지 않음)');
  if (!touch) { await a.hover(await a.scr(0.5, 0.2, 0.3)); await p.waitForTimeout(150); const k = await cutter(); c.ok(k.x > 0.05, `마우스를 따라 틀 이동 x=${k.x.toFixed(2)}`); }
  await a.down(await a.scr(-0.2, 0, 0.3)); await a.move(await a.scr(0.3, 0, 0.3)); await p.waitForTimeout(200); await L.shot(p, 'stamp_aim'); c.ok((await info()) === null, '누르고 있는 동안에는 위치만 조정'); await a.up(); await p.waitForTimeout(1500);
  const R = await info(); c.ok(R && R.cx > 0.05, `누른 자리(오른쪽)에 찍힘 cx=${R && R.cx.toFixed(2)}`); await L.shot(p, 'stamp_heart');
  const Lf = await stamp('heart', -0.9, 0); c.ok(Lf && Lf.cx < -0.05, `다시 고르면 원본에서 왼쪽에 찍힘 cx=${Lf && Lf.cx.toFixed(2)}`);
  for (const id of ['round', 'star']) { const r = await stamp(id, 0, 0); c.ok(r && r.id === id && r.w > 0.8, `${id} 찍기 (폭 ${r && r.w.toFixed(2)})`); }
  await p.click('[data-shape="round"]'); await p.waitForTimeout(700); await a.down(await a.scr(1.9, 2.0, 0.12)); await a.up(); await p.waitForTimeout(500);
  c.ok((await info()) === null && (await cutter()) !== null, '반죽에서 먼 곳은 찍지 않음');
  await a.down(await a.scr(0, 0, 0.3)); await a.up(); await p.waitForTimeout(1500);

  const oven = () => p.evaluate(() => { const o = __game.world.oven; return { s: +o.slide.toFixed(2), door: o.door.visible, open: +o.door.rotation.x.toFixed(2), dz: +__game.world.dough.group.position.z.toFixed(2), bake: +__game.state.dough.bake.toFixed(3), st: __game.state.stageIndex, dis: document.getElementById('btn-next').disabled }; });
  await p.click('#btn-next'); await p.waitForTimeout(120); let s = await oven(); c.ok(s.s > 1.5 && s.door && s.dz === s.s && s.bake === 0 && s.dis, `트레이와 반죽이 앞에서 들어감 ${JSON.stringify(s)}`); await L.shot(p, 'oven_in');
  await p.waitForFunction(() => __game.world.oven.slide < 0.01 && __game.world.oven.door.rotation.x < 0.3, null, { timeout: 20000 }); await L.shot(p, 'oven_door');
  const t0 = Date.now(); await p.waitForFunction(() => __game.state.dough.bake > 0, null, { timeout: 20000 }); s = await oven(); c.ok(!s.door && s.s === 0, `문이 닫히고 안이 보이면 굽기 시작 (${Date.now() - t0}ms)`);
  await p.waitForFunction(() => __game.state.dough.bake >= 0.6, null, { timeout: 90000 }); await L.shot(p, 'oven_baked');
  await p.click('#btn-next'); await p.waitForTimeout(100); const o1 = await oven(); c.ok(o1.st === 5 && o1.door && o1.dis, `꺼내기: 문이 나타나고 버튼 잠김 ${JSON.stringify(o1)}`);
  await p.waitForFunction(() => __game.world.oven.slide > 0.8 || __game.state.stageIndex === 6, null, { timeout: 20000 }); await L.shot(p, 'oven_out');
  await p.waitForFunction(() => __game.state.stageIndex === 6, null, { timeout: 20000 }); await p.waitForTimeout(600); s = await oven();
  const baked = await p.evaluate(() => __game.state.dough.baked && __game.state.dough.baked.bake);
  c.ok(s.s === 0 && s.dz === 0 && !s.door && Math.abs(baked - o1.bake) < 0.02, `꾸미기로 이동, 위치 원복, 꺼낸 순간의 굽기 유지 (${baked && baked.toFixed(3)})`);
  await p.click('#btn-prev'); await p.waitForTimeout(500); s = await oven(); c.ok(s.st === 5 && s.s === 0 && !s.door && !s.dis, '되돌아오면 동작 없이 구운 결과');
  await p.click('#btn-next'); await p.waitForTimeout(100); await p.click('#btn-prev'); await p.waitForTimeout(1500); s = await oven(); c.ok(s.st === 4 && s.s === 0 && s.dz === 0 && !s.door, `꺼내는 도중 이전 버튼: 꼬이지 않음 ${JSON.stringify(s)}`);
  c.ok(a.errs.length === 0, '페이지 오류 없음 ' + a.errs.join('|'));
  await b.close(); process.exit(c.fails ? 1 : 0);
})();
