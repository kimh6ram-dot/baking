// 효과음: 음원 파일 없이 Web Audio 로 직접 합성한다(자체 제작이라 라이선스 문제가 없다). 배경음악과 같은 AudioContext·음소거 설정을 쓴다.
//  - 음색: 휴대용 게임기의 요리 놀이처럼 부드럽고 낮은 소리 위주(날카로운 고음·긁는 소리·네모파를 쓰지 않는다)
//  - 음량: 마스터 → (배경음악 | 효과음 버스) → 소리별 게인. LEVEL 은 "배경음악 30" 기준의 상대 크기이고, CAL 은 합성 파형마다 실측해 맞춘 보정값
//  - play(name, level): 한 번 나는 소리. 이름마다 최소 간격이 있고 동시에 나는 수를 제한한다
//  - hold(name, level): 붓기·밀기처럼 이어지는 소리. 입력이 있는 동안 계속 불러 주고, 호출이 끊기면 부드럽게 잦아든다
import { bgm } from './bgm.js';

export const SFX_BUS = 1;
// 목표 크기(배경음악 = 30)
export const LEVEL = {
  step: 25, finish: 25, success: 25, ding: 22, crack: 20, door: 15, plop: 15, drop: 15, flour: 15, milk: 15, eat: 15, click: 12,
  pop: 10, sprinkle: 10, stamp: 10, cut: 10, separate: 10, fork: 10, stir: 8, squish: 8, roll: 8, spread: 5, cream: 5, pen: 0,
};
// 보정 게인 = 목표 RMS ÷ 합성 파형 RMS (tools/qa_sfx_levels.cjs 로 측정)
export const CAL = {drop: 0.141, crack: 0.693, plop: 0.185, stir: 0.114, squish: 0.112, stamp: 0.112, door: 0.133, ding: 0.265, pop: 0.14, sprinkle: 0.288, spread: 0.071, step: 0.404, finish: 0.301, success: 0.31, click: 0.333, cut: 0.134, separate: 0.114, fork: 0.312, eat: 0.245, flour: 0.118, milk: 0.135, roll: 0.085, cream: 0.045};
export const GAP = { stir: 0.28, squish: 0.3, pop: 0.09, sprinkle: 0.12, plop: 0.12, drop: 0.12, stamp: 0.3, ding: 0.8, door: 0.3, crack: 0.2, step: 0.5, finish: 1, spread: 0.26, click: 0.07, cut: 0.4, separate: 0.3, fork: 0.15, eat: 0.25, success: 1 };
const MAX_VOICES = 4, ALWAYS = new Set(['step', 'finish', 'ding', 'success', 'crack']);

let noiseCache = null;
function noise(ac) {
  if (!noiseCache || noiseCache.sampleRate !== ac.sampleRate) {
    noiseCache = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseCache.getChannelData(0);
    let last = 0; for (let i = 0; i < d.length; i++) { last = last * 0.55 + (Math.random() * 2 - 1) * 0.45; d[i] = last * 1.8; }      // 고음을 깎은 부드러운 노이즈
  }
  return noiseCache;
}
// 감쇠 노이즈 한 토막: 필터 종류/주파수(시작→끝)/길이
function burst(ac, out, t, { type = 'lowpass', f = 1000, f1 = f, q = 0.7, dur = 0.1, vol = 0.5, attack = 0.008 }) {
  const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noise(ac); s.loop = true; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl).connect(g).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}
// 감쇠 음 하나
function tone(ac, out, t, { type = 'sine', f = 440, f1 = f, dur = 0.15, vol = 0.4, attack = 0.008 }) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
}
const jit = v => v * (0.93 + Math.random() * 0.14);      // 같은 소리가 기계적으로 반복되지 않게
const chime = (ac, o, t, notes, len) => notes.forEach(([d, f, l = len]) => { tone(ac, o, t + d, { type: 'triangle', f, dur: l, vol: 0.4, attack: 0.012 }); tone(ac, o, t + d, { f: f * 2, dur: l * 0.6, vol: 0.09, attack: 0.012 }); });

