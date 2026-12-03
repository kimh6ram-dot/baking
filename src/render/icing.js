// 아이싱(펴 바른 생크림) 레이어: 빵 윗면 위에 올라가는 "크림 두께 높이장" (80×80, 보존 이송).
//  - 짜 놓은 생크림(별 단면 메시)은 헤드가 실제로 지나간 칸만 눌려 그 부피가 이 높이장으로 옮겨진다(지나가지 않은 부분은 모양 그대로)
//  - 눌린 만큼의 크림은 칼날에 실려(load) 앞쪽에 얕게 쌓이고 빈 자리를 채운다. 새로 생기거나 사라지지 않는다
//  - 메시: 케이크 윗면 삼각형을 그대로(1회 세분화) 법선 방향으로 두께만큼 띄운다 → 가파른 옆면에서도 몸체가 뚫고 나오지 않는다. 두께가 없는 정점은 알파로 숨긴다.
//  - 하단 마감: 외곽선 가까운 띠는 격자 칸 값을 그대로 쓰지 않고, 외곽선 안쪽의 크림 양을 외곽선 방향으로 평균 내어 어디까지 내려올지 정한다(매끈한 경계)
//  - 스패츌러가 지나간 결: 별도 범프 캔버스에 진행 방향의 가는 선을 그린다 (문지를수록 선이 부드러워짐)
import * as THREE from 'three';
import { N, E, PX, AREA, GV } from '../sim/matfield.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const gi = x => (x + E) / PX - 0.5, cx = i => (i + 0.5) * PX - E;
export const COAT = 0.04;                // 여러 번 문질렀을 때 남는 매끈한 크림층 두께
const TALL = 0.22;                       // 짜 놓은 크림을 처음 눌렀을 때 한 칸에 남는 최대 두께
const PILE = 0.12;                       // 칼날 앞에 밀려 쌓이는 크림의 최대 두께
const BLADE_HALF = 0.125, BLADE_U0 = -0.04, BLADE_U1 = 0.17;      // 헤드가 크림에 닿는 영역(접촉점 기준, 칼날 축 방향 u0~u1, 반폭)
const WB = 0.17;                         // 하단 마감 띠의 폭(외곽선에서 안쪽으로의 수평 거리)
const CREAM_COL = new THREE.Color().setRGB(1, 244 / 255, 220 / 255, THREE.SRGBColorSpace), DEEP_COL = new THREE.Color().setRGB(1, 218 / 255, 189 / 255, THREE.SRGBColorSpace);

