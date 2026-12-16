'use strict';
// 전시 각도 선택 QA: 케이크 5종(A 윗면 얼굴 / B 측면 글씨 / C 크림+딸기 / D 판 위 펜 / E 별 모양)을 만들고
// 결과 화면 → 전시하기 → 각도 선택(돌리기) → 이 각도로 전시하기. 선택 화면 미리보기와 실제 등록 이미지가 같은지 비교한다.
//   node tools/qa_angle.cjs [mouse|touch]      (?gallery=test 메모리 모드, 서버 업로드 없음)
const fs = require('fs'), path = require('path'); const L = require('./qa_lib.cjs'); const c = L.makeChecker();
const TOUCH = process.argv[2] === 'touch', TAG = TOUCH ? 'm' : 'pc', BASE = process.env.QA_URL || 'http://localhost:5173/';
const out = (n, dataUrl) => fs.writeFileSync(path.join(L.ROOT, 'screenshot', `angle_${TAG}_${n}.png`), Buffer.from(dataUrl.split(',')[1], 'base64'));

const CASES = [
  { id: 'A', name: '윗면 얼굴', shape: 'round', turn: { dx: 0, dy: 260 } },            // 바로 위에서
  { id: 'B', name: '측면 글씨', shape: 'round', turn: { dx: -120, dy: -90 } },         // 낮은 옆면
  { id: 'C', name: '크림+딸기', shape: 'round', turn: { dx: 100, dy: 40 } },           // 대각선
  { id: 'D', name: '판 위 펜', shape: 'round', turn: { dx: 280, dy: 60 } },            // 후면 쪽
  { id: 'E', name: '별 모양', shape: 'star', turn: { dx: -60, dy: 120 } },
];

