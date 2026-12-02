// 섞이는 재료(반죽 이전 상태)를 표현하는 "위에서 본 필드" 시뮬레이션.
//  - 96×96 RGBA 필드(색·커버리지·높이)를 보울 바닥 위 돔 메시에 텍스처로 입힌다.
//  - 처음에는 밀가루·우유·계란(흰자/노른자)·맛 가루가 놓인 그대로 칠해진다. 주걱이 움직이면 그 방향으로 재료가 밀리고(반-라그랑주 이류) 줄무늬가 생긴다.
//  - 섞인 정도(mix)가 오르면: 색이 평균으로 수렴(줄무늬 사라짐) → 가장자리/높이가 반죽 돔 모양으로 모임 → 반죽 메시(DoughMesh)로 자연스럽게 인계.
//  - 재료 오브젝트를 줄여서 숨기고 둥근 반죽으로 교체하는 방식이 아니다: 모든 중간 단계는 같은 필드의 연속 변화다.
import * as THREE from 'three';
import { PROF } from './mixVisual.js';

export const HANDOFF = 0.72;                // 이 값 이상 섞이면 DoughMesh 가 이어받는다
const N = 96, E = 1.62, PX = (2 * E) / N, GV = 72;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const gi = x => (x + E) / PX - 0.5;          // 월드 좌표 → 픽셀 좌표(중심 기준)
const hex = h => { const c = new THREE.Color(h); const o = c.getRGB({}, THREE.SRGBColorSpace); return [o.r, o.g, o.b]; };

