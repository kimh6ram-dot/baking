'use strict';
// 굽기 완료 알림 검수: 3D 영역 정중앙·스타일·1회·사라짐·조작 방해 없음. 모바일 세로 + PC 가로.  node tools/qa_bakepop.cjs
const { launch, open, shot, makeChecker } = require('./qa_lib.cjs');
const K = makeChecker(), ok = K.ok;
(async () => {
  const b = await launch();
  for (const [w, h, name] of [[390, 844, 'mobile'], [1280, 720, 'pc']]) {
    console.log('=== ' + name + ' ' + w + 'x' + h + ' ===');
    const a = await open(b, { w, h }), p = a.p;
    await p.evaluate(() => __game.stage.debugFill(__game.ctx, 'plain')); await p.waitForTimeout(600);
    await p.evaluate(() => { const d = __game.state.dough; d.mix = 1; d.mixed = true; }); await p.click('#btn-next'); await p.waitForTimeout(1000);
    await p.evaluate(() => { __game.state.dough.knead = 1; }); await p.click('#btn-next'); await p.waitForTimeout(900); await p.click('[data-shape="round"]'); await p.waitForTimeout(1000);
    const cv = await (await p.$('#gl')).boundingBox(); await p.mouse.click(cv.x + cv.width / 2, cv.y + cv.height / 2); await p.waitForTimeout(2800);
    await p.evaluate(() => { window.__pops = 0; new MutationObserver(ms => { for (const m of ms) if (m.target.classList.contains('show') && !(m.oldValue || '').includes('show')) window.__pops++; }).observe(document.getElementById('bake-pop'), { attributes: true, attributeFilter: ['class'], attributeOldValue: true }); });
    await p.click('#btn-next'); await p.waitForTimeout(500);
    const none = await p.evaluate(() => getComputedStyle(document.getElementById('bake-pop')).opacity); ok(+none === 0, '굽기 시작 전에는 알림 없음');
    await p.waitForFunction(() => __game.state.dough.bake >= 0.5, null, { timeout: 60000 }); await p.waitForTimeout(450);
    const m = await p.evaluate(() => { const el = document.getElementById('bake-pop'), v = document.getElementById('view').getBoundingClientRect(), r = el.getBoundingClientRect(), cs = getComputedStyle(el); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, vx: v.left + v.width / 2, vy: v.top + v.height / 2, bg: cs.backgroundColor, color: cs.color, fw: cs.fontWeight, fs: parseFloat(cs.fontSize), pad: cs.padding, pe: cs.pointerEvents, op: +cs.opacity, text: el.textContent, w: r.width, vw: v.width }; });
    console.log('  ', JSON.stringify(m)); await shot(p, 'bakepop_' + name);
    ok(Math.abs(m.cx - m.vx) < 3 && Math.abs(m.cy - m.vy) < 3, '3D 플레이 영역 정중앙에 표시 (오차 ' + Math.abs(m.cx - m.vx).toFixed(1) + ', ' + Math.abs(m.cy - m.vy).toFixed(1) + 'px)');
    ok(m.bg === 'rgb(0, 0, 0)' && m.color === 'rgb(255, 255, 255)' && +m.fw >= 800 && m.fs >= 22, '검정 배경·굵은 흰 글씨·큰 글자 (' + m.fs + 'px)'); ok(m.pe === 'none', 'pointer-events: none'); ok(m.op > 0.5 && m.w < m.vw, '보이고, 영역 안에 들어옴'); ok(m.text === '노릇하게 구워졌어요!', '문구');
    const nextOK = await p.evaluate(() => !document.getElementById('btn-next').disabled); ok(nextOK, '알림 표시 중에도 꺼내기 버튼 활성');
    await p.waitForTimeout(2300); const gone = await p.evaluate(() => +getComputedStyle(document.getElementById('bake-pop')).opacity); ok(gone === 0, '약 2초 뒤 사라짐');
    await p.waitForFunction(() => __game.state.dough.bake >= 0.8, null, { timeout: 60000 }).catch(() => {}); const pops = await p.evaluate(() => window.__pops); ok(pops === 1, '한 번만 표시 (' + pops + '회)');
    // 알림 중 터치/클릭 방해 없음: 알림이 보이는 순간의 중앙을 elementFromPoint 로 확인
    await p.evaluate(() => { document.getElementById('bake-pop').classList.add('show'); }); const hit = await p.evaluate(() => { const v = document.getElementById('view').getBoundingClientRect(); return document.elementFromPoint(v.left + v.width / 2, v.top + v.height / 2).id; }); ok(hit === 'gl', '알림 위 클릭이 3D 캔버스로 전달됨 (' + hit + ')');
    await p.evaluate(() => document.getElementById('bake-pop').classList.remove('show')); await p.click('#btn-next'); await p.waitForTimeout(1200); ok(await p.evaluate(() => __game.state.stageIndex === 5), '꺼내기 → 꾸미기 진행'); ok(a.errs.length === 0, '페이지 오류 없음'); await p.close();
  }
  console.log(K.fails ? '실패 ' + K.fails : '통과'); await b.close(); process.exit(K.fails ? 1 : 0);
})();
