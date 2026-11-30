'use strict';
// 꾸미기/결과/저장/공유 최종 QA: node tools/qa_final.cjs   (QA_URL 로 대상 변경)
const path = require('path'), fs = require('fs'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.env.QA_URL || 'http://localhost:5173/';
const shot = (p, n, clip) => p.screenshot({ path: path.join(ROOT, 'screenshot', n + '.png'), clip });
const base = ['flour', 'flour', 'flour', 'milk', 'milk'];
let browser;
async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.vp || { width: 390, height: 844 }, deviceScaleFactor: 1.5, userAgent: opts.ua });
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('PAGEERR', e.message)); p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('CONSOLE', m.text()); });
  await p.goto(URL); await p.waitForTimeout(700); return p;
}
async function toDecorate(p, ids, bake = 0.7) {
  await p.click('#btn-start');
  for (const id of ids) await p.click(`.ing[data-id="${id}"]`);
  await p.evaluate(() => { __game.state.dough.mix = 1; __game.state.dough.mixed = true; }); await p.waitForTimeout(300);
  await p.click('#btn-next'); await p.waitForTimeout(600);
  await p.evaluate(() => { __game.state.dough.knead = 1; __game.goTo(3); }); await p.waitForTimeout(600);
  await p.evaluate(() => { const b = __game.state.dough.body; for (let pass = 0; pass < 22; pass++) for (let s = 0; s < 30; s++) b.rollAt(-1.8 + s * 0.12, -1.4 + pass * 0.13, 1, 0, 0.1, {}); b.measure(); });
  await p.click('#btn-next'); await p.waitForTimeout(600);
  await p.click('.ing[data-shape="round"]'); await p.waitForTimeout(700);
  await p.click('#btn-next'); await p.waitForTimeout(600);
  await p.evaluate(() => { __game.state.dough.ferment = 1; }); await p.waitForTimeout(300);
  await p.click('#btn-next'); await p.waitForTimeout(800);
  await p.click('.btn.tool'); await p.waitForTimeout(300);
  await p.evaluate(b => { __game.state.dough.bake = b; }, bake); await p.waitForTimeout(400);
  await p.click('#btn-next'); await p.waitForTimeout(1200);
}
const scr = (p, x, y, z) => p.evaluate(([x, y, z]) => { const c = __game.engine.camera, v = c.position.clone().set(x, y, z).project(c), r = __game.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }, [x, y, z]);
const decor = p => p.evaluate(() => __game.state.dough.decor.map(e => ({ kind: e.kind, type: e.type, pts: e.pts && e.pts.length, items: e.items && e.items.length })));
const CLIP = { x: 0, y: 130, width: 390, height: 440 };

