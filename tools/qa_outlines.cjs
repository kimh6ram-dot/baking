'use strict';
// 기본 모양 외곽선 좌표를 한 장에 그려서 실루엣 확인: node tools/qa_outlines.cjs → screenshot/outlines.png
const path = require('path'); const ROOT = path.join(__dirname, '..');
const pw = require(path.join(ROOT, '..', '..', '260624', 'build', 'node_modules', 'playwright-core'));
(async () => {
  const b = await pw.chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const p = await (await b.newContext({ viewport: { width: 900, height: 240 } })).newPage();
  await p.goto(process.env.QA_URL || 'http://localhost:5173/'); await p.waitForTimeout(500);
  await p.evaluate(async () => {
    const m = await import('/src/dough/shapes.js'); document.body.innerHTML = '<canvas id=c width=900 height=240 style="position:fixed;left:0;top:0;background:#fff"></canvas>';
    const g = document.getElementById('c').getContext('2d'); const ids = m.SHAPE_LIST.filter(s => s.id !== 'free').map(s => s.id);
    ids.forEach((id, i) => { const o = m.SHAPE_OUTLINES[id]; g.beginPath(); o.forEach(([x, y], k) => { const X = 56 + i * 112 + x * 48, Y = 100 - y * 48; k ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.closePath(); g.fillStyle = '#E0A862'; g.fill(); g.stroke(); g.fillStyle = '#000'; g.fillText(id + ' ' + o.length, 20 + i * 112, 190); });
  });
  await p.screenshot({ path: path.join(ROOT, 'screenshot', 'outlines.png') }); await b.close();
})();
