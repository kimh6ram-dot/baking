// 재료 투입 3D 연출 (짧고 직관적, 약 2초). 재료마다 물리적 특성이 구분되게 표현한다.
//  - 밀가루/분말: 종이 봉투가 볼 위로 와서 기울어지고 → 작은 가루 입자가 떨어져 볼 바닥에 수북하게 쌓인다
//  - 계란: 계란이 볼 위로 와서 → 껍데기가 양쪽으로 갈라지고 → 노른자(둥근)와 흰자(반투명, 넓게 퍼짐)가 떨어진다. 껍데기는 제거
//  - 우유: 작은 우유팩이 기울어지고 → 작은 물방울 입자가 이어진 곡선으로 흘러 들어가 바닥을 따라 퍼진다
// 막대/원기둥 같은 "긴 줄기" 메시는 쓰지 않는다. 액체·가루는 전부 작은 입자이고, 연출이 끝나면 임시 오브젝트는 즉시 제거(dispose)된다.
import * as THREE from 'three';
import { KMASS } from '../sim/matfield.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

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
function buildCarton() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.42), lam('#F6F8FA')), band = new THREE.Mesh(new THREE.BoxGeometry(0.505, 0.2, 0.425), lam('#6FA8DC'));
  band.position.y = -0.1;
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.42, 3, 1), lam('#E9EEF3')); roof.rotation.z = Math.PI / 2; roof.rotation.y = 0; roof.scale.set(0.5, 1, 1); roof.position.y = 0.4; roof.rotation.x = Math.PI / 2;
  const spout = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.1), lam('#6FA8DC')); spout.position.set(0.16, 0.56, 0);
  g.add(body, band, roof, spout); g.userData.mouth = new THREE.Vector3(0.2, 0.58, 0);
  return g;
}
function eggHalf(flip) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), lam('#E9D6B8', { side: THREE.DoubleSide })); m.scale.set(0.27, flip * 0.36, 0.27); return m; }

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
  const S = 56, R = 7;
  const shell = top => {
    const pos = [], idx = [];
    for (let i = 0; i <= R; i++) for (let s = 0; s <= S; s++) { const th = s / S * Math.PI * 2, pr = rim(th), t = i / R, ph = top ? pr * t : Math.PI - (Math.PI - pr) * t; pos.push(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)); }
    for (let i = 0; i < R; i++) for (let s = 0; s < S; s++) { const a = i * (S + 1) + s, b = a + 1, c = a + S + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, lam('#E9D6B8', { side: THREE.DoubleSide })); m.scale.set(0.27, 0.36, 0.27); return m;
  };
  // 균열선: 충격 지점(s0)에서 양쪽으로 퍼지며 드러나는 얇은 띠 (setDrawRange 로 진행)
  const s0 = Math.floor(Math.random() * S), order = Array.from({ length: S }, (_, s) => s).sort((a, b) => Math.min(Math.abs(a - s0), S - Math.abs(a - s0)) - Math.min(Math.abs(b - s0), S - Math.abs(b - s0)));
  const cp = [], ci = []; for (let s = 0; s <= S; s++) { const th = s / S * Math.PI * 2, pr = rim(th); for (const dp of [-0.03, 0.03]) { const ph = pr + dp; cp.push(Math.sin(ph) * Math.cos(th) * 1.012, Math.cos(ph) * 1.012, Math.sin(ph) * Math.sin(th) * 1.012); } }
  for (const s of order) { const a = s * 2, b = a + 1, c = a + 2, d = a + 3; ci.push(a, b, c, b, d, c); }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cg.setIndex(ci); cg.setDrawRange(0, 0);
  const crack = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: '#5E4025', side: THREE.DoubleSide })); crack.scale.set(0.27, 0.36, 0.27);
  return { top: shell(true), bot: shell(false), crack, S, impact: s0 / S * Math.PI * 2 };
}
function buildEggProp() { const g = new THREE.Group(); g.add(eggHalf(1), eggHalf(-1)); g.scale.setScalar(1.15); return g; }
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
  egg({ x = 0.5, z = 0, from = null }) {
    const f = this, mv = this.world.mixVisual, g = new THREE.Group(); this.group.add(g);
    const sh = eggShells(), top = sh.top, bot = sh.bot, crack = sh.crack, rA = 1.0 + Math.random() * 0.5, rB = 0.85 + Math.random() * 0.5, rX = (Math.random() - 0.5) * 0.5, sgn = Math.random() < 0.5 ? 1 : -1; g.add(top, bot, crack);
    const start = from ? from.clone() : new THREE.Vector3(3.2, this.floor + 3.1, 0.6), over = new THREE.Vector3(x + 0.1, this.floor + 2.35, z + 0.15);
    const T1 = from ? 0.3 : 0.5, T2 = 0.6, T3 = 0.34; let split = false, yolk = null, white = null, vy = 0, landed = false, spread = 0, landT = 0;
    const yolkMat = new THREE.MeshStandardMaterial({ color: '#F7A307', roughness: 0.28, emissive: '#6B2E00', emissiveIntensity: 0.25 }), whiteMat = new THREE.MeshLambertMaterial({ color: '#F8F5EC', transparent: true, opacity: 0.62, depthWrite: false });
    g.position.copy(start);
    return {
      update(t, dt) {
        if (t < T1) { const e = ease(t / T1); g.position.lerpVectors(start, over, e); g.position.y += Math.sin(e * Math.PI) * 0.25; g.rotation.z = 0.5 * (1 - e); }
        else if (t < T1 + T2) { const k = (t - T1) / T2; g.position.copy(over); g.rotation.z = Math.sin(k * 30) * 0.18 * (1 - k * 0.3); g.position.y -= Math.sin(k * Math.PI * 3) * 0.04; crack.geometry.setDrawRange(0, Math.floor(Math.min(1, k * 1.15) * sh.S) * 6); }   // 톡톡 깨는 흔들림 + 충격 지점에서 균열이 양쪽으로 퍼짐
        else {
          const k = clamp((t - T1 - T2) / T3);
          if (!split) {                                                  // 갈라지는 순간: 노른자와 흰자가 달걀 속에서 나와 떨어진다
            split = true; g.rotation.z = 0; crack.visible = false;
            yolk = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), yolkMat); yolk.scale.set(0.19, 0.16, 0.19); yolk.position.copy(over); yolk.position.y -= 0.12;
            white = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), whiteMat); white.scale.set(0.27, 0.2, 0.27); white.position.copy(over); white.position.y -= 0.1; white.renderOrder = 6;
            f.group.add(yolk, white);
          }
          const e = easeOut(k); top.position.set(0.3 * e * sgn, 0.2 * e, 0.06 * e * rX); top.rotation.z = -1.25 * e * rA * sgn; top.rotation.x = rX * e; bot.position.set(-0.3 * e * sgn, -0.06 * e, -0.05 * e * rX); bot.rotation.z = 1.25 * e * rB * sgn; bot.rotation.x = -rX * 0.6 * e;     // 껍데기가 양쪽으로 갈라져 벌어짐
          if (landed) { const s = clamp(1 - (landT - 0.2) / 0.35); g.scale.setScalar(Math.max(0.001, s)); }                                                                  // 껍데기는 투입이 끝나갈 때 사라진다
        }
        if (yolk && !landed) {                                          // 낙하 → 쌓인 재료/바닥에 닿으면 노른자는 둥글게, 흰자는 넓게 퍼진다
          vy -= 9.8 * dt; yolk.position.y += vy * dt; white.position.y += vy * dt * 0.97;
          const ly = f.pile(yolk.position.x, yolk.position.z);
          if (yolk.position.y <= ly + 0.1) { landed = true; mv.field.addEgg(yolk.position.x, yolk.position.z); yolk.visible = white.visible = false; }       // 떨어진 바로 그 위치에 노른자(둥글게)·흰자(주변으로 얇게 퍼짐)가 놓인다
        }
        if (landed) { landT += dt; if (landT > 0.6) return true; }
        return false;
      },
      finish() { f.group.remove(g); g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); if (yolk) { if (!landed) mv.field.addEgg(yolk.position.x, yolk.position.z); f.group.remove(yolk, white); yolk.geometry.dispose(); white.geometry.dispose(); yolk = white = null; } },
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
    const obj = kind === 'flour' ? buildBag({ body: '#D9C59B', stripe: '#B9573A' }) : kind === 'milk' ? buildCarton() : kind === 'egg' ? buildEggProp() : buildButterProp();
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
    this.placeHeld(h); if (h.kind === 'milk') this.mouthW.copy(h.obj.localToWorld(h.mouth.clone()));
    if (!pour) { h.obj.rotation.z = Math.sin(h.time * 5) * (over ? 0.06 : 0.02); return; }
    if (want && Math.abs(h.tilt) > Math.abs(h.TH) * 0.72) {
      if (!h.started) { h.started = true; o.onStart && o.onStart(); }
      h.prog = Math.min(1, h.prog + dt * o.rate / o.amount);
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
      if (obj.position.y <= ly) { obj.position.y = ly; if (bounces < 1) { bounces++; vy = -vy * 0.3; } else { vy = 0; settle = 0.001; } }
      return t > 3;
    }, finish() { f.dispose(obj); } });
    return true;
  }
}
