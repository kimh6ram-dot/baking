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

export function woodTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const planks = 4, h = 256 / planks;
  const tones = ['#B89C80', '#C0A488', '#B09478', '#BAA084'];      // 노란기를 줄인 중성 우드톤
  for (let i = 0; i < planks; i++) {
    g.fillStyle = tones[i % tones.length]; g.fillRect(0, i * h, 256, h);
    for (let k = 0; k < 26; k++) {          // 결
      const y = i * h + rnd(2, h - 2); g.strokeStyle = `rgba(96,74,54,${rnd(0.07, 0.18)})`; g.lineWidth = rnd(0.6, 1.6);
      g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x <= 256; x += 32) g.lineTo(x, y + Math.sin(x * 0.04 + k) * rnd(0.5, 1.8));
      g.stroke();
    }
    g.fillStyle = 'rgba(72,56,42,0.45)'; g.fillRect(0, i * h, 256, 1.5); // 판자 틈
  }
  return tex(c, [6, 6]);
}
export function tileTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#E9E2D6'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#D8CFC0'; g.lineWidth = 3; g.strokeRect(0, 0, 128, 128);
  return tex(c, [10, 3]);
}
export function boardTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#F1E7D6'; g.fillRect(0, 0, 128, 128);      // 밝고 자연스러운 베이지 도마
  for (let k = 0; k < 18; k++) { g.strokeStyle = `rgba(172,148,116,${rnd(0.08, 0.2)})`; g.lineWidth = rnd(0.5, 1.4); const y = rnd(0, 128); g.beginPath(); g.moveTo(0, y); g.lineTo(128, y + rnd(-3, 3)); g.stroke(); }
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
