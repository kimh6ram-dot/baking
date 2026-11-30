'use strict';
// 1단계(재료 투입 → 맛 선택 → 섞기) 검증 + 세로 막대 검출 + 스크린샷(screenshot/m_*.png).  node tools/qa_mix.cjs [flavor]
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.env.QA_URL || 'http://localhost:5173/', FLAVOR = process.argv[2] || 'matcha';
const shot = (p, n) => p.screenshot({ path: path.join(ROOT, 'screenshot', n + '.png') });
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true })).newPage();
  const errs = []; p.on('pageerror', e => { errs.push(e.message); console.log('PAGEERR', e.message); }); p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('CONSOLE', m.text()); });
  await p.goto(URL); await p.waitForTimeout(800);
  // 장면 스캔: 얇고 긴 세로 막대(높이>0.9, 가로/깊이<0.3)가 있는지 — 주걱/밀대/볼은 제외
  await p.evaluate(() => {
    window.bars = []; window.scanBars = label => {
      const g = __game, THREE_Box = g.engine.camera.position.constructor, found = [];
      g.engine.scene.traverse(o => {
        if (!o.isMesh || !o.visible) return; let skip = false; for (let q = o; q; q = q.parent) if (q === g.world.spatula || q === g.world.rollingPin || q === g.world.bowl || q === g.world.oven.group) skip = true; if (skip) return;
        if (o.isInstancedMesh) return;
        const bx = new (g.engine.camera.position.constructor.prototype.constructor === Object ? Object : Object)(); const box = o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox); if (!box) return;
        const s = o.getWorldScale(o.position.clone()), w = (box.max.x - box.min.x) * Math.abs(s.x), h = (box.max.y - box.min.y) * Math.abs(s.y), dd = (box.max.z - box.min.z) * Math.abs(s.z);
        if (h > 0.9 && w < 0.3 && dd < 0.3) found.push({ label, type: o.geometry.type, w: +w.toFixed(2), h: +h.toFixed(2), d: +dd.toFixed(2) });
      }); window.bars.push(...found); return found.length;
    };
    window.stepSim = (sec, label) => { let t = window.__t || 0; for (let i = 0; i < sec / 0.033; i++) { t += 0.033; __game.frame(0.033, t); if (i % 3 === 0) window.scanBars(label); } window.__t = t; };
  });
  await p.evaluate(() => { __game.engine.onFrame(() => { window.__fc = (window.__fc || 0) + 1; if (window.__fc % 2 === 0) window.scanBars('frame'); }); });
  const S = async () => p.evaluate(() => { const d = __game.state.dough, mv = __game.world.mixVisual; return { phase: document.getElementById('title').textContent, hint: document.getElementById('hint').textContent, buttons: [...document.querySelectorAll('#panel button')].map(x => x.textContent.trim() + (x.disabled ? '(비활성)' : '')), ing: Object.keys(d.ingredients).filter(k => !['sugar', 'yeast'].includes(k)), mounds: Object.keys(mv.mounds), puddles: Object.keys(mv.puddles), egg: !!mv.egg, solids: d.solids.length, spatula: __game.world.spatula.visible, nextDisabled: document.getElementById('btn-next').disabled, fxBusy: __game.world.fx.busy, parts: __game.world.fx.parts.n }; });
  await p.click('#btn-start'); await p.waitForTimeout(1500);

  console.log('=== 처음: 완전히 빈 볼 ===');
  console.log(JSON.stringify(await S())); await shot(p, 'm0_empty');
  const flavorRowBefore = await p.evaluate(() => !!document.querySelector('[data-flavor]')); console.log('맛 UI 표시(재료 투입 전, false여야 함):', flavorRowBefore);

  const step = async (kind, shots) => {
    console.log(`=== ${kind} ===`);
    const before = await S(); await p.click(`[data-step="${kind}"]`);
    const busy = await S(); console.log('투입 직후', JSON.stringify({ busy: busy.fxBusy || busy.buttons, hint: busy.hint }));
    // 중복 투입 불가: 같은 버튼 재클릭/다른 재료 호출 무시
    await p.evaluate(k => { const st = __game.stage; st.addStep(__game.ctx, k); st.addStep(__game.ctx, 'milk'); }, kind);
    for (const [i, ms] of shots.entries()) { await p.waitForTimeout(ms); await shot(p, `m_${kind}_${i + 1}`); }
    await p.waitForFunction(() => !__game.world.fx.busy && !/쏟는/.test(document.getElementById('hint').textContent), null, { timeout: 15000 }); await p.waitForTimeout(500);
    const after = await S(); console.log('완료 후', JSON.stringify(after)); return after;
  };
  await step('flour', [600, 700]); await step('egg', [450, 500, 450, 450]); await step('milk', [700, 600]); await step('butter', [250, 800]);
  console.log('버터 안착:', await p.evaluate(() => { const d = __game.state.dough, m = __game.world.dough.solidMeshes[0], mv = __game.world.mixVisual, sd = d.solids[0], pile = mv.pileHeightAt(sd.scatter[0], sd.scatter[1]); return { meshY: +m.position.y.toFixed(3), pileY: +pile.toFixed(3), halfH: 0.1, sitsOnPile: m.position.y >= pile + 0.09, notBuried: m.position.y - 0.1 >= pile - 0.02 }; }));
  console.log('=== 맛 선택 ===');
  const fl = await S(); console.log(JSON.stringify(fl)); await shot(p, 'm_flavor_ui');
  await p.click(`[data-flavor="${FLAVOR}"]`); await p.waitForTimeout(700); await shot(p, 'm_flavor_pour'); await p.waitForFunction(() => !__game.world.fx.busy, null, { timeout: 12000 }); await p.waitForTimeout(500);
  const afterFlavor = await S(); console.log('맛 선택 후', JSON.stringify(afterFlavor), '| 재료 유지:', JSON.stringify(await p.evaluate(() => Object.keys(__game.state.dough.ingredients))));
  // 섞기 전 맛 변경 가능(기존 재료 유지)
  const swap = await p.evaluate(async () => { const d = __game.state.dough, before = Object.keys(d.ingredients).filter(k => !['cocoa', 'matcha', 'berry'].includes(k)).join(','); __game.stage.chooseFlavor(__game.ctx, 'plain'); await new Promise(r => setTimeout(r, 400)); return { flavor: d.flavor, baseKept: Object.keys(d.ingredients).filter(k => !['cocoa', 'matcha', 'berry'].includes(k)).join(',') === before, solids: d.solids.length, mix: d.mix }; });
  console.log('섞기 전 맛 변경(플레인):', JSON.stringify(swap)); await p.waitForTimeout(400);
  await p.click(`[data-flavor="${FLAVOR}"]`); await p.waitForFunction(() => !__game.world.fx.busy, null, { timeout: 12000 }); await p.waitForTimeout(500);

  console.log('=== 섞기 ===');
  const cv = await (await p.$('#gl')).boundingBox(), cx = cv.x + cv.width / 2, cy = cv.y + cv.height * 0.58;
  const cdp = await p.context().newCDPSession(p); const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) });
  const mixv = () => p.evaluate(() => +__game.state.dough.mix.toFixed(2));
  await touch('touchStart', [[cx, cy]]); await p.waitForTimeout(400); await touch('touchEnd', []); console.log('제자리 터치 mix =', await mixv());
  const seq = [];
  const circle = async (r, turns) => { await touch('touchStart', [[cx + r, cy]]); for (let i = 1; i <= 36 * turns; i++) { const a = i / 36 * Math.PI * 2; await touch('touchMove', [[cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7]]); } await touch('touchEnd', []); };
  await circle(80, 0.35); const uiAfterStart = await p.evaluate(() => ({ mix: +__game.state.dough.mix.toFixed(2), flavorRowVisible: !!document.querySelector('[data-flavor]'), hint: document.getElementById('hint').textContent })); console.log('섞기 시작 후', JSON.stringify(uiAfterStart), '(맛 UI 숨김)');
  const blocked = await p.evaluate(() => { const d = __game.state.dough, f = d.flavor; __game.stage.chooseFlavor(__game.ctx, f === 'berry' ? 'choco' : 'berry'); return { flavorUnchanged: d.flavor === f, flavor: d.flavor }; }); console.log('섞는 중 맛 변경 시도 →', JSON.stringify(blocked));
  { await touch('touchStart', [[cx + 80, cy]]); for (let i = 1; i <= 60; i++) { const an = i / 36 * Math.PI * 2; await touch('touchMove', [[cx + Math.cos(an) * 80, cy + Math.sin(an) * 56]]); if (i === 40) await shot(p, 'm_stir_a'); } await touch('touchEnd', []); }
  for (const target of [0.25, 0.5, 0.8]) { for (let k = 0; k < 10 && (await mixv()) < target; k++) await circle(80, 1); await p.waitForTimeout(250); seq.push(await mixv()); await shot(p, 'm_mix_' + Math.round(target * 100)); }
  for (let k = 0; k < 12 && !(await p.evaluate(() => __game.state.dough.mixed)); k++) await circle(80, 1);
  await p.waitForTimeout(300); await shot(p, 'm_mix_gather'); await p.waitForTimeout(1500); await shot(p, 'm_mix_done');
  console.log('섞임 단계', JSON.stringify(seq), '| 완료:', await p.evaluate(() => __game.state.dough.mixed), '| 다음 활성:', await p.evaluate(() => !document.getElementById('btn-next').disabled), '| 페이지 스크롤:', await p.evaluate(() => scrollY));

  console.log('=== 다음 단계로 전달 ===');
  const before = await p.evaluate(() => ({ color: __game.state.dough.params.color.map(v => +v.toFixed(2)), flavor: __game.state.dough.flavor, solids: __game.state.dough.solids.length, total: __game.state.dough.params.total }));
  await p.click('#btn-next'); await p.waitForTimeout(1200);
  console.log(JSON.stringify(before), '→', JSON.stringify(await p.evaluate(() => ({ step: document.getElementById('step').textContent, bodyVerts: __game.state.dough.body ? __game.state.dough.body.topo.n : 0, color: __game.state.dough.params.color.map(v => +v.toFixed(2)), flavor: __game.state.dough.flavor, solids: __game.state.dough.solids.length, bound: __game.state.dough.solids.every(s => !!s.bind) }))));
  await shot(p, 'm_next_stage');

  const bars = await p.evaluate(() => window.bars); console.log('=== 세로 막대 검출 ===', bars.length ? JSON.stringify(bars.slice(0, 5)) : '없음 (투입 연출 전 구간 스캔)');
  console.log('페이지 오류:', errs.length); await b.close();
})();
