// 아이싱(펴 바른 생크림) 레이어: 빵 윗면 위에 올라가는 "크림 두께 높이장" (80×80, 보존 이송).
//  - 짜 놓은 생크림(별 단면 메시)을 스패출러가 건드리면 그 부피가 이 높이장의 두께 질량으로 옮겨진다 (새로 생기는 브러시가 아님)
//  - 스패출러가 지나가면 그 자리는 얇고 평평하게 남고(thin), 남는 크림은 진행 방향 앞쪽으로 밀려 쌓인다 → 적은 양은 작은 영역만, 많은 양은 넓게 바를 수 있다
//  - 메시: 빵 윗면 높이맵(렌더 정점에서 래스터화) + 두께 → 빵 곡면에 밀착. 두께가 없는 셀은 알파로 숨긴다.
//  - 스패출러가 지나간 결: 별도 범프 캔버스에 진행 방향의 가는 선을 그린다 (문지를수록 선이 부드러워짐)
import * as THREE from 'three';
import { N, E, PX, AREA, GV } from '../sim/matfield.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const gi = x => (x + E) / PX - 0.5, cx = i => (i + 0.5) * PX - E;
export const THIN = 0.022;               // 스패출러가 지나간 자리에 남는 크림 두께
export const CREAM_VOL = 1.0;            // 짜 놓은 크림 부피 → 질량 환산 보정 (너무 작은 영역만 덮이지 않게)

