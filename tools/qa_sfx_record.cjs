// 효과음 비교 녹음: 배경음악(0.3) 위에 효과음을 정해진 순서로 한 번씩 얹어 WAV 로 저장한다(실제 합성 코드를 오프라인 렌더).
//   QA_URL=... node tools/qa_sfx_record.cjs after      → screenshot/sfx_after.wav
const L = require('./qa_lib.cjs'), fs = require('fs'), path = require('path');
const TAG = process.argv[2] || 'after';
const ORDER = ['click', 'flour', 'crack', 'milk', 'plop', 'drop', 'stir', 'squish', 'roll', 'stamp', 'door', 'ding', 'pen', 'cream', 'spread', 'pop', 'sprinkle', 'step', 'finish'];
(async () => {
  const b = await L.launch(), a = await L.open(b);
  const r = await a.p.evaluate(async order => {
    const S = await import('/src/audio/sfx.js');
    const rate = 44100, SLOT = 1.6, url = (await import('/assets/bgm_cooking.mp3?url')).default;
    const ac = new OfflineAudioContext(1, Math.ceil(rate * (SLOT * order.length + 1)), rate);
    const music = ac.createBufferSource(), mg = ac.createGain(); music.buffer = await ac.decodeAudioData(await (await fetch(url)).arrayBuffer()); music.loop = true; mg.gain.value = 0.3; music.connect(mg).connect(ac.destination); music.start(0);
    const old = S.SFX_GAIN !== undefined;
    order.forEach((n, i) => {
      const t = 0.5 + i * SLOT, bus = ac.createGain(); bus.gain.value = old ? S.SFX_GAIN : S.SFX_BUS * (S.CAL[n] ?? 0); bus.connect(ac.destination);
      if (S.ONE_SHOTS[n]) S.ONE_SHOTS[n](ac, bus, t);
      else if (S.HOLDS[n] && (old || S.LEVEL[n])) { const v = S.makeHold(ac, bus, n); v.gain.setValueAtTime(0, t); v.gain.setTargetAtTime(S.HOLDS[n].vol, t, 0.05); v.gain.setTargetAtTime(0, t + 0.8, 0.06); }
    });
    const d = (await ac.startRendering()).getChannelData(0), pcm = new Int16Array(d.length);
    for (let i = 0; i < d.length; i++) pcm[i] = Math.max(-1, Math.min(1, d[i])) * 32767;
    let bin = ''; const u = new Uint8Array(pcm.buffer); for (let i = 0; i < u.length; i += 32768) bin += String.fromCharCode(...u.subarray(i, i + 32768));
    return { b64: btoa(bin), rate, old };
  }, ORDER);
  const pcm = Buffer.from(r.b64, 'base64'), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(r.rate, 24); h.writeUInt32LE(r.rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(path.join(L.ROOT, 'screenshot', `sfx_${TAG}.wav`), Buffer.concat([h, pcm]));
  console.log(TAG, r.old ? '(이전 코드)' : '(새 코드)', '순서:', ORDER.join(' → '));
  await b.close();
})();
