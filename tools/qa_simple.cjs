'use strict';
// 간소화 버전 전체 QA: node tools/qa_simple.cjs   (QA_URL 로 대상 변경, 기본 dev 5173)
const path = require('path'), fs = require('fs'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.env.QA_URL || 'http://localhost:5173/';
const shot = (p, n, clip) => p.screenshot({ path: path.join(ROOT, 'screenshot', n + '.png'), clip });
let browser;
async function newPage(vp = { width: 390, height: 844 }) {
  const p = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 1.5 })).newPage();
  p.on('pageerror', e => console.log('PAGEERR', e.message)); p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('CONSOLE', m.text()); });
  await p.goto(URL); await p.waitForTimeout(700); return p;
}
// 화면 안에 모든 주요 버튼이 들어오고 스크롤이 없는지
const layout = p => p.evaluate(() => {
  const vw = innerWidth, vh = innerHeight, out = [];
  for (const el of document.querySelectorAll('button:not([hidden]), input, a.btn')) { const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0 || el.offsetParent === null) continue; if (r.left < -1 || r.right > vw + 1 || r.top < -1 || r.bottom > vh + 1) out.push((el.id || el.textContent || el.className).trim().slice(0, 14)); }
  const cv = document.getElementById('gl').getBoundingClientRect();
  return { overflowButtons: out, scrollX: document.documentElement.scrollWidth > vw, scrollY: document.documentElement.scrollHeight > vh, canvasH: Math.round(cv.height), canvasShare: +(cv.height / vh).toFixed(2), hint: document.getElementById('hint').textContent, step: document.getElementById('step').textContent };
});
// 쿠키 커터: 모양 선택 → 커터가 떠 있음 → 화면을 터치하면 눌려 찍히고 바깥 반죽이 사라진다
const cutShape = async (p, id, label) => {
  await p.click('[data-shape="' + id + '"]'); await p.waitForTimeout(700);
  const pend = await p.evaluate(() => ({ pending: __game.world.cutterFx.pending, hovering: __game.world.cutterFx.hovering, nextDisabled: document.getElementById('btn-next').disabled, hint: document.getElementById('hint').textContent }));
  const cvb = await (await p.$('#gl')).boundingBox(); await p.mouse.click(cvb.x + cvb.width / 2, cvb.y + cvb.height / 2); await p.waitForTimeout(250);
  const mid = await p.evaluate(() => ({ scrap: !!__game.world.cutterFx.scrap, cutter: !!__game.world.cutterFx.cutter }));
  await p.waitForTimeout(1300);
  if (label) console.log(label, 'cutter:', JSON.stringify(pend), '| 터치 직후:', JSON.stringify(mid), '| 끝난 뒤:', JSON.stringify(await p.evaluate(() => ({ cutter: !!__game.world.cutterFx.cutter, scrap: !!__game.world.cutterFx.scrap, applied: __game.state.dough.shape, nextEnabled: !document.getElementById('btn-next').disabled }))));
};
const circle = async (p, cx, cy, r, turns) => { await p.mouse.move(cx + r, cy); await p.mouse.down(); const n = 60 * turns; for (let i = 0; i <= n; i++) { const a = i / 60 * 2 * Math.PI; await p.mouse.move(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.8); } await p.mouse.up(); };
const scr = (p, x, y, z) => p.evaluate(([x, y, z]) => { const c = __game.engine.camera, v = c.position.clone().set(x, y, z).project(c), r = __game.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }, [x, y, z]);
const info = p => p.evaluate(() => { const b = __game.state.dough.body; if (!b) return null; b.volumeAreas(false); let bad = 0; for (let i = 0; i < b.P.length; i++) if (!isFinite(b.P[i])) bad++; return { V: +b.stats.V.toFixed(3), V0: +b.V0.toFixed(3), cm: +b.thicknessCm.toFixed(2), nan: bad, verts: b.topo.n }; });

