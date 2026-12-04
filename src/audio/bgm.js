// 배경음악: 게임 전체에서 하나만 쓰는 재생기. 단계 이동과 무관하게 계속 반복 재생한다.
// iOS Safari 는 <audio>.volume 을 무시하므로 Web Audio(GainNode)로 음량·페이드를 처리한다. 음원 라이선스는 AUDIO_LICENSE.md 참고.
const files = import.meta.glob('../../assets/bgm_cooking.mp3', { eager: true, query: '?url', import: 'default' });      // 파일이 없으면 빈 객체(소리 없이 동작)
const URL_BGM = Object.values(files)[0] || null;
const VOLUME = 0.3, FADE = 0.4, KEY = 'ccojik-cake-muted';
const readMuted = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

// 반복 이음새 만들기. 앞뒤의 무음(MP3 여백)은 건너뛰고, 곡 끝에 여운이 길게 남으면 그 여운을 다음 반복의 첫머리에 겹쳐 빈틈 없이 잇는다
function makeLoop(ac, buf) {
  const sr = buf.sampleRate, n = buf.length, data = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  const loud = i => data.some(d => Math.abs(d[i]) > 0.002), limit = Math.min(n >> 2, Math.floor(sr * 0.5));
  let a = 0, b = n; while (a < limit && !loud(a)) a++; while (b > a && !loud(b - 1)) b--;
  const W = Math.floor(sr * 0.25), rms = end => { let s = 0; for (let i = end - W; i < end; i++) s += data[0][i] * data[0][i]; return Math.sqrt(s / W); };
  let cut = b; while (cut > b - sr * 8 && cut - W > a && rms(cut) < 0.1) cut -= W;      // 연주가 끝나고 여운만 남는 지점
  const tail = b - cut;
  if (tail < sr * 0.5 || cut - a <= tail * 2 || rms(cut) < 0.1) return { buffer: buf, start: a / sr, end: b / sr, from: a / sr };
  const out = ac.createBuffer(data.length, cut + tail, sr);
  data.forEach((d, c) => { const o = out.getChannelData(c); o.set(d.subarray(0, cut + tail)); for (let i = 0; i < tail; i++) o[cut + i] += d[a + i]; });      // 첫 재생은 처음부터, 이후는 [여운+첫머리] 뒤로 이어진다
  return { buffer: out, start: (a + tail) / sr, end: (cut + tail) / sr, from: a / sr };
}

class Bgm {
  constructor() {
    this.muted = readMuted(); this.wanted = false; this.ac = null; this.master = null; this.gain = null; this.source = null; this.timer = 0;
    this.data = URL_BGM ? fetch(URL_BGM).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null) : null;      // 미리 받아 두고, 해석·재생은 사용자 조작 뒤에
    document.addEventListener('visibilitychange', () => this.apply());
    window.addEventListener('pagehide', () => this.apply(true));
    window.addEventListener('pageshow', () => this.apply());
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(type, () => { if (this.audible() && this.ac && this.ac.state !== 'running') this.apply(); }, true);      // 자동 재생이 막힌 첫 접속, 전화 등으로 끊긴 뒤: 다음 조작에서 재생
  }
  audible() { return this.wanted && !this.muted && !document.hidden; }
  // 메인 화면이 열릴 때 호출한다. 브라우저가 자동 재생을 막으면 대기하다가 첫 터치·클릭·키 입력에서 바로 재생한다. 여러 번 불러도 한 번만 재생한다
  start() {
    this.wanted = true;
    if (!this.ac) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      this.ac = new AC(); this.master = this.ac.createGain(); this.master.connect(this.ac.destination);      // 마스터 → (배경음악 | 효과음 버스)
      this.gain = this.ac.createGain(); this.gain.gain.value = 0; this.gain.connect(this.master);
      if (this.data) this.load();
    }
    this.apply();
  }
  async load() {
    const raw = await this.data; if (!raw) return;
    try {
      const buf = await new Promise((ok, no) => this.ac.decodeAudioData(raw.slice(0), ok, no)), loop = makeLoop(this.ac, buf), src = this.ac.createBufferSource();
      src.buffer = loop.buffer; src.loop = true; src.loopStart = loop.start; src.loopEnd = loop.end; src.connect(this.gain); src.start(0, loop.from); this.source = src; this.apply();
    } catch (e) { console.warn('배경음악을 재생할 수 없어요', e); }
  }
  ramp(to, sec) {
    const g = this.gain.gain, t = this.ac.currentTime, v = g.value; g.cancelScheduledValues(t); g.setValueAtTime(v, t); g.linearRampToValueAtTime(to, t + sec);
  }
  // 현재 상태(시작 여부·음소거·화면 표시)에 맞춰 재생/일시 정지
  apply(leaving = false) {
    if (!this.ac) return; clearTimeout(this.timer);
    if (this.audible() && !leaving) { this.ac.resume().catch(() => {}); if (this.source) this.ramp(VOLUME, FADE); return; }
    const sec = document.hidden || leaving ? 0.05 : FADE;
    this.ramp(0, sec); this.timer = setTimeout(() => { if (!this.audible() || leaving) this.ac.suspend().catch(() => {}); }, sec * 1000 + 30);
  }
  setMuted(m) { this.muted = m; try { localStorage.setItem(KEY, m ? '1' : '0'); } catch { /* 저장 불가(사생활 보호 모드): 이번 접속에만 적용 */ } this.apply(); }
}
export const bgm = new Bgm();

// HUD 우상단 스피커 버튼
const ICON = on => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.500-4H4z"/>${on ? '<path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18 6.500a8 8 0 0 1 0 11"/>' : '<path d="M15.5 9.500l5 5M20.5 9.500l-5 5"/>'}</svg>`;
export function bindSoundButton(btn) {
  const draw = () => { const on = !bgm.muted, label = on ? '소리 끄기' : '소리 켜기'; btn.innerHTML = ICON(on); btn.setAttribute('aria-label', label); btn.title = label; btn.dataset.on = on ? '1' : '0'; };
  btn.addEventListener('click', () => { bgm.setMuted(!bgm.muted); if (!bgm.muted) bgm.start(); draw(); });
  draw();
}
