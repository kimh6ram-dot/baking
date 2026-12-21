'use strict';
// 전시장 이름표 QA: 긴/짧은/영어/이모지 이름을 섞어 3열·5열·여러 폭에서 이름표 구조·정렬·누락·가로 넘침을 측정하고 캡처한다.
//   node tools/qa_tags.cjs [before|after]     (캡처 파일명 접두어. ?gallery=test 메모리 모드)
const L = require('./qa_lib.cjs'); const c = L.makeChecker();
const LABEL = process.argv[2] || 'after', BASE = process.env.QA_URL || 'http://localhost:5173/';
const NAMES = ['딸기 케이크', '초코', '말차 생크림 가득 올린 커다란 케이크', 'Strawberry Shortcake Deluxe', '🍰🍓🎂', 'A', '한글English섞인 아주 긴 이름입니다', '🎂 생일 케이크', '플레인', '케이크케이크케이크케이크케이크', '오늘의 케이크!', '민트초코 최고'];
const measure = () => document.fonts.ready.then(() => {
  const root = document.querySelector('.gal-scroll'), cards = [...document.querySelectorAll('.gal-card')], out = { n: cards.length, tagW: new Set(), tagH: new Set(), issues: [] };
  for (const cd of cards) {
    const r = cd.getBoundingClientRect(), tag = cd.querySelector('.gal-tag'), nm = cd.querySelector('.gal-name'), lk = cd.querySelector('.gal-like'), id = cd.dataset.id;
    if (!tag || !nm || !lk) { out.issues.push(id + ': 구조 없음'); continue; }
    const t = tag.getBoundingClientRect(), a = nm.getBoundingClientRect(), b = lk.getBoundingClientRect();
    out.tagW.add(Math.round(t.width * 2) / 2); out.tagH.add(Math.round(t.height * 2) / 2);
    if (!nm.textContent.trim() || a.width < 4 || a.height < 4) out.issues.push(id + ': 제목 없음/0크기');
    if (Math.abs(a.width - b.width) > 0.6 || Math.abs(a.left - b.left) > 0.6) out.issues.push(id + `: 제목·좋아요 폭 불일치 ${a.width.toFixed(1)}/${b.width.toFixed(1)}`);
    if (t.left < r.left - 0.5 || t.right > r.right + 0.5) out.issues.push(id + ': 이름표가 칸을 벗어남');
    if (a.left < t.left - 0.5 || a.right > t.right + 0.5) out.issues.push(id + ': 제목이 이름표를 벗어남');
    const img = cd.querySelector('.gal-niche').getBoundingClientRect(); if (Math.abs((img.left + img.right) / 2 - (t.left + t.right) / 2) > 1) out.issues.push(id + `: 이미지·이름표 중심 어긋남 ${(((img.left + img.right) - (t.left + t.right)) / 2).toFixed(1)}`);
    const pl = cd.querySelector('.gal-plank').getBoundingClientRect(); if (t.top < pl.bottom - 1) out.issues.push(id + `: 이름표가 선반과 겹침 ${(pl.bottom - t.top).toFixed(1)}`);
    // 제목 위에 다른 요소가 올라와 있는지
    const mid = { x: (a.left + a.right) / 2, y: (a.top + a.bottom) / 2 }, top = document.elementFromPoint(mid.x, mid.y); if (top && !nm.contains(top) && !tag.contains(top)) out.issues.push(id + ': 제목 위를 다른 요소가 덮음 ' + top.className);
    const cs = getComputedStyle(nm); if (nm.scrollWidth > nm.clientWidth + 1 && cs.textOverflow !== 'ellipsis') out.issues.push(id + ': 말줄임 아님');
  }
  out.tagW = [...out.tagW]; out.tagH = [...out.tagH]; out.hscroll = root.scrollWidth > root.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1;
  const f = cards[0] && getComputedStyle(cards[0].querySelector('.gal-name')); out.font = f && f.fontSize; const lf = cards[0] && getComputedStyle(cards[0].querySelector('.gal-like')); out.likeFont = lf && lf.fontSize; out.tagH0 = cards[0] && cards[0].querySelector('.gal-tag') && cards[0].querySelector('.gal-tag').getBoundingClientRect().height;
  return out;
});
(async () => {
  const b = await L.launch(); process.env.QA_URL = BASE;
  for (const [w, h, label] of [[390, 844, 'm390'], [320, 640, 'm320'], [375, 812, 'm375'], [430, 932, 'm430'], [1280, 800, 'pc']]) {
    const a = await L.open(b, { w, h, touch: w < 600 }), p = a.p;
    await p.goto(BASE + '?gallery=test'); await p.waitForTimeout(600);
    await p.evaluate(() => localStorage.removeItem('ccojik-gallery-cols'));
    await p.click('#btn-gallery'); await p.waitForSelector('.gallery:not(.hidden)'); await p.waitForTimeout(800);
    await p.evaluate(async names => {
      const { galleryApi } = await import('/src/gallery/api.js'), cv = document.createElement('canvas'); cv.width = cv.height = 240; const g = cv.getContext('2d'); g.fillStyle = '#FDFCF9'; g.fillRect(0, 0, 240, 240); g.fillStyle = '#E9A25A'; g.beginPath(); g.arc(120, 130, 80, 0, 7); g.fill();
      names.forEach((n, i) => galleryApi.cakes.push({ id: 'q' + i, name: n, flavor: 'plain', shape: 'round', image: cv.toDataURL(), likes: i * 37 % 1000, createdAt: 1000 + i }));
    }, NAMES);
    await p.click('#gal-back'); await p.waitForTimeout(300); await p.click('#btn-gallery'); await p.waitForSelector('.gal-card'); await p.waitForTimeout(900);
    for (const cols of [3, 5]) {
      await p.click(`.gal-cols [data-cols="${cols}"]`); await p.waitForTimeout(500);
      const m = await p.evaluate(measure);
      console.log(`── ${label} ${cols}열 · 카드 ${m.n} · 이름표 폭 ${JSON.stringify(m.tagW)} 높이 ${JSON.stringify(m.tagH)} · 제목 ${m.font} 좋아요 ${m.likeFont} · 가로스크롤 ${m.hscroll}`);
      c.ok(m.n === NAMES.length, '카드 수 ' + m.n); c.ok(m.tagW.length === 1 && m.tagH.length === 1, '모든 이름표 너비·높이 동일'); c.ok(!m.hscroll, '가로 스크롤 없음');
      c.ok(m.issues.length === 0, '이름표 이상 없음 ' + (m.issues.length ? '\n     ' + m.issues.slice(0, 8).join('\n     ') : ''));
      await L.shot(p, `tags_${LABEL}_${label}_${cols}`);
    }
    if (label === 'm390') {      // 반복 전환·정렬·빠른 스크롤·좋아요 뒤에도 유지
      for (let i = 0; i < 6; i++) { await p.click(`.gal-cols [data-cols="${i % 2 ? 3 : 5}"]`); await p.click(`[data-sort="${i % 2 ? 'new' : 'popular'}"]`); await p.waitForTimeout(150); }
      await p.waitForTimeout(500); await p.evaluate(() => { const s = document.querySelector('.gal-scroll'); for (let k = 0; k < 8; k++) s.scrollTop = (k % 2) * 900; });
      await p.click('.gal-card .gal-like'); await p.waitForTimeout(400);
      const m = await p.evaluate(measure); c.ok(m.issues.length === 0 && m.n === NAMES.length, '반복 전환/정렬/스크롤/좋아요 후에도 정상 ' + (m.issues[0] || ''));
      // 열 전환 시 스크롤 기준 작품 유지
      await p.click('.gal-cols [data-cols="3"]'); await p.waitForTimeout(300); await p.evaluate(() => { document.querySelector('.gal-scroll').scrollTop = 420; }); await p.waitForTimeout(200);
      const anchor = await p.evaluate(() => { const s = document.querySelector('.gal-scroll'), sr = s.getBoundingClientRect(); const cd = [...document.querySelectorAll('.gal-card')].find(x => x.getBoundingClientRect().bottom > sr.top + 4); return { id: cd.dataset.id, top: cd.getBoundingClientRect().top - sr.top }; });
      await p.click('.gal-cols [data-cols="5"]'); await p.waitForTimeout(500);
      const after = await p.evaluate(id => { const s = document.querySelector('.gal-scroll'), sr = s.getBoundingClientRect(), cd = document.querySelector(`.gal-card[data-id="${id}"]`).getBoundingClientRect(); return { top: cd.top - sr.top, h: sr.height }; }, anchor.id);
      c.ok(after.top > -40 && after.top < after.h * 0.6, `열 전환 후에도 보던 작품(${anchor.id}) 근처 유지 (전 ${anchor.top.toFixed(0)} → 후 ${after.top.toFixed(0)})`);
      // 새로고침 후
      await p.reload(); await p.waitForTimeout(900); await p.click('#btn-gallery'); await p.waitForTimeout(800);
      c.ok((await p.evaluate(() => document.querySelector('.gal-stall').dataset.cols)) === '5', '새로고침 후에도 사용자가 고른 보기 유지');
    }
    c.ok(a.errs.length === 0, '페이지 오류 없음'); await p.context().close();
  }
  console.log(c.fails ? '실패 ' + c.fails : '통과'); await b.close(); process.exit(c.fails ? 1 : 0);
})();
