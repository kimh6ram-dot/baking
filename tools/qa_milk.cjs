'use strict';
// 우유 줄기 스트레스: 빠른 마우스 이동·반복 클릭/해제 중 줄기 메시가 고리/잔상 없이 입구에 붙어 있는지.  node tools/qa_milk.cjs
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
const URL = process.env.QA_URL || 'http://localhost:5173/';
const shot = (p, n) => p.screenshot({ path: path.join(ROOT, 'screenshot', n + '.png') });
let fails = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; p.on('pageerror', e => { errs.push(e.message); console.log('PAGEERR', e.message); });
  await p.goto(URL); await p.waitForTimeout(800); await p.click('#btn-start'); await p.waitForTimeout(1200);
  const scr = (x, z) => p.evaluate(([x, z]) => { const g = __game, c = g.engine.camera, y = g.world.fx.planeY, v = c.position.clone().set(x, y, z).project(c), r = g.engine.canvas.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }, [x, z]);
  // 밀가루/계란 단계 건너뛰기: 직접 우유만 장착해 테스트 (상태 데이터는 건드리지 않고 fx 만 사용)
  await p.click('[data-step="milk"]'); await p.waitForTimeout(400);
  // 매 프레임 검사기 주입: 줄기 정점이 현재 입구(anchor)에서 비정상적으로 멀거나 y 순서가 뒤집히면 위반
  await p.evaluate(() => {
    const fx = __game.world.fx, st = fx.stream; window.__v = { frames: 0, bad: 0, maxXZ: 0, maxLoop: 0, info: [] };
    const tick = () => {
      if (st.mesh.visible) {
        const P = st.pts, A = st.anchor; window.__v.frames++;
        let bad = false; for (let i = 0; i < P.length; i++) { const d = Math.hypot(P[i].x - A.x, P[i].z - A.z); window.__v.maxXZ = Math.max(window.__v.maxXZ, d); if (d > 1.6) bad = true; if (i > 0 && P[i].y > P[i - 1].y + 1e-4) bad = true; }
        // 고리 판정: 연속 점의 진행방향이 급격히 되돌아오면(내적<0) 루프
        for (let i = 1; i < P.length - 1; i++) { const ax = P[i].x - P[i - 1].x, az = P[i].z - P[i - 1].z, bx = P[i + 1].x - P[i].x, bz = P[i + 1].z - P[i].z; if (ax * bx + az * bz < -1e-6) { window.__v.maxLoop++; bad = true; break; } }
        if (bad) window.__v.bad++;
      }
      requestAnimationFrame(tick);
    }; tick();
  });
  console.log('=== 빠른 마우스 이동으로 따르기 ===');
  await p.mouse.move((await scr(0, 0)).x, (await scr(0, 0)).y); await p.mouse.down(); await p.waitForTimeout(500);
  const pts = [[-1.2, -0.8], [1.2, 0.8], [-1.0, 0.9], [1.1, -0.9], [0, 0], [-1.3, 0], [1.3, 0], [0, 1.2], [0, -1.2]];
  for (let r = 0; r < 3; r++) for (const [x, z] of pts) { const q = await scr(x, z); await p.mouse.move(q.x, q.y, { steps: 2 }); await p.waitForTimeout(25); if (r === 1 && x === 1.2) await shot(p, 'milk_fast_a'); }
  await shot(p, 'milk_fast_b');
  let v = await p.evaluate(() => window.__v); ok(v.bad === 0, `빠른 이동 중 비정상 프레임 0 (프레임 ${v.frames}, 위반 ${v.bad}, 입구에서 최대 거리 ${v.maxXZ.toFixed(2)})`);
  console.log('=== 누르기/떼기 반복 ===');
  await p.mouse.up();
  for (let i = 0; i < 8; i++) { const q = await scr(-0.6 + (i % 3) * 0.5, 0.2); await p.mouse.move(q.x, q.y); await p.mouse.down(); await p.waitForTimeout(110); await p.mouse.up(); await p.waitForTimeout(60); if (i === 3) await shot(p, 'milk_toggle'); }
  await p.waitForTimeout(500);
  v = await p.evaluate(() => ({ ...window.__v, vis: __game.world.fx.stream.mesh.visible, front: __game.world.fx.stream.front })); ok(v.bad === 0, `반복 클릭/해제 후에도 비정상 프레임 0 (위반 ${v.bad})`); ok(!v.vis && v.front === 0, '손을 떼면 줄기가 사라진다(잔상 없음)');
  // 손 뗀 뒤 마우스만 크게 움직여도 줄기가 생기지 않는다
  const q2 = await scr(1.2, -0.8); await p.mouse.move(q2.x, q2.y, { steps: 6 }); await p.waitForTimeout(150); v = await p.evaluate(() => __game.world.fx.stream.mesh.visible); ok(!v, '떼고 이동: 줄기 없음');
  console.log(errs.length ? '페이지 오류: ' + errs.length : '페이지 오류 없음', '| 실패:', fails); await b.close(); process.exit(fails ? 1 : 0);
})();
