'use strict';
// 전시장 전체 작품 수·페이지네이션 QA (?gallery=test 메모리 모드, 정렬 동점(좋아요·시각 동일)을 일부러 많이 만든다)
//   node tools/qa_pager.cjs         (shots: screenshot/pager_*.png)
//   QA_REMOTE=1 node tools/qa_pager.cjs   실제 Supabase(읽기 전용) 로 개수·페이지 이동만 확인
const L = require('./qa_lib.cjs'); const shot = (p, n) => L.shot(p, n).catch(() => console.log('  (캡처 생략: ' + n + ')')); const c = L.makeChecker();
const BASE = process.env.QA_URL || 'http://localhost:5173/';
const seed = async (p, n) => {
  await p.evaluate(async n => {
    const { galleryApi } = await import('/src/gallery/api.js'), cv = document.createElement('canvas'); cv.width = cv.height = 120; const g = cv.getContext('2d'); g.fillStyle = '#FDFCF9'; g.fillRect(0, 0, 120, 120); g.fillStyle = '#E9A25A'; g.beginPath(); g.arc(60, 66, 40, 0, 7); g.fill();
    const url = cv.toDataURL(); galleryApi.cakes.length = 0;
    for (let i = 0; i < n; i++) galleryApi.cakes.push({ id: 'q' + String(i).padStart(5, '0'), name: '케이크 ' + (i + 1), flavor: 'plain', shape: 'round', image: url, likes: i % 7, createdAt: 1000 + Math.floor(i / 5) });
  }, n);
  await p.evaluate(() => { const d = document.querySelector('.gal-detail'); if (d && !d.classList.contains('hidden')) document.getElementById('gal-back').click(); document.getElementById('gal-back').click(); }); await p.waitForTimeout(400); await p.evaluate(() => document.getElementById('btn-gallery').click()); await p.waitForSelector('.gal-card'); await p.waitForTimeout(500);
};
const state = p => p.evaluate(() => {
  const s = document.querySelector('.gal-scroll'), cards = [...document.querySelectorAll('.gal-card')], tops = new Set(cards.map(x => Math.round(x.getBoundingClientRect().top - s.getBoundingClientRect().top + s.scrollTop)));
  const pg = document.querySelector('.gal-pager'), btns = [...document.querySelectorAll('.gal-pager .gal-pg')], cur = document.querySelector('.gal-pg[aria-current="page"]');
  const sr = s.getBoundingClientRect(), pr = pg.getBoundingClientRect();
  return { ids: cards.map(x => x.dataset.id), rows: tops.size, count: document.querySelector('.gal-count').textContent, countHidden: document.querySelector('.gal-count').hidden, pagerHidden: pg.hidden,
    labels: [...document.querySelectorAll('.gal-pages > *')].map(x => x.textContent), cur: cur && cur.textContent, info: (document.querySelector('.gal-pageinfo') || {}).textContent,
    prevDis: btns[0] && btns[0].disabled, nextDis: btns.length && btns[btns.length - 1].disabled, scrollTop: s.scrollTop, cols: document.querySelector('.gal-stall').dataset.cols, sort: document.querySelector('[data-sort].on').dataset.sort,
    hscroll: s.scrollWidth > s.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1, pagerInside: pr.left >= sr.left - 0.5 && pr.right <= sr.right + 0.5, slots: document.querySelectorAll('.gal-slot').length };
});
const goNext = async p => { await p.click('.gal-pages .gal-pg:last-child'); await p.waitForTimeout(400); };
(async () => {
  const b = await L.launch();
  if (process.env.QA_REMOTE) {
    const a = await L.open(b, { w: 390, h: 844, touch: true }), p = a.p; await p.goto(BASE); await p.waitForTimeout(700);
    await p.click('#btn-gallery'); await p.waitForSelector('.gal-card', { timeout: 20000 }); await p.waitForTimeout(800);
    const s1 = await state(p); console.log(JSON.stringify({ count: s1.count, labels: s1.labels, info: s1.info, cards: s1.ids.length }));
    const head = await (await fetch('https://ymdwmhiyabzgtsdemuip.supabase.co/rest/v1/gallery_cakes?select=id&limit=1', { headers: { apikey: 'sb_publishable_oPvMAwL8T15IbVYEDyix5Q_p6yuPeD-', Prefer: 'count=exact' } })).headers.get('content-range');
    const total = Number(/\/(\d+)$/.exec(head)[1]); c.ok(s1.count === `총 ${total.toLocaleString('ko-KR')}개의 케이크`, `실제 DB 총 수 ${total} 와 표시 일치: ${s1.count}`);
    c.ok(s1.ids.length === 30, '1페이지 30개'); c.ok(s1.info === `1 / ${Math.ceil(total / 30)} 페이지`, '쪽 표시 ' + s1.info);
    await goNext(p); await p.waitForFunction(() => /^2 \//.test(document.querySelector('.gal-pageinfo').textContent) && document.querySelectorAll('.gal-card').length === 30, null, { timeout: 15000 }); const s2 = await state(p); c.ok(s2.cur === '2' && s2.ids.length === 30 && !s2.ids.some(i => s1.ids.includes(i)), '2페이지로 이동·1페이지와 겹침 없음');
    await p.click('[data-sort="popular"]'); await p.waitForFunction(() => /^1 \//.test(document.querySelector('.gal-pageinfo').textContent) && document.querySelectorAll('.gal-card').length === 30 && document.querySelector('[data-sort].on').dataset.sort === 'popular', null, { timeout: 15000 }); const s3 = await state(p); c.ok(s3.cur === '1' && s3.count === s1.count, '인기순 전환 시 1페이지·총 수 유지');
    await shot(p, 'pager_remote_m390'); c.ok(a.errs.length === 0, '페이지 오류 없음');
    console.log(c.fails ? '실패 ' + c.fails : '통과'); await b.close(); process.exit(c.fails ? 1 : 0);
  }
  for (const [w, h, label] of [[390, 844, 'm390'], [320, 640, 'm320'], [1280, 800, 'pc']].filter(v => !process.env.QA_ONLY || v[2] === process.env.QA_ONLY)) {
    const a = await L.open(b, { w, h, touch: w < 600 }), p = a.p;
    await p.goto(BASE + '?gallery=test'); await p.waitForTimeout(600); await p.evaluate(() => localStorage.removeItem('ccojik-gallery-cols'));
    await p.click('#btn-gallery'); await p.waitForSelector('.gallery:not(.hidden)'); await p.waitForTimeout(600);
    console.log('── ' + label);
    // 0개
    let s = await state(p); c.ok(s.count === '총 0개의 케이크' && s.pagerHidden, `0개: "${s.count}", 페이지 이동 숨김`);
    // 95개 → 4쪽(30·30·30·5)
    await seed(p, 95); s = await state(p);
    c.ok(s.count === '총 95개의 케이크', '총 수 표시: ' + s.count); c.ok(s.ids.length === 30, '한 페이지 30개'); c.ok(s.cols === '3' && s.rows === 10, `3열 10줄 (${s.rows})`);
    c.ok(s.labels.join(' ') === '〈 1 2 3 4 〉' && s.cur === '1' && s.info === '1 / 4 페이지', `페이지 막대 ${s.labels.join(' ')} · ${s.info}`); c.ok(s.prevDis && !s.nextDis, '첫 페이지: 이전 비활성/다음 활성');
    await p.click('.gal-cols [data-cols="5"]'); await p.waitForTimeout(300); const s5 = await state(p); c.ok(s5.rows === 6 && s5.ids.join() === s.ids.join() && s5.cur === '1', `5열 6줄·같은 작품 (${s5.rows}줄)`);
    c.ok(!s5.hscroll && s5.pagerInside, '가로 넘침 없음');
    await shot(p, `pager_${label}_p1_5`);
    // 모든 페이지를 순회: 새로 최신순
    const all = { new: [], popular: [] };
    for (const sort of ['new', 'popular']) {
      await p.click(`[data-sort="${sort}"]`); await p.waitForTimeout(400); let st = await state(p);
      c.ok(st.cur === '1', sort + ' 전환 시 1페이지');
      for (let k = 0; k < 4; k++) {
        st = await state(p); all[sort].push(...st.ids); c.ok(st.cur === String(k + 1) && st.info === `${k + 1} / 4 페이지`, `${sort} ${st.info}`); c.ok(st.count === '총 95개의 케이크', '총 수 유지');
        if (k === 3) { c.ok(st.ids.length === 5 && st.nextDis && !st.prevDis, '마지막 페이지: 5개·다음 비활성'); await shot(p, `pager_${label}_last`); } else await goNext(p);
      }
    }
    for (const sort of ['new', 'popular']) { const u = new Set(all[sort]); c.ok(all[sort].length === 95 && u.size === 95, `${sort}: 95개 중복·누락 없음 (${all[sort].length}/${u.size})`); }
    // 같은 순서로 정렬되어 있는지(동점 → id)
    const exp = await p.evaluate(async () => { const { galleryApi } = await import('/src/gallery/api.js'); const r = []; for (let pg = 0; pg < 4; pg++) r.push(...(await galleryApi.list('popular', pg)).items.map(v => v.id)); return r; });
    c.ok(exp.join() === all.popular.join(), '인기순 화면 순서 = 데이터 순서');
    // 열 전환 시 페이지 유지, 페이지 이동 시 스크롤 맨 위
    await p.click('[data-sort="new"]'); await p.waitForTimeout(300); await goNext(p); await goNext(p);
    const before = await state(p); await p.click('.gal-cols [data-cols="3"]'); await p.waitForTimeout(300); const after = await state(p);
    c.ok(after.cur === '3' && after.ids.join() === before.ids.join() && after.sort === 'new', '열 전환 후에도 3페이지·같은 작품');
    await p.evaluate(() => { const s = document.querySelector('.gal-scroll'); s.scrollTop = s.scrollHeight; }); await p.waitForTimeout(200);
    await p.click('.gal-pages .gal-pg:first-child'); await p.waitForTimeout(400); const prev = await state(p); c.ok(prev.cur === '2' && prev.scrollTop === 0, '이전 버튼: 2페이지, 맨 위로 스크롤');
    // 상세 갔다가 돌아오기
    await p.evaluate(() => { document.querySelector('.gal-scroll').scrollTop = 600; }); await p.waitForTimeout(200); const pre = await state(p);
    await p.evaluate(() => { const sr = document.querySelector('.gal-scroll').getBoundingClientRect(); [...document.querySelectorAll('.gal-card')].find(x => { const r = x.getBoundingClientRect(); return r.top > sr.top + 4 && r.top < sr.bottom - 40; }).querySelector('.gal-open').click(); }); await p.waitForTimeout(300); await p.click('#gal-back'); await p.waitForTimeout(300); const post = await state(p);
    c.ok(post.cur === pre.cur && post.sort === pre.sort && post.cols === pre.cols && Math.abs(post.scrollTop - pre.scrollTop) < 2 && post.ids.join() === pre.ids.join(), `상세에서 돌아오면 페이지·정렬·열·스크롤 유지 (${pre.scrollTop}→${post.scrollTop})`);
    // 좋아요
    await p.click('.gal-card .gal-tag .gal-like'); await p.waitForTimeout(400); c.ok((await p.evaluate(() => document.querySelector('.gal-card .gal-like').getAttribute('aria-pressed'))) === 'true', '좋아요 동작');
    // 1234개: 쉼표, 말줄임
    await seed(p, 1234); s = await state(p); c.ok(s.count === '총 1,234개의 케이크', '천 단위 쉼표: ' + s.count); c.ok(s.info === '1 / 42 페이지', s.info);
    c.ok(s.labels.join(' ') === '〈 1 2 3 4 5 … 42 〉', '말줄임: ' + s.labels.join(' '));
    await p.evaluate(() => [...document.querySelectorAll('.gal-pg')].find(x => x.textContent === '42').click()); await p.waitForTimeout(300);
    for (let k = 0; k < 21; k++) { await p.evaluate(() => document.querySelector('.gal-pg').click()); await p.waitForTimeout(120); }
    s = await state(p); c.ok(s.cur === '21' && s.labels.join(' ') === '〈 1 … 20 21 22 … 42 〉', '중간 페이지 말줄임: ' + s.labels.join(' ')); c.ok(!s.hscroll && s.pagerInside, '중간 페이지에서도 가로 넘침 없음');
    await shot(p, `pager_${label}_mid`);
    await p.evaluate(() => { const bs = [...document.querySelectorAll('.gal-pg')]; bs.find(x => x.textContent === '42').click(); }); await p.waitForTimeout(400); s = await state(p);
    c.ok(s.cur === '42' && s.labels.join(' ') === '〈 1 … 38 39 40 41 42 〉' && s.ids.length === 4 && s.nextDis, '끝 페이지: ' + s.labels.join(' ') + ' · ' + s.ids.length + '개');
    c.ok(!s.hscroll && s.pagerInside, '끝 페이지 가로 넘침 없음');
    c.ok(a.errs.length === 0, '페이지 오류 없음'); await p.context().close();
  }
  console.log(c.fails ? '실패 ' + c.fails : '통과'); await b.close(); process.exit(c.fails ? 1 : 0);
})();
