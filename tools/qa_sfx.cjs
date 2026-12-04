'use strict';
// 효과음 · 단계 완료 알림 · 첫 조작 안내 · 음소거.  QA_URL=... node tools/qa_sfx.cjs  (개발 서버 필요: 소스 모듈을 불러 음량을 잰다)
const L = require('./qa_lib.cjs'); const c = L.makeChecker();
(async () => {
  const b = await L.launch(); const a = await L.open(b, { w: 390, h: 844 }); const p = a.p;
  const log = () => p.evaluate(() => ({ ...__game.sfx.log }));
  const reset = () => p.evaluate(() => { __game.sfx.log = {}; });
  const guide = () => p.evaluate(() => ({ on: document.getElementById('guide').classList.contains('show'), key: __game.guide.key }));
  const pop = () => p.evaluate(() => { const e = document.getElementById('bake-pop'); return e.classList.contains('show') ? e.textContent : ''; });
  const waitPop = text => p.waitForFunction(t => { const e = document.getElementById('bake-pop'); return e.classList.contains('show') && e.textContent === t; }, text, { timeout: 15000 }).then(() => true, () => false);
  const y = () => p.evaluate(() => __game.world.fx.planeY);
  // 느린 헤드리스에서는 게임 시간이 벽시계보다 느리므로, 고정 시간 대신 완료 상태를 기다린다
  const done = k => p.waitForSelector(`[data-step="${k}"].done`, { timeout: 40000 });

  // 음량 크기 검사는 tools/qa_sfx_levels.cjs. 여기서는 순서만: 완료음 > 재료 > 손질 > 크림, 펜은 무음
  const lv = await p.evaluate(async () => (await import('/src/audio/sfx.js')).LEVEL);
  c.ok(lv.step > lv.crack && lv.crack > lv.plop && lv.plop > lv.click && lv.click > lv.squish && lv.squish > lv.cream && lv.step < 30 && lv.pen === 0, '배경음악(30)보다 낮게, 완료음만 살짝 강조, 펜 무음');
  c.ok(await p.evaluate(() => document.getElementById('btn-sound').getAttribute('aria-label') === '소리 끄기'), '음소거 버튼 이름 = 소리 끄기');

  // 1단계: 재료 투입 소리 + 놓을 자리 안내
  await p.click('[data-step="flour"]'); await p.waitForSelector('#guide.show', { timeout: 15000 }).catch(() => {});
  let g = await guide(); c.ok(g.on && g.key === 'ing:drop', `재료를 들면 안내 표시 (${g.key})`); await L.shot(p, 'sfx_guide_drop');
  let q = await a.scr(-0.3, 0, await y()); await a.hover(q); await p.waitForTimeout(200); await a.down(q); await p.waitForTimeout(150);
  g = await guide(); c.ok(!g.on, '누르면 안내가 사라짐'); await done('flour'); await a.up();
  const tap = async (kind, x, z) => { await p.click(`[data-step="${kind}"]`); await p.waitForTimeout(250); const q = await a.scr(x, z, await y()); await a.hover(q); await p.waitForTimeout(250); await a.down(q); await a.up(); };
  await tap('egg', 0.2, 0.2); await p.waitForSelector('[data-step="milk"]:not([disabled])', { timeout: 40000 });
  await p.click('[data-step="milk"]'); await p.waitForTimeout(250); q = await a.scr(0.4, 0, await y()); await a.hover(q); await p.waitForTimeout(250); await a.down(q); await done('milk'); await a.up();
  await tap('butter', 0.3, -0.3);
  c.ok(await waitPop('재료 준비 완료!'), '알림: 재료 준비 완료!');
  let n = await log(); c.ok(n.flour >= 1 && n.milk >= 1 && n.crack >= 1 && n.plop >= 1 && n.drop >= 1 && n.step >= 1, '투입 효과음: ' + JSON.stringify(n));
  c.ok(await p.evaluate(() => Object.keys(__game.sfx.voices).length === 0), '손을 떼면 이어지는 소리 종료');

  // 2단계: 섞기
  await p.click('#btn-next'); await p.waitForTimeout(600); await p.click('[data-flavor="plain"]'); await p.waitForTimeout(1500);
  await p.waitForSelector('#guide.show', { timeout: 40000 }).catch(() => {}); g = await guide(); c.ok(g.on && g.key === 'mix:circle', `섞기 원 안내 (${g.key})`); await L.shot(p, 'sfx_guide_circle');
  await reset();
  q = await a.scr(0.8, 0, 0.5); await a.down(q);
  for (let k = 1; k <= 60; k++) { const t = k * 0.3; await a.move(await a.scr(Math.cos(t) * 0.8, Math.sin(t) * 0.8, 0.5)); }
  await a.up(); n = await log(); c.ok(n.stir >= 3, `섞는 소리 ${n.stir}회`);
  c.ok(n.stir <= 60, '드래그 반복에도 겹치지 않게 제한'); g = await guide(); c.ok(!g.on, '한 번 해본 뒤에는 바로 다시 뜨지 않음');
  await p.evaluate(() => { const f = __game.world.mixVisual.field; f.stirred = true; __game.state.dough.mix = 1; }); c.ok(await waitPop('잘 섞었어요!'), '알림: 잘 섞었어요!');

  // 3단계: 반죽
  await p.click('#btn-next'); await p.waitForTimeout(2800);
  await p.waitForSelector('#guide.show', { timeout: 40000 }).catch(() => {}); g = await guide(); c.ok(g.on && g.key === 'dough:pressdrag', `손 반죽 안내 (${g.key})`); await L.shot(p, 'sfx_guide_knead');
  await reset(); await a.down(await a.scr(0, 0, 0.4)); for (let k = 1; k <= 20; k++) await a.move(await a.scr(Math.sin(k * 0.5) * 0.5, 0.1, 0.4)); await a.up();
  n = await log(); c.ok(n.squish >= 1, `손 반죽 소리 ${n.squish}회`);
  await p.click('[data-tool="roll"]'); await p.waitForTimeout(1300); await p.waitForSelector('#guide.show', { timeout: 40000 }).catch(() => {}); g = await guide(); c.ok(g.on && g.key === 'dough:updown', `밀대 안내 (${g.key})`); await L.shot(p, 'sfx_guide_roll');
  await reset(); await a.down(await a.scr(0, 0.9, 0.12)); for (let k = 1; k <= 24; k++) await a.move(await a.scr(0, 0.9 * Math.cos(k * 0.4), 0.12)); await a.up();
  n = await log(); c.ok(n.roll >= 1, '밀대 소리');
  const had = await pop(); await p.click('#btn-next'); c.ok(had === '반죽 완성!' || await waitPop('반죽 완성!'), '알림: 반죽 완성!');

  // 4단계: 모양
  await p.waitForTimeout(900); await p.click('[data-shape="round"]'); await p.waitForTimeout(1500);
  g = await guide(); c.ok(g.on && g.key === 'shape:place', `틀 안내 (${g.key})`); await reset();
  const cv = await (await p.$('#gl')).boundingBox(); await p.mouse.click(cv.x + cv.width / 2, cv.y + cv.height / 2);
  c.ok(await waitPop('모양 완성!'), '알림: 모양 완성!'); n = await log(); c.ok(n.stamp >= 1, '틀 찍는 소리');

  // 5단계: 굽기
  await p.waitForTimeout(1500); await reset(); await p.click('#btn-next'); await p.waitForFunction(() => __game.sfx.log.door, null, { timeout: 40000 }).catch(() => {});
  n = await log(); c.ok(n.door >= 1, '오븐 문 소리');
  await p.waitForFunction(() => __game.state.dough.bake >= 0.55, null, { timeout: 90000 });
  n = await log(); c.ok(n.ding >= 1 && (await pop()) === '노릇하게 구워졌어요!', '알맞게 구워지면 알림음 + 알림');
  await p.click('#btn-next'); await p.waitForTimeout(1800);

  // 6단계: 꾸미기
  const at = async (x, z) => L.surfScr(p, x, z);
  const drag = async (x0, x1, z) => { await a.down(await at(x0, z)); for (let k = 1; k <= 12; k++) await a.move(await at(x0 + (x1 - x0) * k / 12, z)); await a.up(); };
  await reset(); await drag(-0.4, 0.4, -0.2);
  await p.click('[data-tool="cream"]'); await drag(-0.4, 0.4, 0.1);
  await p.click('[data-tool="spatula"]'); await drag(-0.5, 0.5, 0.1);
  await p.click('[data-tool="strawberry"]'); await a.down(await at(0, 0.4)); await a.up();
  await p.click('[data-tool="sprinkle"]'); await drag(-0.3, 0.3, -0.4);
  n = await log(); c.ok(!n.pen && n.click && n.cream && n.spread && n.pop && n.sprinkle, '꾸미기 소리(펜 무음): ' + JSON.stringify(n));
  await p.click('#btn-next'); c.ok(await waitPop('케이크 완성!'), '알림: 케이크 완성!'); await L.shot(p, 'sfx_result_pop');
  n = await log(); c.ok(n.finish >= 1, '완성 효과음');

  // 음소거: 저장되고 효과음도 멈춘다
  await p.click('#btn-again'); await p.waitForTimeout(800); await p.click('#btn-start'); await p.waitForTimeout(600);
  await p.click('#btn-sound'); await reset();
  await tap('egg', 0.2, 0.2); await p.waitForTimeout(2500); n = await log();
  c.ok(Object.keys(n).length === 0 && await p.evaluate(() => localStorage.getItem('ccojik-cake-muted') === '1'), '음소거하면 효과음 없음 + 설정 저장 ' + JSON.stringify(n));

  c.ok(a.errs.length === 0, '페이지 오류 없음 ' + a.errs.join('|'));
  await b.close(); process.exit(c.fails ? 1 : 0);
})();
