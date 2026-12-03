// 꾸미기 레이어: 빵 표면의 삼각형 + 무게중심좌표에 바인딩된 3D 장식물들.
//  - 펜: 표면 접촉점들을 CatmullRomCurve3 로 보간 → TubeGeometry (표면 법선 방향으로 반지름의 절반만큼 띄워 떠 있지도, 묻히지도 않게)
//  - 토핑: 표면 법선에 맞춰 세워 놓는 3D 오브젝트(딸기/초콜릿 칩/블루베리)
//  - 스프링클/슈가파우더: 표면에 닿은 점마다 작은 입자 (InstancedMesh)
// 모든 것이 dough.group 의 자식이라 빵과 함께 회전/이동한다. 데이터(d.decor)는 반죽 데이터와 함께 저장된다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { IcingLayer } from './icing.js';
import { N as GRID_N, E as GRID_E, PX as GRID_PX } from '../sim/matfield.js';

export const PENS = {
  choco: { name: '초콜릿 펜', color: '#3A2113' },
  white: { name: '화이트 펜', color: '#F6EFE6' },
  strawberryPen: { name: '딸기 펜', color: '#F28CA5' },
  matchaPen: { name: '말차 펜', color: '#8DB85C' },
  cream: { name: '생크림', color: '#FFF3DA' },
  spatula: { name: '스패츌러', color: '#C8CDD6' },
};
export const CREAM_R = 0.11;          // 생크림 기본 반지름 (펜 0.045 보다 훨씬 두껍다)
export const PEN_R = 0.045;
export const SPRINKLE_COLORS = ['#F2678F', '#FFFFFF', '#FFD23F', '#5CC46A', '#FF9248', '#FFFFFF', '#F2678F', '#FFD23F'];   // 분홍·노랑·초록·흰색 위주의 선명한 컬러 스프링클(회색빛 가루 아님)
export const MAX_SPRINKLE = 5000, MAX_SUGAR = 12000;

// 경로를 일정 거리(h) 간격으로 재샘플 (끝점 포함)
function resamplePath(pts, h) {
  const out = [pts[0].clone()]; let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    let a = pts[i - 1], seg = a.distanceTo(pts[i]);
    while (acc + seg >= h) { const t = (h - acc) / seg; const p = a.clone().lerp(pts[i], t); out.push(p); a = p; seg = a.distanceTo(pts[i]); acc = 0; }
    acc += seg;
  }
  const last = pts[pts.length - 1]; if (out[out.length - 1].distanceTo(last) > h * 0.3) out.push(last.clone());
  return out;
}
function smoothPath(p, iters) {            // 끝점은 고정, 3점 가중 평균 (표면에서 거의 벗어나지 않는 약한 스무딩)
  for (let k = 0; k < iters; k++) { const q = p.map(v => v.clone()); for (let i = 1; i < p.length - 1; i++) q[i].copy(p[i - 1]).add(p[i + 1]).addScaledVector(p[i], 2).multiplyScalar(0.25); p = q; }
  return p;
}