export const ONE_SHOTS = {
  drop: (ac, o, t) => { tone(ac, o, t, { f: jit(210), f1: 105, dur: 0.14, vol: 0.7 }); burst(ac, o, t, { f: 500, dur: 0.06, vol: 0.25 }); },                 // 버터: 작고 말랑한 낙하
  crack: (ac, o, t) => { burst(ac, o, t, { type: 'bandpass', f: 1900, q: 1.1, dur: 0.03, vol: 0.8, attack: 0.002 }); burst(ac, o, t + 0.05, { type: 'bandpass', f: 1500, q: 1, dur: 0.05, vol: 0.65, attack: 0.002 }); tone(ac, o, t, { type: 'triangle', f: 520, f1: 260, dur: 0.04, vol: 0.2 }); },   // 짧게 톡 갈라지는 껍데기
  plop: (ac, o, t) => { tone(ac, o, t, { f: jit(200), f1: 360, dur: 0.1, vol: 0.6 }); burst(ac, o, t, { f: 480, dur: 0.1, vol: 0.3, attack: 0.02 }); },
  stir: (ac, o, t) => { burst(ac, o, t, { f: jit(520), f1: jit(760), dur: 0.24, vol: 0.9, attack: 0.09 }); },                                              // 촉촉하게 섞이는 가벼운 마찰
  squish: (ac, o, t) => { burst(ac, o, t, { f: jit(640), f1: 220, q: 1.2, dur: 0.17, vol: 0.8, attack: 0.035 }); tone(ac, o, t, { f: jit(150), f1: 95, dur: 0.13, vol: 0.3, attack: 0.025 }); },
  stamp: (ac, o, t) => { tone(ac, o, t, { f: 190, f1: 110, dur: 0.12, vol: 0.6 }); burst(ac, o, t, { f: 900, f1: 400, dur: 0.08, vol: 0.35 }); },          // 틀이 가볍게 닿음
  door: (ac, o, t) => { tone(ac, o, t, { f: 150, f1: 85, dur: 0.16, vol: 0.7 }); burst(ac, o, t, { f: 700, f1: 300, dur: 0.09, vol: 0.35 }); },
  ding: (ac, o, t) => { chime(ac, o, t, [[0, 880], [0.2, 1174.7]], 0.55); },                                                                                // 오븐: 짧고 부드러운 땡
  pop: (ac, o, t) => { tone(ac, o, t, { f: jit(300), f1: 430, dur: 0.07, vol: 0.6 }); },                                                                    // 토핑이 살짝 안착
  sprinkle: (ac, o, t) => { for (let i = 0; i < 2; i++) tone(ac, o, t + i * 0.028 + Math.random() * 0.012, { type: 'triangle', f: 1300 + Math.random() * 700, dur: 0.04, vol: 0.35, attack: 0.003 }); },
  spread: (ac, o, t) => { burst(ac, o, t, { f: jit(950), f1: 520, dur: 0.24, vol: 0.8, attack: 0.09 }); },
  step: (ac, o, t) => { chime(ac, o, t, [[0, 523.25], [0.09, 659.25], [0.18, 783.99]], 0.2); },
  finish: (ac, o, t) => { chime(ac, o, t, [[0, 523.25, 0.2], [0.11, 659.25, 0.2], [0.22, 783.99, 0.2], [0.36, 1046.5, 0.55]], 0.2); },
  success: (ac, o, t) => { chime(ac, o, t, [[0, 659.25, 0.18], [0.1, 783.99, 0.18], [0.2, 987.77, 0.18], [0.32, 1318.5, 0.5]], 0.18); },
  click: (ac, o, t) => { tone(ac, o, t, { type: 'triangle', f: 560, f1: 420, dur: 0.045, vol: 0.5, attack: 0.003 }); },
  cut: (ac, o, t) => { burst(ac, o, t + 0.28, { f: 1100, f1: 360, dur: 0.3, vol: 0.8, attack: 0.1 }); },                                                    // 폭신한 빵을 써는 소리
  separate: (ac, o, t) => { tone(ac, o, t, { f: 170, f1: 110, dur: 0.12, vol: 0.55, attack: 0.015 }); burst(ac, o, t, { f: 500, dur: 0.08, vol: 0.3, attack: 0.02 }); },
  fork: (ac, o, t) => { tone(ac, o, t, { type: 'triangle', f: 900, f1: 720, dur: 0.05, vol: 0.4, attack: 0.003 }); burst(ac, o, t, { f: 600, dur: 0.05, vol: 0.3 }); },
  eat: (ac, o, t) => { for (const [d, f] of [[0, 430], [0.15, 360]]) { tone(ac, o, t + d, { type: 'triangle', f, f1: f * 0.72, dur: 0.1, vol: 0.5, attack: 0.012 }); burst(ac, o, t + d, { f: 420, dur: 0.07, vol: 0.2, attack: 0.015 }); } },   // 작고 귀여운 냠냠
};

