// 효과음 음량 실측: 합성 파형의 가장 큰 50ms 구간 RMS 를 재서, "배경음악 30" 대비 목표(LEVEL)에 맞는 보정 게인(CAL)을 구한다.
//   QA_URL=... node tools/qa_sfx_levels.cjs          현재 CAL 이 목표에 맞는지 검사
//   QA_URL=... node tools/qa_sfx_levels.cjs print    CAL 값을 새로 계산해 출력 (src/audio/sfx.js 에 붙여 넣는다)
const L = require('./qa_lib.cjs'); const c = L.makeChecker();
(async () => {
  const b = await L.launch(); const a = await L.open(b);
  const r = await a.p.evaluate(async () => {
    const S = await import('/src/audio/sfx.js');
    const windowRms = d => { const W = 2205; let best = 0; for (let i = 0; i + W < d.length; i += 441) { let s = 0; for (let k = i; k < i + W; k++) s += d[k] * d[k]; best = Math.max(best, Math.sqrt(s / W)); } return best; };
    const render = async fn => { const ac = new OfflineAudioContext(1, 44100 * 2, 44100); fn(ac, ac.destination); const d = (await ac.startRendering()).getChannelData(0); let pk = 0; for (const v of d) pk = Math.max(pk, Math.abs(v)); return { rms: windowRms(d), pk }; };
    const url = (await import('/assets/bgm_cooking.mp3?url')).default, ac = new OfflineAudioContext(1, 44100, 44100), buf = await ac.decodeAudioData(await (await fetch(url)).arrayBuffer()), d = buf.getChannelData(0);
    let s = 0; for (const v of d) s += v * v; const bgm = Math.sqrt(s / d.length) * 0.3;
    const out = {};
    const list = [...Object.keys(S.ONE_SHOTS).map(n => [n, (x, o) => S.ONE_SHOTS[n](x, o, 0.01)]), ...Object.keys(S.HOLDS).map(n => [n, (x, o) => { const v = S.makeHold(x, o, n); v.gain.value = v.vol; }])];
    for (const [n, fn] of list) { let rms = 0, pk = 0; for (let i = 0; i < 8; i++) { const v = await render(fn); rms += v.rms / 8; pk = Math.max(pk, v.pk); } out[n] = { rms, pk, level: S.LEVEL[n], cal: S.CAL[n] ?? 0 }; }
    return { bgm, bus: S.SFX_BUS, out };
  });
  const cal = {}; let worst = 0, peak = 0;
  console.log(`  배경음악 평균 RMS(음량 0.3) ${r.bgm.toFixed(4)} = 기준 30`);
  for (const [n, v] of Object.entries(r.out)) {
    cal[n] = +(v.level / 30 * r.bgm / v.rms / r.bus).toFixed(3);
    const level = v.rms * v.cal * r.bus / r.bgm * 30; peak = Math.max(peak, v.pk * v.cal * r.bus);
    worst = Math.max(worst, Math.abs(level - v.level) / v.level);
    console.log(`  ${n.padEnd(9)} 목표 ${String(v.level).padStart(2)} · 실측 ${level.toFixed(1).padStart(5)} · 최대 진폭 ${(v.pk * v.cal * r.bus).toFixed(3)}`);
  }
  if (process.argv[2] === 'print') console.log('export const CAL = ' + JSON.stringify(cal).replace(/"/g, '').replace(/([:,])/g, '$1 ') + ';');
  else { c.ok(worst < 0.15, `모든 효과음이 목표 크기의 ±15% 안 (최대 오차 ${(worst * 100).toFixed(0)}%)`); c.ok(peak < 0.9, `클리핑 없음 (최대 진폭 ${peak.toFixed(2)})`); }
  c.ok(!a.errs.length, '페이지 오류 없음');
  await b.close(); process.exit(c.fails ? 1 : 0);
})();
