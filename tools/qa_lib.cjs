'use strict';
// 물리 인터랙션 QA 공용 도구: 페이지 열기, 월드↔화면 좌표, 마우스/터치 입력, 높이장 요약.
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.env.QA_URL || 'http://localhost:5173/';
exports.ROOT = ROOT;
exports.launch = () => pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
exports.shot = (p, n) => p.screenshot({ path: path.join(ROOT, 'screenshot', n + '.png') });
exports.makeChecker = () => { const c = { fails: 0, ok(cond, msg) { console.log((cond ? '  ✓ ' : '  ✗ ') + msg); if (!cond) c.fails++; } }; return c; };

// 새 페이지 + 입력 헬퍼. touch=true 면 CDP 터치 이벤트로 같은 조작을 한다.
exports.open = async (b, { touch = false, w = +process.env.QA_W || 390, h = +process.env.QA_H || 844, dsf = 1 } = {}) => {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, hasTouch: touch, isMobile: touch })).newPage();
  const errs = []; p.on('pageerror', e => { errs.push(e.message); console.log('PAGEERR', e.message); });
  await p.goto(URL); await p.waitForTimeout(700); await p.click('#btn-start'); await p.waitForTimeout(900);
  const cdp = touch ? await p.context().newCDPSession(p) : null;
  const api = {
    p, errs, touch,
    // 월드(x,z) → 화면. y: 높이. lift: 터치 재료는 손가락 위 70px
    scr: (x, z, y = 0.3, lift = 0) => p.evaluate(([x, z, y, lift]) => { const g = __game, c = g.engine.camera, v = c.position.clone().set(x, y, z).project(c), r = g.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height + lift }; }, [x, z, y, lift]),
    down: async pt => touch ? cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x, y: pt.y, id: 1 }] }) : (await p.mouse.move(pt.x, pt.y), await p.mouse.down()),
    move: async pt => touch ? cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pt.x, y: pt.y, id: 1 }] }) : p.mouse.move(pt.x, pt.y),
    up: async () => touch ? cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) : p.mouse.up(),
    hover: async pt => { if (!touch) await p.mouse.move(pt.x, pt.y); },
    // 높이장 요약: 재료별 총량, x 무게중심, 좌/우 질량
    info: () => p.evaluate(() => {
      const f = __game.world.mixVisual.field, N = 80, E = 1.62, PX = 2 * E / N, out = {}; const cxw = i => (i + 0.5) * PX - E;
      for (const k of ['Fd', 'L', 'Dg', 'Yk', 'Cy', 'Cb']) { const a = f[k]; let s = 0, mx = 0, mz = 0, left = 0, right = 0, nan = 0, mxv = 0; for (let p = 0; p < a.length; p++) { const v = a[p]; if (!isFinite(v)) nan++; s += v; mx += v * cxw(p % N); mz += v * cxw((p / N) | 0); if (cxw(p % N) < 0) left += v; else right += v; if (v > mxv) mxv = v; } out[k] = { sum: +s.toFixed(2), cx: s ? +(mx / s).toFixed(3) : 0, cz: s ? +(mz / s).toFixed(3) : 0, left: +left.toFixed(2), right: +right.toFixed(2), nan, max: +mxv.toFixed(3) }; }
      let ext = { x0: 9, x1: -9, z0: 9, z1: -9 }; for (let p = 0; p < f.n; p++) { if (f.total(p) > 0.05) { const x = cxw(p % N), z = cxw((p / N) | 0); ext.x0 = Math.min(ext.x0, x); ext.x1 = Math.max(ext.x1, x); ext.z0 = Math.min(ext.z0, z); ext.z1 = Math.max(ext.z1, z); } }
      let e7 = { x0: 9, x1: -9, z0: 9, z1: -9 }; for (let p = 0; p < f.n; p++) { if (f.Dg[p] + f.Fd[p] > 0.07) { const x = cxw(p % N), z = cxw((p / N) | 0); e7.x0 = Math.min(e7.x0, x); e7.x1 = Math.max(e7.x1, x); e7.z0 = Math.min(e7.z0, z); e7.z1 = Math.max(e7.z1, z); } }
      out.ext = ext; out.ext7 = e7; out.mix = +__game.state.dough.mix.toFixed(3); out.mixed = __game.state.dough.mixed; out.thick = +f.thicknessCm().toFixed(2); out.stirred = f.stirred; return out;
    }),
    snap: () => p.evaluate(() => __game.world.mixVisual.field.snapshot().Dg.reduce((a, b) => a + b, 0)),
  };
  return api;
};

// 꾸미기 단계까지 진행 (모양: 원형, 굽기 bake 0.62). flavor 로 맛 지정.
exports.toDecorate = async (a, flavor = 'plain') => {
  const p = a.p;
  await p.evaluate(f => __game.stage.debugFill(__game.ctx, f), flavor); await p.waitForTimeout(700);
  await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await p.click('#btn-next'); await p.waitForTimeout(1200);
  await p.evaluate(() => { __game.state.dough.knead = 1; }); await p.click('#btn-next'); await p.waitForTimeout(1000); await p.click('[data-shape="round"]'); await p.waitForTimeout(1200);
  const cv = await (await p.$('#gl')).boundingBox(); await p.mouse.click(cv.x + cv.width / 2, cv.y + cv.height / 2); await p.waitForTimeout(3000);
  await p.click('#btn-next'); await p.waitForTimeout(800); await p.waitForFunction(() => __game.state.dough.bake >= 0.62, null, { timeout: 60000 }); await p.click('#btn-next'); await p.waitForTimeout(1600);
};
// 빵 표면 위 (x,z) 의 화면 좌표 (위에서 아래로 레이캐스트)
exports.surfScr = (p, x, z) => p.evaluate(([x, z]) => { const g = __game, c = g.engine.camera, mesh = g.world.dough.mesh; g.world.dough.group.updateMatrixWorld(true); const V = c.position.constructor, rc = new (g.engine.ray.constructor)(new V(x, 3, z), new V(0, -1, 0)); const h = rc.intersectObject(mesh, false)[0]; const pt = h ? h.point : new V(x, 0.5, z); const v = pt.clone().project(c), r = g.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }, [x, z]);