export class IcingLayer {
  constructor(parent) {
    const n = N * N; this.n = n; this.C = new Float32Array(n); this.T = new Float32Array(n); this.D = new Float32Array(n);
    this.base = new Float32Array(n); this.cover = new Uint8Array(n); this.baseKey = null; this.cen = [0, 0];
    const bc = this.bumpCanvas = document.createElement('canvas'); bc.width = bc.height = 512; this.bx = bc.getContext('2d'); this.bx.fillStyle = '#808080'; this.bx.fillRect(0, 0, 512, 512);
    const bump = this.bump = new THREE.CanvasTexture(bc); bump.generateMipmaps = true;
    this.geo = new THREE.BufferGeometry(); this.S = null;      // 형상은 setBase 에서 케이크 표면으로부터 만든다
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshPhysicalMaterial({ vertexColors: true, bumpMap: bump, bumpScale: 1.4, alphaTest: 0.5, roughness: 0.46, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.55, emissive: '#3b2f1d', emissiveIntensity: 0.2 }));
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.visible = false; parent.add(this.mesh);
    this.dirty = false; this.mass = 0; this.load = 0; this.rev = 0;
  }
  reset() { this.load = 0; this.C.fill(0); this.bx.fillStyle = '#808080'; this.bx.fillRect(0, 0, 512, 512); this.bump.needsUpdate = true; this.mass = 0; this.dirty = true; this.mesh.visible = false; }
  snapshot() { return { C: this.C.slice(), bump: this.bx.getImageData(0, 0, 512, 512) }; }
  restore(s) { this.load = 0; this.C.set(s.C); this.bx.putImageData(s.bump, 0, 0); this.bump.needsUpdate = true; this.dirty = true; this.recount(); }
  recount() { let m = 0; for (let p = 0; p < this.n; p++) m += this.C[p]; this.mass = m; this.mesh.visible = m > 1e-3; }

  // 빵 윗면 높이맵: 렌더 정점(dm.arr)의 윗면 삼각형을 격자에 래스터화 (bread 가 바뀌면 다시)
  setBase(dm) {
    const key = dm.geo; if (this.baseKey === key && this._ver === dm.topo.n) return; this.baseKey = key; this._ver = dm.topo.n;
    const A = dm.arr, I = dm.topo.index, tt = dm.topo.topTris; this.base.fill(0); this.cover.fill(0); let sx = 0, sz = 0, c = 0;
    for (let q = 0; q < tt.length; q++) {
      const t = tt[q], a = I[t] * 3, b = I[t + 1] * 3, d = I[t + 2] * 3, ax = A[a], az = A[a + 2], bx = A[b], bz = A[b + 2], dx = A[d], dz = A[d + 2];
      const x0 = Math.min(ax, bx, dx), x1 = Math.max(ax, bx, dx), z0 = Math.min(az, bz, dz), z1 = Math.max(az, bz, dz), det = (bz - dz) * (ax - dx) + (dx - bx) * (az - dz); if (Math.abs(det) < 1e-9) continue;
      for (let j = Math.max(0, Math.floor(gi(z0))); j <= Math.min(N - 1, Math.ceil(gi(z1))); j++) for (let i = Math.max(0, Math.floor(gi(x0))); i <= Math.min(N - 1, Math.ceil(gi(x1))); i++) {
        const x = cx(i), z = cx(j), l1 = ((bz - dz) * (x - dx) + (dx - bx) * (z - dz)) / det, l2 = ((dz - az) * (x - dx) + (ax - dx) * (z - dz)) / det, l3 = 1 - l1 - l2; if (l1 < -0.001 || l2 < -0.001 || l3 < -0.001) continue;
        const y = l1 * A[a + 1] + l2 * A[b + 1] + l3 * A[d + 1], p = j * N + i; if (!this.cover[p] || y > this.base[p]) { this.base[p] = y; this.cover[p] = 1; }
      }
    }
    for (let p = 0; p < this.n; p++) if (this.cover[p]) { sx += cx(p % N); sz += cx((p / N) | 0); c++; } this.cen = c ? [sx / c, sz / c] : [0, 0]; this._edge = null;
    this.buildSurface(dm); this.dirty = true;
  }

  // 케이크 윗면 → 크림 메시의 바탕(정점 위치·법선·외곽선까지의 거리). 빵 모양이 바뀔 때 한 번만 계산한다.
  buildSurface(dm) {
    const A = dm.arr, I = dm.topo.index, tt = dm.topo.topTris, map = new Map(), P = [];
    const vert = i => { let v = map.get(i); if (v === undefined) { v = P.length / 3; map.set(i, v); P.push(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]); } return v; };
    let tris = []; for (let q = 0; q < tt.length; q++) { const t = tt[q]; tris.push([vert(I[t]), vert(I[t + 1]), vert(I[t + 2])]); }
    // 법선(면적 가중)
    const Nn = new Array(P.length).fill(0);
    for (const [a, b, c] of tris) { const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const i of [a, b, c]) { Nn[i * 3] += nx; Nn[i * 3 + 1] += ny; Nn[i * 3 + 2] += nz; } }
    let up = 0; for (let i = 1; i < Nn.length; i += 3) up += Nn[i]; const sg = up < 0 ? -1 : 1;
    for (let i = 0; i < Nn.length; i += 3) { const l = Math.hypot(Nn[i], Nn[i + 1], Nn[i + 2]) || 1; for (let k = 0; k < 3; k++) Nn[i + k] *= sg / l; }
    // 1회 세분화(중점은 원래 삼각형 면 위) → 경계와 두께 변화가 더 매끈
    if (tris.length < 6000) {
      const mid = new Map(), m = (u, v) => { const k = u < v ? u * 100000 + v : v * 100000 + u; let w = mid.get(k); if (w === undefined) { w = P.length / 3; mid.set(k, w); for (let c = 0; c < 3; c++) { P.push((P[u * 3 + c] + P[v * 3 + c]) / 2); Nn.push((Nn[u * 3 + c] + Nn[v * 3 + c]) / 2); } } return w; };
      const out = []; for (const [a, b, c] of tris) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); out.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]); } tris = out;
    }
    const nv = P.length / 3;
    // 외곽선: 한 번만 쓰인 변 → 고리로 잇는다
    const dir = new Set(); for (const [a, b, c] of tris) { dir.add(a * 100000 + b); dir.add(b * 100000 + c); dir.add(c * 100000 + a); }
    const next = new Map(); for (const k of dir) { const u = Math.floor(k / 100000), v = k % 100000; if (!dir.has(v * 100000 + u)) next.set(u, v); }
    const loops = [], seen = new Set(); for (const s0 of next.keys()) { const L = []; let u = s0; while (u !== undefined && !seen.has(u)) { seen.add(u); L.push(u); u = next.get(u); } if (L.length > 7) loops.push(L); }
    const B = [];       // 외곽 정점: { x, z, 안쪽 방향, 이전/다음 }
    for (const L of loops) {
      const o = B.length, n = L.length; let per = 0; for (let k = 0; k < n; k++) per += Math.hypot(P[L[(k + 1) % n] * 3] - P[L[k] * 3], P[L[(k + 1) % n] * 3 + 2] - P[L[k] * 3 + 2]);
      const w = Math.max(1, Math.round(0.07 * n / Math.max(0.1, per))); let vote = 0; const raw = [];
      for (let k = 0; k < n; k++) { const i = L[k], a = L[(k - w + n) % n], b = L[(k + w) % n]; let tx = P[b * 3] - P[a * 3], tz = P[b * 3 + 2] - P[a * 3 + 2]; const l = Math.hypot(tx, tz) || 1; const ix = -tz / l, iz = tx / l; raw.push([ix, iz]); vote += (this.coverAt(P[i * 3] + ix * 0.1, P[i * 3 + 2] + iz * 0.1) ? 1 : 0) - (this.coverAt(P[i * 3] - ix * 0.1, P[i * 3 + 2] - iz * 0.1) ? 1 : 0); }
      const f = vote < 0 ? -1 : 1;
      for (let k = 0; k < n; k++) B.push({ i: L[k], x: P[L[k] * 3], z: P[L[k] * 3 + 2], ix: raw[k][0] * f, iz: raw[k][1] * f, prev: o + (k - 1 + n) % n, next: o + (k + 1) % n, step: per / n });
    }
    // 정점별: 가장 가까운 외곽 변(a→b, t)과 거리
    const dist = new Float32Array(nv).fill(9), sa = new Int32Array(nv).fill(-1), sb = new Int32Array(nv), st = new Float32Array(nv);
    for (let v = 0; v < nv; v++) {
      const x = P[v * 3], z = P[v * 3 + 2];
      for (let k = 0; k < B.length; k++) { const a = B[k], b = B[a.next], ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez, t = l2 > 0 ? clamp(((x - a.x) * ex + (z - a.z) * ez) / l2) : 0, d = Math.hypot(x - a.x - ex * t, z - a.z - ez * t); if (d < dist[v]) { dist[v] = d; sa[v] = k; sb[v] = a.next; st[v] = t; } }
    }
    // 바닥에 닿는 곳의 법선은 바깥 수평 방향으로 → 마감선이 판에 붙어 고르게 이어진다
    for (let v = 0; v < nv; v++) {
      if (sa[v] < 0) continue; const k = 1 - ss(0.005, 0.07, dist[v]); if (k <= 0) continue; const a = B[sa[v]], b = B[sb[v]], t = st[v], ox = -(a.ix + (b.ix - a.ix) * t), oz = -(a.iz + (b.iz - a.iz) * t);
      Nn[v * 3] += (ox - Nn[v * 3]) * k; Nn[v * 3 + 1] *= 1 - k; Nn[v * 3 + 2] += (oz - Nn[v * 3 + 2]) * k;
    }
    for (let i = 0; i < nv * 3; i += 3) { const l = Math.hypot(Nn[i], Nn[i + 1], Nn[i + 2]) || 1; Nn[i] /= l; Nn[i + 1] /= l; Nn[i + 2] /= l; }
    const index = new Uint32Array(tris.length * 3); tris.forEach((t, k) => index.set(t, k * 3));
    const uv = new Float32Array(nv * 2); for (let v = 0; v < nv; v++) { uv[v * 2] = (P[v * 3] + E) / (2 * E); uv[v * 2 + 1] = 1 - (P[v * 3 + 2] + E) / (2 * E); }
    this.geo.dispose(); const geo = this.geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P), 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nv * 4), 4)); geo.setIndex(new THREE.BufferAttribute(index.slice(), 1)); this.mesh.geometry = geo;
    this.S = { nv, P: Float32Array.from(P), N: Float32Array.from(Nn), index, B, dist, sa, sb, st, alpha: new Float32Array(nv), reach: new Float32Array(B.length), coat: new Float32Array(B.length), tmp: new Float32Array(B.length) };
  }
  // 윗면 외곽선까지의 거리와 방향(바깥쪽). 딸기 등 토핑의 방향 계산용
  edgeInfo(x, z) {
    if (!this._edge) { const e = []; for (let p = 0; p < this.n; p++) { if (!this.cover[p]) continue; const i = p % N, j = (p / N) | 0; if (i === 0 || j === 0 || i === N - 1 || j === N - 1 || !this.cover[p - 1] || !this.cover[p + 1] || !this.cover[p - N] || !this.cover[p + N]) e.push([cx(i), cx(j)]); } this._edge = e; }
    let bd = 1e9, bx = 0, bz = 0; for (const [ex, ez] of this._edge) { const d = (ex - x) * (ex - x) + (ez - z) * (ez - z); if (d < bd) { bd = d; bx = ex; bz = ez; } }
    let dist = Math.sqrt(bd), ox = bx - x, oz = bz - z, l = Math.hypot(ox, oz); if (l < 1e-3) { ox = x - this.cen[0]; oz = z - this.cen[1]; l = Math.hypot(ox, oz); } if (l < 1e-3) return { dist: 9, ox: 0, oz: 0 };
    return { dist, ox: ox / l, oz: oz / l };
  }
  coverAt(x, z) { const i = Math.round(gi(x)), j = Math.round(gi(z)); return i >= 0 && j >= 0 && i < N && j < N && !!this.cover[j * N + i]; }
  thickAt(x, z) { const gx = gi(x), gz = gi(z), i = Math.floor(gx), j = Math.floor(gz); if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return 0; const fx = gx - i, fz = gz - j, C = this.C, p = j * N + i; return C[p] * (1 - fx) * (1 - fz) + C[p + 1] * fx * (1 - fz) + C[p + N] * (1 - fx) * fz + C[p + N + 1] * fx * fz; }

  // 질량 더하기(보존): 덮을 수 없는 셀(빵 밖)에 닿으면 중심 쪽으로 이동시켜 놓는다
  splat(arr, x, z, m, drop = false) {
    let gx = gi(x), gz = gi(z), i = Math.floor(gx), j = Math.floor(gz);
    if (drop && !(i >= 0 && j >= 0 && i < N && j < N && this.cover[j * N + i])) return;                    // 흘러내려 사라지는 크림: 윗면 밖은 그냥 버린다(한 점에 몰리지 않음)
    for (let k = 0; k < 40 && !(i >= 0 && j >= 0 && i < N && j < N && this.cover[j * N + i]); k++) { x += (this.cen[0] - x) * 0.12; z += (this.cen[1] - z) * 0.12; gx = gi(x); gz = gi(z); i = Math.floor(gx); j = Math.floor(gz); }
    const fx = gx - i, fz = gz - j, put = (a, b, w) => { if (a >= 0 && b >= 0 && a < N && b < N) { const p = b * N + a; if (this.cover[p]) arr[p] += m * w; else if (!drop) { let best = -1, bd = 1e9; for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const ii = a + di, jj = b + dj; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue; const q = jj * N + ii; if (this.cover[q] && di * di + dj * dj < bd) { bd = di * di + dj * dj; best = q; } } arr[best >= 0 ? best : Math.round(clamp(gi(this.cen[1]), 0, N - 1)) * N + Math.round(clamp(gi(this.cen[0]), 0, N - 1))] += m * w; } } };       // 빵 밖으로 나가는 크림은 가장 가까운 윗면 셀에 얹는다(한 점에 몰리지 않게)
    put(i, j, (1 - fx) * (1 - fz)); put(i + 1, j, fx * (1 - fz)); put(i, j + 1, (1 - fx) * fz); put(i + 1, j + 1, fx * fz);
  }
  disc(x, z, R, total, drop = false) {
    const ri = Math.ceil(R / PX) + 1, ci = Math.round(gi(x)), cj = Math.round(gi(z)), list = []; let sw = 0;
    for (let j = cj - ri; j <= cj + ri; j++) for (let i = ci - ri; i <= ci + ri; i++) { if (i < 0 || j < 0 || i >= N || j >= N) continue; const d = Math.hypot(cx(i) - x, cx(j) - z) / R; if (d >= 1) continue; const w = 1 - d * d; list.push([i, j, w]); sw += w; }
    if (sw <= 0) { this.splat(this.C, x, z, total, drop); } else for (const [i, j, w] of list) this.splat(this.C, cx(i), cx(j), total * w / sw, drop);
    this.dirty = true;
  }
  // 옆면(가파른 칸): 위에서 본 높이로는 크림 모양을 옮길 수 없는 곳
  steep(p) { const { base, cover } = this; for (const q of [p - 1, p + 1, p - N, p + N]) if (q < 0 || q >= this.n || !cover[q] || base[p] - base[q] > 0.05) return true; return false; }
  // 짜 놓은 크림 메시 → 칸별 "윗면에서의 높이" (케이크 표면 기준)
  creamHeights(pos) {
    const h = new Map();
    for (let v = 0; v < pos.length; v += 3) { const i = Math.round(gi(pos[v])), j = Math.round(gi(pos[v + 2])); if (i < 0 || j < 0 || i >= N || j >= N) continue; const p = j * N + i; if (!this.cover[p]) continue; const t = pos[v + 1] - this.base[p]; if (t > 0.012 && t > (h.get(p) || 0)) h.set(p, t); }
    return h;
  }
  // 스패츌러 한 걸음: (px,pz) 접촉점, (ux,uz) 이동 방향, (ax,az) 칼날 축. creams = [{ h: 칸별 높이, flat: 이미 눌린 칸 }]
  stroke(px, pz, ux, uz, ax, az, creams = []) {
    const { C, cover } = this, al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
    const R = BLADE_U1 + BLADE_HALF + 0.12, ri = Math.ceil(R / PX) + 1, ci = Math.round(gi(px)), cj = Math.round(gi(pz)), under = [], behind = [], front = [];
    for (let j = Math.max(0, cj - ri); j <= Math.min(N - 1, cj + ri); j++) for (let i = Math.max(0, ci - ri); i <= Math.min(N - 1, ci + ri); i++) {
      const p = j * N + i; if (!cover[p]) continue;
      const rx = cx(i) - px, rz = cx(j) - pz, u = rx * ax + rz * az, d = Math.hypot(rx - ax * clamp(u, BLADE_U0, BLADE_U1), rz - az * clamp(u, BLADE_U0, BLADE_U1)), fw = rx * ux + rz * uz;
      if (d <= BLADE_HALF) { under.push(p); if (fw <= 0.04) behind.push(p); } else if (d <= BLADE_HALF + 0.09 && fw > 0) front.push(p);
    }
    const free = p => !creams.some(cr => !cr.flat[p] && (cr.h.get(p) || 0) > Math.max(0.2, this.C[p] + 0.06));
    let changed = false;
    for (const p of under) {
      let top = 0; for (const cr of creams) { const h = cr.h.get(p); if (h === undefined || cr.flat[p]) continue; top = Math.max(top, h); cr.flat[p] = 1; cr.touched = true; changed = true; }
      if (top > C[p]) { const nc = Math.max(C[p], Math.min(top, TALL)); this.load += top - nc; C[p] = nc; }      // 닿은 칸의 짜 놓은 크림 → 두께층. 높은 부분(특히 가장자리)은 칼날에 실어 옮긴다
      if (C[p] > COAT + 0.001) { const nv = Math.max(COAT, C[p] - Math.max(0.012, (C[p] - COAT) * 0.2)); this.load += C[p] - nv; C[p] = nv; changed = true; }     // 두꺼운 곳은 눌려 낮아진다
    }
    const fill = behind.filter(free), ahead = front.filter(free);              // 아직 눌리지 않은 크림 칸 제외(부피 보존)
    if (this.load > 1e-4) {
      let need = 0; for (const p of fill) need += Math.max(0, COAT - C[p]);                                     // 지나간 자리의 빈 곳을 채운다(끌어와 바르기)
      if (need > 1e-4) { const give = Math.min(need, this.load * 0.7), f = give / need; for (const p of fill) if (C[p] < COAT) C[p] += (COAT - C[p]) * f; this.load -= give; changed = true; }
      let room = 0; for (const p of ahead) room += Math.max(0, PILE - C[p]);                                      // 남는 크림은 칼날 앞에 얕게 밀려 쌓인다
      if (room > 1e-4) { const give = Math.min(room, this.load * 0.45), f = give / room; for (const p of ahead) if (C[p] < PILE) C[p] += (PILE - C[p]) * f; this.load -= give; changed = true; }
    }
    if (changed) { this.relax(under.filter(free), 0.5, 2, free); this.relax(ahead, 0.25, 2, free); this.dirty = true; }
    return changed;
  }
  // 이웃 칸 사이 높이차를 줄인다(질량 보존). 크림이 있는 칸끼리만 섞어 외곽이 번져 나가지 않는다
  relax(cells, k, iters = 2, free = () => true) {
    const { C, cover } = this;
    for (let it = 0; it < iters; it++) for (const p of cells) { if (C[p] < 0.004) continue; for (const q of [p + 1, p + N]) { if (q >= this.n || !cover[q] || C[q] < 0.004 || !free(q)) continue; const f = (C[p] - C[q]) * k * 0.25; C[p] -= f; C[q] += f; } for (const q of [p - 1, p - N]) { if (q < 0 || !cover[q] || C[q] < 0.004 || !free(q)) continue; const f = (C[p] - C[q]) * k * 0.25; C[p] -= f; C[q] += f; } }
  }
  // 손을 떼면 칼날에 실려 있던 크림을 내려놓는다(버리지 않음): 마지막 위치 주변의 낮은 곳을 먼저 채우고, 그래도 남으면 이미 발린 전체에 얇게 나눠 올린다
  settle(x, z, creams = []) {
    const free = p => !creams.some(cr => !cr.flat[p] && (cr.h.get(p) || 0) > Math.max(0.2, this.C[p] + 0.06));
    if (this.load <= 1e-5) { this.load = 0; return; }
    const near = [], coated = []; let sw = 0;
    for (let p = 0; p < this.n; p++) {
      if (!this.cover[p] || !free(p)) continue; if (this.C[p] > 0.012) coated.push(p);
      const d = Math.hypot(cx(p % N) - x, cx((p / N) | 0) - z) / 0.36; if (d >= 1) continue; const w = (1 - d * d) * Math.max(0, PILE - this.C[p]); near.push(p); if (w > 0) sw += w;
    }
    if (sw > 0) { const give = Math.min(this.load, sw); for (const p of near) { const d = Math.hypot(cx(p % N) - x, cx((p / N) | 0) - z) / 0.36, w = (1 - d * d) * Math.max(0, PILE - this.C[p]); if (w > 0) this.C[p] += give * w / sw; } this.load -= give; }
    const rest = coated.length ? coated : near; if (this.load > 1e-5 && rest.length) { const add = this.load / rest.length; for (const p of rest) this.C[p] += add; this.load = 0; }
    this.relax(near, 0.5, 2, free); this.dirty = true;
  }
  // 결(범프): 진행 방향의 가는 선들 + 이전 결을 살짝 지우는 부드러운 원 (문지를수록 매끈)
  streak(p0, p1, blade = 0.3) {
    const g = this.bx, W = 512, u = v => (v + E) / (2 * E) * W, dx = p1.x - p0.x, dz = p1.z - p0.z, L = Math.hypot(dx, dz); if (L < 1e-5) return; const nx = -dz / L, nz = dx / L;
    g.fillStyle = 'rgba(128,128,128,0.10)'; g.beginPath(); g.arc(u(p1.x), u(p1.z), u(blade * 0.5) - u(0), 0, 7); g.fill();
    for (let k = -3; k <= 3; k++) { const o = k / 3 * blade * 0.42 + (Math.random() - 0.5) * 0.02; g.strokeStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(30,30,30,0.16)'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(u(p0.x + nx * o), u(p0.z + nz * o)); g.lineTo(u(p1.x + nx * o), u(p1.z + nz * o)); g.stroke(); }
    this.bump.needsUpdate = true;
  }

  // 외곽선을 따라 값을 고르게 편다
  smoothLoop(arr, len) {
    const { B, tmp } = this.S, passes = B.length ? Math.min(160, Math.max(1, Math.round(2 * (len / B[0].step) ** 2))) : 0;
    for (let p = 0; p < passes; p++) { for (let k = 0; k < B.length; k++) tmp[k] = (arr[B[k].prev] + 2 * arr[k] + arr[B[k].next]) / 4; arr.set(tmp); }
  }
  // 매 프레임(변경 시): 정점 높이(케이크 곡면 + 두께) + 알파
  flush() {
    if (!this.dirty || !this.S) return; this.dirty = false; this.rev++;
    const C = this.blurC(), { nv, P, N: Nn, index, B, dist, sa, sb, st, alpha, reach, coat } = this.S;      // 표시용 두께 = 약하게 블러한 두께
    const at = (x, z) => { const gx = clamp(gi(x), 0, N - 1.001), gz = clamp(gi(z), 0, N - 1.001), i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, p = j * N + i; return C[p] * (1 - fx) * (1 - fz) + C[p + 1] * fx * (1 - fz) + C[p + N] * (1 - fx) * fz + C[p + N + 1] * fx * fz; };
    // 외곽선 각 지점: 바로 안쪽(옆면 위)의 크림 양 → 옆면을 따라 바닥까지 내려올지(reach)와 옆면 코팅 두께(coat)
    for (let k = 0; k < B.length; k++) { const b = B[k]; let sum = 0; for (const d of [0.11, 0.16, 0.21]) sum += at(b.x + b.ix * d, b.z + b.iz * d); coat[k] = sum / 3; reach[k] = ss(0.004, 0.016, coat[k]); coat[k] = clamp(coat[k], 0.014, 0.03); }
    this.smoothLoop(reach, 0.09); for (let k = 0; k < B.length; k++) reach[k] = ss(0.2, 0.7, reach[k]); this.smoothLoop(reach, 0.07); this.smoothLoop(coat, 0.16);
    const geo = this.geo, pos = geo.attributes.position.array, col = geo.attributes.color.array;
    for (let v = 0; v < nv; v++) {
      const x = P[v * 3], z = P[v * 3 + 2], c = at(x, z), d = dist[v], k = sa[v];
      let f = (c - 0.011) / 0.0035, t = c;
      if (k >= 0 && d < WB * 1.6) {
        const r = reach[k] + (reach[sb[v]] - reach[k]) * st[v], ct = coat[k] + (coat[sb[v]] - coat[k]) * st[v];
        const rim = Math.min((d - WB * 1.25 * (1 - r)) / 0.03 + 0.8, (r - 0.12) * 8), w = ss(WB, WB * 1.6, d);        // 마감선: reach=1 이면 바닥까지, 줄어들수록 위에서 부드럽게 끝난다
        f = clamp(rim, -1.5, 1.5) * (1 - w) + clamp(f, -1.5, 1.5) * w;
        const m = ss(WB * 0.5, WB * 1.5, d); t = ct * (1 - m) + Math.min(c, 0.04 + ss(WB, WB * 2, d)) * m;              // 가장자리 두께는 일정하게(튀어나온 덩어리 없음)
      }
      const a = alpha[v] = clamp(0.5 + 0.5 * f), th = 0.005 + t * (0.55 + 0.45 * ss(0.5, 0.9, a));                     // 경계로 갈수록 점점 얇게
      pos[v * 3] = x + Nn[v * 3] * th; pos[v * 3 + 1] = Math.max(0.004, P[v * 3 + 1] + Nn[v * 3 + 1] * th); pos[v * 3 + 2] = z + Nn[v * 3 + 2] * th;
      const deep = clamp((t - 0.03) * 1.2, 0, 0.14) / 0.14;
      col[v * 4] = CREAM_COL.r + (DEEP_COL.r - CREAM_COL.r) * deep; col[v * 4 + 1] = CREAM_COL.g + (DEEP_COL.g - CREAM_COL.g) * deep; col[v * 4 + 2] = CREAM_COL.b + (DEEP_COL.b - CREAM_COL.b) * deep; col[v * 4 + 3] = a;
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    // 법선은 전체 삼각형으로 계산한 뒤, 크림이 있는 삼각형만 그린다(레이캐스트도 보이는 크림만)
    const out = geo.index.array; out.set(index); geo.computeVertexNormals();
    this.smoothSideNormals(geo.attributes.normal.array);
    let n = 0; for (let i = 0; i < index.length; i += 3) { const a = index[i], b = index[i + 1], c = index[i + 2]; if (alpha[a] > 0.5 || alpha[b] > 0.5 || alpha[c] > 0.5) { out[n++] = a; out[n++] = b; out[n++] = c; } }
    geo.setDrawRange(0, n); geo.index.needsUpdate = true; geo.computeBoundingSphere(); this.recountSoft(); if (!n) this.mesh.visible = false;
  }
  // 옆면 아래쪽의 법선을 이웃끼리 섞는다: 불규칙한 삼각형 때문에 생기는 세로줄 음영 제거(형상은 그대로)
  smoothSideNormals(n) {
    const S = this.S, { nv, dist } = S, acc = S.acc || (S.acc = new Float32Array(nv * 3));
    if (!S.side) { const keep = [], I = S.index; for (let i = 0; i < I.length; i += 3) if (Math.min(dist[I[i]], dist[I[i + 1]], dist[I[i + 2]]) < WB * 2.4) keep.push(I[i], I[i + 1], I[i + 2]); S.side = Uint32Array.from(keep); }      // 가장자리 띠의 삼각형만
    const index = S.side;
    for (let it = 0; it < 4; it++) {
      acc.set(n);
      for (let i = 0; i < index.length; i += 3) for (let e = 0; e < 3; e++) { const u = index[i + e], v = index[i + (e + 1) % 3]; for (let c = 0; c < 3; c++) { acc[u * 3 + c] += n[v * 3 + c]; acc[v * 3 + c] += n[u * 3 + c]; } }
      for (let v = 0; v < nv; v++) { const k = 1 - ss(WB * 1.2, WB * 2.4, dist[v]); if (k <= 0) continue; const q = v * 3, l = Math.hypot(acc[q], acc[q + 1], acc[q + 2]) || 1; let x = n[q] + (acc[q] / l - n[q]) * k, y = n[q + 1] + (acc[q + 1] / l - n[q + 1]) * k, z = n[q + 2] + (acc[q + 2] / l - n[q + 2]) * k; const m = Math.hypot(x, y, z) || 1; n[q] = x / m; n[q + 1] = y / m; n[q + 2] = z / m; }
    }
  }
  blurC() {
    const { C, T, cover } = this, B = this.Cb || (this.Cb = new Float32Array(this.n)); T.set(C);
    for (let pass = 0; pass < 2; pass++) { for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const p = j * N + i; B[p] = (T[p] * 4 + T[p - 1] + T[p + 1] + T[p - N] + T[p + N]) / 8; } for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const p = j * N + i; T[p] = B[p]; } }
    return T;
  }
  recountSoft() { let m = 0; for (let p = 0; p < this.n; p++) m += this.C[p]; this.mass = m; this.mesh.visible = m > 1e-3; }
}