(async () => {
  const b = await L.launch();
  for (const cs of CASES) {
    console.log('──', cs.id, cs.name);
    process.env.QA_URL = BASE;
    const a = await L.open(b, { touch: TOUCH, dsf: 1 }), p = a.p;
    await p.goto(BASE + '?gallery=test'); await p.waitForTimeout(700); await p.click('#btn-start'); await p.waitForTimeout(900);
    await p.evaluate(shape => { __showcase.buildShowcaseBody(__game.ctx, { flavor: 'plain', height: 0.3, radius: 0.95, shape, outline: null }); __game.state.dough.decor = []; __game.goTo(6, true); }, cs.shape); await p.waitForTimeout(2200);
    const tool = async id => { await p.click(`[data-tool="${id}"]`); await p.waitForTimeout(100); };
    const sc = (x, z) => L.surfScr(p, x, z);
    const tap = async (x, z) => { await a.down(await sc(x, z)); await p.waitForTimeout(60); await a.up(); await p.waitForTimeout(130); };
    const drag = async (pts, f = sc) => { await a.down(await f(...pts[0])); for (const q of pts.slice(1)) { await a.move(await f(...q)); await p.waitForTimeout(25); } await a.up(); await p.waitForTimeout(200); };
    const line = (x0, z0, x1, z1, n = 12) => Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n]);
    const R = cs.shape === 'star' ? 0.7 : 0.8;
    if (cs.id === 'A') {                                                                   // 윗면 얼굴: 눈·눈썹·입
      await tool('pen');
      await tap(-0.3, -0.15); await tap(0.3, -0.15); await drag(line(-0.42, -0.38, -0.18, -0.4, 5)); await drag(line(0.18, -0.4, 0.42, -0.38, 5));
      await drag(Array.from({ length: 14 }, (_, i) => { const t = i / 13; return [-0.35 + 0.7 * t, 0.2 + 0.2 * Math.sin(t * Math.PI)]; }));
    } else if (cs.id === 'B') {                                                            // 측면 글씨: 낮은 시점에서 옆면에 긋는다
      await tool('pen'); await p.evaluate(() => __game.engine.orbitBy(0, -14)); await p.waitForTimeout(900);
      const side = await p.evaluate(() => { const g = __game, e = g.engine, m = g.world.dough.mesh, r = e.canvas.getBoundingClientRect(), pts = [];
        for (let y = r.top + 120; y < r.bottom - 220; y += 6) for (let x = r.left + 60; x < r.right - 60; x += 6) { const h = e.pick(e.ndc({ clientX: x, clientY: y }), [m]); if (h && h.face && Math.abs(h.face.normal.y) < 0.35) pts.push([x, y]); } return pts; });
      c.ok(side.length > 20, '측면 표면 점 확보 ' + side.length);
      if (side.length > 20) { const ys = [...new Set(side.map(q => q[1]))], y = ys[Math.floor(ys.length / 2)], row = side.filter(q => q[1] === y).sort((m, n) => m[0] - n[0]); const x0 = row[0][0] + 12, x1 = row[row.length - 1][0] - 12;
        await a.down({ x: x0, y }); for (let i = 1; i <= 16; i++) { await a.move({ x: x0 + (x1 - x0) * i / 16, y: y + (i % 2 ? 7 : -7) }); await p.waitForTimeout(25); } await a.up(); }
    } else if (cs.id === 'C') {
      await tool('cream'); await drag(line(-0.55, 0.3, 0.55, 0.3)); await drag(line(-0.4, -0.25, 0.4, -0.25));
      await tool('strawberry'); for (const [x, z] of [[-0.45, 0.05], [0, 0.05], [0.45, 0.05], [-0.2, -0.5], [0.25, -0.5]]) await tap(x, z);
    } else if (cs.id === 'D') {                                                            // 판 위: 케이크 둘레를 펜으로
      await tool('pen'); const plate = (x, z) => a.scr(x, z, 0.05);
      await drag(Array.from({ length: 28 }, (_, i) => { const t = i / 27 * 5.2 + 0.3; return [Math.cos(t) * 1.45, Math.sin(t) * 1.25]; }), plate);
    } else {
      await tool('strawberry'); for (const t of [0, 1.26, 2.51, 3.77, 5.03]) await tap(Math.cos(t) * 0.5, Math.sin(t) * 0.5); await tool('pen'); await tap(0, 0);
    }
    await p.waitForTimeout(300);
    await p.click('#btn-next'); await p.waitForSelector('#result:not(.hidden)', { timeout: 30000 }); await p.waitForTimeout(1500);

    // 수정 전 방식(고정 시점)으로 같은 케이크를 찍은 이미지
    const before = await p.evaluate(async () => { const m = await import('/src/share/saveImage.js'); return m.composeThumbnail(__game.engine, __game.world, 480).toDataURL('image/png'); }); out(cs.id + '_before', before);
    const a0 = await p.evaluate(() => __game.engine.viewAngle());
    await p.click('#btn-exhibit'); await p.click('#confirm-yes'); await p.waitForTimeout(700);
    const st = await p.evaluate(() => ({ angle: !document.getElementById('angle').classList.contains('hidden'), fate: __game.state.dough.fate, n: __game.gallery ? 0 : 0, txt: document.querySelector('#angle .res-msg').textContent, btn: document.getElementById('angle-yes').textContent, resHidden: getComputedStyle(document.getElementById('result')).display, view: __game.engine.viewAngle() }));
    c.ok(st.angle && st.fate === 'completed' && st.txt === '가장 마음에 드는 각도를 선택하세요' && st.btn === '이 각도로 전시하기', '전시하기 → 즉시 게시 없이 각도 선택 단계 (' + st.fate + ')');
    c.ok(Math.abs(st.view.az - a0.az) < 1e-6 && Math.abs(st.view.pitch - a0.pitch) < 1e-6, `초기 각도 = 완성 화면 각도 (az ${st.view.az.toFixed(2)} pitch ${st.view.pitch.toFixed(1)})`);
    await L.shot(p, `angle_${TAG}_${cs.id}_1_start`);

    // 돌리기 (마우스 드래그 / 터치 한 손가락 드래그). 패널 위쪽 빈 곳에서
    const box = await (await p.$('#gl')).boundingBox(), sx = box.x + box.width / 2, sy = box.y + 150, steps = 14;
    await a.down({ x: sx, y: sy }); for (let i = 1; i <= steps; i++) { await a.move({ x: sx + cs.turn.dx * i / steps, y: sy + cs.turn.dy * i / steps }); await p.waitForTimeout(30); } await a.up(); await p.waitForTimeout(900);
    const ch = await p.evaluate(() => __game.engine.viewAngle()); const full = cs.id === 'A';
    c.ok(Math.abs(ch.az - a0.az) > 0.05 || Math.abs(ch.pitch - a0.pitch) > 3, `돌리면 각도가 바뀜 (az ${ch.az.toFixed(2)} pitch ${ch.pitch.toFixed(1)})`);
    if (full) c.ok(ch.pitch > 80, '바로 위에서 내려다보는 시점까지 가능 (pitch ' + ch.pitch.toFixed(1) + ')');
    await L.shot(p, `angle_${TAG}_${cs.id}_2_selected`);
    const prev = await p.evaluate(() => document.getElementById('angle-prev').toDataURL('image/png')); out(cs.id + '_preview', prev);

    await p.click('#angle-yes'); await p.waitForFunction(() => __game.state.dough.fate === 'exhibited', null, { timeout: 60000 }); await p.waitForTimeout(500);
    // 실제 등록된 이미지와 선택 화면 미리보기 비교
    const diff = await p.evaluate(async () => {
      const { galleryApi } = await import('/src/gallery/api.js'), item = galleryApi.cakes[galleryApi.cakes.length - 1] || galleryApi.cakes[0];
      const img = new Image(); img.src = item.image; await img.decode(); const N = 96, mk = src => { const k = document.createElement('canvas'); k.width = k.height = N; const g = k.getContext('2d'); g.drawImage(src, 0, 0, N, N); return { d: g.getImageData(0, 0, N, N).data, url: k.toDataURL() }; };
      const A = mk(img), B = mk(document.getElementById('angle-prev')); let s = 0; for (let i = 0; i < A.d.length; i += 4) s += Math.abs(A.d[i] - B.d[i]) + Math.abs(A.d[i + 1] - B.d[i + 1]) + Math.abs(A.d[i + 2] - B.d[i + 2]);
      const big = document.createElement('canvas'); big.width = img.naturalWidth; big.height = img.naturalHeight; big.getContext('2d').drawImage(img, 0, 0);
      return { mean: s / (N * N * 3), w: img.naturalWidth, h: img.naturalHeight, url: big.toDataURL('image/png') };
    });
    out(cs.id + '_after', diff.url);
    c.ok(diff.w === 960 && diff.h === 960, `등록 이미지 규격 유지 ${diff.w}×${diff.h}`);
    c.ok(diff.mean < 6, `미리보기 = 등록 이미지 (평균 색 차 ${diff.mean.toFixed(2)})`);
    await p.click('#btn-mine'); await p.waitForSelector('.gal-detail:not(.hidden) .gal-photo', { timeout: 20000 }); await p.waitForTimeout(600); await L.shot(p, `angle_${TAG}_${cs.id}_3_gallery`);
    c.ok(a.errs.length === 0, '페이지 오류 없음');
    await p.context().close();
  }
  console.log(c.fails ? '실패 ' + c.fails : '통과'); await b.close(); process.exit(c.fails ? 1 : 0);
})();
