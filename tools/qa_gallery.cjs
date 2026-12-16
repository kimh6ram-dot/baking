// 결과 선택 → 전시하기 → 전시장(정렬·좋아요·상세). 주소에 ?gallery=test / ?gallery=fail (메모리 시험 모드)을 붙여 검사한다.
//   QA_URL=http://localhost:5300/ node tools/qa_gallery.cjs
const L = require('./qa_lib.cjs'); const c = L.makeChecker();
const BASE = process.env.QA_URL || 'http://localhost:5173/';
async function toResult(b, mode, size) {
  process.env.QA_URL = BASE;
  const a = await L.open(b, size), p = a.p;
  await p.goto(BASE + '?gallery=' + mode); await p.waitForTimeout(700); await p.click('#btn-start'); await p.waitForTimeout(900);
  await L.toDecorate(a, 'berry'); await p.waitForTimeout(500);
  await p.click('#btn-next'); await p.waitForSelector('#result:not(.hidden)', { timeout: 30000 }); await p.waitForTimeout(1500);
  return a;
}
const fate = p => p.evaluate(() => __game.state.dough.fate);
(async () => {
  const b = await L.launch();
  // 성공 흐름
  let a = await toResult(b, 'test'), p = a.p;
  const ui = await p.evaluate(() => ({ name: document.getElementById('res-name').value, ph: document.getElementById('res-name').placeholder, btns: [...document.querySelectorAll('#result button')].filter(e => e.offsetParent).map(e => e.textContent), h: [...document.querySelectorAll('#result .btn')].filter(e => e.offsetParent).map(e => Math.round(e.getBoundingClientRect().height)) }));
  c.ok(ui.name === '' && ui.ph === '케이크 이름을 지어주세요', '이름 칸은 비어 있고 안내 문구만');
  c.ok(['이미지 저장', '공유하기', '전시하기', '잘라서 먹기', '다시 만들기'].every(t => ui.btns.includes(t)) && new Set(ui.h).size === 1, `결과 버튼 ${ui.btns.join('/')} · 높이 ${ui.h.join(',')}`);
  await L.shot(p, 'gal_1_result');
  await p.click('#btn-exhibit'); const q = await p.evaluate(() => [document.getElementById('confirm-title').textContent, document.getElementById('confirm-text').textContent]);
  c.ok(q[0] === '케이크를 전시할까요?' && q[1] === '전시한 케이크는 잘라서 먹을 수 없어요.', '전시 확인창 문구'); await L.shot(p, 'gal_2_confirm');
  await p.click('#confirm-no'); c.ok((await fate(p)) === 'completed', '취소하면 상태 그대로');
  await p.click('#btn-eat'); const q2 = await p.evaluate(() => [document.getElementById('confirm-title').textContent, document.getElementById('confirm-text').textContent]);
  c.ok(q2[0] === '케이크를 잘라 먹을까요?' && q2[1] === '잘라 먹는 케이크는 전시할 수 없어요.', '먹기 확인창 문구'); await p.click('#confirm-no');
  // 연타: 확인 한 번 + 등록 중 추가 호출
  await p.click('#btn-exhibit'); await p.click('#confirm-yes'); await p.click('#angle-yes');
  await p.evaluate(() => { __game.exhibit(); __game.exhibit(); __game.askEat(); });
  c.ok(await p.evaluate(() => document.getElementById('confirm-modal').classList.contains('hidden') && document.getElementById('btn-eat').disabled), '등록 중에는 먹기·중복 전시 불가');
  await p.waitForFunction(() => __game.state.dough.fate === 'exhibited', null, { timeout: 60000 });
  await p.waitForTimeout(400); await L.shot(p, 'gal_3_done');
  const done = await p.evaluate(() => ({ msg: !document.getElementById('res-done').hidden, eat: !!document.getElementById('btn-eat').offsetParent, mine: !!document.getElementById('btn-mine').offsetParent, prev: getComputedStyle(document.getElementById('btn-prev')).visibility }));
  c.ok(done.msg && done.mine && !done.eat && done.prev === 'hidden', '성공 화면: 안내 + 보러 가기, 먹기·이전 버튼 없음 ' + JSON.stringify(done));
  await p.evaluate(() => __game.eat()); c.ok((await p.evaluate(() => __game.state.stageIndex)) === 7, '전시한 케이크는 함수를 불러도 먹을 수 없음');
  await p.click('#btn-mine'); await p.waitForSelector('.gal-detail:not(.hidden) .gal-photo', { timeout: 20000 }); await p.waitForTimeout(500); await L.shot(p, 'gal_4_detail');
  const det = await p.evaluate(() => ({ n: document.querySelectorAll('.gal-card').length, name: document.querySelector('.gal-box h3').textContent, w: document.querySelector('.gal-photo').naturalWidth, h: document.querySelector('.gal-photo').naturalHeight, mode: !!document.querySelector('.gal-mode') }));
  c.ok(det.n === 1 && det.name === '딸기 케이크' && det.w === 960 && det.h === 960 && det.mode, '카드 1개(중복 없음) · 기본 이름 · 960 정사각 · 시험 모드 표시 ' + JSON.stringify(det));
  const like = () => p.evaluate(() => document.querySelector('.gal-detail .gal-like').textContent);
  await p.click('.gal-detail .gal-like'); await p.waitForTimeout(500); c.ok((await like()) === '♥ 1', '좋아요 → ' + await like());
  await p.click('.gal-detail .gal-like'); await p.waitForTimeout(500); c.ok((await like()) === '♡ 0', '좋아요 취소 → ' + await like());
  await p.click('#gal-back'); await p.waitForTimeout(300);
  // 정렬: 시험 데이터 2개 추가 (이름에 HTML 이 들어가도 글자로만)
  await p.evaluate(async () => { const { galleryApi } = await import('/src/gallery/api.js'); const img = galleryApi.cakes[0].image;
    galleryApi.cakes.push({ id: 'old-popular', name: '<img src=x onerror=alert(1)>', flavor: 'choco', shape: 'star', image: img, likes: 5, createdAt: 1 }, { id: 'newest', name: '새 케이크', flavor: 'plain', shape: 'round', image: img, likes: 0, createdAt: Date.now() + 1000 }); });
  const order = () => p.evaluate(() => [...document.querySelectorAll('.gal-card')].map(e => e.dataset.id));
  await p.click('#gal-back'); await p.click('#result #btn-mine'); await p.waitForTimeout(900); await p.click('#gal-back'); await p.waitForTimeout(300);
  let o = await order(); c.ok(o[0] === 'newest' && o[2] === 'old-popular', '최신순 ' + o.map(v => v.slice(0, 6)));
  await p.click('[data-sort="popular"]'); await p.waitForTimeout(900); o = await order(); c.ok(o[0] === 'old-popular', '인기순 ' + o.map(v => v.slice(0, 6)));
  c.ok(await p.evaluate(() => document.querySelectorAll('.gal-name img, .gal-name *').length === 0), '이름의 HTML 은 글자로만 표시');
  await L.shot(p, 'gal_5_list');
  const cols = await p.evaluate(() => getComputedStyle(document.querySelector('.gal-grid')).gridTemplateColumns.split(' ').length); c.ok(cols === 3, `기본 ${cols}열`);
  await p.click('[data-cols="5"]'); await p.waitForTimeout(300); const five = await p.evaluate(() => getComputedStyle(document.querySelector('.gal-grid')).gridTemplateColumns.split(' ').length); c.ok(five === 5, `5칸 선택 ${five}열`); await L.shot(p, 'gal_5b_five');
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(600); const wide = await p.evaluate(() => getComputedStyle(document.querySelector('.gal-grid')).gridTemplateColumns.split(' ').length); c.ok(wide === 5, `PC 도 고른 ${wide}열`); await L.shot(p, 'gal_6_pc');
  await p.setViewportSize({ width: 390, height: 844 });
  await p.click('#gal-back'); await p.waitForTimeout(300); c.ok(await p.evaluate(() => document.getElementById('gallery').classList.contains('hidden')), '뒤로 → 결과 화면');
  await p.click('#btn-again'); await p.waitForTimeout(900); c.ok(await p.evaluate(() => !__game.state.dough.fate && !__game.state.dough.creationId), '다시 만들기: 새 케이크');
  await p.click('#btn-gallery'); await p.waitForTimeout(900); c.ok((await order()).length === 3, '메인 화면에서도 전시장을 볼 수 있음'); await L.shot(p, 'gal_7_from_main');
  c.ok(!a.errs.length, '페이지 오류 없음 ' + a.errs.join('|')); await p.context().close();
  // 실패 흐름
  a = await toResult(b, 'fail'); p = a.p;
  await p.fill('#res-name', '실패 케이크'); await p.click('#btn-exhibit'); await p.click('#confirm-yes'); await p.click('#angle-yes');
  await p.waitForFunction(() => !document.getElementById('res-error').hidden, null, { timeout: 60000 });
  const f = await p.evaluate(() => ({ fate: __game.state.dough.fate, err: document.getElementById('res-error').textContent, btn: document.getElementById('btn-exhibit').textContent, done: document.getElementById('res-done').hidden, eat: !document.getElementById('btn-eat').disabled }));
  c.ok(f.fate === 'completed' && f.done && f.btn === '다시 전시하기' && f.eat && f.err, '실패: 성공 안내 없이 오류+재시도, 먹기 가능 ' + JSON.stringify(f)); await L.shot(p, 'gal_8_fail');
  c.ok(!a.errs.length, '페이지 오류 없음'); await b.close(); console.log('fails', c.fails); process.exit(c.fails ? 1 : 0);
})();