(async () => {
  browser = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await newPage();
  console.log('=== 구조: 단계 ===');
  console.log('stages', await p.evaluate(() => __game.constructor && 0 || document.getElementById('dots').children.length + ' dots'));

  console.log('=== 1. 재료 섞기 ===');
  await p.click('#btn-start'); await p.waitForTimeout(1500);
  const m1 = await p.evaluate(() => { const d = __game.state.dough; return { step: document.getElementById('step').textContent, hint: document.getElementById('hint').textContent, flavors: [...document.querySelectorAll('#panel [data-flavor]')].map(b => b.textContent.trim()), ingGrid: document.querySelectorAll('#panel [data-id]').length, ingredients: Object.fromEntries(Object.entries(d.ingredients).map(([k, v]) => [k, v.amount])), flavor: d.flavor, spatula: __game.world.spatula.visible, meters: getComputedStyle(document.getElementById('meters')).display, toolBtn: !!document.querySelector('#tool-slot button') }; });
  console.log(JSON.stringify(m1)); console.log('메인 문구:', await p.evaluate(() => document.getElementById('title').textContent)); console.log('layout', JSON.stringify(await layout(p)));
  const cv = await (await p.$('#gl')).boundingBox(), cx = cv.x + cv.width / 2, cy = cv.y + cv.height / 2;
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.waitForTimeout(400); await p.mouse.up(); for (let i = 0; i < 15; i++) await p.mouse.click(cx + 30, cy + 10);
  console.log('클릭/정지로 진행 안 됨 mix =', await p.evaluate(() => +__game.state.dough.mix.toFixed(3)), '| 다음 비활성:', await p.evaluate(() => document.getElementById('btn-next').disabled));
  // 맛별 반죽 색
  const colors = {};
  for (const f of ['plain', 'choco', 'matcha', 'berry']) { await p.click(`[data-flavor="${f}"]`); await p.waitForTimeout(250); colors[f] = await p.evaluate(() => __game.state.dough.params.color.map(v => +v.toFixed(2))); }
  console.log('flavor colors', JSON.stringify(colors), '(plain=크림 / choco=갈색 / matcha=초록 / berry=분홍)');
  await p.click('[data-flavor="matcha"]'); await circle(p, cx, cy, 70, 1); console.log('1 turn mix', await p.evaluate(() => +__game.state.dough.mix.toFixed(2)));
  await shot(p, 'g1_mixing', { x: 0, y: 0, width: 390, height: 844 });
  for (let k = 0; k < 8 && !(await p.evaluate(() => __game.state.dough.mixed)); k++) await circle(p, cx, cy, 70, 1);
  await p.waitForTimeout(600); console.log('mixed:', await p.evaluate(() => __game.state.dough.mixed), '| hint:', await p.evaluate(() => document.getElementById('hint').textContent), '| 다음 활성:', await p.evaluate(() => !document.getElementById('btn-next').disabled));
  // 맛 변경 → 다시 섞어야 함
  await p.click('[data-flavor="choco"]'); await p.waitForTimeout(300); console.log('맛 변경 후 mixed =', await p.evaluate(() => __game.state.dough.mixed), 'mix =', await p.evaluate(() => +__game.state.dough.mix.toFixed(2)));
  for (let k = 0; k < 8 && !(await p.evaluate(() => __game.state.dough.mixed)); k++) await circle(p, cx, cy, 70, 1);
  await p.waitForTimeout(600); await shot(p, 'g1_mixed_choco', { x: 0, y: 0, width: 390, height: 844 });

  console.log('=== 2. 반죽하기 (손 + 밀대 통합) ===');
  await p.click('#btn-next'); await p.waitForTimeout(1000);
  console.log(JSON.stringify(await p.evaluate(() => ({ step: document.getElementById('step').textContent, hint: document.getElementById('hint').textContent, tools: [...document.querySelectorAll('#panel [data-tool]')].map(b => b.textContent.trim()), meters: getComputedStyle(document.getElementById('meters')).display, nextDisabled: document.getElementById('btn-next').disabled, pin: __game.world.rollingPin.visible }))), JSON.stringify(await layout(p)));
  const i0 = await info(p), R = 1.2, C = await scr(p, 0, 0.2, 0), px = await p.evaluate(() => { const c = __game.engine.camera, a = c.position.clone().set(0, 0.2, 0).project(c), b = c.position.clone().set(1, 0.2, 0).project(c), r = __game.engine.canvas.getBoundingClientRect(); return Math.abs((b.x - a.x) / 2 * r.width); });
  const before = await p.evaluate(() => Array.from(__game.state.dough.body.P));
  await p.mouse.move(C.x + px * 0.5, C.y); await p.mouse.down(); await p.waitForTimeout(1500); await p.mouse.up(); await p.waitForTimeout(500);
  const i1 = await info(p); console.log('손으로 누르기', JSON.stringify(i0), '→', JSON.stringify(i1), '부피비', +(i1.V / i1.V0).toFixed(3));
  const far = await p.evaluate(([b, cx]) => { const P = __game.state.dough.body.P; let m = 0; for (let i = 0; i < P.length / 3; i++) { if (Math.hypot(b[i * 3] - cx, b[i * 3 + 2]) > 1.8) m = Math.max(m, Math.hypot(P[i * 3] - b[i * 3], P[i * 3 + 1] - b[i * 3 + 1], P[i * 3 + 2] - b[i * 3 + 2])); } return +m.toFixed(4); }, [before, 0.5]);
  console.log('접촉 범위 밖 정점 변화(0):', far);
  for (let k = 0; k < 6; k++) { await p.mouse.move(C.x - px * 0.6, C.y + (k - 3) * 10); await p.mouse.down(); await p.mouse.move(C.x + px * 0.6, C.y + (k - 3) * 10 + 8, { steps: 14 }); await p.mouse.up(); }
  await p.waitForTimeout(300); console.log('치댄 후', JSON.stringify(await info(p)), 'knead', await p.evaluate(() => +__game.state.dough.knead.toFixed(2)), '| 다음 활성:', await p.evaluate(() => !document.getElementById('btn-next').disabled));
  await shot(p, 'g2_hand', { x: 0, y: 0, width: 390, height: 844 });
  await p.click('[data-tool="roll"]'); await p.waitForTimeout(500); console.log('밀대 선택 → pin visible', await p.evaluate(() => __game.world.rollingPin.visible), '| hint:', await p.evaluate(() => document.getElementById('hint').textContent));
  const cm0 = (await info(p)).cm;
  for (let pass = 0; pass < 8; pass++) { const a = await scr(p, -1.4 + pass * 0.4, 0.1, -2.0), b = await scr(p, -1.4 + pass * 0.4, 0.1, 2.0); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(b.x, b.y, { steps: 24 }); await p.mouse.up(); if (pass === 3) await shot(p, 'g2_roll_mid', { x: 0, y: 0, width: 390, height: 844 }); }
  await p.waitForTimeout(500); const i2 = await info(p); console.log('밀기(위아래 드래그)', cm0, '→', i2.cm, 'cm | 두께 표시:', await p.evaluate(() => document.getElementById('meters').innerText.replace(/\n/g, ' ')), ' | 부피비', +(i2.V / i2.V0).toFixed(3), '| nan', i2.nan); await shot(p, 'g2_rolled', { x: 0, y: 0, width: 390, height: 844 });
  await p.click('[data-tool="hand"]'); console.log('손으로 다시 전환 → pin visible', await p.evaluate(() => __game.world.rollingPin.visible));

  console.log('=== 3. 모양 만들기 ===');
  await p.click('#btn-next'); await p.waitForTimeout(900);
  const sh = await p.evaluate(() => ({ step: document.getElementById('step').textContent, shapes: [...document.querySelectorAll('#panel [data-shape]')].map(b => b.dataset.shape + ':' + b.textContent.trim()), hint: document.getElementById('hint').textContent }));
  console.log(JSON.stringify(sh), JSON.stringify(await layout(p)));
  for (const id of ['heart', 'star', 'round']) { await cutShape(p, id, id); console.log('   ', JSON.stringify(await info(p))); }
  await cutShape(p, 'heart'); await shot(p, 'g3_heart', { x: 0, y: 0, width: 390, height: 844 });
  await p.click('[data-shape="free"]'); await p.waitForTimeout(400); console.log('자유 모양 hint:', await p.evaluate(() => document.getElementById('hint').textContent), '| 다음 비활성:', await p.evaluate(() => document.getElementById('btn-next').disabled));
  const C2 = await scr(p, 0, 0.2, 0);
  const draw = async pts => { await p.mouse.move(C2.x + pts[0][0] * px, C2.y + pts[0][1] * px); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(C2.x + q[0] * px, C2.y + q[1] * px, { steps: 3 }); await p.mouse.up(); };
  await draw(Array.from({ length: 49 }, (_, i) => { const t = i / 48 * 6.283, r = 0.55 + 0.17 * Math.cos(3 * t); return [Math.cos(t) * r, Math.sin(t) * r]; })); await p.waitForTimeout(900);
  console.log('자유 모양 생성', JSON.stringify(await info(p)), '| 다음 활성:', await p.evaluate(() => !document.getElementById('btn-next').disabled));
  await draw(Array.from({ length: 20 }, (_, i) => [Math.cos(i / 20 * 4) * 0.5, Math.sin(i / 20 * 4) * 0.5])); console.log('열린 선 →', await p.evaluate(() => document.getElementById('toast').textContent));
  await cutShape(p, 'heart');

  console.log('=== 4. 굽기 (자동 시작·자동 부풀기) ===');
  await p.click('#btn-next'); await p.waitForTimeout(500);
  console.log('진입 직후:', JSON.stringify(await p.evaluate(() => ({ step: document.getElementById('step').textContent, hint: document.getElementById('hint').textContent, toolBtn: !!document.querySelector('#tool-slot button'), bake: +__game.state.dough.bake.toFixed(3), panel: document.getElementById('panel').style.display, next: document.getElementById('btn-next').textContent }))));
  await p.waitForFunction(() => __game.state.dough.bake > 0.05, null, { timeout: 8000 }); console.log('자동으로 굽기 시작됨 (버튼 없이):', await p.evaluate(() => +__game.state.dough.bake.toFixed(2)));
  const v0 = await p.evaluate(() => { const b = __game.state.dough.body; return b.volumeOf(__game.world.dough.arr) / b.stats.V; });
  await p.waitForFunction(() => __game.state.dough.bake >= 0.3, null, { timeout: 20000 });
  const v1 = await p.evaluate(() => { const b = __game.state.dough.body, d = __game.state.dough; return { vol: +(b.volumeOf(__game.world.dough.arr) / b.stats.V).toFixed(2), ferment: +d.ferment.toFixed(2), hint: document.getElementById('hint').textContent }; });
  console.log('굽는 중 부피비 (발효 자동):', +v0.toFixed(2), '→', JSON.stringify(v1)); await shot(p, 'g4_baking', { x: 0, y: 0, width: 390, height: 844 });
  await p.waitForFunction(() => __game.state.dough.bake >= 0.55, null, { timeout: 25000 }); console.log('layout', JSON.stringify(await layout(p)));
  await p.click('#btn-next'); await p.waitForTimeout(900); console.log('꺼내기 → baked 저장:', await p.evaluate(() => JSON.stringify({ state: __game.state.dough.baked && __game.state.dough.baked.state, stage: __game.state.stageIndex })));

  console.log('=== 5. 꾸미기 ===');
  const dec = await p.evaluate(() => ({ step: document.getElementById('step').textContent, hint: document.getElementById('hint').textContent, tools: [...document.querySelectorAll('#panel [data-tool]')].map(b => b.dataset.tool), nav: [...document.querySelectorAll('#tool-slot button')].map(b => b.id + ':' + b.textContent), resetHidden: getComputedStyle(document.getElementById('btn-reset')).visibility, next: document.getElementById('btn-next').textContent, zoomBtns: !!document.getElementById('dc-zin') }));
  console.log(JSON.stringify(dec), JSON.stringify(await layout(p)));
  const C3 = await scr(p, 0, 0.2, 0), n0 = () => p.evaluate(() => __game.state.dough.decor.length);
  await p.mouse.move(C3.x - px * 0.5, C3.y); await p.mouse.down(); await p.mouse.move(C3.x + px * 0.5, C3.y + 12, { steps: 3 }); await p.mouse.up();
  for (const [t, dy] of [['white', -0.3], ['strawberryPen', 0.3], ['matchaPen', -0.6]]) { await p.click(`[data-tool="${t}"]`); await p.mouse.move(C3.x - px * 0.4, C3.y + px * dy); await p.mouse.down(); await p.mouse.move(C3.x + px * 0.4, C3.y + px * dy + 8, { steps: 6 }); await p.mouse.up(); }
  await p.click('[data-tool="strawberry"]'); await p.mouse.click(C3.x, C3.y - 12); await p.click('[data-tool="chip"]'); await p.mouse.click(C3.x - px * 0.3, C3.y + px * 0.2); await p.click('[data-tool="almond"]'); await p.mouse.click(C3.x + px * 0.3, C3.y + px * 0.2);
  await p.click('[data-tool="sprinkle"]'); await p.mouse.move(C3.x - px * 0.4, C3.y + px * 0.5); await p.mouse.down(); await p.mouse.move(C3.x + px * 0.4, C3.y + px * 0.5, { steps: 10 }); await p.mouse.up(); await p.waitForTimeout(300);
  const total = await n0(); console.log('꾸민 요소', total, '| 입자', JSON.stringify(await p.evaluate(() => __game.world.decor.counts())));
  await p.click('#dc-undo'); console.log('되돌리기', total, '→', await n0()); await shot(p, 'g5_decorated', { x: 0, y: 0, width: 390, height: 844 });

  console.log('=== 6. 결과 ===');
  await p.click('#btn-next'); await p.waitForTimeout(1500);
  const rs = await p.evaluate(() => ({ step: document.getElementById('step').textContent, hint: document.getElementById('hint').textContent, name: document.getElementById('res-name').value, buttons: [...document.querySelectorAll('#result button')].filter(b => b.offsetParent).map(b => b.textContent.trim()), scoreUI: !!document.getElementById('res-score'), visibleText: document.getElementById('result').innerText.replace(/\n+/g, ' | ') }));
  console.log(JSON.stringify(rs), JSON.stringify(await layout(p))); await shot(p, 'g6_result', { x: 0, y: 0, width: 390, height: 844 });
  await p.fill('#res-name', '나만의 말랑 빵'); console.log('이름 입력 → state.name =', await p.evaluate(() => __game.state.dough.name));
  await p.mouse.move(C3.x, C3.y); await p.mouse.down(); await p.mouse.move(C3.x + 100, C3.y - 30, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(700);
  console.log('3D 회전 orbit', await p.evaluate(() => +__game.engine.orbitAzT.toFixed(2)), '| 더블탭 초기화:', await (async () => { await p.mouse.click(C3.x, C3.y); await p.mouse.click(C3.x, C3.y); await p.waitForTimeout(100); return p.evaluate(() => __game.engine.orbitAzT); })());
  await p.click('#btn-save'); await p.waitForSelector('#img-modal:not(.hidden)', { timeout: 15000 });
  const img = await p.evaluate(async () => { const e = document.getElementById('img-prev'); await e.decode(); return { w: e.naturalWidth, h: e.naturalHeight }; }); console.log('저장 이미지', JSON.stringify(img));
  const b64 = await p.evaluate(async () => { const r = await fetch(document.getElementById('img-prev').src); const b = await r.blob(); return await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result.split(',')[1]); fr.readAsDataURL(b); }); });
  fs.writeFileSync(path.join(ROOT, 'screenshot', 'g_saved.png'), Buffer.from(b64, 'base64')); await p.click('#img-close');
  await p.evaluate(() => { navigator.canShare = () => true; navigator.share = async d => { window.__shared = { n: d.files.length, title: d.title, text: d.text }; }; });
  await p.click('#btn-share'); await p.waitForTimeout(2500); console.log('공유', JSON.stringify(await p.evaluate(() => window.__shared)));
  await p.evaluate(() => { navigator.canShare = undefined; navigator.share = undefined; }); await p.click('#btn-share'); await p.waitForSelector('#img-modal:not(.hidden)', { timeout: 15000 }); console.log('공유 미지원 → 저장 화면 대체 OK'); await p.click('#img-close');
  await p.click('#btn-again'); await p.waitForTimeout(900);
  console.log('다시 만들기:', JSON.stringify(await p.evaluate(() => { const d = __game.state.dough; return { stage: __game.state.stageIndex, ingredients: Object.keys(d.ingredients).length, body: !!d.body, decor: d.decor.length, name: d.name, flavor: d.flavor }; })));
  // 두 번째 판: 처음부터 다시 진행되는지 (재료 자동 제공)
  await p.click('#btn-start'); await p.waitForTimeout(800); console.log('2판 시작: 재료 자동 제공', await p.evaluate(() => Object.keys(__game.state.dough.ingredients).join(',')));
  await p.context().close();

  console.log('=== 맛별 굽기 결과(색·질감) ===');
  const sheet = [];
  for (const f of ['plain', 'choco', 'matcha', 'berry']) {
    const q = await newPage(); await q.click('#btn-start'); await q.waitForTimeout(500); await q.click(`[data-flavor="${f}"]`);
    await q.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await q.waitForTimeout(400); await q.click('#btn-next'); await q.waitForTimeout(700);
    await q.evaluate(() => { __game.state.dough.knead = 1; }); await q.click('#btn-next'); await q.waitForTimeout(700); await q.click('[data-shape="round"]'); await q.waitForTimeout(700); { const b = await (await q.$('#gl')).boundingBox(); await q.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await q.waitForTimeout(1500); } await q.click('#btn-next'); await q.waitForTimeout(700);
    await q.waitForFunction(() => __game.state.dough.bake > 0.05, null, { timeout: 8000 });
    const res = {}; for (const b of [0.0001, 0.7]) { await q.evaluate(b => { __game.state.dough.bake = b; __game.state.dough.ferment = b > 0.5 ? 1 : 0; }, b); await q.waitForTimeout(450); res[b] = await q.evaluate(() => { const m = __game.world.dough, c = m.col, top = m.topo.top; let r = 0, g = 0, bl = 0, k = 0; for (let i = 0; i < m.topo.n; i++) if (top[i]) { r += c[i * 3]; g += c[i * 3 + 1]; bl += c[i * 3 + 2]; k++; } return [r / k, g / k, bl / k].map(v => +v.toFixed(2)); }); }
    await q.evaluate(() => { __game.state.dough.bake = 0.65; __game.state.dough.ferment = 1; }); await q.click('#btn-next'); await q.waitForTimeout(1600); await shot(q, 'g_bake_' + f, { x: 0, y: 60, width: 390, height: 560 });
    console.log(f, '생반죽 rgb', JSON.stringify(res[0.0001]), '→ 구운 후', JSON.stringify(res[0.7])); sheet.push(f); await q.context().close();
  }
  console.log('=== 작은 폰(360x640) 꾸미기 레이아웃 ===');
  const sm = await newPage({ width: 360, height: 640 }); await sm.click('#btn-start'); await sm.waitForTimeout(500);
  await sm.evaluate(() => { __game.state.dough.mix = 1; __game.state.dough.mixed = true; }); await sm.click('#btn-next'); await sm.waitForTimeout(600);
  console.log('반죽하기', JSON.stringify(await layout(sm))); await sm.evaluate(() => { __game.state.dough.knead = 1; }); await sm.click('#btn-next'); await sm.waitForTimeout(600); await sm.click('[data-shape="round"]'); await sm.waitForTimeout(600); { const b = await (await sm.$('#gl')).boundingBox(); await sm.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await sm.waitForTimeout(1500); } console.log('모양', JSON.stringify(await layout(sm)));
  await sm.click('#btn-next'); await sm.waitForTimeout(1500); await sm.evaluate(() => { __game.state.dough.bake = 0.6; }); await sm.waitForFunction(() => __game.state.dough.bake > 0.05); await sm.click('#btn-next'); await sm.waitForTimeout(900); console.log('꾸미기', JSON.stringify(await layout(sm)));
  await sm.click('#btn-next'); await sm.waitForTimeout(900); console.log('결과', JSON.stringify(await layout(sm))); await sm.context().close();
  await browser.close();
})();