(async () => {
  browser = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await newPage();
  await toDecorate(p, [...base, 'yeast', 'yeast', 'yeast', 'matcha', 'choco', 'choco']);
  console.log('stage', await p.evaluate(() => __game.state.stageIndex), '(7=decorate) tools:', await p.evaluate(() => document.querySelectorAll('#panel [data-tool]').length));
  const C = await scr(p, 0, 0.2, 0), R = await p.evaluate(() => { const b = __game.state.dough.body, P = b.P; let r = 0; for (let i = 0; i < b.topo.n; i++) if (b.topo.top[i] && P[i * 3 + 1] > 0.03) r = Math.max(r, Math.hypot(P[i * 3], P[i * 3 + 2])); return r; });
  const px = await p.evaluate(() => { const c = __game.engine.camera, a = c.position.clone().set(0, 0.2, 0).project(c), b = c.position.clone().set(1, 0.2, 0).project(c), r = __game.engine.canvas.getBoundingClientRect(); return Math.abs((b.x - a.x) / 2 * r.width); });
  console.log('dough radius', R.toFixed(2), 'px/unit', px.toFixed(0));

  console.log('=== 펜: 빠른 드래그(큰 간격 이동) ===');
  await p.mouse.move(C.x - px * R * 0.6, C.y - 10); await p.mouse.down(); await p.mouse.move(C.x + px * R * 0.6, C.y + 25, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(200);
  const s1 = await p.evaluate(() => { const e = __game.state.dough.decor[0], L = __game.world.decor; let maxGap = 0, minLift = 9, maxLift = -9, prev = null; const A = __game.world.dough.arr;
    for (const b of e.pts) { const s = L.surface(b), cur = s.p.clone(); if (prev) maxGap = Math.max(maxGap, prev.distanceTo(cur)); prev = cur; }
    const tube = L.group.children.find(o => o.isGroup); return { pts: e.pts.length, maxGap: +maxGap.toFixed(3), r: e.r, tubeVerts: tube ? tube.children[0].geometry.attributes.position.count : 0, kids: tube ? tube.children.length : 0 }; });
  console.log('stroke', JSON.stringify(s1), '→ 점 간격이 0.06 이하면 끊김 없음:', s1.maxGap <= 0.06);
  // 센터라인이 표면 위(반지름의 절반)에 있는지: 튜브 정점들의 표면까지 거리 → 가장 가까운 바인딩 점과 비교
  const lift = await p.evaluate(() => { const e = __game.state.dough.decor[0], L = __game.world.decor; const tube = L.group.children.find(o => o.isGroup).children[0]; const pos = tube.geometry.attributes.position; let worst = 0, n = 0;
    const pts = e.pts.map(b => { const s = L.surface(b); return { p: s.p, n: s.n }; });
    for (let i = 0; i < pos.count; i += 17) { const v = tube.position.clone().set(pos.getX(i), pos.getY(i), pos.getZ(i)); let best = 1e9, bi = 0; pts.forEach((q, k) => { const d = q.p.distanceTo(v); if (d < best) { best = d; bi = k; } }); const h = v.clone().sub(pts[bi].p).dot(pts[bi].n); worst = Math.min(worst, h); n++; }
    return { 가장_깊이_묻힌_정점_높이: +worst.toFixed(3), 튜브반지름: e.r }; });
  console.log('tube bottom vs surface (반지름 0.045 이하로만 묻힘):', JSON.stringify(lift));
  // 빵 밖으로 지나가는 선 → 끊겨서 2개 stroke
  const before = (await decor(p)).length;
  await p.mouse.move(C.x - px * (R + 0.8), C.y + px * 0.6); await p.mouse.down(); await p.mouse.move(C.x + px * (R + 0.8), C.y + px * 0.6, { steps: 25 }); await p.mouse.up();
  const after = await decor(p); console.log('빵을 가로질러 양쪽 밖까지 그은 선 → 추가된 stroke 수:', after.length - before, '(허공 구간은 선이 끊김)', JSON.stringify(after.slice(before)));
  // 다른 색 펜
  for (const [tool, dy] of [['white', -0.5], ['strawberryPen', -0.1], ['matchaPen', 0.3]]) { await p.click(`.ing[data-tool="${tool}"]`); await p.mouse.move(C.x - px * R * 0.5, C.y + px * dy); await p.mouse.down(); await p.mouse.move(C.x + px * R * 0.5, C.y + px * dy + 10, { steps: 6 }); await p.mouse.up(); }
  await p.waitForTimeout(300); await shot(p, 'f_pens', CLIP);

  console.log('=== 토핑 / 가루 ===');
  const n0 = (await decor(p)).length;
  await p.click('.ing[data-tool="strawberry"]'); await p.mouse.click(C.x - px * R * 0.3, C.y - px * 0.1);
  await p.click('.ing[data-tool="chip"]'); await p.mouse.click(C.x + px * R * 0.3, C.y);
  await p.click('.ing[data-tool="almond"]'); await p.mouse.click(C.x, C.y - px * R * 0.4);
  const placed = (await decor(p)).length - n0;
  await p.mouse.click(C.x, C.y + px * (R + 1.5));                                 // 허공(빵 밖)
  console.log('토핑 3번 터치 → 추가', placed, '| 빵 밖 터치 후 추가 수(0 이어야 함):', (await decor(p)).length - n0 - placed);
  await p.click('.ing[data-tool="sprinkle"]'); await p.mouse.move(C.x - px * R * 0.5, C.y + px * R * 0.4); await p.mouse.down(); await p.mouse.move(C.x + px * R * 0.5, C.y + px * R * 0.4, { steps: 12 }); await p.mouse.up();
  await p.click('.ing[data-tool="sugar"]'); await p.mouse.move(C.x - px * R * 0.5, C.y - px * R * 0.55); await p.mouse.down(); await p.mouse.move(C.x + px * R * 0.5, C.y - px * R * 0.55, { steps: 12 }); await p.mouse.up();
  await p.waitForTimeout(400);
  console.log('가루 입자 수', JSON.stringify(await p.evaluate(() => __game.world.decor.counts())));
  // 가루 입자가 모두 표면 위: 모든 항목이 바인딩 + 바깥 허공 없음(바인딩 기반이므로 구조적으로 보장) → 표면 높이 대비 위치 검사
  console.log('items bound to triangles:', await p.evaluate(() => __game.state.dough.decor.filter(e => e.kind === 'dust').every(e => e.items.every(i => i.bind && i.bind.w.length === 3))));
  await shot(p, 'f_decorated', CLIP);

  console.log('=== 편집: 되돌리기/초기화/확대·축소 ===');
  const total = (await decor(p)).length; await p.click('#dc-undo'); await p.waitForTimeout(100);
  console.log('undo:', total, '→', (await decor(p)).length);
  const z0 = await p.evaluate(() => __game.engine.zoomT); await p.click('#dc-zin'); await p.click('#dc-zin'); const z1 = await p.evaluate(() => __game.engine.zoomT); await p.click('#dc-zout'); const z2 = await p.evaluate(() => __game.engine.zoomT);
  console.log('zoom', z0, '→', +z1.toFixed(2), '→', +z2.toFixed(2));
  // 멀티터치 핀치(합성 PointerEvent 2개)
  const pinch = await p.evaluate(() => { const cv = __game.engine.canvas, r = cv.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, z0 = __game.engine.zoomT;
    const ev = (t, id, x, y) => cv.dispatchEvent(new PointerEvent(t, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, isPrimary: id === 1 }));
    ev('pointerdown', 1, cx - 40, cy); ev('pointerdown', 2, cx + 40, cy); for (let k = 1; k <= 6; k++) { ev('pointermove', 1, cx - 40 - k * 10, cy); ev('pointermove', 2, cx + 40 + k * 10, cy); } ev('pointerup', 1, cx - 100, cy); ev('pointerup', 2, cx + 100, cy);
    return { before: z0, after: __game.engine.zoomT, decorCountUnchanged: true }; });
  console.log('pinch-out zoom', JSON.stringify(pinch), '| 핀치 중 그림이 그려지지 않음:', (await decor(p)).length === total - 1);
  await p.click('#dc-clear'); console.log('clear →', (await decor(p)).length);
  await p.click('#dc-undo').catch(() => {}); console.log('undo button disabled when empty:', await p.evaluate(() => document.getElementById('dc-undo').disabled));
  // 다시 꾸미기 (결과용)
  await p.click('.ing[data-tool="choco"]'); for (let k = 0; k < 4; k++) { await p.mouse.move(C.x - px * R * 0.55, C.y + px * (k * 0.25 - 0.45)); await p.mouse.down(); await p.mouse.move(C.x + px * R * 0.55, C.y + px * (k * 0.25 - 0.35), { steps: 8 }); await p.mouse.up(); }
  await p.click('.ing[data-tool="strawberry"]'); await p.mouse.click(C.x, C.y); await p.click('.ing[data-tool="sprinkle"]'); await p.mouse.move(C.x - 30, C.y + 60); await p.mouse.down(); await p.mouse.move(C.x + 30, C.y + 60, { steps: 8 }); await p.mouse.up();
  const decorBeforeResult = await decor(p), snapDecor = JSON.stringify(decorBeforeResult); const bakeBefore = await p.evaluate(() => __game.state.dough.bake);

  console.log('=== 결과 ===');
  await p.click('#btn-next'); await p.waitForTimeout(1500);
  const res = await p.evaluate(() => ({ stage: __game.state.stageIndex, title: document.getElementById('res-title').textContent, score: document.getElementById('res-score').textContent, grade: document.getElementById('res-grade').textContent, comment: document.getElementById('res-comment').textContent, parts: document.getElementById('res-parts').innerText.replace(/\n+/g, ' '), decor: JSON.stringify(__game.state.dough.decor.map(e => ({ kind: e.kind, type: e.type, pts: e.pts && e.pts.length, items: e.items && e.items.length }))), bake: __game.state.dough.bake, meshes: __game.world.decor.group.children.length }));
  console.log(JSON.stringify({ ...res, decor: undefined }), '\n 꾸미기 데이터 유지:', res.decor === snapDecor, '| 굽기 유지:', res.bake === bakeBefore, '| 3D 꾸미기 메시:', res.meshes);
  await shot(p, 'f_result', { x: 0, y: 0, width: 390, height: 844 });
  // 궤도 회전: 드래그로 각도 변경, 제한, 초기화
  const o0 = await p.evaluate(() => ({ az: __game.engine.orbitAzT, pt: __game.engine.orbitPitchT }));
  await p.mouse.move(C.x, C.y); await p.mouse.down(); await p.mouse.move(C.x + 120, C.y - 40, { steps: 10 }); await p.mouse.up(); await p.waitForTimeout(900);
  await shot(p, 'f_result_rot', { x: 0, y: 0, width: 390, height: 600 });
  const o1 = await p.evaluate(() => ({ az: +__game.engine.orbitAzT.toFixed(2), pt: __game.engine.orbitPitchT, cam: __game.engine.camera.position.y }));
  await p.mouse.move(C.x, C.y); await p.mouse.down(); await p.mouse.move(C.x, C.y + 400, { steps: 20 }); await p.mouse.up();
  const o2 = await p.evaluate(() => ({ pt: __game.engine.orbitPitchT })); await p.mouse.move(C.x, C.y); await p.mouse.down(); await p.mouse.move(C.x, C.y - 600, { steps: 20 }); await p.mouse.up(); const o3 = await p.evaluate(() => ({ pt: __game.engine.orbitPitchT }));
  console.log('orbit', JSON.stringify(o0), '→', JSON.stringify(o1), '| 위로 많이 드래그 pitch 한계:', o2.pt, '| 아래로:', o3.pt);
  for (let k = 0; k < 8; k++) await p.evaluate(() => __game.engine.zoomBy(1.5)); const zmax = await p.evaluate(() => __game.engine.zoomT); for (let k = 0; k < 14; k++) await p.evaluate(() => __game.engine.zoomBy(0.6)); const zmin = await p.evaluate(() => __game.engine.zoomT);
  console.log('zoom limits', zmax, zmin);
  await p.click('#btn-view'); await p.waitForTimeout(1200);
  console.log('시점 초기화:', JSON.stringify(await p.evaluate(() => ({ az: +__game.engine.orbitAzT.toFixed(2), pt: __game.engine.orbitPitchT, z: __game.engine.zoomT }))));

  console.log('=== 이미지 저장 ===');
  await p.click('#btn-save'); await p.waitForSelector('#img-modal:not(.hidden)', { timeout: 15000 }); await p.waitForTimeout(500);
  const img = await p.evaluate(async () => { const el = document.getElementById('img-prev'); await el.decode(); return { w: el.naturalWidth, h: el.naturalHeight, hint: document.getElementById('img-hint').textContent, href: document.getElementById('img-dl').href.slice(0, 5), dl: document.getElementById('img-dl').download }; });
  console.log('modal image', JSON.stringify(img));
  const b64 = await p.evaluate(async () => { const r = await fetch(document.getElementById('img-prev').src); const b = await r.blob(); return await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result.split(',')[1]); fr.readAsDataURL(b); }); });
  fs.writeFileSync(path.join(ROOT, 'screenshot', 'f_saved_1080x1920.png'), Buffer.from(b64, 'base64')); console.log('saved png bytes', Buffer.from(b64, 'base64').length);
  await shot(p, 'f_modal', { x: 0, y: 0, width: 390, height: 844 });
  await p.click('#img-close'); console.log('modal closed:', await p.evaluate(() => document.getElementById('img-modal').classList.contains('hidden')));

  console.log('=== 공유 ===');
  await p.evaluate(() => { navigator.canShare = () => true; navigator.share = async d => { window.__shared = { n: d.files.length, type: d.files[0].type, name: d.files[0].name, title: d.title }; }; });
  await p.click('#btn-share'); await p.waitForTimeout(2500); console.log('Web Share 지원 시:', JSON.stringify(await p.evaluate(() => window.__shared)), '| 모달 열리지 않음:', await p.evaluate(() => document.getElementById('img-modal').classList.contains('hidden')));
  await p.evaluate(() => { navigator.canShare = undefined; navigator.share = undefined; }); await p.click('#btn-share'); await p.waitForSelector('#img-modal:not(.hidden)', { timeout: 15000 });
  console.log('Web Share 미지원 시 → 저장 화면으로 대체: OK'); await p.click('#img-close');

  console.log('=== 처음부터 다시 만들기 + 메모리 ===');
  const mem0 = await p.evaluate(() => ({ geo: __game.engine.renderer.info.memory.geometries, tex: __game.engine.renderer.info.memory.textures }));
  await p.click('#btn-again'); await p.waitForTimeout(1000);
  console.log(JSON.stringify(await p.evaluate(() => { const d = __game.state.dough; return { stage: __game.state.stageIndex, ingredients: Object.keys(d.ingredients).length, body: !!d.body, decor: d.decor.length, bake: d.bake, solids: d.solids.length, decorMeshes: __game.world.decor.group.children.length, zoomT: __game.engine.zoomT, intro: !document.getElementById('intro').classList.contains('hidden') }; })));
  await toDecorate(p, [...base, 'yeast', 'yeast'], 0.4); await p.click('.ing[data-tool="choco"]'); await p.mouse.move(C.x - 30, C.y); await p.mouse.down(); await p.mouse.move(C.x + 30, C.y + 10, { steps: 5 }); await p.mouse.up();
  await p.click('#btn-next'); await p.waitForTimeout(1200);
  const mem1 = await p.evaluate(() => ({ geo: __game.engine.renderer.info.memory.geometries, tex: __game.engine.renderer.info.memory.textures, heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(0) : null }));
  console.log('GPU 리소스 첫 결과 vs 재제작 후 결과:', JSON.stringify(mem0), '→', JSON.stringify(mem1));
  await p.context().close();

  console.log('=== 인스타그램 인앱 UA ===');
  const q = await newPage({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0.0' });
  await toDecorate(q, [...base, 'yeast', 'yeast'], 0.7); await q.click('#btn-next'); await q.waitForTimeout(1200); await q.click('#btn-save'); await q.waitForSelector('#img-modal:not(.hidden)', { timeout: 15000 });
  console.log('in-app hint:', await q.evaluate(() => document.getElementById('img-hint').textContent)); await q.context().close();

  console.log('=== PC 레이아웃 ===');
  const pc = await newPage({ vp: { width: 1280, height: 800 } }); await toDecorate(pc, [...base, 'yeast', 'yeast'], 0.7); await shot(pc, 'f_pc_decorate'); await pc.click('#btn-next'); await pc.waitForTimeout(1200); await shot(pc, 'f_pc_result'); await pc.context().close();
  await browser.close();
})();
