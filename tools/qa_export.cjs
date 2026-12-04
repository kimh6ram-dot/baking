'use strict';
// 저장 이미지·이름 입력창·스프링클 레이어 QA: 실제 조작으로 꾸민 케이크를 저장해 screenshot/export_*.png 로 출력.  QA_URL=... node tools/qa_export.cjs
const path = require('path'), fs = require('fs'); const L = require('./qa_lib.cjs'); const c = L.makeChecker();
(async () => {
  const b = await L.launch();
  for (const [shape, flavor, name] of [['round', 'plain', ''], ['heart', 'berry', '생일 축하 케이크'], ['star', 'matcha', ''], ['free', 'choco', '']]) {
    console.log('──', shape, flavor);
    const a = await L.open(b, { w: 390, h: 844 }), p = a.p;
    await p.evaluate(([shape, flavor]) => {
      const outline = shape === 'free' ? Array.from({ length: 48 }, (_, i) => { const t = i / 48 * Math.PI * 2, k = 1 + 0.22 * Math.sin(3 * t) + 0.1 * Math.cos(2 * t + 1); return [Math.cos(t) * k * 1.1, Math.sin(t) * k * 0.9]; }) : null;
      __showcase.buildShowcaseBody(__game.ctx, { flavor, height: 0.3, radius: 0.95, shape: shape === 'free' ? 'round' : shape, outline }); __game.state.dough.decor = [];
      __game.goTo(6, true);
    }, [shape, flavor]); await p.waitForTimeout(2200);
    const tool = async id => { await p.click(`[data-tool="${id}"]`); await p.waitForTimeout(80); };
    const scr = (x, y, z) => p.evaluate(([x, y, z]) => { const g = __game, cm = g.engine.camera; cm.updateMatrixWorld(); const v = new cm.position.constructor(x, y, z).project(cm), r = g.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }, [x, y, z]);
    const drag = async pts => { await a.down(await scr(...pts[0])); for (const q of pts.slice(1)) { await a.move(await scr(...q)); await p.waitForTimeout(30); } await a.up(); await p.waitForTimeout(120); };
    const line = (x0, z0, x1, z1, y = 0.5, n = 14) => Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, y, z0 + (z1 - z0) * i / n]);
    const arc = (R, a0, a1, y = 0.5, n = 20) => Array.from({ length: n + 1 }, (_, i) => { const t = a0 + (a1 - a0) * i / n; return [Math.cos(t) * R, y, Math.sin(t) * R]; });
    const sprinkleFirst = shape === 'round';
    if (sprinkleFirst) { await tool('sprinkle'); await drag(line(-0.35, -0.05, 0.35, -0.05)); }      // 스프링클을 먼저 뿌린 뒤 크림을 짜도 위에 보여야 한다
    await tool('cream'); await drag(arc(0.52, Math.PI, Math.PI * 2)); await drag(line(-0.4, -0.05, 0.4, -0.05));
    await tool('pen'); await drag(line(-0.3, 0.22, -0.08, 0.4)); await drag(line(-0.08, 0.22, -0.3, 0.4)); await drag(arc(0.13, 0, Math.PI * 2).map(q => [q[0] + 0.18, q[1], q[2] + 0.31]));
    await tool('strawberry'); for (const x of [-0.4, 0, 0.4]) await a.down(await scr(x, 0.5, -0.35)).then(() => a.up());
    await tool('sprinkle'); await drag(line(-0.35, -0.05, 0.35, -0.05));
    if (shape === 'round' || shape === 'heart') { await tool('pen'); await p.click('[data-pencolor="strawberryPen"]'); await drag(line(-0.9, 1.45, 0.9, 1.45, 0.125)); await tool('blueberry'); await a.down(await scr(-1.25, 0.125, 1.0)).then(() => a.up()); }      // 판 위 장식
    await p.evaluate(() => __game.world.decor.hideBag()); await p.waitForTimeout(500);
    // 스프링클: 크림 윗면보다 아래에 묻힌 것이 없어야 한다
    const buried = await p.evaluate(() => { const g = __game, dec = g.world.decor, THREE_V = g.engine.camera.position.constructor, M = new (g.engine.camera.matrixWorld.constructor)(), v = new THREE_V(), rc = new (g.engine.ray.constructor)(); g.world.dough.group.updateMatrixWorld(true); const creams = dec.creamMeshes(); let n = 0, under = 0, onCream = 0;
      for (let i = 0; i < dec.sprMesh.count; i++) { dec.sprMesh.getMatrixAt(i, M); v.setFromMatrixPosition(M).applyMatrix4(dec.sprMesh.matrixWorld); n++; rc.set(new THREE_V(v.x, v.y + 2, v.z), new THREE_V(0, -1, 0)); const h = rc.intersectObjects(creams, false)[0]; if (h) { onCream++; if (h.point.y > v.y + 0.03) under++; } } return { n, onCream, under }; });
    c.ok(buried.n > 0 && buried.onCream > 5 && buried.under <= Math.max(1, buried.n * 0.02), `스프링클 ${buried.n}개 중 크림 위치 ${buried.onCream}개, 크림에 묻힌 것 ${buried.under}개`);
    await L.shot(p, `export_${shape}_play`);
    await p.click('#btn-next'); await p.waitForTimeout(2000);
    const inp = await p.evaluate(() => { const e = document.getElementById('res-name'); return { v: e.value, ph: e.placeholder, focus: document.activeElement === e, align: getComputedStyle(e).textAlign, color: getComputedStyle(e).color, phc: getComputedStyle(e, '::placeholder').color }; });
    c.ok(inp.v === '' && inp.ph === '케이크 이름을 지어주세요' && !inp.focus && inp.align === 'center' && inp.color === 'rgb(0, 0, 0)', `입력창 비어 있음·자동 포커스 없음 (${JSON.stringify(inp)})`);
    await L.shot(p, `export_${shape}_result`);
    if (name) await p.fill('#res-name', name);
    const cam0 = await p.evaluate(() => JSON.stringify([__game.world.paper.scale.toArray(), __game.world.board.scale.toArray().map(v => +v.toFixed(2)), __game.world.hemi.intensity.toFixed(1), __game.engine.scene.children.filter(o => o.visible).length]));
    const t0 = Date.now(); await p.click('#btn-save'); await p.waitForSelector('#img-modal:not(.hidden)', { timeout: 30000 }); const ms = Date.now() - t0;
    const data = await p.evaluate(async () => { const img = document.getElementById('img-prev'); await img.decode(); const blob = await (await fetch(img.src)).blob(), fr = new FileReader(); const url = await new Promise(r => { fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }); return { url, w: img.naturalWidth, h: img.naturalHeight, dl: document.getElementById('img-dl').href === img.src, name: __game.getName(), btns: [...document.querySelectorAll('#img-modal .res-btns .btn')].filter(e => !e.hidden).map(e => Math.round(e.getBoundingClientRect().height)), box: document.querySelector('.modal-box').getBoundingClientRect().toJSON() }; });
    fs.writeFileSync(path.join(L.ROOT, 'screenshot', `export_${shape}.png`), Buffer.from(data.url.split(',')[1], 'base64'));
    c.ok(data.w === 1080 && data.h === 1920 && data.dl, `PNG 1080×1920, 미리보기 = 저장 파일 (${ms}ms)`);
    c.ok(data.name === (name || { plain: '플레인 케이크', berry: '딸기 케이크', matcha: '말차 케이크', choco: '초코 케이크' }[flavor]), `이미지 이름: ${data.name}`);
    c.ok(new Set(data.btns).size === 1 && data.box.top >= 0 && data.box.bottom <= 844, `팝업 버튼 높이 ${data.btns}, 팝업 화면 안`);
    await L.shot(p, `export_${shape}_modal`); await p.click('#img-close'); await p.waitForTimeout(500);
    const cam1 = await p.evaluate(() => JSON.stringify([__game.world.paper.scale.toArray(), __game.world.board.scale.toArray().map(v => +v.toFixed(2)), __game.world.hemi.intensity.toFixed(1), __game.engine.scene.children.filter(o => o.visible).length]));
    c.ok(cam0 === cam1, '촬영 후 게임 장면(판·조명·표시) 원상 복구'); await L.shot(p, `export_${shape}_after`);
    c.ok(a.errs.length === 0, '페이지 오류 없음 ' + a.errs.join('|')); await p.context().close();
  }
  await b.close(); console.log('fails', c.fails); process.exit(c.fails ? 1 : 0);
})();
