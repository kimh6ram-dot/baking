'use strict';
// 꾸미기 시점 전환 QA: 정면/위/뒤에서 케이크·판 꾸미기, 포인터와 실제 접촉점 일치, 딸기 방향, 스패출러, 반복 전환.  QA_URL=... node tools/qa_views.cjs
const L = require('./qa_lib.cjs'); const c = L.makeChecker();
(async () => {
  const b = await L.launch();
  for (const [tag, w, h] of [['pc', 1000, 800], ['m', 390, 844]]) {
    console.log('──', tag);
    const a = await L.open(b, { w, h }); const p = a.p;
    await p.evaluate(() => { __showcase.buildShowcaseBody(__game.ctx); __game.goTo(6, true); }); await p.waitForTimeout(2500);
    // 월드(로컬) 점 → 화면
    const scr = (x, y, z) => p.evaluate(([x, y, z]) => { const g = __game, cam = g.engine.camera; cam.updateMatrixWorld(); const v = g.world.dough.group.localToWorld(cam.position.clone().set(x, y, z)).project(cam), r = g.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }, [x, y, z]);
    // 케이크 윗면 (x,z) 의 높이
    const hAt = (x, z) => p.evaluate(([x, z]) => { const g = __game, m = g.world.dough.mesh; g.world.dough.group.updateMatrixWorld(true); const V = g.engine.camera.position.constructor, rc = new (g.engine.ray.constructor)(new V(x, 5, z), new V(0, -1, 0)); const hit = rc.intersectObject(m, false)[0]; return hit ? hit.point.y - g.world.dough.group.position.y : null; }, [x, z]);
    const cake = async (x, z) => scr(x, await hAt(x, z), z), plate = (x, z) => scr(x, 0.125, z);
    const tool = async id => { await p.click(`[data-tool="${id}"]`); await p.waitForTimeout(80); };
    const view = async id => { await p.click(`[data-view="${id}"]`); await p.waitForTimeout(900); };
    const tap = async (q, hold = 0) => { await a.down(q); if (hold) await p.waitForTimeout(hold); await a.up(); await p.waitForTimeout(150); };
    const lastPt = () => p.evaluate(() => { const g = __game, e = g.state.dough.decor[g.state.dough.decor.length - 1]; if (!e) return null; const bind = e.kind === 'stroke' ? e.pts[0] : e.kind === 'cream' ? { local: { p: e.pts[0].p, n: e.pts[0].n } } : (e.bind || { local: e.local }); const s = g.world.decor.surface(bind), cam = g.engine.camera, v = g.world.dough.group.localToWorld(s.p.clone()).project(cam), r = g.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, kind: e.kind, surf: e.surf || 'cake', z: s.p.z, out: e.out }; });
    c.ok(await p.$$eval('#views [data-view]', n => n.length) === 3, '시점 버튼 3개 표시');
    for (const v of ['front', 'top', 'back']) {
      await view(v); await L.shot(p, `view_${tag}_${v}`);
      const cam = await p.evaluate(() => { const q = __game.engine.camera.position; return [+q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2)]; });
      const side = v === 'back' ? -1 : 1;
      c.ok(Math.sign(cam[2] - 0.15) === side && await p.$eval(`[data-view="${v}"]`, e => e.classList.contains('on')), `${v}: 카메라 ${cam}, 버튼 선택 표시`);
      const spots = [['choco', 'cake', await cake(0.1, 0.35 * side)], ['choco', 'plate', await plate(0.2 * side, 1.4 * side)], ['strawberry', 'cake', await cake(-0.35, 0.3 * side)], ['strawberry', 'plate', await plate(-0.8, (v === 'back' ? -1.35 : 1.35))], ['cream', 'cake', await cake(0.4, 0.2 * side)], ['chip', 'plate', await plate(1.2, 1.0 * side)]];
      for (const [t, surf, q] of spots) {
        await tool(t); const n0 = await p.evaluate(() => __game.state.dough.decor.length); await tap(q);
        const added = await p.evaluate(() => __game.state.dough.decor.length) - n0, r = await lastPt();
        const err = added && r ? Math.hypot(r.x - q.x, r.y - q.y) : 999;
        c.ok(added > 0 && r.surf === surf && (t === 'chip' ? true : err < 6) && (v !== 'back' || surf !== 'plate' || r.z < 0.2), `${v} ${t} → ${surf}: ${added ? r.surf + ' 오차 ' + err.toFixed(1) + 'px z=' + r.z.toFixed(2) : '놓이지 않음'}`);
        if (t === 'strawberry' && surf === 'cake' && r.out) c.ok(r.out[1] * side > 0, `${v} 딸기 방향이 바깥쪽 (${r.out})`);
      }
    }
    // 시점이 바뀌어도 딸기 방향 데이터 불변
    const outs = () => p.evaluate(() => JSON.stringify(__game.state.dough.decor.filter(e => e.type === 'strawberry').map(e => [e.out, e.tilt, e.yaw])));
    const o0 = await outs(); for (let i = 0; i < 4; i++) for (const v of ['front', 'back', 'top']) await p.click(`[data-view="${v}"]`); await p.waitForTimeout(900);
    c.ok(o0 === await outs(), '반복 전환 후 딸기 방향 유지');
    // 뒤쪽 시점에서 스패출러
    await view('back'); await tool('spatula');
    const m0 = await p.evaluate(() => __game.world.decor.icing.mass);
    await a.down(await cake(0.4, -0.2)); for (let i = 1; i <= 10; i++) { const q = await cake(0.4 - i * 0.06, -0.2 - i * 0.04); await p.mouse.move(q.x, q.y, { steps: 3 }); await p.waitForTimeout(16); } await a.up(); await p.waitForTimeout(400);
    const m1 = await p.evaluate(() => __game.world.decor.icing.mass);
    c.ok(m1 > m0 + 0.5, `뒤 시점 스패출러: 크림 두께 질량 ${m0.toFixed(1)} → ${m1.toFixed(1)}`);
    await L.shot(p, `view_${tag}_back_deco`); await view('top'); await L.shot(p, `view_${tag}_top_deco`);
    // 결과 화면: 시점 버튼 숨김 + 다시 돌아오면 정면
    await view('back'); await p.click('#btn-next'); await p.waitForTimeout(2200);
    c.ok(await p.$eval('#views', e => e.hidden) && await p.evaluate(() => __game.engine.camera.position.z > 0 && __game.world.wall.visible), '결과 화면: 시점 버튼 없음, 기존 3/4 시점');
    await L.shot(p, `view_${tag}_result`);
    await p.click('#btn-prev'); await p.waitForTimeout(1500);
    c.ok(await p.$eval('[data-view="front"]', e => e.classList.contains('on')) && await p.evaluate(() => __game.engine.camera.position.z > 0), '꾸미기 재진입: 정면');
    c.ok(a.errs.length === 0, '페이지 오류 없음 ' + a.errs.join('|'));
    await p.context().close();
  }
  await b.close(); console.log('fails', c.fails); process.exit(c.fails ? 1 : 0);
})();
