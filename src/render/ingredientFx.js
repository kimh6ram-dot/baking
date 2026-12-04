// 재료 투입 3D 연출 (짧고 직관적, 약 2초). 재료마다 물리적 특성이 구분되게 표현한다.
//  - 밀가루/분말: 종이 봉투가 볼 위로 와서 기울어지고 → 작은 가루 입자가 떨어져 볼 바닥에 수북하게 쌓인다
//  - 계란: 볼 위에서 가로로 눕히고 → 톡 충격 → 지그재그 균열 → 좌우로 벌어지며 투명한 흰자와 노른자가 함께 흘러내림 → 빈 껍데기는 위로 치운다
//  - 우유: 지붕형 우유팩이 기울어지고 → 작은 물방울 입자가 이어진 곡선으로 흘러 들어가 바닥을 따라 퍼진다
// 막대/원기둥 같은 "긴 줄기" 메시는 쓰지 않는다. 액체·가루는 전부 작은 입자이고, 연출이 끝나면 임시 오브젝트는 즉시 제거(dispose)된다.
import * as THREE from 'three';
import { KMASS, bowlSurface } from '../sim/matfield.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { sfx } from '../audio/sfx.js';

const ease = t => t * t * (3 - 2 * t);
const easeOut = t => 1 - (1 - t) * (1 - t);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });

// ───────── 입자 (InstancedMesh): 가루 알갱이 / 우유 방울 ─────────
class Particles {
  constructor(parent, max = 480) {
    this.max = max; this.n = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.size = new Float32Array(max); this.ttl = new Float32Array(max); this.col = new Float32Array(max * 3); this.grav = new Float32Array(max); this.kind = new Uint8Array(max); this.tag = new Uint8Array(max); this.mass = new Float32Array(max);
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), new THREE.MeshLambertMaterial({ color: 0xffffff }), max);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); this.mesh.frustumCulled = false; this.mesh.count = 0; parent.add(this.mesh);
    this.dummy = new THREE.Object3D(); this.c = new THREE.Color();
  }
  spawn(x, y, z, vx, vy, vz, size, color, grav = 9.8, ttl = 6, tag = 0, mass = 0) {
    if (this.n >= this.max) return; const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.size[i] = size; this.ttl[i] = ttl; this.grav[i] = grav; this.tag[i] = tag; this.mass[i] = mass; this.c.set(color); this.col[i * 3] = this.c.r; this.col[i * 3 + 1] = this.c.g; this.col[i * 3 + 2] = this.c.b;
  }
  kill(i) { const l = --this.n; if (i !== l) { for (const a of [this.pos, this.vel, this.col]) for (let k = 0; k < 3; k++) a[i * 3 + k] = a[l * 3 + k]; this.size[i] = this.size[l]; this.ttl[i] = this.ttl[l]; this.grav[i] = this.grav[l]; this.tag[i] = this.tag[l]; this.mass[i] = this.mass[l]; } }
  clear() { this.n = 0; this.mesh.count = 0; }
  update(dt, landY, onLand) {
    for (let i = this.n - 1; i >= 0; i--) {
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.ttl[i] -= dt;
      if (this.ttl[i] <= 0) { this.kill(i); continue; }
      const x = this.pos[i * 3], y = this.pos[i * 3 + 1], z = this.pos[i * 3 + 2];
      if (y <= landY(x, z)) { if (onLand) onLand(x, y, z, i); this.kill(i); }
    }
    const o = this.dummy, ic = this.mesh.instanceColor.array;
    for (let i = 0; i < this.n; i++) { o.position.set(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]); o.scale.setScalar(this.size[i]); o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix); ic[i * 3] = this.col[i * 3]; ic[i * 3 + 1] = this.col[i * 3 + 1]; ic[i * 3 + 2] = this.col[i * 3 + 2]; }
    this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
}

// ───────── 소품 모델 (단순한 레트로 로우폴리) ─────────
function bagLabel(text, stripe) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 192; const g = c.getContext('2d');
  g.fillStyle = '#FBF7EC'; g.fillRect(0, 0, 256, 192); g.fillStyle = stripe; g.fillRect(0, 0, 256, 34); g.fillRect(0, 158, 256, 34);
  g.fillStyle = '#3A2A1A'; g.font = '800 56px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 98);
  g.strokeStyle = 'rgba(120,90,50,0.35)'; g.lineWidth = 3; g.strokeRect(6, 6, 244, 180);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 종이 밀가루 봉투: 위가 접혀 눌린 직육면체 + 옆면 접힘선 + 앞면 라벨(밀가루)