export class Batter {
  constructor(parent) {
    const n = N * N; this.F = Array.from({ length: 5 }, () => new Float32Array(n)); this.T = Array.from({ length: 5 }, () => new Float32Array(n));   // pr,pg,pb(색×커버리지), a, h
    this.grain = new Float32Array(n); for (let i = 0; i < n; i++) this.grain[i] = 1 + (Math.random() - 0.5) * 0.045;
    const cv = this.canvas = document.createElement('canvas'); cv.width = cv.height = N; this.cx = cv.getContext('2d'); this.img = this.cx.createImageData(N, N);
    const tex = this.tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    const geo = this.geo = new THREE.PlaneGeometry(2 * E, 2 * E, GV, GV); geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 })); this.mesh.position.y = 0.004; this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.visible = false; this.mesh.frustumCulled = false; parent.add(this.mesh);
    this.active = false; this.hDone = 0; this.dirty = false; this.dough = [0.9, 0.8, 0.6]; this.drift = 0;
  }
  reset() { this.active = false; this.mesh.visible = false; this.hDone = 0; for (const a of this.F) a.fill(0); this.dirty = false; }

  // ── 필드 칠하기 ──
  // 중심(x,z) 반경 R 원을 color 로 칠한다. 가장자리는 불규칙/부드럽게. h: 돔 높이(최대값 합성). 칠한 곳은 기존 색 위에 w 만큼 덮인다.
  paint(x, z, R, color, { h = 0, alpha = 1, wob = 0.07, seed = 0, add = false } = {}) {
    const [pr, pg, pb, A, H] = this.F, ri = Math.ceil(R * 1.2 / PX) + 1, ci = Math.round(gi(x)), cj = Math.round(gi(z));
    for (let j = Math.max(0, cj - ri); j <= Math.min(N - 1, cj + ri); j++) for (let i = Math.max(0, ci - ri); i <= Math.min(N - 1, ci + ri); i++) {
      const dx = (i + 0.5) * PX - E - x, dz = (j + 0.5) * PX - E - z, th = Math.atan2(dz, dx), Rw = R * (1 + wob * Math.sin(th * 3 + seed) + wob * 0.7 * Math.sin(th * 5 + seed * 2.1) + wob * 0.4 * Math.sin(th * 8 - seed)), t = Math.hypot(dx, dz) / Rw;
      if (t >= 1.02) continue; const w = (1 - ss(0.82, 1.0, t)) * alpha, p = j * N + i; if (w <= 0) continue;
      const a0 = A[p], c0 = a0 > 1e-3 ? [pr[p] / a0, pg[p] / a0, pb[p] / a0] : color, a1 = a0 + (1 - a0) * w;
      pr[p] = (c0[0] + (color[0] - c0[0]) * w) * a1; pg[p] = (c0[1] + (color[1] - c0[1]) * w) * a1; pb[p] = (c0[2] + (color[2] - c0[2]) * w) * a1; A[p] = a1;
      if (h > 0) { const hh = h * PROF(Math.min(1, t)); H[p] = add ? H[p] + hh * w : Math.max(H[p], hh * (0.4 + 0.6 * w)); }
    }
    this.dirty = true;
  }
  // 첫 섞기 때: 볼 위에 놓여 있던 재료(우유 웅덩이·밀가루/가루 더미·계란)를 그 모양 그대로 필드에 옮긴다
  init(d, mv, dough) {
    for (const a of this.F) a.fill(0); this.dough = dough; this.hDone = 0; let seed = 1;
    const pud = mv.puddles.milk;
    if (pud && pud.visible) { const c = pud.material.color.getRGB({}, THREE.SRGBColorSpace); this.paint(pud.position.x, pud.position.z, pud.scale.x, [c.r, c.g, c.b], { h: pud.scale.y + 0.02, seed: seed++, wob: 0.1 }); }
    for (const id in mv.mounds) { const m = mv.mounds[id]; if (!m.visible) continue; const c = m.material.color.getRGB({}, THREE.SRGBColorSpace); this.paint(m.position.x, m.position.z, m.scale.x, [c.r, c.g, c.b], { h: m.scale.y, seed: seed++, wob: 0.08 }); }
    if (mv.egg && mv.egg.white.visible) {
      const w = mv.egg.white, y = mv.egg.yolk;
      this.paint(w.position.x, w.position.z, w.scale.x, hex('#F8F4E8'), { alpha: 0.7, seed: seed++, wob: 0.12 });
      this.paint(y.position.x, y.position.z, y.scale.x * 1.6, hex('#F5A00A'), { h: y.scale.y * 0.9, seed: seed++, wob: 0.03, add: false });
    }
    this.active = true; this.mesh.visible = true; this.dirty = true; this.syncAll();
  }

  // ── 주걱: 이동 방향으로 재료를 민다 (반-라그랑주 이류). (px,pz)=주걱 끝, (mx,mz)=이번 이동량 ──
  stir(px, pz, mx, mz) {
    if (!this.active) return; const len = Math.hypot(mx, mz); if (len < 1e-4) return;
    const cap = 0.45, k = len > cap ? cap / len : 1; mx *= k; mz *= k;
    const F = this.F, T = this.T; for (let q = 0; q < 5; q++) T[q].set(F[q]);
    const Rs = 0.5, ri = Math.ceil(Rs / PX) + 1, ci = Math.round(gi(px)), cj = Math.round(gi(pz));
    for (let j = Math.max(1, cj - ri); j <= Math.min(N - 2, cj + ri); j++) for (let i = Math.max(1, ci - ri); i <= Math.min(N - 2, ci + ri); i++) {
      const x = (i + 0.5) * PX - E, z = (j + 0.5) * PX - E, d = Math.hypot(x - px, z - pz); if (d >= Rs) continue;
      let w = 1 - d / Rs; w = w * w * (3 - 2 * w);
      const gx = gi(x - mx * 1.5 * w), gz = gi(z - mz * 1.5 * w), i1 = Math.floor(gx), j1 = Math.floor(gz), p = j * N + i;
      if (i1 < 0 || j1 < 0 || i1 >= N - 1 || j1 >= N - 1) { for (let q = 0; q < 5; q++) F[q][p] = 0; continue; }
      const fx = gx - i1, fz = gz - j1, p00 = j1 * N + i1, w00 = (1 - fx) * (1 - fz), w10 = fx * (1 - fz), w01 = (1 - fx) * fz, w11 = fx * fz;
      for (let q = 0; q < 5; q++) { const t = T[q]; F[q][p] = t[p00] * w00 + t[p00 + 1] * w10 + t[p00 + N] * w01 + t[p00 + N + 1] * w11; }
    }
    this.dirty = true;
  }
  // 버터가 녹아 스며드는 곳에 노란 색을 넣는다
  inject(x, z, R, color, w, h = 0) {
    const [pr, pg, pb, A, H] = this.F, ri = Math.ceil(R / PX) + 1, ci = Math.round(gi(x)), cj = Math.round(gi(z));
    for (let j = Math.max(0, cj - ri); j <= Math.min(N - 1, cj + ri); j++) for (let i = Math.max(0, ci - ri); i <= Math.min(N - 1, ci + ri); i++) {
      const t = Math.hypot((i + 0.5) * PX - E - x, (j + 0.5) * PX - E - z) / R; if (t >= 1) continue; const ww = w * (1 - t) * (1 - t), p = j * N + i, a0 = A[p]; if (a0 < 0.05) continue;
      const c0 = [pr[p] / a0, pg[p] / a0, pb[p] / a0]; pr[p] = (c0[0] + (color[0] - c0[0]) * ww) * a0; pg[p] = (c0[1] + (color[1] - c0[1]) * ww) * a0; pb[p] = (c0[2] + (color[2] - c0[2]) * ww) * a0; H[p] += h * ww;
    }
    this.dirty = true;
  }

  heightAt(x, z) {
    if (!this.active || !this.mesh.visible) return 0; const gx = gi(x), gz = gi(z), i = Math.floor(gx), j = Math.floor(gz); if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return 0;
    const fx = gx - i, fz = gz - j, H = this.F[4], a = this.F[3], p = j * N + i; if (a[p] < 0.3) return 0;
    return H[p] * (1 - fx) * (1 - fz) + H[p + 1] * fx * (1 - fz) + H[p + N] * (1 - fx) * fz + H[p + N + 1] * fx * fz;
  }
  contactAt(x, z) {
    if (!this.active) return false; const ci = Math.round(gi(x)), cj = Math.round(gi(z)), A = this.F[3], r = Math.round(0.4 / PX);      // 주걱 머리(반경 ~0.4)가 재료에 걸치면 접촉
    for (let dj = -r; dj <= r; dj += 2) for (let di = -r; di <= r; di += 2) { if (di * di + dj * dj > r * r) continue; const ii = ci + di, jj = cj + dj; if (ii >= 0 && jj >= 0 && ii < N && jj < N && A[jj * N + ii] > 0.4) return true; }
    return false;
  }

  // 매 프레임: 확산(번짐) · 색 수렴 · 반죽 돔으로 모이기
  // tgt: { R, H } 반죽 돔 목표(반죽 메시가 인계받을 때의 크기), dough: 반죽 색(sRGB 0~1)
  update(d, dt, tgt, dough) {
    if (!this.active) return; this.dough = dough; const mix = d.mix, F = this.F, T = this.T, [pr, pg, pb, A, H] = F;
    const fr = clamp(dt * 60, 0.3, 2.5);
    // 1) 부드러운 확산: 가루 더미가 점점 퍼지고 가장자리가 흐려진다 (섞일수록 강하게)
    const kb = (0.006 + 0.05 * ss(0.4, 0.7, mix)) * fr;
    for (let q = 0; q < 5; q++) T[q].set(F[q]);
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const p = j * N + i;
      for (let q = 0; q < 5; q++) { const t = T[q]; F[q][p] = t[p] + ((t[p - 1] + t[p + 1] + t[p - N] + t[p + N]) * 0.25 - t[p]) * kb; }
    }
    // 2) 색 수렴: 줄무늬가 평균색 → 반죽색으로
    const target = ss(0.3, HANDOFF, mix);
    if (target > this.hDone + 1e-4) {
      const f = (target - this.hDone) / (1 - this.hDone); this.hDone = target;
      let sr = 0, sg = 0, sb = 0, sa = 0; for (let p = 0; p < N * N; p++) { sr += pr[p]; sg += pg[p]; sb += pb[p]; sa += A[p]; }
      if (sa > 1) {
        const k = ss(0.3, HANDOFF, mix), tr = sr / sa + (dough[0] - sr / sa) * k, tg = sg / sa + (dough[1] - sg / sa) * k, tb = sb / sa + (dough[2] - sb / sa) * k;
        for (let p = 0; p < N * N; p++) { const a = A[p]; if (a < 1e-3) continue; pr[p] += (tr * a - pr[p]) * f; pg[p] += (tg * a - pg[p]) * f; pb[p] += (tb * a - pb[p]) * f; }
      }
    }
    // 3) 반죽 돔으로 모이기 (목표 모양 = 반죽 메시가 이어받을 크기)
    const wg = ss(0.42, HANDOFF, mix);
    if (wg > 0.001) {
      const rate = clamp(dt * (1.5 + 9 * ss(0.58, HANDOFF, mix)), 0, 1) * wg, Rt = tgt.R, Ht = tgt.H;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const p = j * N + i, x = (i + 0.5) * PX - E, z = (j + 0.5) * PX - E, th = Math.atan2(z, x), Rw = Rt * (1 + 0.05 * Math.sin(th * 3 + 0.6)), r = Math.hypot(x, z) / Rw;
        const ta = 1 - ss(0.9, 1.04, r), th_ = ta > 0 ? Ht * Math.pow(Math.max(0, 1 - r * r), 0.5) : 0;
        A[p] += (ta - A[p]) * rate; H[p] += (th_ - H[p]) * rate;
        pr[p] += (this.dough[0] * ta - pr[p]) * rate * 0.5 * (ta > 0.01 ? 1 : 0); pg[p] += (this.dough[1] * ta - pg[p]) * rate * 0.5 * (ta > 0.01 ? 1 : 0); pb[p] += (this.dough[2] * ta - pb[p]) * rate * 0.5 * (ta > 0.01 ? 1 : 0);
      }
    }
    this.dirty = true;
  }

  syncAll() { this.writeTexture(); this.writeGeometry(); this.dirty = false; }
  flush() { if (!this.active || !this.dirty) return; this.syncAll(); }
  writeTexture() {
    const [pr, pg, pb, A] = this.F, px = this.img.data, g = this.grain;
    for (let p = 0, o = 0; p < N * N; p++, o += 4) {
      const a = A[p];
      if (a > 0.003) { const k = g[p] / a; px[o] = clamp(pr[p] * k) * 255; px[o + 1] = clamp(pg[p] * k) * 255; px[o + 2] = clamp(pb[p] * k) * 255; px[o + 3] = clamp(a) * 255; }
      else { px[o] = 240; px[o + 1] = 232; px[o + 2] = 210; px[o + 3] = 0; }
    }
    this.cx.putImageData(this.img, 0, 0); this.tex.needsUpdate = true;
  }
  writeGeometry() {
    const pos = this.geo.attributes.position, H = this.F[4];
    for (let v = 0; v < pos.count; v++) {
      const gx = clamp(gi(pos.getX(v)), 0, N - 1.001), gz = clamp(gi(pos.getZ(v)), 0, N - 1.001), i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, p = j * N + i;
      pos.setY(v, H[p] * (1 - fx) * (1 - fz) + H[p + 1] * fx * (1 - fz) + H[p + N] * (1 - fx) * fz + H[p + N + 1] * fx * fz);
    }
    pos.needsUpdate = true; this.geo.computeVertexNormals();
  }
}