// ───────── 생크림: 별 깍지로 짠 크림 ─────────
//  단면 = 8개의 둥근 골(별 모양), 경로를 따라 나선형으로 비틀려 세로 굴곡이 생긴다. 두께는 점마다 달라지고 끝은 뾰족하게 모인다.
const CREAM_K = 7, CREAM_M = 44;
function starTube(C, Rr, twistPer = 1.7) {
  const n = C.length, M = CREAM_M, T = [], Nn = [], Bn = [];
  for (let i = 0; i < n; i++) { const t = new THREE.Vector3().subVectors(C[Math.min(n - 1, i + 1)], C[Math.max(0, i - 1)]); if (t.lengthSq() < 1e-10) t.set(0, 1, 0); T.push(t.normalize()); }
  let nv = Math.abs(T[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0); nv = nv.sub(T[0].clone().multiplyScalar(nv.dot(T[0]))).normalize();
  for (let i = 0; i < n; i++) { nv = nv.sub(T[i].clone().multiplyScalar(nv.dot(T[i]))); if (nv.lengthSq() < 1e-8) nv.set(1, 0, 0); nv.normalize(); Nn.push(nv.clone()); Bn.push(new THREE.Vector3().crossVectors(T[i], nv)); }
  const pos = new Float32Array((n * M + 2) * 3), col = new Float32Array((n * M + 2) * 3), cHi = new THREE.Color('#FFF3DA'), cLo = new THREE.Color('#F7E8CB'), cc = new THREE.Color(); let s = 0;
  for (let i = 0; i < n; i++) {
    if (i) s += C[i].distanceTo(C[i - 1]);
    for (let j = 0; j < M; j++) {
      const th = j / M * Math.PI * 2, ph = CREAM_K * th + s * twistPer * 6, rib = Math.cos(ph), r = Rr[i] * (1 + 0.06 * rib - 0.012 * Math.cos(2 * ph)), o = (i * M + j) * 3, c = Math.cos(th) * r, sn = Math.sin(th) * r;
      pos[o] = C[i].x + Nn[i].x * c + Bn[i].x * sn; pos[o + 1] = C[i].y + Nn[i].y * c + Bn[i].y * sn; pos[o + 2] = C[i].z + Nn[i].z * c + Bn[i].z * sn;
      cc.copy(cLo).lerp(cHi, 0.5 + 0.5 * rib); col[o] = cc.r; col[o + 1] = cc.g; col[o + 2] = cc.b;
    }
  }
  const a0 = n * M, a1 = n * M + 1; pos.set([C[0].x - T[0].x * Rr[0] * 0.15, C[0].y - T[0].y * Rr[0] * 0.15, C[0].z - T[0].z * Rr[0] * 0.15], a0 * 3); pos.set([C[n - 1].x, C[n - 1].y, C[n - 1].z], a1 * 3); col.set([0.97, 0.93, 0.85], a0 * 3); col.set([1, 0.97, 0.9], a1 * 3);
  const idx = [];
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + (j + 1) % M, c2 = (i + 1) * M + j, e = (i + 1) * M + (j + 1) % M; idx.push(a, b, c2, b, e, c2); }
  for (let j = 0; j < M; j++) { idx.push(a0, (j + 1) % M, j); idx.push(a1, (n - 1) * M + j, (n - 1) * M + (j + 1) % M); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
let _creamMat = null;
const creamMat = () => _creamMat || (_creamMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.55, emissive: '#3b2f1d', emissiveIntensity: 0.2 }));
// 한 번 누르기/길게 누르기: 위로 쌓이며 층이 겹치고 끝이 뾰족한 도폴(소용돌이 모양). k 가 클수록(오래 누를수록) 높고 풍성하다.
function creamDollop(p, nrm, k) {
  const R = CREAM_R * (1.3 + 0.45 * (k - 1)), H = CREAM_R * (1.45 + 2.3 * (k - 1)), steps = 26, C = [], Rr = [], up = nrm.clone().normalize(), side = new THREE.Vector3(1, 0, 0).sub(up.clone().multiplyScalar(up.x)).normalize();
  for (let j = 0; j <= steps; j++) {
    const t = j / steps, tip = Math.max(0, (t - 0.7) / 0.3), bulge = 1 + 0.16 * Math.sin(Math.min(1, t / 0.5) * Math.PI);        // 통통하게 부푼 몸통(아래 70%) + 위 30% 에서만 둥글게 모이는 끝
    C.push(p.clone().addScaledVector(up, R * 0.4 + H * t).addScaledVector(side, R * 0.22 * tip * tip));
    Rr.push(Math.max(0.025, R * bulge * (1 - 0.1 * t) * (1 - 0.86 * Math.pow(tip, 1.3)) * (1 + 0.045 * Math.sin(t * 13))));       // 층이 살짝 겹친 부드러운 단
  }
  return starTube(C, Rr, 1.5);
}
// 드래그: 경로를 따라 두께(k)가 달라지는 별 단면 튜브. 끝은 위로 말리며 뾰족하게 모인다.
function creamRibbon(pts) {
  const raw = pts.map(q => ({ p: new THREE.Vector3(...q.p), n: new THREE.Vector3(...q.n), k: q.k })), step = 0.03, S = [raw[0]]; let acc = 0;
  for (let i = 1; i < raw.length; i++) { let a = S[S.length - 1], seg = a.p.distanceTo(raw[i].p); while (acc + seg >= step) { const t = (step - acc) / seg; a = { p: a.p.clone().lerp(raw[i].p, t), n: a.n.clone().lerp(raw[i].n, t).normalize(), k: a.k + (raw[i].k - a.k) * t }; S.push(a); seg = a.p.distanceTo(raw[i].p); acc = 0; } acc += seg; }
  const last = raw[raw.length - 1]; if (S[S.length - 1].p.distanceTo(last.p) > step * 0.3) S.push(last);
  let C = S.map(q => q.p.clone().addScaledVector(q.n, CREAM_R * q.k * 0.5)); const Rr = S.map(q => CREAM_R * q.k);
  for (let it = 0; it < 2; it++) C = C.map((c, i) => (i && i < C.length - 1) ? C[i - 1].clone().add(C[i + 1]).addScaledVector(c, 2).multiplyScalar(0.25) : c);
  const m = C.length, dir = C[m - 1].clone().sub(C[Math.max(0, m - 3)]).normalize(), nl = S[m - 1].n, rl = Rr[m - 1];
  for (const [f, rf, lift] of [[0.45, 0.82, 0.22], [0.9, 0.52, 0.5], [1.15, 0.2, 0.7]]) { C.push(C[m - 1].clone().addScaledVector(dir, rl * f * 0.6).addScaledVector(nl, rl * lift)); Rr.push(rl * rf); }     // 끝: 뾰족하게
  return starTube(C, Rr, 1.7);
}

let uid = 1;
export const newDecorId = () => uid++;

const colorize = (geo, hex) => {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo;
};
const plain = geo => { const g = geo.index ? geo.toNonIndexed() : geo; return g; };