function buildBag({ body = '#D9C59B', label = '#F4F0E6', stripe = '#B9573A', scale = 1, text = '밀가루' } = {}) {
  const g = new THREE.Group(), kraft = lam(body), dark = lam(new THREE.Color(body).multiplyScalar(0.84));
  const main = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, 0.42), kraft);
  const gus = (sx) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.012, 1.06, 0.26), dark); m.position.set(sx * 0.452, 0, 0); return m; };
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 0.2), kraft); top.position.y = 0.66;
  const crease = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.035, 0.205), dark); crease.position.y = 0.55;
  const crimp = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.1), dark); crimp.position.y = 0.78;
  const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.45), new THREE.MeshLambertMaterial({ map: bagLabel(text, stripe) })); lab.position.set(0, 0.04, 0.213);
  for (const [sx, sy, sw] of [[-0.3, -0.5, 0.2], [0.28, -0.46, 0.16]]) { const w = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.012, 0.425), dark); w.position.set(sx, sy, 0); g.add(w); }
  g.add(main, gus(-1), gus(1), top, crease, crimp, lab); g.scale.setScalar(scale); g.userData.mouth = new THREE.Vector3(-0.36, 0.76, 0).multiplyScalar(scale);
  return g;
}
// ───────── 밀가루 포대 / 우유팩: 글씨 없이 실루엣과 구조만으로 알아보게 ─────────
const flat = (c, o = {}) => lam(c, { flatShading: true, ...o });
// 단면(모서리를 깎은 8각형)을 층층이 이어 붙인 로우폴리 입체. rings: [y, 너비, 깊이]
function loft(rings, color, sideShade = 0.86) {
  const sec = ([y, w, d]) => { const x = w / 2, z = d / 2, c = Math.min(x, z) * 0.45; return [[-x + c, y, z], [x - c, y, z], [x, y, z - c], [x, y, -z + c], [x - c, y, -z], [-x + c, y, -z], [-x, y, -z + c], [-x, y, z - c]]; };
  const S = rings.map(sec), pos = [], col = [], base = new THREE.Color(color), side = base.clone().multiplyScalar(sideShade);
  const tri = (c, ...v) => { for (const p of v) { pos.push(...p); col.push(c.r, c.g, c.b); } };
  for (let i = 0; i < S.length - 1; i++) for (let k = 0; k < 8; k++) { const a = S[i][k], b = S[i][(k + 1) % 8], c = S[i + 1][(k + 1) % 8], d = S[i + 1][k], cc = k === 2 || k === 6 ? side : base; tri(cc, a, b, c); tri(cc, a, c, d); }
  for (let k = 1; k < 7; k++) { tri(side, S[0][0], S[0][k + 1], S[0][k]); const T = S[S.length - 1]; tri(base, T[0], T[k], T[k + 1]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  return new THREE.Mesh(g, flat(0xffffff, { vertexColors: true }));
}
const poly2d = (pts, color) => new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))), lam(color, { side: THREE.DoubleSide }));
// 밀 이삭 그림(글자 대신): 줄기 + 마주난 낟알
function wheatEar(color) {
  const g = new THREE.Group(), grain = (x, y, ang, k = 1) => { const m = poly2d([[0, -0.075], [0.036, -0.01], [0, 0.085], [-0.036, -0.01]], color); m.position.set(x, y, 0); m.rotation.z = ang; m.scale.setScalar(k); g.add(m); };
  g.add(poly2d([[-0.011, -0.24], [0.011, -0.24], [0.011, 0.14], [-0.011, 0.14]], color));
  for (let i = 0; i < 3; i++) { const y = -0.04 + i * 0.09; grain(-0.05, y, 0.65); grain(0.05, y, -0.65); }
  grain(0, 0.225, 0, 1.05);
  return g;
}
// 크라프트 종이 포대: 아래가 넓고 배가 부른 몸통 + 위쪽을 접어 내린 입구. 기울여 쏟을 때는 입구가 열려 가루가 보인다.
function buildFlourSack() {
  const g = new THREE.Group(), KRAFT = '#D6B57C', FOLD = '#C29E64';
  g.add(loft([[-0.62, 0.9, 0.46], [-0.52, 1.08, 0.66], [-0.2, 1.1, 0.7], [0.12, 1.0, 0.6], [0.36, 0.86, 0.42], [0.5, 0.78, 0.24]], KRAFT));
  const closed = new THREE.Group(); closed.add(loft([[0.48, 0.78, 0.23], [0.72, 0.9, 0.13]], KRAFT));
  const roll = loft([[0.69, 0.92, 0.14], [0.79, 0.95, 0.11]], FOLD, 0.8); closed.add(roll);
  const crease = poly2d([[-0.46, 0.742], [0.46, 0.742], [0.46, 0.724], [-0.46, 0.724]], '#9E7B47'); crease.position.z = 0.078; closed.add(crease);
  const flap = poly2d([[-0.46, 0.7], [0.46, 0.7], [0.36, 0.55], [-0.36, 0.55]], '#B8925A'); flap.position.z = 0.1; closed.add(flap);
  for (const sx of [-1, 1]) { const ear = poly2d([[0, 0], [0.13 * sx, 0.01], [0.01 * sx, -0.14]], FOLD); ear.position.set(0.41 * sx, 0.8, 0.07); closed.add(ear); }
  const open = new THREE.Group(); open.add(loft([[0.48, 0.78, 0.26], [0.7, 0.8, 0.42]], KRAFT)); open.add(loft([[0.66, 0.86, 0.48], [0.73, 0.86, 0.48]], FOLD));
  const heap = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), flat('#FBF7EC')); heap.scale.set(0.33, 0.13, 0.17); heap.position.y = 0.73; open.add(heap); open.visible = false;
  const patch = new THREE.Mesh(new THREE.CircleGeometry(0.3, 12), lam('#F6EEDC')); patch.scale.set(0.95, 1.08, 1); patch.position.set(0, -0.14, 0.357);
  const ear = wheatEar('#C08A2E'); ear.position.set(0, -0.15, 0.362);
  const belt = loft([[-0.52, 1.092, 0.672], [-0.45, 1.096, 0.682]], '#A9593B');
  g.add(closed, open, patch, ear, belt);
  g.userData.mouth = new THREE.Vector3(-0.36, 0.76, 0); g.userData.setOpen = v => { open.visible = v; closed.visible = !v; };
  return g;
}
// 지붕형 우유팩: 앞에서 보면 집 모양(삼각 지붕) + 꼭대기 접합선 + 따르는 쪽 지붕면의 뚜껑. 흰 바탕에 파란 물결과 우유 방울.
function buildCarton() {
  const root = new THREE.Group(), g = new THREE.Group(), K = 1.2; root.add(g); g.scale.setScalar(K); const W = 0.5, D = 0.46, Y0 = -0.46, Y1 = 0.3, Y2 = 0.56, BLUE = '#69B1E4';
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, Y1 - Y0, D), flat('#FFFFFF', { emissive: '#4A4C4E' })); body.position.y = (Y0 + Y1) / 2; g.add(body);
  const prism = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-W / 2, Y1), new THREE.Vector2(W / 2, Y1), new THREE.Vector2(0.025, Y2), new THREE.Vector2(-0.025, Y2)]), { depth: D, bevelEnabled: false }); prism.translate(0, 0, -D / 2);
  g.add(new THREE.Mesh(prism, [flat('#FFFFFF', { emissive: '#4A4C4E' }), flat(BLUE, { emissive: '#12222E' })]));                                   // 앞/뒤 삼각면은 흰색, 지붕 경사면은 하늘색
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, D), flat('#F2F6FA', { emissive: '#383A3C' })); fin.position.y = Y2 + 0.05; g.add(fin);
  // 아래쪽 파란 물결 띠 (네 면)
  const wave = (width) => { const pts = [[-width / 2, Y0], [width / 2, Y0]]; for (let i = 0; i <= 16; i++) { const t = 1 - i / 16; pts.push([-width / 2 + width * t, -0.14 + Math.sin(t * Math.PI * 2) * 0.05]); } return poly2d(pts, BLUE); };
  for (const [ang, off, width] of [[0, D / 2, W], [Math.PI, D / 2, W], [Math.PI / 2, W / 2, D], [-Math.PI / 2, W / 2, D]]) { const m = wave(width); m.rotation.y = ang; m.position.set(Math.sin(ang) * (off + 0.003), 0, Math.cos(ang) * (off + 0.003)); g.add(m); }
  // 앞/뒤 우유 방울
  const drop = []; for (let i = 0; i <= 14; i++) { const t = Math.PI * (1 + i / 14); drop.push([Math.cos(t) * 0.085, Math.sin(t) * 0.085]); } drop.push([0.06, 0.07], [0, 0.17], [-0.06, 0.07]);
  for (const s of [1, -1]) { const m = poly2d(drop, BLUE); m.position.set(0, 0.04, s * (D / 2 + 0.004)); g.add(m); }
  // 뚜껑: 따르는 쪽(+x) 지붕면
  const slope = Math.atan2(W / 2 - 0.025, Y2 - Y1), cap = new THREE.Group(); cap.position.set(0.14, 0.435, 0); cap.rotation.z = -(Math.PI / 2 - slope);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.05, 10), flat('#FFFFFF')); neck.position.y = 0.035; const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 10), flat('#2F7FC4')); lid.position.y = 0.085; cap.add(neck, lid); g.add(cap);
  root.userData.mouth = new THREE.Vector3(0.22, 0.5, 0).multiplyScalar(K);
  return root;
}
const PLANE_H = 2.6, OVER_R = 1.5, REST = { x: 1.3, z: 2.1 }, BUTTER = [0.44, 0.26, 0.34];
// 계란 껍데기: 파단선이 지그재그(톱니)로 불규칙한 좌/우 껍데기 2종 + 균열선. 두 껍데기는 같은 파단선 함수를 써서 단면이 서로 맞물린다.
//  매번 톱니 개수·높이·위치·기울기가 달라 "직선으로 자른 계란"처럼 보이지 않는다.
function eggShells() {
  const J = 7 + Math.floor(Math.random() * 4), A = 0.16 + Math.random() * 0.07, vj = [], aj = [];
  for (let j = 0; j < J; j++) { vj.push((j % 2 ? 1 : -1) * (0.5 + 0.5 * Math.random()) * A); aj.push((j + (Math.random() - 0.5) * 0.5) * Math.PI * 2 / J); }
  const tiltA = 0.09 + Math.random() * 0.08, tiltP = Math.random() * 6.28;
  const rim = th => {                                                        // 각도 → 파단선 위도(적도 ± 톱니)
    let t = ((th % 6.2832) + 6.2832) % 6.2832, j = 0; while (j < J - 1 && aj[j + 1] <= t) j++;
    const a0 = aj[j], a1 = j === J - 1 ? aj[0] + 6.2832 : aj[j + 1], tt = t < a0 ? (t + 6.2832 - a0) / (a1 - a0) : (t - a0) / (a1 - a0), v0 = vj[j], v1 = vj[(j + 1) % J];
    return Math.PI / 2 + v0 + (v1 - v0) * Math.min(1, Math.max(0, tt)) + tiltA * Math.sin(th + tiltP);
  };
  const S = 56, R = 7, SC = [0.27, 0.36, 0.27];
  const shell = top => {
    const pos = [], idx = [];
    for (let i = 0; i <= R; i++) for (let s = 0; s <= S; s++) { const th = s / S * Math.PI * 2, pr = rim(th), t = i / R, ph = top ? pr * t : Math.PI - (Math.PI - pr) * t; pos.push(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)); }
    for (let i = 0; i < R; i++) for (let s = 0; s < S; s++) { const a = i * (S + 1) + s, b = a + 1, c = a + S + 1, d = c + 1; if (top) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }      // 바깥을 향하는 면
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const outer = new THREE.Mesh(g, lam('#E9D6B8', { transparent: true })), inner = new THREE.Mesh(g, lam('#FFF7E6', { side: THREE.BackSide, transparent: true, emissive: '#3a3428' }));
    outer.scale.set(...SC); inner.scale.set(SC[0] * 0.93, SC[1] * 0.93, SC[2] * 0.93);
    // 껍데기 두께: 파단선을 따라 겉과 속을 잇는 띠
    const ep = [], ei = []; for (let s = 0; s <= S; s++) { const th = s / S * Math.PI * 2, pr = rim(th), x = Math.sin(pr) * Math.cos(th), y = Math.cos(pr), z = Math.sin(pr) * Math.sin(th); ep.push(x * SC[0], y * SC[1], z * SC[2], x * SC[0] * 0.93, y * SC[1] * 0.93, z * SC[2] * 0.93); }
    for (let s = 0; s < S; s++) { const a = s * 2; ei.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3)); eg.setIndex(ei); eg.computeVertexNormals();
    const edge = new THREE.Mesh(eg, lam('#FFFDF4', { side: THREE.DoubleSide, transparent: true, emissive: '#4a4436' }));
    const m = new THREE.Group(); m.add(outer, inner, edge); return m;
  };
  // 균열선: 충격 지점(s0)에서 양쪽으로 퍼지며 드러나는 얇은 띠 (setDrawRange 로 진행)
  const s0 = Math.floor(S * 0.25), order = Array.from({ length: S }, (_, s) => s).sort((a, b) => Math.min(Math.abs(a - s0), S - Math.abs(a - s0)) - Math.min(Math.abs(b - s0), S - Math.abs(b - s0)));      // 균열은 화면 앞쪽에서 시작
  const cp = [], ci = []; for (let s = 0; s <= S; s++) { const th = s / S * Math.PI * 2, pr = rim(th); for (const dp of [-0.03, 0.03]) { const ph = pr + dp; cp.push(Math.sin(ph) * Math.cos(th) * 1.012, Math.cos(ph) * 1.012, Math.sin(ph) * Math.sin(th) * 1.012); } }
  for (const s of order) { const a = s * 2, b = a + 1, c = a + 2, d = a + 3; ci.push(a, b, c, b, d, c); }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cg.setIndex(ci); cg.setDrawRange(0, 0);
  const crack = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: '#5E4025', side: THREE.DoubleSide })); crack.scale.set(...SC);
  return { top: shell(true), bot: shell(false), crack, S };
}
function buildEggProp() { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), lam('#E9D6B8')); m.scale.set(0.27, 0.36, 0.27); g.add(m); g.scale.setScalar(1.15); return g; }
// 껍데기에서 흘러내리는 날계란 흰자: 아래는 노른자를 감싼 도톰한 방울, 위는 껍데기에 매달려 늘어지는 가는 목
function buildAlbumen() {
  const M = 16, K = 14, g = new THREE.BufferGeometry(), pos = new Float32Array((M + 1) * K * 3), idx = [];
  for (let i = 0; i < M; i++) for (let k = 0; k < K; k++) { const a = i * K + k, b = i * K + (k + 1) % K, c = a + K, d = b + K; idx.push(a, c, b, b, c, d); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.MeshPhongMaterial({ color: '#EFE6B8', transparent: true, opacity: 0.56, specular: 0xffffff, shininess: 130, emissive: '#4a4224', emissiveIntensity: 0.35, depthWrite: false }));
  mesh.frustumCulled = false; mesh.renderOrder = 6;
  // x,z: 낙하 중심 · low: 방울 바닥 높이 · high: 꼬리 끝 높이 · R: 방울 반지름 · wob: 흔들림 위상
  mesh.userData.shape = (x, z, low, high, R, wob) => {
    const len = Math.max(0.02, high - low), head = Math.min(len, R * 1.9);
    for (let i = 0; i <= M; i++) {
      const y = low + len * (i / M), h = y - low;
      let r = h < head ? R * Math.sin(Math.PI * Math.min(0.97, Math.max(0.03, h / head * 0.82))) : R * 0.5 * Math.max(0, 1 - (h - head) / Math.max(0.05, len - head)) + 0.022;
      if (i === 0 || i === M) r = 0.004;
      for (let k = 0; k < K; k++) { const a = k / K * Math.PI * 2, rr = r * (1 + 0.09 * Math.sin(a * 3 + wob + y * 5)), o = (i * K + k) * 3; pos[o] = x + Math.cos(a) * rr; pos[o + 1] = y; pos[o + 2] = z + Math.sin(a) * rr; }
    }
    g.attributes.position.needsUpdate = true; g.computeVertexNormals();
  };
  return mesh;
}
function buildButterProp() { const g = new THREE.Group(), m = new THREE.Mesh(new RoundedBoxGeometry(...BUTTER, 3, 0.05), lam('#FBDA5C')); g.add(m); return g; }

