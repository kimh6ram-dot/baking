'use strict';
// 배경음악 QA: 시작 버튼 재생·단계 이동 유지·음소거 저장·백그라운드 정지/복귀·버튼 배치.  QA_URL=... node tools/qa_bgm.cjs
// assets/bgm_cooking.mp3 가 없으면 3초 테스트음을 잠시 만들어 검사하고 끝나면 지운다(있는 파일은 건드리지 않는다)
const fs = require('fs'), path = require('path'); const L = require('./qa_lib.cjs'); const c = L.makeChecker();
const FILE = path.join(L.ROOT, 'assets', 'bgm_cooking.mp3'); const temp = !fs.existsSync(FILE);
const wav = () => { const sr = 22050, n = sr * 3, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 2000; i < n - 2000; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * 2 * Math.PI * 330) * 8000), 44 + i * 2); return b; };
(async () => {
  if (temp) { fs.writeFileSync(FILE, wav()); await new Promise(r => setTimeout(r, 2500)); }
  const b = await L.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }), p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    const url = process.env.QA_URL || 'http://localhost:5173/';
    const st = () => p.evaluate(() => { const m = __game.bgm; return { ac: m.ac && m.ac.state, gain: m.gain ? +m.gain.gain.value.toFixed(2) : null, src: !!m.source, loop: m.source && m.source.loop, a: m.source && +m.source.loopStart.toFixed(3), z: m.source && +m.source.loopEnd.toFixed(3), muted: m.muted, saved: localStorage.getItem('ccojik-cake-muted'), icon: document.getElementById('btn-sound').dataset.on }; });
    const wait = ms => p.waitForTimeout(ms);
    await p.goto(url); await wait(1000);
    let s = await st(); c.ok(s.src && !s.muted, `메인 화면에서 음원 준비 (자동 재생 상태: ${s.ac})`);
    await p.mouse.click(195, 600); await wait(900); s = await st(); c.ok(s.ac === 'running' && s.gain === 0.3 && await p.evaluate(() => __game.state.stageIndex === 0), `시작 전 메인 화면에서 아무 곳이나 누르면 재생 (${s.ac})`);
    await p.click('#btn-start'); await wait(1200); s = await st();
    c.ok(s.ac === 'running' && s.src && s.loop && s.gain === 0.3, `시작 버튼 → 반복 재생, 음량 30% (${JSON.stringify(s)})`);
    if (temp) c.ok(s.a > 0.05 && s.z < 2.95, `앞뒤 무음 건너뛰고 반복 (${s.a}~${s.z}초)`);
    else {                                                                      // 실제 음원: 이음새 앞뒤에 빈 구간·튐이 없는지
      const q = await p.evaluate(() => { const src = __game.bgm.source, d = src.buffer.getChannelData(0), sr = src.buffer.sampleRate, i0 = Math.round(src.loopStart * sr), i1 = Math.round(src.loopEnd * sr);
        const win = []; for (let i = i1 - 4 * sr; i < i1; i += sr / 4) win.push(d.slice(i, i + sr / 4)); for (let i = i0; i < i0 + sr; i += sr / 4) win.push(d.slice(i, i + sr / 4));
        const db = win.map(w => Math.round(10 * Math.log10(w.reduce((s, v) => s + v * v, 0) / w.length + 1e-12))); return { start: src.loopStart, end: src.loopEnd, quietest: Math.min(...db), jump: Math.abs(d[i1 - 1] - d[i0]), db: db.join(' ') }; });
      c.ok(q.quietest > -35 && q.jump < 0.12, `반복 이음새에 빈 구간·튐 없음 (${JSON.stringify(q)})`);
    }
    await p.evaluate(() => { window.__src = __game.bgm.source; });
    for (let i = 2; i <= 7; i++) { await p.evaluate(i => { if (i === 6) __showcase.buildShowcaseBody(__game.ctx, { flavor: 'plain', height: 0.3, radius: 0.95, shape: 'round', outline: null }); __game.goTo(Math.min(i, __game.state.stageIndex + 9), true); }, i); await wait(350); }
    await p.evaluate(() => __game.goTo(0)); await wait(300); await p.click('#btn-start'); await wait(600);
    c.ok(await p.evaluate(() => __game.bgm.source === window.__src && __game.bgm.ac.state === 'running'), '단계 이동·다시 만들기·재시작에도 같은 재생 하나 유지');
    const box = await p.evaluate(() => [document.getElementById('btn-prev'), document.getElementById('btn-sound')].map(e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { w: r.width, h: r.height, t: r.top, l: r.left, r: innerWidth - r.right, bg: cs.backgroundColor, bd: cs.borderTopColor }; }));
    c.ok(box[0].w === box[1].w && box[0].h === box[1].h && box[0].t === box[1].t && box[0].l === box[1].r && box[1].bg === 'rgb(255, 255, 255)' && box[1].bd === 'rgb(0, 0, 0)', `이전 버튼과 같은 크기·높이·바깥 여백 (${box[1].w}px, ${box[1].r}px)`);
    await L.shot(p, 'bgm_on');
    await p.tap('#btn-sound'); await wait(900); s = await st(); c.ok(s.muted && s.saved === '1' && s.ac === 'suspended' && s.icon === '0', `음소거 → 정지·저장 (${JSON.stringify(s)})`); await L.shot(p, 'bgm_off');
    await p.reload(); await wait(1000); await p.click('#btn-start'); await wait(900); s = await st(); c.ok(s.muted && s.icon === '0' && s.ac !== 'running', `재접속: 음소거 유지 (${s.ac})`);
    await p.tap('#btn-sound'); await wait(900); s = await st(); c.ok(!s.muted && s.saved === '0' && s.ac === 'running' && s.gain === 0.3, '다시 켜면 재생');
    const hide = v => p.evaluate(v => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, v);
    await hide(true); await wait(500); c.ok((await st()).ac === 'suspended', '백그라운드 → 일시 정지');
    await hide(false); await wait(900); s = await st(); c.ok(s.ac === 'running' && s.gain === 0.3, '복귀 → 재개');
    await p.tap('#btn-sound'); await wait(800); await hide(true); await wait(300); await hide(false); await wait(600); c.ok((await st()).ac === 'suspended', '음소거 상태로 복귀하면 계속 정지');
    for (const [w, h] of [[320, 640], [360, 740], [1366, 768]]) { await p.setViewportSize({ width: w, height: h }); await p.evaluate(() => { __showcase.buildShowcaseBody(__game.ctx, { flavor: 'plain', height: 0.3, radius: 0.95, shape: 'round', outline: null }); __game.goTo(6, true); }); await wait(900);
      const o = await p.evaluate(() => { const r = id => document.getElementById(id).getBoundingClientRect(); return { gapL: r('hud-center').left - r('btn-prev').right, gapR: r('btn-sound').left - r('hud-center').right, mid: Math.abs((r('hud-center').left + r('hud-center').right) / 2 - innerWidth / 2) }; });
      c.ok(o.gapL >= 0 && o.gapR >= 0 && o.mid < 1.5, `${w}×${h}: 안내 박스와 겹치지 않고 중앙 (${JSON.stringify(o)})`); await L.shot(p, `bgm_${w}`); }
    c.ok(errs.length === 0, '페이지 오류 없음 ' + errs.join('|'));
  } finally { await b.close(); if (temp) fs.unlinkSync(FILE); }
  console.log('fails', c.fails); process.exit(c.fails ? 1 : 0);
})();