// 딸기: 라트로 라이즈 프로파일 + 씨앗 + 꼭지 잎 (정점색 병합 → 오브젝트당 1 드로우콜)
function strawberryGeo() {
  const prof = [[0, 0], [0.025, 0], [0.08, 0.06], [0.15, 0.15], [0.19, 0.26], [0.18, 0.34], [0.12, 0.4], [0, 0.41]];
  const body = colorize(plain(new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], p[1])), 14)), '#D8334A');
  const parts = [body];
  const radiusAt = y => { for (let i = 0; i < prof.length - 1; i++) if (y >= prof[i][1] && y <= prof[i + 1][1]) { const t = (y - prof[i][1]) / (prof[i + 1][1] - prof[i][1]); return prof[i][0] + (prof[i + 1][0] - prof[i][0]) * t; } return 0; };
  for (let k = 0; k < 18; k++) {
    const y = 0.07 + ((k * 0.618) % 1) * 0.27, a = k * 2.4, r = radiusAt(y) + 0.003;
    const s = new THREE.SphereGeometry(0.012, 5, 4); s.scale(1, 1.5, 1); s.translate(Math.cos(a) * r, y, Math.sin(a) * r); parts.push(colorize(plain(s), '#F4D35E'));
  }
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * Math.PI * 2, leaf = new THREE.ConeGeometry(0.035, 0.11, 4); leaf.rotateZ(Math.PI / 2 + 0.5); leaf.translate(0.06, 0, 0); leaf.rotateY(a); leaf.translate(0, 0.405, 0); parts.push(colorize(plain(leaf), '#4E9A3A'));
  }
  const stem = new THREE.CylinderGeometry(0.012, 0.016, 0.07, 6); stem.translate(0, 0.45, 0); parts.push(colorize(plain(stem), '#4E9A3A'));
  parts.forEach(p => { p.deleteAttribute('uv'); });
  return mergeGeometries(parts);
}
function chipGeo() {   // 실제 초코칩: 평평한 바닥 + 뾰족하게 올라가는 물방울 모양, 7각 면
  const g = new THREE.LatheGeometry([[0, 0], [0.07, 0], [0.066, 0.02], [0.042, 0.06], [0.014, 0.096], [0, 0.108]].map(p => new THREE.Vector2(p[0], p[1])), 7); g.computeVertexNormals(); return g;
}
// 블루베리: 살짝 납작한 알 + 위쪽의 왕관 모양 꼭지. 윗면에는 하얀 분(bloom)이 은은하게 돈다 (정점색 병합 → 1 드로우콜)
function blueberryGeo() {
  const R = 0.085, body = new THREE.SphereGeometry(R, 16, 12); body.scale(1, 0.9, 1);
  const b = plain(body), p = b.attributes.position, col = new Float32Array(p.count * 3), deep = new THREE.Color('#27305C'), bloom = new THREE.Color('#6F7FB4'), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = Math.min(1, Math.max(0, 0.35 + y / R * 0.35 + Math.sin(x * 71) * Math.sin(z * 63) * 0.3)); c.copy(deep).lerp(bloom, k); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  b.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const parts = [b], ring = new THREE.TorusGeometry(0.022, 0.007, 6, 12); ring.rotateX(Math.PI / 2); ring.translate(0, R * 0.885, 0); parts.push(colorize(plain(ring), '#1B2142'));
  for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2, tip = new THREE.ConeGeometry(0.008, 0.024, 4); tip.rotateZ(-0.7); tip.translate(0.027, R * 0.9 + 0.006, 0); tip.rotateY(a); parts.push(colorize(plain(tip), '#1B2142')); }
  parts.forEach(q => { q.deleteAttribute('uv'); });
  return mergeGeometries(parts);
}

const TOPPING = {
  strawberry: { geo: strawberryGeo(), mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), lift: 0.11, tilt: [0.55, 0.95], scale: [0.9, 0.9], rest: true, sink: 0.03 },
  chip: { geo: chipGeo(), mat: new THREE.MeshStandardMaterial({ color: '#3B2316', roughness: 0.4, flatShading: true }), lift: -0.01, tilt: [0, 0.3], scale: [1.1, 1.4] },
  blueberry: { geo: blueberryGeo(), mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), lift: 0.064, tilt: [0, 0.55], scale: [0.95, 1.12] },
};
export const TOPPING_KEYS = Object.keys(TOPPING);
export const rand = (a, b) => a + Math.random() * (b - a);
export function randomItem(type) { const t = TOPPING[type]; if (type === 'strawberry') return { yaw: 0, tilt: 0, scale: t.scale[0] }; return { yaw: rand(0, 6.283), tilt: rand(t.tilt[0], t.tilt[1]), scale: rand(t.scale[0], t.scale[1]) }; }

const UP = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

