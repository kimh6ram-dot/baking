'use strict';
// 공유하기: 전시 전엔 전시 안내, 전시 후엔 ?cake=<id> 링크가 복사된다.
const L = require('./qa_lib.cjs'); const c = L.makeChecker(), BASE = process.env.QA_URL || 'http://localhost:5173/';
(async () => {
  const b = await L.launch(); process.env.QA_URL = BASE; const a = await L.open(b), p = a.p;
  await p.goto(BASE + '?gallery=test'); await p.waitForTimeout(600); await p.click('#btn-start'); await p.waitForTimeout(800);
  await L.toDecorate(a, 'berry'); await p.click('#btn-next'); await p.waitForSelector('#result:not(.hidden)'); await p.waitForTimeout(1200);
  await p.evaluate(() => { window.__copied = null; navigator.clipboard.writeText = async t => { window.__copied = t; }; });
  await p.click('#btn-share'); const q = await p.evaluate(() => [document.getElementById('confirm-title').textContent, window.__copied]);
  c.ok(q[0] === '먼저 전시해야 공유할 수 있어요' && q[1] === null, '전시 전 공유 → 전시 안내(링크 복사 안 함)');
  await p.click('#confirm-yes'); await p.click('#angle-yes'); await p.waitForFunction(() => __game.state.dough.fate === 'exhibited', null, { timeout: 60000 }); await p.waitForTimeout(400);
  await p.click('#btn-share'); await p.waitForTimeout(300); const t = await p.evaluate(() => window.__copied);
  c.ok(/\?cake=[^\s]+/.test(t || ''), '전시 후 공유 → 케이크 링크 복사: ' + JSON.stringify(t));
  c.ok(a.errs.length === 0, '페이지 오류 없음'); console.log(c.fails ? '실패' : '통과'); await b.close(); process.exit(c.fails ? 1 : 0);
})();
