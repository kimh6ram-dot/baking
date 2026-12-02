import * as THREE from 'three';

function tex(canvas, repeat, nearest = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  if (nearest) t.magFilter = THREE.NearestFilter; // 투박한 레트로 질감
  t.anisotropy = 4;
  return t;
}
const rnd = (a, b) => a + Math.random() * (b - a);

// 따뜻한 오렌지 브라운 나무 작업대: 넓은 판자 3장 + 불규칙한 가로 결(짧고 긴 줄무늬, 밝고 어두운 결 혼합) + 은은한 옹이. 타일링해도 이음새가 보이지 않게 가로 방향 wrap.
export function woodTexture() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const planks = 3, h = S / planks, TAU = Math.PI * 2;
  const base = [['#C9762F', '#BB6827'], ['#D1823A', '#C37330'], ['#BC6A26', '#AF5F1E']];       // [판자 위쪽, 아래쪽] 톤
  const wrap = fn => { for (const ox of [-S, 0, S]) { g.save(); g.translate(ox, 0); fn(); g.restore(); } };
  for (let i = 0; i < planks; i++) {
    const y0 = i * h, gr = g.createLinearGradient(0, y0, 0, y0 + h); gr.addColorStop(0, base[i][0]); gr.addColorStop(1, base[i][1]); g.fillStyle = gr; g.fillRect(0, y0, S, h);
    for (let k = 0; k < 9; k++) {                                     // 넓고 부드러운 명암 띠
      const by = y0 + rnd(0, h), bh = rnd(8, 30), dark = Math.random() < 0.5; const bg = g.createLinearGradient(0, by - bh, 0, by + bh);
      const col = dark ? '110,56,20' : '238,158,86', a = rnd(0.08, 0.16); bg.addColorStop(0, `rgba(${col},0)`); bg.addColorStop(0.5, `rgba(${col},${a})`); bg.addColorStop(1, `rgba(${col},0)`); g.fillStyle = bg; g.fillRect(0, by - bh, S, bh * 2);
    }
    for (let k = 0; k < 120; k++) {                                   // 결: 길이·굵기·밝기가 제각각인 가로 줄무늬
      const y = y0 + rnd(3, h - 3), xs = rnd(0, S), len = rnd(50, 360), dark = Math.random() < 0.6, a = rnd(0.16, 0.5), w = dark ? rnd(0.7, 2.6) : rnd(1, 3.4);
      const k1 = 1 + Math.floor(rnd(0, 3)), ph = rnd(0, TAU), amp = rnd(0.8, 4.2);
      g.strokeStyle = dark ? `rgba(94,46,14,${a})` : `rgba(236,156,84,${a * 0.9})`; g.lineWidth = w; g.lineCap = 'round';
      wrap(() => { g.beginPath(); for (let x = 0; x <= len; x += 10) { const X = xs + x, Y = y + Math.sin(TAU * k1 * X / S + ph) * amp + Math.sin(X * 0.11 + ph) * 0.5; x ? g.lineTo(X, Y) : g.moveTo(X, Y); } g.stroke(); });
    }
    for (let k = 0; k < 2; k++) {                                     // 옹이: 결이 휘어 도는 어두운 타원
      const kx = rnd(40, S - 40), ky = y0 + rnd(h * 0.25, h * 0.75), rx = rnd(14, 24), ry = rnd(4, 7);
      wrap(() => { for (let r = 3; r >= 1; r--) { g.strokeStyle = `rgba(82,38,10,${0.16 + 0.08 * (3 - r)})`; g.lineWidth = 1.2; g.beginPath(); g.ellipse(kx, ky, rx * r / 2, ry * r / 2, 0, 0, TAU); g.stroke(); } g.fillStyle = 'rgba(86,40,12,0.25)'; g.beginPath(); g.ellipse(kx, ky, rx / 5, ry / 3, 0, 0, TAU); g.fill(); });
    }
    g.fillStyle = 'rgba(70,32,8,0.5)'; g.fillRect(0, y0, S, 2); g.fillStyle = 'rgba(255,200,140,0.22)'; g.fillRect(0, y0 + 2.5, S, 1.5);        // 판자 틈 + 하이라이트
  }
  for (let i = 0; i < 1800; i++) { g.fillStyle = Math.random() < 0.5 ? `rgba(70,32,8,${rnd(0.05, 0.12)})` : `rgba(255,205,150,${rnd(0.05, 0.12)})`; g.fillRect(rnd(0, S), rnd(0, S), rnd(1, 2.5), rnd(1, 2.5)); }     // 거친 입자(레트로 질감)
  return tex(c, [5, 5], false);
}
export function tileTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#EBD3AA'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#C9A877'; g.lineWidth = 3; g.strokeRect(0, 0, 128, 128);
  return tex(c, [10, 3]);
}
export function boardTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#F3D9A6'; g.fillRect(0, 0, 128, 128);      // 밝은 메이플 도마 (작업대 오렌지와 구분)
  for (let k = 0; k < 18; k++) { g.strokeStyle = `rgba(190,138,72,${rnd(0.14, 0.32)})`; g.lineWidth = rnd(0.5, 1.4); const y = rnd(0, 128); g.beginPath(); g.moveTo(0, y); g.lineTo(128, y + rnd(-3, 3)); g.stroke(); }
  return tex(c, [1, 1]);
}
// 반죽 표면 질감 (은은한 알갱이)
export function doughTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 700; i++) { const v = Math.floor(rnd(224, 255)); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(rnd(0, 128), rnd(0, 128), rnd(1, 3), rnd(1, 3)); }
  return tex(c, [2, 2], true);
}