// ───────── 우유 줄기: 입구에서 이어져 중력으로 휘어 떨어지는 곡선 튜브 (입자/원기둥 아님) ─────────
// 현재 입구 위치 하나만 기준으로 매 프레임 포물선을 새로 계산한다(과거 좌표 누적 없음 → 고리/잔상이 생기지 않는다).
// 마우스 속도는 낙하 시간에 비례하는 완만한 휨(선형, 상한 있음)으로만 반영. 튜브 단면은 고정 기준축으로 만들어 비틀림이 없다.
class MilkStream {
  constructor(parent) {
    this.N = 28; this.R = 8; const n = (this.N + 1) * this.R;
    const g = this.geo = new THREE.BufferGeometry(); this.pos = new Float32Array(n * 3); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const idx = []; for (let i = 0; i < this.N; i++) for (let j = 0; j < this.R; j++) { const a = i * this.R + j, b = i * this.R + (j + 1) % this.R, c = (i + 1) * this.R + j, d = (i + 1) * this.R + (j + 1) % this.R; idx.push(a, c, b, b, c, d); }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshPhongMaterial({ color: '#FFFEF8', specular: 0xffffff, shininess: 90, emissive: '#2d2d2a', side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; parent.add(this.mesh);
    this.t = 0; this.front = 0; this.tail = 0; this.k = 1; this.hit = false; this.land = new THREE.Vector3(); this.pts = Array.from({ length: this.N + 1 }, () => new THREE.Vector3());
    this.anchor = new THREE.Vector3(); this.prev = new THREE.Vector3(); this.vel = new THREE.Vector2(); this.hasPrev = false;
  }
  reset() { this.front = this.tail = 0; this.hit = false; this.mesh.visible = false; this.hasPrev = false; this.vel.set(0, 0); }
  update(dt, on, mouth, landY) {
    this.t += dt;
    if (on) {                                                                            // 흐르는 동안만 입구를 따라간다. 멈추면 마지막 위치에 고정(허공에서 끌려다니지 않음)
      if (this.hasPrev && dt > 0) { this.vel.x += ((mouth.x - this.prev.x) / dt - this.vel.x) * (1 - Math.exp(-14 * dt)); this.vel.y += ((mouth.z - this.prev.z) / dt - this.vel.y) * (1 - Math.exp(-14 * dt)); }
      this.prev.copy(mouth); this.hasPrev = true; this.anchor.copy(mouth);
    } else { this.hasPrev = false; this.vel.multiplyScalar(Math.exp(-12 * dt)); }
    if (on) { this.front = Math.min(1, this.front + dt / 0.2); this.tail = Math.max(0, this.tail - dt / 0.12); }
    else if (this.front > 0) { this.tail = Math.min(this.front, this.tail + dt / 0.14); if (this.tail >= this.front - 0.001) this.front = this.tail = 0; }
    this.k += ((on ? 1 : 0.55) - this.k) * (1 - Math.exp(-8 * dt));
    this.hit = false; if (this.front - this.tail < 0.02) { this.mesh.visible = false; return; }
    this.mesh.visible = true;
    const A = this.anchor, V0 = 0.7, G = 7, N = this.N, R = this.R, P = this.pts, LAG = 0.06, CAP = 0.45;
    let lx = -this.vel.x * LAG, lz = -this.vel.y * LAG; const ll = Math.hypot(lx, lz); if (ll > CAP) { lx *= CAP / ll; lz *= CAP / ll; }     // 휨의 최대 기울기 제한 (낙하 시간에 선형)
    const xy = (tau) => { let x = A.x + V0 * tau + lx * tau, z = A.z + lz * tau; const rr = Math.hypot(x, z); if (rr > 1.38) { x *= 1.38 / rr; z *= 1.38 / rr; } return [x, z]; };
    const fall = tau => A.y - 0.5 * G * tau * tau;
    let T = 0.12; for (let it = 0; it < 6; it++) { const [x, z] = xy(T); const ly = landY(x, z), nT = Math.sqrt(2 * Math.max(0.05, A.y - ly) / G); T = T * 0.4 + nT * 0.6; }    // 낙하 시간 = 닿는 높이까지(쌓인 재료/액체 표면)
    for (let i = 0; i <= N; i++) {
      const s = this.tail + (this.front - this.tail) * i / N, tau = s * T, [x, z] = xy(tau);
      P[i].set(x, Math.max(fall(tau), landY(x, z)), z);
    }
    const tn = new THREE.Vector3(), n1 = new THREE.Vector3(), n2 = new THREE.Vector3(), ref = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i <= N; i++) {
      tn.subVectors(P[Math.min(N, i + 1)], P[Math.max(0, i - 1)]); if (tn.lengthSq() < 1e-8) tn.set(0, -1, 0); tn.normalize();
      n1.crossVectors(tn, Math.abs(tn.z) > 0.9 ? n2.set(1, 0, 0) : ref).normalize(); n2.crossVectors(tn, n1);
      const s = i / N, rad = (0.075 - 0.036 * s) * (0.7 + 0.3 * this.k) * (1 + 0.08 * Math.sin(this.t * 22 - s * 14)) * (i === N && this.front > 0.97 ? 1.35 : 1);
      for (let j = 0; j < R; j++) { const a = j / R * Math.PI * 2, c = Math.cos(a) * rad, d = Math.sin(a) * rad, o = (i * R + j) * 3; this.pos[o] = P[i].x + n1.x * c + n2.x * d; this.pos[o + 1] = P[i].y + n1.y * c + n2.y * d; this.pos[o + 2] = P[i].z + n1.z * c + n2.z * d; }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.computeVertexNormals();
    if (this.front > 0.97 && this.tail < 0.9) { this.hit = true; this.land.copy(P[N]); }
  }
}

export class IngredientFx {
  constructor(world, floorY) {
    this.world = world; this.floor = floorY; this.group = new THREE.Group(); world.engine.scene.add(this.group);
    this.anims = []; this.held = null; this.parts = new Particles(this.group);
    this.stream = new MilkStream(this.group); this.mouthW = new THREE.Vector3(); this.flowing = false; this.rippleT = 0; this.splashAcc = 0; this.milkPending = 0;
    this.rings = Array.from({ length: 3 }, () => { const r = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 32), new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.visible = false; r.userData.t = -1; this.group.add(r); return r; });
  }
  get busy() { return this.anims.length > 0; }
  pile(x, z) { return this.floor + this.world.mixVisual.pileHeightAt(x, z); }     // 월드 y: 쌓인 재료 표면
  play(kind, opts, onDone) {
    const a = ({ powder: this.powder, egg: this.egg })[kind].call(this, opts || {});
    a.onDone = onDone; a.t = 0; this.anims.push(a); return a;
  }
  // 진행 중인 연출을 즉시 마무리(임시 오브젝트 제거, 수동 표시값 해제)
  cancelAll() { this.unequip(); this.stream.reset(); this.flowing = false; this.milkPending = 0; for (const r of this.rings) { r.visible = false; r.userData.t = -1; } for (const a of this.anims) { a.finish && a.finish(); } this.anims.length = 0; this.parts.clear(); }
  update(dt) {
    const dtc = Math.min(dt, 0.05);
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i]; a.t += dtc;
      if (a.update(a.t, dtc)) { a.finish && a.finish(); this.anims.splice(i, 1); if (a.onDone) a.onDone(); }
    }
    this.flowing = false; this.updateHeld(dtc); this.updateMilk(dtc);
    this.parts.update(dtc, (x, z) => this.pile(x, z) + 0.01, (x, y, z, i) => this.onPartLand(x, z, this.parts.tag[i], this.parts.mass[i]));
  }
  // 입자가 실제로 닿은 위치의 셀에 질량을 더한다 (중앙으로 모이지 않음)
  onPartLand(x, z, tag, mass) { if (Math.hypot(x, z) > 1.98) return; const fld = this.world.mixVisual.field; if (tag === 1) fld.addFlour(x, z, mass); else if (tag === 2) fld.addFlour(x, z, mass, true); }
  dispose(obj) { this.group.remove(obj); obj.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose && o.material.dispose(); } }); }

  // ── 밀가루 / 분말(맛) ──
  powder({ key, color = '#F5F0E4', bag = {}, scale = 1, amount = 150 }) {
    const f = this, mv = this.world.mixVisual, b = buildBag({ ...bag, scale }); this.group.add(b);
    const start = new THREE.Vector3(3.6, this.floor + 3.5, 0.5), over = new THREE.Vector3(1.05, this.floor + 3.0, 0.15), TH = 1.9;
    const T1 = 0.45, T2 = 1.0, T3 = 0.45; let acc = 0; const rng = Math.random;
    b.position.copy(start);
    return {
      update(t, dt) {
        let tilt = 0, pour = 0;
        if (t >= T1 && t < T1 + T2) sfx.hold('flour');
        if (t < T1) { const e = ease(t / T1); b.position.lerpVectors(start, over, e); tilt = TH * e; }
        else if (t < T1 + T2) { b.position.copy(over); b.position.y += Math.sin(t * 9) * 0.01; tilt = TH; pour = (t - T1) / T2; }
        else { const e = ease(clamp((t - T1 - T2) / T3)); b.position.lerpVectors(over, start, e); tilt = TH * (1 - e); }
        b.rotation.z = tilt;
        if (pour > 0) {                                                  // 봉투 입구에서 가루 입자가 쏟아진다
          acc += 120 * dt; b.updateMatrixWorld(true); const m = b.localToWorld(b.userData.mouth.clone().multiplyScalar(1 / (scale || 1)).multiplyScalar(1));
          while (acc >= 1) { acc -= 1; f.parts.spawn(m.x + (rng() - 0.5) * 0.18, m.y, m.z + (rng() - 0.5) * 0.18, -0.55 - rng() * 0.5, -0.3, (rng() - 0.5) * 0.5, 0.014 + rng() * 0.012, color, 9.8, 6, 2, amount * KMASS.powder / 120); }
        }
        return t >= T1 + T2 + T3;
      },
      finish() { f.dispose(b); },
    };
  }

  // ── 계란 ──
  // 시간(초): 눕히기 0~0.28 · 충격/균열 ~0.5 · 좌우로 벌어짐 0.5~0.9 · 흘러내림/낙하 0.55~약 1.1 · 안착과 껍데기 치우기 ~1.5
  egg({ x = 0.5, z = 0, from = null }) {
    const f = this, mv = this.world.mixVisual, g = new THREE.Group(); this.group.add(g);
    const sh = eggShells(), HC = 0.19;
    const half = (mesh, side) => { const pivot = new THREE.Group(), lay = new THREE.Group(); pivot.position.x = side * HC; lay.position.x = -side * HC; lay.rotation.z = -Math.PI / 2; lay.add(mesh); pivot.add(lay); g.add(pivot); return pivot; };      // 긴 축을 가로(좌우)로. 반쪽의 중심을 축으로 기운다
    const right = half(sh.top, 1), left = half(sh.bot, -1), crackLay = new THREE.Group(); crackLay.rotation.z = -Math.PI / 2; crackLay.add(sh.crack); g.add(crackLay);
    const shellMats = []; for (const m of [sh.top, sh.bot]) m.traverse(o => { if (o.isMesh) shellMats.push(o.material); });
    const start = from ? from.clone() : new THREE.Vector3(3.2, this.floor + 3.1, 0.6), over = new THREE.Vector3(x + 0.1, this.floor + 2.35, z + 0.15);
    const T_LAY = 0.28, T_HIT = 0.44, T_OPEN = 0.5, T_POUR = 0.56, T_FALL = 0.72, G = 17;
    const yolk = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshStandardMaterial({ color: '#FFA812', roughness: 0.16, emissive: '#7A3600', emissiveIntensity: 0.32 })); yolk.visible = false;
    const white = buildAlbumen(); white.visible = false; this.group.add(yolk, white);
    let y = over.y - 0.04, vy = 0, tail = over.y, tv = 0, landed = false, landT = 0, spread = null, landY = 0;
    g.position.copy(start); g.scale.setScalar(1.15); g.rotation.z = Math.PI / 2;          // 들고 있던 모습(세로)에서 시작
    let cracked = false;
    return {
      update(t, dt) {
        if (!cracked && t >= T_HIT - 0.06) { cracked = true; sfx.play('crack'); }
        // 1) 볼 위로 옮기며 가로로 눕힌다
        const a = ease(clamp(t / T_LAY)); g.position.lerpVectors(start, over, a); g.rotation.z = (Math.PI / 2) * (1 - a);
        // 2) 톡: 짧게 아래로 부딪히고 되돌아옴 → 균열
        if (t > T_LAY && t < T_HIT) { const k = (t - T_LAY) / (T_HIT - T_LAY), hit = Math.sin(Math.PI * Math.min(1, k * 1.5)) * (k < 0.67 ? 1 : 0); g.position.y = over.y - 0.13 * hit; g.scale.set(1.15 * (1 + 0.05 * hit), 1.15 * (1 - 0.07 * hit), 1.15); }
        else if (t >= T_HIT) g.scale.setScalar(1.15);
        sh.crack.geometry.setDrawRange(0, Math.floor(clamp((t - T_LAY - 0.05) / 0.16) * sh.S) * 6);
        // 3) 좌우로 벌어지고, 열린 쪽이 아래를 향해 살짝 기운다 (위아래 위치는 같음)
        const o = ease(clamp((t - T_OPEN) / 0.4)), up = ease(clamp((t - 1.12) / 0.38));
        crackLay.visible = t < T_OPEN + 0.04;
        right.position.set(HC + 0.27 * o + 0.1 * up, 0, 0); left.position.set(-HC - 0.27 * o - 0.1 * up, 0, 0); right.rotation.z = 0.68 * o; left.rotation.z = -0.68 * o;
        // 6) 빈 껍데기는 위로 들어 올리며 사라진다 (줄어들거나 떨어지지 않음)
        if (up > 0) { g.position.y = over.y + 0.95 * up; for (const m of shellMats) m.opacity = 1 - ease(clamp((up - 0.3) / 0.7)); }
        // 4) 내용물: 벌어진 틈에서 점성 있게 흘러나오다가 중력으로 떨어진다
        if (t >= T_POUR && !landed) {
          yolk.visible = white.visible = true;
          const out = ease(clamp((t - T_POUR) / (T_FALL - T_POUR)));
          if (t < T_FALL) y = over.y - 0.04 - 0.34 * out; else { vy -= G * dt; y += vy * dt; }
          if (t > T_FALL + 0.13) { tv -= G * 1.4 * dt; tail += tv * dt; } else tail = over.y + 0.02;      // 꼬리는 껍데기에 매달려 늘어졌다가 뒤따라 떨어진다
          tail = Math.max(tail, y + 0.42);
          const ground = f.floor + mv.field.baseAt(over.x, over.z) + bowlSurface(Math.hypot(over.x, over.z)) + 0.003;
          if (y - 0.1 <= ground) { landed = true; sfx.play('plop'); landY = ground; spread = mv.field.beginEgg(over.x, over.z); yolk.visible = false; }      // 떨어진 바로 그 위치에 노른자가 놓이고 흰자가 퍼지기 시작
          else { const s = 0.17 * (0.55 + 0.45 * out), stretch = 1 + Math.min(0.2, -vy * 0.03); yolk.position.set(over.x, y, over.z); yolk.scale.set(s / Math.sqrt(stretch), s * 0.82 * stretch, s / Math.sqrt(stretch)); white.userData.shape(over.x, over.z, y - 0.2 * (0.5 + 0.5 * out), tail, 0.2 + 0.12 * out, t * 9); }
        }
        // 5) 안착: 남은 흰자 줄기가 뒤따라 내려앉으며 얇고 불규칙하게 퍼진다
        if (landed) {
          landT += dt; mv.field.spreadEgg(spread, ease(clamp(0.35 + landT / 0.32)));
          const k = clamp(landT / 0.13); tail += (landY - tail) * Math.min(1, dt * 30);
          white.visible = k < 1; white.material.opacity = 0.42 * (1 - k);
          if (white.visible) white.userData.shape(over.x, over.z, landY, Math.max(landY + 0.05, tail), 0.31 + 0.18 * k, t * 9);
        }
        return t >= 1.5 && landed && landT > 0.33;
      },
      finish() {
        if (!spread) spread = mv.field.beginEgg(over.x, over.z); mv.field.spreadEgg(spread, 1);      // 중간에 끊겨도 계란은 빠짐없이 들어간다
        f.dispose(g); f.dispose(yolk); f.dispose(white);
      },
    };
  }

  // ───────── 직접 들고 조작하는 재료 ─────────
  // 재료 버튼 = "장착". 장착한 재료는 포인터(마우스/손가락)를 따라다니고, 볼 위에서 누르면(가루·우유는 누르고 있는 동안) 투입된다.
  get planeY() { return this.floor + PLANE_H; }
  get heldKind() { return this.held ? this.held.kind : null; }
  get heldOver() { const h = this.held; return !!h && h.aimed && Math.hypot(h.tgt.x, h.tgt.z) < OVER_R; }
  // o: { key, amount, rate(양/초), pps(입자/초), color, size:[min,var], grav, ttl, progress, yaw, onStart, onProgress, onDone, onUse, onLand, slot }
  equip(kind, o = {}) {
    this.unequip();
    const obj = kind === 'flour' ? buildFlourSack() : kind === 'milk' ? buildCarton() : kind === 'egg' ? buildEggProp() : buildButterProp();
    if (kind === 'butter') obj.rotation.y = o.yaw || 0;
    const rest = new THREE.Vector3(REST.x, this.planeY, REST.z);
    const h = this.held = { kind, o, obj, tgt: rest.clone(), pos: rest.clone(), aimed: false, pressed: false, tilt: 0, prog: o.progress || 0, acc: 0, speed: 0, TH: kind === 'flour' ? 1.9 : -1.75, started: false, time: 0, mouth: obj.userData.mouth ? obj.userData.mouth.clone() : null };
    this.group.add(obj); this.placeHeld(h); return h;
  }
  unequip() { const h = this.held; if (!h) return; this.held = null; this.dispose(h.obj); }
  aim(x, z) { const h = this.held; if (!h) return; h.tgt.x = clamp(x, -3.4, 3.4); h.tgt.z = clamp(z, -3.4, 3.4); h.aimed = true; }
  press(on) { const h = this.held; if (h) h.pressed = !!on; }
  placeHeld(h) {
    const o = h.obj; o.rotation.z = h.tilt; o.position.set(h.pos.x, this.planeY + Math.sin(h.time * 3) * 0.02, h.pos.z); o.updateMatrixWorld(true);
    if (h.mouth) { const m = o.localToWorld(h.mouth.clone()); o.position.x += h.pos.x - m.x; o.position.z += h.pos.z - m.z; o.updateMatrixWorld(true); }     // 쏟아지는 입구가 포인터 위치에 오도록
  }
  updateHeld(dt) {
    const h = this.held; if (!h) return; h.time += dt;
    const k = 1 - Math.exp(-16 * dt), dx = h.tgt.x - h.pos.x, dz = h.tgt.z - h.pos.z;
    h.pos.x += dx * k; h.pos.z += dz * k; h.speed += (Math.hypot(dx, dz) * k / Math.max(dt, 1e-3) - h.speed) * (1 - Math.exp(-10 * dt));
    const over = this.heldOver, pour = h.kind === 'flour' || h.kind === 'milk', o = h.o, mv = this.world.mixVisual;
    const want = pour && h.pressed && over && h.prog < 1;
    h.tilt += (h.TH * (want ? 1 : over && pour ? 0.1 : 0) - h.tilt) * (1 - Math.exp(-9 * dt));
    if (h.obj.userData.setOpen) h.obj.userData.setOpen(Math.abs(h.tilt) > 0.45);      // 기울이면 포대 입구가 열린다
    this.placeHeld(h); if (h.kind === 'milk') this.mouthW.copy(h.obj.localToWorld(h.mouth.clone()));
    if (!pour) { h.obj.rotation.z = Math.sin(h.time * 5) * (over ? 0.06 : 0.02); return; }
    if (want && Math.abs(h.tilt) > Math.abs(h.TH) * 0.72) {
      if (!h.started) { h.started = true; o.onStart && o.onStart(); }
      h.prog = Math.min(1, h.prog + dt * o.rate / o.amount);
      sfx.hold(h.kind);
      if (h.kind === 'milk') { this.flowing = true; this.milkPending += dt * o.rate * KMASS.milk; }   // 우유: 곡선 줄기가 닿는 위치에 액체가 더해진다(updateMilk)
      else { h.acc += o.pps * dt; const m = h.obj.localToWorld(h.mouth.clone()), spread = 0.05 + Math.min(0.4, h.speed * 0.09), rng = Math.random;
      while (h.acc >= 1) {
        h.acc -= 1; const px = m.x + (rng() - 0.5) * spread * 2, pz = m.z + (rng() - 0.5) * spread * 2;
        h.kind === 'flour' ? this.parts.spawn(px, m.y, pz, -px * 0.7 + (rng() - 0.5) * (0.3 + spread * 3), -0.2, -pz * 0.7 + (rng() - 0.5) * (0.3 + spread * 3), o.size[0] + rng() * o.size[1], o.color, 9.8, 4, 1, o.rate * KMASS.flour / o.pps)
          : this.parts.spawn(px, m.y, pz, -px * 0.7 + (rng() - 0.5) * 0.1, 0, -pz * 0.7 + (rng() - 0.5) * 0.1, o.size[0] + rng() * o.size[1], o.color, 9.8, 3);
      } }
      o.onProgress && o.onProgress(h.prog);
      if (h.prog >= 1) { this.leave(h); o.onDone && o.onDone(); }
    }
  }
  // 우유 줄기 갱신 + 낙하 지점의 물결(링)과 미세한 튀김
  updateMilk(dt) {
    const mv = this.world.mixVisual, st = this.stream, f = this;
    st.update(dt, this.flowing, this.mouthW, (x, z) => f.floor + mv.pileHeightAt(x, z) + 0.02);
    if (st.hit) {
      const L = st.land; if (this.milkPending > 0) { mv.field.addMilk(L.x, L.z, this.milkPending); this.milkPending = 0; }      // 줄기가 실제로 닿은 지점에서 액체가 퍼지기 시작한다
      this.splashAcc += 14 * dt; while (this.splashAcc >= 1) { this.splashAcc -= 1; const a = Math.random() * 6.28, v = 0.25 + Math.random() * 0.45; this.parts.spawn(L.x, L.y + 0.02, L.z, Math.cos(a) * v, 1.0 + Math.random() * 0.9, Math.sin(a) * v, 0.02 + Math.random() * 0.012, '#FFFFFF', 9.8, 0.5); }
      this.rippleT -= dt; if (this.rippleT <= 0) { this.rippleT = 0.3; const r = this.rings.find(q => q.userData.t < 0); if (r) { r.userData.t = 0; r.position.set(L.x, L.y + 0.012, L.z); r.visible = true; } }
    }
    for (const r of this.rings) { if (r.userData.t < 0) continue; r.userData.t += dt; const k = r.userData.t / 0.8; if (k >= 1) { r.userData.t = -1; r.visible = false; continue; } r.scale.setScalar(0.08 + 0.5 * k); r.material.opacity = 0.6 * (1 - k); }
  }
  // 정해진 양을 다 넣으면 소품이 올라가며 사라진다
  leave(h) {
    this.held = null; const obj = h.obj, from = obj.position.clone(), f = this;
    this.anims.push({ t: 0, update(t) { const e = ease(clamp(t / 0.5)); obj.position.set(from.x + 1.6 * e, from.y + 1.2 * e, from.z); obj.rotation.z = h.tilt * (1 - e); obj.scale.setScalar(Math.max(0.001, 1 - e)); return t >= 0.5; }, finish() { f.dispose(obj); } });
  }
  // 계란/버터: 볼 위에서 눌렀을 때 호출. 볼 밖이면 false (아무 일도 일어나지 않는다)
  useHeld() {
    const h = this.held; if (!h || (h.kind !== 'egg' && h.kind !== 'butter') || !this.heldOver) return false;
    const o = h.o, from = h.obj.position.clone(); this.unequip();
    if (h.kind === 'egg') { o.onUse && o.onUse(from); return true; }
    const obj = buildButterProp(); obj.rotation.y = o.yaw || 0; obj.position.copy(from); this.group.add(obj);       // 버터: 슬롯 위치로 모이며 떨어져 쌓인 재료 위에 안착
    const [sx, sz] = this.world.mixVisual.field.clampPos(from.x, from.z), half = BUTTER[1] * 0.5; let vy = 0, f = this, bounces = 0, settle = 0;          // 실제로 떨어뜨린 위치에 놓인다
    this.anims.push({ t: 0, update(t, dt) {
      const ly = f.pile(sx, sz) + half + 0.02;
      if (settle > 0) { settle += dt; obj.position.y = ly + 0.05 * Math.exp(-settle * 14) * Math.abs(Math.sin(settle * 26)); if (settle > 0.28) { obj.position.y = ly; o.onLand && o.onLand(sx, sz); return true; } return false; }
      vy -= 11 * dt; obj.position.y += vy * dt; const q = 1 - Math.exp(-9 * dt); obj.position.x += (sx - obj.position.x) * q; obj.position.z += (sz - obj.position.z) * q;
      if (obj.position.y <= ly) { obj.position.y = ly; if (bounces < 1) { bounces++; sfx.play('drop'); vy = -vy * 0.3; } else { vy = 0; settle = 0.001; } }
      return t > 3;
    }, finish() { f.dispose(obj); } });
    return true;
  }
}
