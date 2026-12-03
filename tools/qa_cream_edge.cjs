'use strict';
// 생크림 하단 마감 QA: 윗면+옆면에 크림을 바르고 하단 가장자리를 반복해서 문지른 뒤 꾸미기/결과/저장 이미지를 캡처한다.
// QA_URL=http://localhost:5300/ node tools/qa_cream_edge.cjs [이름접두어]
const fs = require('fs'), path = require('path'); const L = require('./qa_lib.cjs'); const c = L.makeChecker();
const NAME = process.argv[2] || 'edge';
(async () => {
  const b = await L.launch(); const a = await L.open(b, { w: 1000, h: 800 }); const p = a.p;
  await p.evaluate(() => { __showcase.buildShowcaseBody(__game.ctx); __game.goTo(6, true); }); await p.waitForTimeout(2500);
  const S = (x, z) => L.surfScr(p, x, z);
  const tool = async id => { await p.click(`[data-tool="${id}"]`); await p.waitForTimeout(150); };
  const stroke = async pts => { await a.down(await S(...pts[0])); for (const q of pts.slice(1)) { const s = await S(...q); await p.mouse.move(s.x, s.y, { steps: 2 }); await p.waitForTimeout(16); } await a.up(); await p.waitForTimeout(80); };
  const circ = (r, a0 = 0, n = 36) => Array.from({ length: n + 1 }, (_, t) => [Math.cos(a0 + t / n * 6.2832) * r, Math.sin(a0 + t / n * 6.2832) * r]);
  const clip = { x: 220, y: 130, width: 560, height: 470 };
  const zoom = n => p.screenshot({ path: path.join(L.ROOT, 'screenshot', `${NAME}_${n}.png`), clip });
  // 가장자리 아래 높이를 따라 케이크 위 덮임 비율(방향별)
  const mass = () => p.evaluate(() => +__game.world.decor.icing.mass.toFixed(2));
  // 크림을 넉넉히 짜고 펴 바른다 (실제 도구)
  await tool('cream');
  for (const [r, n] of [[0, 1], [0.3, 6], [0.55, 11], [0.7, 14]]) for (let i = 0; i < n; i++) { const q = await S(Math.cos(i / n * 6.2832) * r, Math.sin(i / n * 6.2832) * r); await a.down(q); await p.waitForTimeout(650); await a.up(); await p.waitForTimeout(40); }
  await tool('spatula');
  for (const r of [0.15, 0.35, 0.55, 0.68]) await stroke(circ(r, r * 7));
  for (let k = 0; k < 14; k++) { const g = k / 14 * 6.2832; await stroke(Array.from({ length: 10 }, (_, i) => [Math.cos(g) * (0.2 + i * 0.07), Math.sin(g) * (0.2 + i * 0.07)])); }
  await p.waitForTimeout(500); await zoom('1_spread'); console.log('spread mass', await mass());
  // 하단 가장자리만 집중 정리 (여러 번)
  for (const r of [0.76, 0.8]) await stroke(circ(r, 1));
  await p.waitForTimeout(400); await zoom('2_rim1'); console.log('rim x1 mass', await mass());
  for (let k = 0; k < 3; k++) for (const r of [0.74, 0.8]) await stroke(circ(r, k * 2));
  await p.waitForTimeout(400); await zoom('3_rim4'); console.log('rim x4 mass', await mass());
  await L.shot(p, `${NAME}_4_decor`);
  await p.click('#btn-next'); await p.waitForTimeout(3000); await L.shot(p, `${NAME}_5_result`);
  await p.click('#btn-save'); await p.waitForTimeout(3500);
  const png = await p.evaluate(() => { const i = document.getElementById('img-prev'); if (!i || !i.naturalWidth) return null; const cv = document.createElement('canvas'); cv.width = i.naturalWidth; cv.height = i.naturalHeight; cv.getContext('2d').drawImage(i, 0, 0); return cv.toDataURL('image/png'); });
  c.ok(!!png, '저장 이미지 생성'); if (png) fs.writeFileSync(path.join(L.ROOT, 'screenshot', `${NAME}_6_saved.png`), Buffer.from(png.split(',')[1], 'base64'));
  c.ok(a.errs.length === 0, '페이지 오류 없음 ' + a.errs.join('|'));
  await b.close(); process.exit(c.fails ? 1 : 0);
})();