// ── 오븐/트레이용 ──
export function steelTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#9A9CA3'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(${rnd(0, 1) > 0.5 ? '255,255,255' : '40,40,50'},${rnd(0.04, 0.12)})`; g.lineWidth = rnd(0.5, 1.5); const y = rnd(0, 128); g.beginPath(); g.moveTo(0, y); g.lineTo(128, y + rnd(-1, 1)); g.stroke(); }
  return tex(c, [3, 3]);
}
export function grillTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#6E7078'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#2A2224';
  for (let y = 8; y < 64; y += 16) for (let x = 8; x < 64; x += 16) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
  return tex(c, [8, 4]);
}
export function softDotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 굽기 질감 마스크: R = 기공(작은 구멍), G = 작은 갈라짐, B = 노릇한 얼룩. 셰이더가 굽기 정도에 따라 점진적으로 드러낸다.
export function crustTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'lighter';
  const wrapDraw = fn => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { g.save(); g.translate(ox, oy); fn(); g.restore(); } };
  for (let i = 0; i < 70; i++) { const x = rnd(0, S), y = rnd(0, S), r = rnd(14, 34); wrapDraw(() => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(0,0,255,0.35)'); gr.addColorStop(1, 'rgba(0,0,255,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }); }
  for (let i = 0; i < 520; i++) { const x = rnd(0, S), y = rnd(0, S), r = rnd(0.8, 2.6); wrapDraw(() => { g.fillStyle = 'rgba(255,0,0,0.9)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }); }
  for (let k = 0; k < 26; k++) {                     // 짧게 갈라진 선 (가지치기)
    let x = rnd(0, S), y = rnd(0, S), a = rnd(0, 6.28); const len = rnd(10, 34);
    wrapDraw(() => { let px = x, py = y, pa = a; g.strokeStyle = 'rgba(0,255,0,0.95)'; g.lineCap = 'round';
      for (let s = 0; s < 6; s++) { g.lineWidth = Math.max(0.7, 2.0 - s * 0.25); const nx = px + Math.cos(pa) * len / 6, ny = py + Math.sin(pa) * len / 6; g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke(); px = nx; py = ny; pa += rnd(-0.6, 0.6);
        if (s === 2) { g.lineWidth = 0.9; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(pa + 1) * len / 4, py + Math.sin(pa + 1) * len / 4); g.stroke(); } } });
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;   // 색 데이터이므로 colorSpace 지정 안 함(선형)
}

// 베이킹 유산지: 밝은 크림색 + 은은한 구김
export function parchmentTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#F6F0E4'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 14; i++) { g.strokeStyle = `rgba(150,130,100,${rnd(0.02, 0.045)})`; g.lineWidth = rnd(0.6, 1.4); g.beginPath(); g.moveTo(rnd(0, 128), rnd(0, 128)); g.lineTo(rnd(0, 128), rnd(0, 128)); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