// 이어지는 소리: 노이즈를 낮은 필터에 통과시키고 LFO 로 살짝 떨림을 준다
export const HOLDS = {
  flour: { type: 'lowpass', f: 1100, q: 0.5, vol: 0.8, lfo: 7, depth: 220 },        // 고운 가루가 쏟아지는 사르르
  milk: { type: 'lowpass', f: 620, q: 1.4, vol: 0.8, lfo: 6, depth: 170 },          // 잔잔한 액체
  roll: { type: 'lowpass', f: 300, q: 1.1, vol: 0.9, lfo: 5, depth: 70 },           // 나무 밀대의 부드러운 마찰
  cream: { type: 'lowpass', f: 760, q: 0.8, vol: 0.8, lfo: 8, depth: 150 },
};
export function makeHold(ac, out, name) {
  const c = HOLDS[name], s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), amp = ac.createGain();
  s.buffer = noise(ac); s.loop = true; fl.type = c.type; fl.frequency.value = c.f; fl.Q.value = c.q; lfo.frequency.value = c.lfo; amp.gain.value = c.depth;
  lfo.connect(amp).connect(fl.frequency); g.gain.value = 0; s.connect(fl).connect(g).connect(out); s.start(); lfo.start();
  return { gain: g.gain, vol: c.vol, stop: after => { s.stop(ac.currentTime + after); lfo.stop(ac.currentTime + after); setTimeout(() => g.disconnect(), after * 1000 + 40); } };
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

class Sfx {
  constructor() { this.ac = null; this.out = null; this.gains = {}; this.last = {}; this.voices = {}; this.ends = []; this.log = {}; }      // log: QA 용 재생 횟수
  ready() {
    const ac = bgm.ac; if (!ac || bgm.muted || document.hidden) return false;
    if (this.ac !== ac) { this.ac = ac; this.out = ac.createGain(); this.out.gain.value = SFX_BUS; this.out.connect(bgm.master); this.gains = {}; }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return true;
  }
  channel(name) {
    let g = this.gains[name];
    if (!g) { g = this.gains[name] = this.ac.createGain(); g.gain.value = CAL[name] ?? 0; g.connect(this.out); }
    return g;
  }
  play(name, level = 1) {
    if (!LEVEL[name] || !this.ready()) return false;
    const t = this.ac.currentTime, now = performance.now() / 1000; if (now - (this.last[name] || 0) < (GAP[name] || 0.06)) return false;
    this.ends = this.ends.filter(e => e > now);
    if (this.ends.length >= MAX_VOICES && !ALWAYS.has(name)) return false;
    this.ends.push(now + 0.25); this.last[name] = now; this.log[name] = (this.log[name] || 0) + 1;
    const v = this.ac.createGain(); v.gain.value = clamp(level, 0.4, 1.15); v.connect(this.channel(name)); ONE_SHOTS[name](this.ac, v, t + 0.005); setTimeout(() => v.disconnect(), 2000);
    return true;
  }
  hold(name, level = 1) {
    if (!LEVEL[name] || !this.ready()) return false;      // LEVEL 0 (펜)은 소리를 내지 않는다
    let v = this.voices[name];
    if (!v) { v = this.voices[name] = makeHold(this.ac, this.channel(name), name); this.log[name] = (this.log[name] || 0) + 1; }
    const t = this.ac.currentTime, g = v.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.setTargetAtTime(v.vol * clamp(level, 0.4, 1.15), t, 0.05); g.setTargetAtTime(0, t + 0.16, 0.06);      // 0.16초 안에 다시 안 부르면 잦아든다
    clearTimeout(v.timer); v.timer = setTimeout(() => this.release(name), 600); return true;
  }
  release(name) {
    const v = this.voices[name]; if (!v) return; clearTimeout(v.timer); delete this.voices[name];
    const t = this.ac.currentTime; v.gain.cancelScheduledValues(t); v.gain.setValueAtTime(v.gain.value, t); v.gain.setTargetAtTime(0, t, 0.03); v.stop(0.15);
  }
  stopAll() { for (const n of Object.keys(this.voices)) this.release(n); }
}
export const sfx = new Sfx();
