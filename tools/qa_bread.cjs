'use strict';
// 빵 형태 검증: 원형/하트/별/자유 모양을 각각 성형→굽기. 굽기 전·후를 같은 카메라에서 캡처하고 실제 메시 부피/높이/외곽 변화를 수치로 확인.
//   node tools/qa_bread.cjs [round,heart,star,free]    → screenshot/bread_<shape>_before|after.png
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.env.QA_URL || 'http://localhost:5173/', SHAPES = (process.argv[2] || 'round,heart,star,free').split(',');
const shot = (p, n) => p.screenshot({ path: path.join(ROOT, 'screenshot', n + '.png') });
let fails = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const measure = `(() => { const m = __game.world.dough.mesh, a = m.geometry.attributes.position, topo = __game.state.dough.body.topo; let y = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, nan = 0, V = 0;
  for (let i = 0; i < a.count; i++) { const X = a.getX(i), Y = a.getY(i), Z = a.getZ(i); if (!isFinite(X + Y + Z)) nan++; if (topo.top[i] && Y > y) y = Y; x0 = Math.min(x0, X); x1 = Math.max(x1, X); z0 = Math.min(z0, Z); z1 = Math.max(z1, Z); }
  const I = topo.index; for (let t = 0; t < I.length; t += 3) { const A = I[t], B = I[t + 1], C = I[t + 2]; const ax = a.getX(A), ay = a.getY(A), az = a.getZ(A), bx = a.getX(B), by = a.getY(B), bz = a.getZ(B), cx = a.getX(C), cy = a.getY(C), cz = a.getZ(C); V += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6; }
  return { maxY: +y.toFixed(3), w: +(x1 - x0).toFixed(3), d: +(z1 - z0).toFixed(3), V: +V.toFixed(3), nan }; })()`;
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = [];
  for (const sh of SHAPES) {
    console.log('=== ' + sh + ' ===');
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })).newPage(); p.on('pageerror', e => { errs.push(e.message); console.log('PAGEERR', e.message); });
    await p.goto(URL); await p.waitForTimeout(800); await p.click('#btn-start'); await p.waitForTimeout(500);
    await p.evaluate(() => __game.stage.debugFill(__game.ctx, 'plain')); await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await p.waitForTimeout(600);
    await p.click('#btn-next'); await p.waitForTimeout(700);
    await p.waitForTimeout(500);
    await p.evaluate(() => { const b = __game.state.dough.body; for (let r = 0; r < 4; r++) for (let x = -1.4; x <= 1.4; x += 0.3) for (let z = -1.9; z <= 1.9; z += 0.12) { b.rollAt(x, z, 1, 0, 0.12, {}); b.step(0.05); } __game.state.dough.rollCm = b.thicknessCm; });   // 밀대로 최대한 얇게 편 경우(최소 두께 검증)
    await p.evaluate(() => { __game.state.dough.knead = 1; }); await p.click('#btn-next'); await p.waitForTimeout(900);          // 반죽(치대기) → 모양
        const thick = await p.evaluate(() => __game.state.dough.body.thicknessCm); const pm = await p.evaluate(() => { const b = __game.state.dough.body; let m = 0, hs = []; for (let i = 0; i < b.topo.n; i++) if (b.topo.top[i]) m = Math.max(m, b.P[i * 3 + 1]); for (const x of [0, 0.5, 1, 1.4]) hs.push(+b.heightAt(x, 0).toFixed(2)); return { m: +m.toFixed(2), hs, s: +b.sCur.toFixed(2) }; }); console.log('  모양 직전 두께', thick.toFixed(2), 'cm', JSON.stringify(pm));
    if (sh === 'free') {
      await p.click('[data-shape="free"]'); await p.waitForTimeout(400);
      await p.evaluate(() => { const g = __game, poly = Array.from({ length: 80 }, (_, i) => { const t = i / 80 * Math.PI * 2, r = 0.78 * (1 + 0.22 * Math.sin(3 * t + 0.4) + 0.12 * Math.cos(5 * t)); return [Math.cos(t) * r * 1.15, Math.sin(t) * r * 0.85]; }); g.stage.cut(g.ctx, poly, 'free'); });
    } else {
      await p.click(`[data-shape="${sh}"]`); await p.waitForTimeout(1200);
      const cv = await (await p.$('#gl')).boundingBox(); await p.mouse.click(cv.x + cv.width / 2, cv.y + cv.height / 2);
      await p.waitForFunction(() => __game.state.dough.shape && __game.state.dough.shape !== 'none' && __game.state.dough.shapeOutline, null, { timeout: 9000 }).catch(() => {}); await p.waitForTimeout(2600);
    }
    await shot(p, `bread_${sh}_0_cut`); const cut = await p.evaluate(measure); console.log('  P max', await p.evaluate(() => { const b = __game.state.dough.body; let m = 0; for (let i = 0; i < b.topo.n; i++) if (b.topo.top[i]) m = Math.max(m, b.P[i*3+1]); return [m.toFixed(3), __game.state.dough.ferment, __game.state.dough.bake, b.topo.m, Math.max(...b.E)].join(' '); })); console.log('  성형 직후', JSON.stringify(cut));
    const bv = () => p.evaluate(() => ({ vis: __game.world.dough.solidMeshes.filter(m => m.visible).length, data: !!__game.state.dough.ingredients.butter })); let bb = await bv(); ok(bb.vis === 0 && bb.data, `성형 후 버터 형상 0개 (데이터 유지: ${bb.data})`);
    ok(cut.maxY >= 0.28, `성형 두께 충분 (maxY ${cut.maxY} ≈ ${(cut.maxY * 5).toFixed(1)}cm)`);
    await p.click('#btn-next'); await p.waitForTimeout(300);
    console.log('  bake', await p.evaluate(() => __game.state.dough.bake)); await shot(p, `bread_${sh}_1_before`);
    const before = await p.evaluate(measure);
    await p.waitForFunction(() => __game.state.dough.bake >= 0.62, null, { timeout: 40000 }); await p.waitForTimeout(400); await shot(p, `bread_${sh}_2_after`);
    const after = await p.evaluate(measure); console.log('  굽기 전', JSON.stringify(before), '\n  굽기 후', JSON.stringify(after));
    bb = await bv(); ok(bb.vis === 0, `굽기 후 버터 형상 ${bb.vis}개`);
    ok(after.nan === 0 && before.nan === 0, '정점 NaN 없음');
    ok(after.maxY / Math.max(before.maxY, 1e-3) >= 1.5, `높이 ${before.maxY} → ${after.maxY} (×${(after.maxY / Math.max(before.maxY, 1e-3)).toFixed(2)}, 목표 ≥1.5)`);
    ok(after.V > before.V * 1.4, `부피 ${before.V} → ${after.V} (×${(after.V / Math.max(before.V, 1e-3)).toFixed(2)})`);
    ok(after.w < before.w * 1.25 && after.d < before.d * 1.25, `가로 팽창은 제한 (폭 ${before.w}→${after.w}, 깊이 ${before.d}→${after.d})`);
    await p.close();
  }
  console.log(errs.length ? '페이지 오류: ' + errs.length : '페이지 오류 없음', '| 실패:', fails); await b.close(); process.exit(fails ? 1 : 0);
})();