export class DecorLayer {
  constructor(dm) {
    this.dm = dm; this.group = new THREE.Group(); dm.group.add(this.group);
    this.map = new Map(); this.penMats = {};
    this.sprMesh = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.009, 0.042, 2, 6), new THREE.MeshStandardMaterial({ roughness: 0.6 }), MAX_SPRINKLE);
    this.sugMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 5, 4), new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 1 }), MAX_SUGAR);
    for (const m of [this.sprMesh, this.sugMesh]) { m.count = 0; m.frustumCulled = false; m.castShadow = false; this.group.add(m); }
    this.sprMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPRINKLE * 3), 3);
    this.dustSig = '';
    this.bag = this.makeBag(); this.cbag = this.makeCreamBag(); this.sbag = this.makeSpatula(); this.icing = new IcingLayer(this.group);
  }
  // 아이싱 스패츌러: 길고 납작한 스테인리스 헤드(끝이 둥글다) + 어두운 나무 손잡이. 끝(원점)이 접촉점, 몸통은 +Y 방향.
  makeSpatula() {
    const g = new THREE.Group(); g.visible = false; const W = 0.24, L = 0.74;
    const sh = new THREE.Shape(); sh.moveTo(-W / 2, W / 2); sh.absarc(0, W / 2, W / 2, Math.PI, Math.PI * 2, false); sh.lineTo(W / 2 * 0.86, L); sh.lineTo(-W / 2 * 0.86, L); sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.014, bevelEnabled: false }); geo.translate(0, 0, -0.007);
    const steel = new THREE.MeshStandardMaterial({ color: '#E8ECF2', roughness: 0.28, metalness: 0.12, emissive: '#3a4048', emissiveIntensity: 0.3 }), wood = new THREE.MeshStandardMaterial({ color: '#4A2C1A', roughness: 0.6 });
    const blade = new THREE.Mesh(geo, steel), neck = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.16, 8), steel); neck.position.y = 0.07;
    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.04, 0.07, 10), steel); ferrule.position.y = 0.17;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.44, 12), wood); handle.position.y = 0.42; const cap = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), wood); cap.position.y = 0.64;
    const hg = new THREE.Group(); hg.position.y = L - 0.02; hg.rotation.x = 0.62; hg.add(neck, ferrule, handle, cap);        // 금속 헤드는 크림 표면에 납작하게, 목·손잡이는 위로 꺾여 올라가 작업 영역을 가리지 않는다
    g.add(blade, hg); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); this.group.add(g);
    return { g, target: new THREE.Vector3(), qt: new THREE.Quaternion(), shown: false };
  }
  // 스패츌러 배치: 넓은 면이 표면을 향하고 손잡이는 표면 바깥·화면 오른쪽 위로. 방향은 카메라 기준으로 고정(좌우 뒤집기 없음)
  spatulaAxis(n, cam) {
    cam.updateMatrixWorld(); const inv = this.dm.group.quaternion.clone().invert(), R = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), U = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    const want = R.multiplyScalar(0.78).addScaledVector(U, 0.62).applyQuaternion(inv), t = want.addScaledVector(n, -want.dot(n));
    if (t.lengthSq() < 0.04) { t.setFromMatrixColumn(cam.matrixWorld, 0).applyQuaternion(inv); t.addScaledVector(n, -t.dot(n)); }
    return t.normalize();
  }
  // p,n: 접촉점(로컬)과 표면 법선. targets: 헤드가 파고들면 안 되는 표면들. 헤드의 여러 지점에서 최상단 표면을 재어 그 위에 올린다
  placeSpatula(p, n, cam, targets) {
    for (const o of [this.bag, this.cbag]) { o.shown = false; o.g.visible = false; }
    const b = this.sbag, first = !b.shown;
    if (first || !b.n) b.n = n.clone(); else b.n.lerp(n, 0.25).normalize();                      // 법선은 부드럽게 따라간다(작은 굴곡에 급회전하지 않음)
    const nn = b.n.clone(), tan = this.spatulaAxis(nn, cam), side = new THREE.Vector3().crossVectors(tan, nn).normalize(), RISE = 0.16, ax = tan.clone().addScaledVector(nn, RISE).normalize();
    // 헤드가 덮는 범위 안의 표면 정점(케이크·짜 놓은 크림·펴 바른 크림) 중 가장 높은 곳 위에 올린다. 광선 검사 대신 정점만 훑어 가볍다
    let need = 0.012;
    const scan = (A, alpha) => {
      for (let i = 0, v = 0; i < A.length; i += 3, v++) {
        const rx = A[i] - p.x, ry = A[i + 1] - p.y, rz = A[i + 2] - p.z; if (rx * rx + ry * ry + rz * rz > 0.75 || (alpha && alpha[v] <= 0.5)) continue;
        const u = rx * tan.x + ry * tan.y + rz * tan.z, w = rx * side.x + ry * side.y + rz * side.z; if (u < -0.14 || u > 0.48 || w < -0.125 || w > 0.125) continue;
        const h = rx * nn.x + ry * nn.y + rz * nn.z - u * RISE + 0.016; if (h > need) need = h;                  // 그 지점의 표면 높이 - 칼날이 그 지점에서 이미 올라가 있는 높이
      }
    };
    scan(this.dm.arr);
    for (const m of targets) { if (m === this.dm.mesh || m === this.plate) continue; scan(m.geometry.attributes.position.array, m === this.icing.mesh ? this.icing.S.alpha : null); }
    need = Math.min(need, 0.85); b.h = first || need > b.h ? need : b.h + (need - b.h) * 0.3;      // 올라갈 때는 즉시(관통 방지), 내려갈 때는 부드럽게
    const origin = p.clone().addScaledVector(nn, b.h).addScaledVector(ax, -0.13);                   // 모델 원점 = 헤드 끝. 끝에서 0.13 지점의 아랫면이 접촉 기준
    const z = nn.clone().addScaledVector(ax, -nn.dot(ax)).normalize(), x = new THREE.Vector3().crossVectors(ax, z), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, ax, z));
    b.target.copy(origin); b.qt.copy(q); b.axis = ax; b.g.position.copy(origin); if (first) b.g.quaternion.copy(q); else b.g.quaternion.slerp(q, 0.5);
    b.shown = true; b.g.visible = true; return ax;
  }
  // ── 짜 놓은 크림의 눌림: e.flat 에 표시된 칸의 정점만 두께층 바로 아래로 내린다(나머지는 원래 모양 그대로) ──
  creamStates(entries) {
    const out = [];
    for (const e of entries) {
      if (e.kind !== 'cream' || e.surf === 'plate' || e.absorbedBy) continue; const rec = this.map.get(e.id); if (!rec) continue; const geo = rec.obj.children[0].geometry;
      out.push({ e, h: this.icing.creamHeights(geo.userData.orig), flat: e.flat ? { ...e.flat } : {}, touched: false });
    }
    return out;
  }
  pressCream(e, mesh) {
    const geo = mesh.geometry, pos = geo.attributes.position.array, orig = geo.userData.orig, ic = this.icing; if (!orig) return;
    if (!e.flat && !geo.userData.pressed) return;
    let changed = false;                                                          // 실제로 달라진 경우에만 GPU 로 다시 올린다
    const down = geo.userData.down || (geo.userData.down = new Uint8Array(pos.length / 3));
    for (let v = 0; v < pos.length; v += 3) {
      let y = orig[v + 1]; down[v / 3] = 0;
      if (e.flat) { const i = Math.round((orig[v] + GRID_E) / GRID_PX - 0.5), j = Math.round((orig[v + 2] + GRID_E) / GRID_PX - 0.5), p = j * GRID_N + i; if (e.flat[p] && ic.steep(p)) down[v / 3] = 2; else if (e.flat[p]) { down[v / 3] = 1; const c = ic.C[p], top = ic.base[p] + (c > 0.012 ? c - 0.01 : -0.03); if (y > top) y = Math.fround(top); } }
      if (pos[v + 1] !== y) { pos[v + 1] = y; changed = true; }
    }
    // 완전히 눌린 삼각형은 펴 바른 면이 대신한다 → 그리지 않는다(윗면·아랫면이 겹쳐 납작해지며 검게 보이던 조각 제거)
    if (geo.index) {
      const I = geo.index.array, O = geo.userData.index || (geo.userData.index = I.slice());
      for (let i = 0; i < O.length; i += 3) {
        const gone = (down[O[i]] && down[O[i + 1]] && down[O[i + 2]]) || down[O[i]] === 2 || down[O[i + 1]] === 2 || down[O[i + 2]] === 2,      // 옆면에서 눌린 크림은 펴 바른 면에 흡수(아래로 늘어지지 않게)
           a = gone ? 0 : O[i], b = gone ? 0 : O[i + 1], c = gone ? 0 : O[i + 2];
        if (I[i] !== a || I[i + 1] !== b || I[i + 2] !== c) { I[i] = a; I[i + 1] = b; I[i + 2] = c; changed = true; geo.index.needsUpdate = true; }
      }
    }
    geo.userData.pressed = !!e.flat; if (!changed) return; geo.attributes.position.needsUpdate = true; geo.computeBoundingSphere();      // 법선은 짜 놓은 원래 값을 유지(눌린 면의 법선이 상쇄되어 검게 보이는 것 방지)
  }
  applyPress(entries) { for (const e of entries) { if (e.kind !== 'cream') continue; const rec = this.map.get(e.id); if (rec) this.pressCream(e, rec.obj.children[0]); } }
  // 생크림 짤주머니: 아이보리 주머니 + 은색 별 모양 깍지 (끝이 접촉점)
  makeCreamBag() {
    const g = new THREE.Group(); g.visible = false;
    const pouchMat = new THREE.MeshStandardMaterial({ color: '#FBF5E8', roughness: 0.6 }), silver = new THREE.MeshStandardMaterial({ color: '#E3E7EE', roughness: 0.3, metalness: 0.15, emissive: '#3a4048', emissiveIntensity: 0.3, flatShading: true });
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.034, 0.24, 14), pouchMat); cone.position.y = 0.16;
    const pouch = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), pouchMat); pouch.scale.set(0.14, 0.18, 0.1); pouch.position.y = 0.37;
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.05, 0.075, 8), silver); noz.position.y = 0.04;
    const star = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.012, 8), silver); star.position.y = 0.004;
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 6, 14), new THREE.MeshStandardMaterial({ color: '#C9A06A', roughness: 0.6 })); tie.rotation.x = Math.PI / 2; tie.position.y = 0.095;
    g.add(cone, pouch, noz, star, tie); g.scale.setScalar(1.15); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); this.group.add(g);
    return { g, target: new THREE.Vector3(), qt: new THREE.Quaternion(), shown: false };
  }
  // 초콜릿 펜을 쓸 때 포인터(접촉점)를 따라다니는 작은 3D 짤주머니: 끝이 접촉점, 위로 갈수록 넓어지는 주머니
  makeBag() {
    const g = new THREE.Group(); g.visible = false;
    const pouchMat = new THREE.MeshStandardMaterial({ color: '#F6F3EC', roughness: 0.55 }), tipMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.016, 0.26, 14), pouchMat); cone.position.y = 0.13;
    const pouch = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), pouchMat); pouch.scale.set(0.13, 0.17, 0.09); pouch.position.y = 0.34;
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.016, 0.1, 12), tipMat); nozzle.position.y = 0.05;   // 펜 색이 비치는 노즐
    g.add(cone, pouch, nozzle); g.scale.setScalar(1.12); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); this.group.add(g);
    return { g, pouchMat, tipMat, target: new THREE.Vector3(), qt: new THREE.Quaternion(), shown: false };
  }
  // 펜/짤주머니: 끝(노즐/펜촉)이 접촉점, 몸통은 "카메라 화면 기준" 우상단 바깥(약 50°)으로 비스듬히 → 그리는 부분을 가리지 않는다.
  //  화면 오른쪽 가장자리에 가까워지면 왼쪽 위로 방향을 바꾼다(히스테리시스로 흔들림 없음).
  bagAxis(p, n, cam, flat = false) {
    if (!cam) return _v.copy(n).multiplyScalar(0.75).add(new THREE.Vector3(0, 0.2, 0.75)).normalize();
    cam.updateMatrixWorld(); const R = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), U = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1), F = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2);   // F: 카메라 쪽(뒤)
    const wp = p.clone(); this.dm.group.localToWorld(wp); const nx = wp.project(cam).x; if (this.flip === undefined) this.flip = 1; if (this.flip > 0 && nx > 0.5) this.flip = -1; else if (this.flip < 0 && nx < 0.25) this.flip = 1;
    const ang = 50 * Math.PI / 180, ax = R.multiplyScalar(Math.cos(ang) * this.flip).addScaledVector(U, Math.sin(ang)).addScaledVector(F, 0.12);
    const ln = this.dm.group.quaternion.clone().invert(); ax.normalize().applyQuaternion(ln);                  // 월드 방향 → 빵(회전하는 그룹) 로컬
    if (flat) { ax.addScaledVector(n, -ax.dot(n)).normalize().addScaledVector(n, 0.17).normalize(); return ax; }          // 스패츌러: 표면에 거의 눕힘(약 10°)
    if (ax.dot(n) < 0.2) ax.addScaledVector(n, 0.2 - ax.dot(n)).normalize(); return ax;
  }
  showBag(p, n, color, cream = false, cam = null, lift = 0) {
    const b = cream ? this.cbag : this.bag; for (const o of [this.bag, this.cbag, this.sbag]) if (o !== b) { o.shown = false; o.g.visible = false; }
    if (!cream) b.tipMat.color.set(color);
    b.target.copy(p).addScaledVector(n, cream ? 0.01 + lift : PEN_R * 0.5);                                   // 크림이 쌓이면 노즐도 쌓인 높이만큼 올라간다
    const axis = this.bagAxis(p, n, cam); b.qt.setFromUnitVectors(UP, axis); if (!b.shown) { b.g.position.copy(b.target); b.g.quaternion.copy(b.qt); b.shown = true; b.g.visible = true; }
  }
  hideBag() { for (const b of [this.bag, this.cbag, this.sbag]) { b.shown = false; b.g.visible = false; } }
  update(dt) { this.icing.flush(); if (this.pressRev !== this.icing.rev && this.entries) { this.pressRev = this.icing.rev; this.applyPress(this.entries); } for (const b of [this.bag, this.cbag, this.sbag]) if (b.shown) { b.g.position.lerp(b.target, 1 - Math.exp(-30 * dt)); b.g.quaternion.slerp(b.qt, 1 - Math.exp(-14 * dt)); } }
  // 생크림 위에 다시 짜거나 토핑을 올릴 수 있도록, 크림 메시도 레이캐스트 대상
  creamMeshes(exId = -1) { const out = []; for (const [id, rec] of this.map) if (rec.cream && id !== exId) rec.obj.traverse(o => { if (o.isMesh) out.push(o); }); if (this.icing.mesh.visible) out.push(this.icing.mesh); return out; }       // 펴 바른 크림 면도 레이캐스트 대상(그 위에 짜기·토핑·펜)
  // 히트 → 위치/법선(로컬). 빵 표면이면 삼각형 바인딩(정확한 부드러운 법선), 크림이면 히트 지점/면 법선.
  hitInfo(hit) {
    if (this.plate && hit.object === this.plate) {                                                       // 케이크가 놓인 판: 실제 판 표면(평면) 위의 점, 법선은 판 윗면
      const p = this.dm.group.worldToLocal(hit.point.clone()), n = new THREE.Vector3(0, 1, 0).transformDirection(new THREE.Matrix4().copy(this.dm.group.matrixWorld).invert()).normalize(); return { bind: null, p, n, onCream: false, plate: true };
    }
    if (hit.object === this.dm.mesh) { const bind = this.bindHit(hit), s = this.surface(bind); return { bind, p: s.p.clone(), n: s.n.clone(), onCream: false }; }
    const p = this.dm.group.worldToLocal(hit.point.clone()), n = hit.face.normal.clone().normalize(); return { bind: null, p, n, onCream: true };
  }

  undoIcing(e, decor) { if (e.flatBefore) for (const x of decor) if (x.id in e.flatBefore) { if (e.flatBefore[x.id]) x.flat = { ...e.flatBefore[x.id] }; else delete x.flat; }      // 눌린 짜 놓은 크림 모양 복원
    if (e.smear) for (const x of decor) if (e.smear[x.id]) { x.pts = JSON.parse(JSON.stringify(e.smear[x.id])); x.ver = (x.ver || 0) + 1; }      // 판 위 크림을 밀어 편 것도 되돌린다
    this.icing.restore(e.before); for (const x of decor) if (x.absorbedBy === e.id) { delete x.absorbedBy; x.ver = (x.ver || 0) + 1; } }      // 펴 바르기 되돌리기: 두께·결 복원 + 흡수했던 크림 되살리기
  // 레이캐스트 히트 → 표면 삼각형 바인딩
  bindHit(hit) {
    const A = this.dm.arr, f = hit.face, loc = this.dm.group.worldToLocal(hit.point.clone());
    const tri = this._tri || (this._tri = new THREE.Triangle()), bc = this._bc || (this._bc = new THREE.Vector3());
    tri.a.set(A[f.a * 3], A[f.a * 3 + 1], A[f.a * 3 + 2]); tri.b.set(A[f.b * 3], A[f.b * 3 + 1], A[f.b * 3 + 2]); tri.c.set(A[f.c * 3], A[f.c * 3 + 1], A[f.c * 3 + 2]);
    tri.getBarycoord(loc, bc);
    const w = [Math.max(0, bc.x), Math.max(0, bc.y), Math.max(0, bc.z)], s = w[0] + w[1] + w[2] || 1;
    return { a: f.a, b: f.b, c: f.c, w: w.map(v => v / s) };
  }
  // 바인딩 → 현재 표면의 위치/법선 (로컬 좌표)
  surface(b, p = new THREE.Vector3(), n = new THREE.Vector3()) {
    if (b.local) { p.set(...b.local.p); n.set(...b.local.n).normalize(); return { p, n }; }                   // 크림 위에 찍은 점(빵 삼각형 바인딩 없음)
    const A = this.dm.arr, N = this.dm.geo.attributes.normal.array, w = b.w, a = b.a * 3, bb = b.b * 3, c = b.c * 3;
    p.set(w[0] * A[a] + w[1] * A[bb] + w[2] * A[c], w[0] * A[a + 1] + w[1] * A[bb + 1] + w[2] * A[c + 1], w[0] * A[a + 2] + w[1] * A[bb + 2] + w[2] * A[c + 2]);
    n.set(w[0] * N[a] + w[1] * N[bb] + w[2] * N[c], w[0] * N[a + 1] + w[1] * N[bb + 1] + w[2] * N[c + 1], w[0] * N[a + 2] + w[1] * N[bb + 2] + w[2] * N[c + 2]).normalize();
    return { p, n };
  }

  penMat(color) { return this.penMats[color] || (this.penMats[color] = new THREE.MeshStandardMaterial({ color, roughness: 0.32 })); }
  buildStroke(e) {
    const g = new THREE.Group(), mat = this.penMat(e.color), r = e.r;
    const pts = [];
    const lift = e.color === PENS.choco.color ? 1.2 : 0.5;      // 초콜릿 펜은 한 층 위: 그린 순서와 상관없이 딸기 펜 위에 보인다
    for (const b of e.pts) { const s = this.surface(b); const p = s.p.clone().addScaledVector(s.n, r * lift); if (!pts.length || pts[pts.length - 1].distanceTo(p) > 1e-4) pts.push(p); }
    const cap = p => { const m = new THREE.Mesh(this.capGeo || (this.capGeo = new THREE.SphereGeometry(1, 10, 8)), mat); m.position.copy(p); m.scale.setScalar(r * 1.04); m.castShadow = true; g.add(m); };
    if (pts.length === 1) { cap(pts[0]); return g; }
    const sm = smoothPath(resamplePath(pts, 0.045), 2); if (sm.length < 2) { cap(pts[0]); return g; }      // 일정 간격 재샘플 + 스무딩
    const curve = new THREE.CatmullRomCurve3(sm, false, 'centripetal'), len = curve.getLength();
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.min(1500, Math.max(8, Math.round(len / 0.025))), r, 12, false), mat); tube.castShadow = true; g.add(tube);   // 일정한 굵기의 부드러운 입체 곡선
    cap(sm[0]); cap(sm[sm.length - 1]);                                                                       // 시작/끝점을 둥글게
    return g;
  }
  buildCream(e) {
    const g = new THREE.Group(), pts = e.pts; let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].p[0] - pts[i - 1].p[0], pts[i].p[1] - pts[i - 1].p[1], pts[i].p[2] - pts[i - 1].p[2]);
    let geo; if (pts.length < 3 || len < 0.07) { let kmax = 1; for (const q of pts) kmax = Math.max(kmax, q.k); geo = creamDollop(new THREE.Vector3(...pts[0].p), new THREE.Vector3(...pts[0].n), kmax); } else geo = creamRibbon(pts);
    geo.userData.orig = geo.attributes.position.array.slice(); const m = new THREE.Mesh(geo, creamMat()); m.castShadow = true; m.receiveShadow = true; g.add(m); this.pressCream(e, m); return g;
  }
  buildItem(e) {
    const t = TOPPING[e.type], m = new THREE.Mesh(t.geo, t.mat), s = e.local ? { p: new THREE.Vector3(...e.local.p), n: new THREE.Vector3(...e.local.n).normalize() } : this.surface(e.bind); m.castShadow = true;
    m.scale.setScalar(e.scale);
    if (t.rest && e.out) {                                                       // 딸기: 배치 순간 확정된 방향(out=케이크 바깥쪽, tilt=눕는 정도). 꼭지(잎)는 안쪽, 뾰족한 끝은 바깥쪽을 향한다
      const n = s.n, tin = new THREE.Vector3(-e.out[0], 0, -e.out[1]); tin.addScaledVector(n, -tin.dot(n)); const tl = tin.length(), a = n.clone();
      if (tl > 1e-3 && e.tilt > 0.01) { tin.divideScalar(tl); a.multiplyScalar(Math.cos(e.tilt)).addScaledVector(tin, Math.sin(e.tilt)).normalize(); }
      m.quaternion.setFromUnitVectors(UP, a);
      const sm = t.samples || (t.samples = (() => { const p = t.geo.attributes.position, st = Math.max(1, Math.floor(p.count / 500)), o = []; for (let i = 0; i < p.count; i += st) o.push(new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i))); return o; })());
      let mn = 1e9; const w = new THREE.Vector3(); for (const v of sm) { w.copy(v).applyQuaternion(m.quaternion); const h = w.dot(n); if (h < mn) mn = h; }      // 표면 법선 기준 가장 낮은 점이 크림/케이크 표면에 닿는다
      m.position.copy(s.p).addScaledVector(n, -(mn + t.sink) * e.scale); return m;
    }
    _q.setFromUnitVectors(UP, s.n); _q2.setFromEuler(_e.set(e.tilt, e.yaw, 0, 'YXZ'));   // 법선 정렬 후 방위(yaw)·기울기(tilt)
    m.quaternion.copy(_q).multiply(_q2);
    if (t.rest) {                                                                // 딸기: 회전 후 가장 낮은 점이 표면에 닿도록(살짝 눌리게) 배치 — 공중에 뜨지 않는다
      const sm = t.samples || (t.samples = (() => { const p = t.geo.attributes.position, st = Math.max(1, Math.floor(p.count / 500)), o = []; for (let i = 0; i < p.count; i += st) o.push(new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i))); return o; })());
      let mn = 1e9; for (const v of sm) { _v.copy(v).applyQuaternion(_q2); if (_v.y < mn) mn = _v.y; }
      m.position.copy(s.p).addScaledVector(s.n, -(mn + t.sink) * e.scale);
    } else m.position.copy(s.p).addScaledVector(s.n, t.lift * e.scale);
    return m;
  }
  dispose(obj) { obj.traverse(o => { if (o.isMesh && o.geometry && o.geometry !== this.capGeo && !Object.values(TOPPING).some(t => t.geo === o.geometry)) o.geometry.dispose(); }); }

  sync(entries) {
    this.entries = entries;
    const live = new Set();
    for (const e of entries) {
      if (e.kind === 'dust' || e.kind === 'icing' || e.absorbedBy) continue; live.add(e.id);
      let rec = this.map.get(e.id);
      if (rec && rec.ver !== e.ver) { this.group.remove(rec.obj); this.dispose(rec.obj); rec = null; }
      if (!rec) { const obj = e.kind === 'stroke' ? this.buildStroke(e) : e.kind === 'cream' ? this.buildCream(e) : this.buildItem(e); this.group.add(obj); rec = { obj, ver: e.ver, cream: e.kind === 'cream' }; this.map.set(e.id, rec); }
    }
    for (const [id, rec] of this.map) if (!live.has(id)) { this.group.remove(rec.obj); this.dispose(rec.obj); this.map.delete(id); }
    if (!entries.some(e => e.kind === 'icing') && this.icing.mass > 1e-3) this.icing.reset();               // 꾸미기 초기화: 펴 바른 크림도 함께 초기화
    this.syncDust(entries);
  }
  // 가루(스프링클)를 생크림(짜 놓은 것 + 펴 바른 것) 위로 올리는 함수를 만든다. 윗면: 크림 높이 격자, 옆면: 법선 방향 광선
  creamLift() {
    const meshes = this.creamMeshes(); if (!meshes.length) return null;
    const CELL = 0.02, SIZE = 6, W = Math.round(SIZE / CELL), top = this.topGrid || (this.topGrid = new Float32Array(W * W)); top.fill(-1);
    for (const m of meshes) {
      const A = m.geometry.attributes.position.array, I = m.geometry.index.array, count = Math.min(I.length, m.geometry.drawRange.count);
      for (let t = 0; t < count; t += 3) {
        const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ax = A[a], az = A[a + 2], bx = A[b], bz = A[b + 2], cx = A[c], cz = A[c + 2], det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(det) < 1e-10) continue;
        const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) + SIZE / 2) / CELL - 0.5)), i1 = Math.min(W - 1, Math.floor((Math.max(ax, bx, cx) + SIZE / 2) / CELL - 0.5)), j0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) + SIZE / 2) / CELL - 0.5)), j1 = Math.min(W - 1, Math.floor((Math.max(az, bz, cz) + SIZE / 2) / CELL - 0.5));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const x = (i + 0.5) * CELL - SIZE / 2, z = (j + 0.5) * CELL - SIZE / 2, l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det; if (l1 < -0.01 || l2 < -0.01 || l1 + l2 > 1.01) continue;
          const y = l1 * A[a + 1] + l2 * A[b + 1] + (1 - l1 - l2) * A[c + 1]; if (y > top[j * W + i]) top[j * W + i] = y;
        }
      }
    }
    const ray = this.liftRay || (this.liftRay = new THREE.Raycaster()), o = new THREE.Vector3(), d = new THREE.Vector3();
    return (p, n) => {
      if (n.y >= 0.12) { const i = Math.floor((p.x + SIZE / 2) / CELL), j = Math.floor((p.z + SIZE / 2) / CELL); if (i > 0 && j > 0 && i < W - 1 && j < W - 1) { let h = -1; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) h = Math.max(h, top[(j + dj) * W + i + di]); if (h > p.y - 0.01) p.y = Math.max(p.y, h); } return; }
      this.group.updateMatrixWorld(true); o.copy(p).addScaledVector(n, 0.7).applyMatrix4(this.group.matrixWorld); d.copy(n).negate().transformDirection(this.group.matrixWorld); ray.set(o, d); ray.far = 0.71;
      const hit = ray.intersectObjects(meshes, false)[0]; if (hit) p.copy(this.group.worldToLocal(hit.point.clone()));
    };
  }
  syncDust(entries) {
    let sig = ''; for (const e of entries) if (e.kind === 'dust') sig += e.id + ':' + e.items.length + ',';
    const has = sig !== '';
    if (has) { for (const e of entries) if (e.kind === 'cream' && !e.absorbedBy) sig += 'c' + e.id + ':' + e.ver + ','; sig += 'i' + this.icing.rev; }      // 크림이 바뀌면 그 위로 다시 올린다
    if (sig === this.dustSig) return; this.dustSig = sig;
    const lift = has ? this.creamLift() : null;
    let ns = 0, ng = 0; const col = new THREE.Color();
    for (const e of entries) {
      if (e.kind !== 'dust') continue;
      for (const it of e.items) {
        const s = this.surface(it.bind); if (lift) lift(s.p, s.n); _q.setFromUnitVectors(UP, s.n);
        if (e.type === 'sprinkle') {
          if (ns >= MAX_SPRINKLE) continue;
          _q2.setFromEuler(_e.set(Math.PI / 2, it.yaw, 0, 'YXZ')); _q.multiply(_q2);
          _v.copy(s.p).addScaledVector(s.n, 0.009); _s.set(1, 1, 1); _m.compose(_v, _q, _s); this.sprMesh.setMatrixAt(ns, _m);
          col.set(SPRINKLE_COLORS[it.ci % SPRINKLE_COLORS.length]); this.sprMesh.setColorAt(ns, col); ns++;
        } else {
          if (ng >= MAX_SUGAR) continue;
          _v.copy(s.p).addScaledVector(s.n, 0.004); const z = 0.011 * it.scale; _s.set(z, z * 0.55, z); _q2.setFromEuler(_e.set(0, it.yaw, 0)); _q.multiply(_q2); _m.compose(_v, _q, _s); this.sugMesh.setMatrixAt(ng, _m); ng++;
        }
      }
    }
    this.sprMesh.count = ns; this.sugMesh.count = ng;
    this.sprMesh.instanceMatrix.needsUpdate = true; this.sugMesh.instanceMatrix.needsUpdate = true; if (this.sprMesh.instanceColor) this.sprMesh.instanceColor.needsUpdate = true;
  }
  counts() { return { sprinkle: this.sprMesh.count, sugar: this.sugMesh.count }; }
}