export class IcingLayer {
  constructor(parent) {
    const n = N * N; this.n = n; this.C = new Float32Array(n); this.T = new Float32Array(n); this.D = new Float32Array(n);
    this.base = new Float32Array(n); this.cover = new Uint8Array(n); this.baseKey = null; this.cen = [0, 0];
    const cv = this.canvas = document.createElement('canvas'); cv.width = cv.height = N; this.cx2 = cv.getContext('2d'); this.img = this.cx2.createImageData(N, N);
    const tex = this.tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = tex.magFilter = THREE.LinearFilter;
    const bc = this.bumpCanvas = document.createElement('canvas'); bc.width = bc.height = 512; this.bx = bc.getContext('2d'); this.bx.fillStyle = '#808080'; this.bx.fillRect(0, 0, 512, 512);
    const bump = this.bump = new THREE.CanvasTexture(bc); bump.generateMipmaps = true;
    const geo = this.geo = new THREE.PlaneGeometry(2 * E, 2 * E, GV, GV); geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map: tex, bumpMap: bump, bumpScale: 1.4, alphaTest: 0.5, roughness: 0.46, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.55, emissive: '#3b2f1d', emissiveIntensity: 0.18 }));
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.visible = false; parent.add(this.mesh);
    this.dirty = false; this.mass = 0;
  }
  reset() { this.C.fill(0); this.bx.fillStyle = '#808080'; this.bx.fillRect(0, 0, 512, 512); this.bump.needsUpdate = true; this.mass = 0; this.dirty = true; this.mesh.visible = false; }
  snapshot() { return { C: this.C.slice(), bump: this.bx.getImageData(0, 0, 512, 512) }; }
  restore(s) { this.C.set(s.C); this.bx.putImageData(s.bump, 0, 0); this.bump.needsUpdate = true; this.dirty = true; this.recount(); }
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
    for (let p = 0; p < this.n; p++) if (this.cover[p]) { sx += cx(p % N); sz += cx((p / N) | 0); c++; } this.cen = c ? [sx / c, sz / c] : [0, 0]; this.dirty = true;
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
  // 짜 놓은 크림(entry) 의 부피를 두께 질량으로 옮긴다
  absorb(e) {
    const P = e.pts.map(q => new THREE.Vector3(...q.p)); let len = 0; for (let i = 1; i < P.length; i++) len += P[i].distanceTo(P[i - 1]);
    if (P.length < 3 || len < 0.07) { let k = 1; for (const q of e.pts) k = Math.max(k, q.k); const R = 0.11 * (1.15 + 0.4 * (k - 1)), H = 0.11 * (1.5 + 2.6 * (k - 1)), V = Math.PI * R * R * H * 0.55 * CREAM_VOL; this.disc(P[0].x, P[0].z, R * 1.1, V / AREA); this.mass += V / AREA; return; }
    let ks = 0; for (const q of e.pts) ks += q.k; const R = 0.11 * ks / e.pts.length, V = Math.PI * R * R * len * 0.9 * CREAM_VOL, M = V / AREA, step = 0.04, m = Math.max(2, Math.round(len / step)); let acc = 0, idx = 0;
    for (let s = 0; s < m; s++) { const target = (s + 0.5) / m * len; while (idx < P.length - 2 && acc + P[idx].distanceTo(P[idx + 1]) < target) { acc += P[idx].distanceTo(P[idx + 1]); idx++; } const a = P[idx], b = P[Math.min(P.length - 1, idx + 1)], t = clamp((target - acc) / Math.max(1e-6, a.distanceTo(b))); this.disc(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, R * 1.05, M / m); }
    this.mass += M;
  }

  // 스패출러: 칼날 아래의 크림을 "싣고 가며" 펴 바른다 (보존).
  //  1) 칼날 아래 셀은 THIN(얇고 평평한 한 겹)만 남기고 남는 크림은 칼날에 실린다(load)
  //  2) 칼날이 지나간 뒤쪽 중 크림이 없는 셀은 실린 크림으로 THIN 만큼 채운다 → 지나간 길을 따라 면적이 늘고, 크림이 모자라면 거기서 멈춘다
  //  3) 남은 크림은 칼날 앞쪽에 둥글게 쌓인다(양이 많을수록 크게). 다음 이동 때 다시 실려 앞으로 밀려간다
  spread(px, pz, dx, dz, blade = 0.3) {
    const len = Math.hypot(dx, dz); if (len < 1e-5) return false; const ux = dx / len, uz = dz / len, { C } = this;
    const ri = Math.ceil(blade / PX) + 1, ci = Math.round(gi(px)), cj = Math.round(gi(pz)); let load = 0; const behind = [];
    for (let j = Math.max(0, cj - ri); j <= Math.min(N - 1, cj + ri); j++) for (let i = Math.max(0, ci - ri); i <= Math.min(N - 1, ci + ri); i++) {
      const x = cx(i), z = cx(j), d = Math.hypot(x - px, z - pz); if (d >= blade) continue; const p = j * N + i, m = C[p];
      if (m > THIN) { load += m - THIN; C[p] = THIN; }
      if (this.cover[p] && (x - px) * ux + (z - pz) * uz <= blade * 0.15 && d < blade * 0.85) behind.push(p);
    }
    if (load < 1e-4) { return false; }
    const moved = load;
    for (const p of behind) { if (load <= 0) break; const need = THIN - C[p]; if (need > 0.002) { const t = Math.min(need, load * 0.3); C[p] += t; load -= t; } }      // 지나간 자리에 얇게 채운다
    const hr = clamp(Math.sqrt(load / 0.3 * AREA / Math.PI), 0.07, blade * 0.95);                                         // 남은 양에 비례하는 앞쪽 더미 크기(두께 ≈0.42 이하)
    let t = 1; while (t > 0.05 && !(this.coverAt(px + ux * blade * 0.42 * t + ux * hr * 0.8, pz + uz * blade * 0.42 * t + uz * hr * 0.8))) t -= 0.12;      // 앞쪽 더미가 빵 가장자리 밖으로 나가지 않도록 안쪽으로 당겨 놓는다
    this.disc(px + ux * blade * 0.42 * Math.max(t, 0), pz + uz * blade * 0.42 * Math.max(t, 0), hr, load, true);       // 빵 가장자리 밖으로 밀려난 크림은 흘러내려 사라진다(가장자리에 쌓여 뭉치지 않음)
    this.dirty = true; return moved > 1e-4;
  }
  // 결(범프): 진행 방향의 가는 선들 + 이전 결을 살짝 지우는 부드러운 원 (문지를수록 매끈)
  streak(p0, p1, blade = 0.3) {
    const g = this.bx, W = 512, u = v => (v + E) / (2 * E) * W, dx = p1.x - p0.x, dz = p1.z - p0.z, L = Math.hypot(dx, dz); if (L < 1e-5) return; const nx = -dz / L, nz = dx / L;
    g.fillStyle = 'rgba(128,128,128,0.10)'; g.beginPath(); g.arc(u(p1.x), u(p1.z), u(blade * 0.5) - u(0), 0, 7); g.fill();
    for (let k = -3; k <= 3; k++) { const o = k / 3 * blade * 0.42 + (Math.random() - 0.5) * 0.02; g.strokeStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(30,30,30,0.16)'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(u(p0.x + nx * o), u(p0.z + nz * o)); g.lineTo(u(p1.x + nx * o), u(p1.z + nz * o)); g.stroke(); }
    this.bump.needsUpdate = true;
  }

  // 매 프레임(변경 시): 텍스처(알파) + 정점 높이(빵 곡면 + 두께)
  flush() {
    if (!this.dirty) return; this.dirty = false; const px = this.img.data, C = this.C;
    for (let p = 0, o = 0; p < this.n; p++, o += 4) { const c = C[p]; px[o] = 255; px[o + 1] = 246; px[o + 2] = 226; px[o + 3] = this.cover[p] ? ss(0.008, 0.02, c) * 255 : 0; if (c > 0.03) { const k = clamp(1 - (c - 0.03) * 1.2, 0.86, 1); px[o + 1] = 246 * k + 8; px[o + 2] = 226 * k; } }
    this.cx2.putImageData(this.img, 0, 0); this.tex.needsUpdate = true;
    const pos = this.geo.attributes.position;
    for (let v = 0; v < pos.count; v++) { const gx = clamp(gi(pos.getX(v)), 0, N - 1.001), gz = clamp(gi(pos.getZ(v)), 0, N - 1.001), i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, p = j * N + i; const h = q => this.base[q] + C[q], y = h(p) * (1 - fx) * (1 - fz) + h(p + 1) * fx * (1 - fz) + h(p + N) * (1 - fx) * fz + h(p + N + 1) * fx * fz; pos.setY(v, y + 0.004); }
    pos.needsUpdate = true; this.geo.computeVertexNormals(); this.recountSoft();
  }
  recountSoft() { let m = 0; for (let p = 0; p < this.n; p++) m += this.C[p]; this.mass = m; this.mesh.visible = m > 1e-3; }
}
