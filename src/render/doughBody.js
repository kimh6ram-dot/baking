// 반죽 바디: 정점 단위로 영구 변형되는 3D 반죽.
//  - P  : 소성(영구) 정점 좌표   - E/Ev : 탄성 오프셋(손을 떼면 스프링으로 일부만 복원)
//  - 누르기/치대기/밀기는 접촉 지점 주변 정점에만 거리 기반 falloff 로 적용된다 (scale 로 일괄 변형하지 않음)
//  - 변형 후 부피(V0)를 기준으로 주변 정점을 부풀려 부피를 보존하고, 라플라시안 스무딩으로 뾰족한 형태를 막는다
//  - 반죽 데이터(state.dough.body)에 담겨 단계 전환에도 유지된다
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function copySolid(s) { return { ...s, bind: s.bind ? { ...s.bind, w: [...s.bind.w] } : undefined }; }
export const UNIT_CM = 5;   // 월드 1.0 = 5cm

// ───────── 공유 위상(topology): 균일하게 세분화된 아이코스피어 ─────────
function buildTopology(detail = 20) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-4);
  const n = g.attributes.position.count, U = new Float32Array(g.attributes.position.array), index = g.index.array.slice();
  const sets = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    sets[a].add(b); sets[a].add(c); sets[b].add(a); sets[b].add(c); sets[c].add(a); sets[c].add(b);
  }
  const nStart = new Uint32Array(n + 1); let tot = 0;
  for (let i = 0; i < n; i++) { nStart[i] = tot; tot += sets[i].size; } nStart[n] = tot;
  const nList = new Uint32Array(tot); let k = 0;
  for (let i = 0; i < n; i++) for (const j of sets[i]) nList[k++] = j;
  const top = new Uint8Array(n), uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { top[i] = U[i * 3 + 1] >= -1e-3 ? 1 : 0; uv[i * 2] = U[i * 3] * 0.5 + 0.5; uv[i * 2 + 1] = U[i * 3 + 2] * 0.5 + 0.5; }
  const tt = [];
  for (let t = 0; t < index.length; t += 3) if (top[index[t]] && top[index[t + 1]] && top[index[t + 2]]) tt.push(t);
  return { n, U, index, nStart, nList, top, uv, topTris: new Int32Array(tt) };
}
export const TOPO = buildTopology();

export class DoughBody {
  /*
   * 안정적인 "제한형(높이장)" 반죽 변형.
   *  - 정점의 XZ 는 기준 격자 X0 에 고정되고, 변형은 윗면 정점의 **높이(y)** 에만 적용된다 → 삼각형이 뒤집히거나 간선이 늘어날 수 없다.
   *  - 반죽 면적(옆으로 퍼짐)은 높이 적분 H 의 변화(부피 보존: s²·H = 상수)로 계산한 전체 확대 계수 s 로 표현하며, 상한(도마 안)·하한이 있다.
   *  - 누르기: 접촉부는 floor 까지만 내려가고, 눌린 부피는 주변 고리 높이의 25% 이내로만 부풀려 보존한다(스파이크 방지).
   *  - 드래그: 이웃 높이의 볼록결합(풍상 확산)이라 새로운 극값이 생기지 않는다.  - 밀대: 지난 영역만 gMin 까지 낮아진다.
   *  - 모든 연산은 변위 상한 + 스무딩 + clamp 를 거친다. 탄성 오프셋 E 도 높이 방향만.
   */
  constructor(P, topo = TOPO) {
    this.snaps = {}; this.anim = null; this.eActive = false; this.dirty = true;
    this.stats = { V: 0, foot: 0, avg: 0 };
    this.setTopology(topo, P);
    this.volumeAreas(true); this.V0 = this.stats.V;
  }

  // ── 부피 / 두께 ──
  volumeAreas(fillA) {
    const P = this.P, I = this.topo.index, A = this.A; if (fillA) A.fill(0);
    let V = 0, foot = 0;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c], cy = P[c + 1], cz = P[c + 2];
      V += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
      const ny = ((bz - az) * (cx - ax) - (bx - ax) * (cz - az)) * 0.5;
      if (ny > 0) { foot += ny; if (fillA) { const q = ny / 3; A[I[t]] += q; A[I[t + 1]] += q; A[I[t + 2]] += q; } }
    }
    return (this.stats = { V, foot, avg: foot > 1e-6 ? V / foot : 0 });
  }
  get thicknessCm() { if (this.statsDirty) { this.volumeAreas(false); this.statsDirty = false; } return this.stats.avg * UNIT_CM; }   // 변형 후 처음 읽을 때만 다시 계산
  measure() { return this.volumeAreas(false); }

  // ── 기준 격자/면적/높이 적분 (확대 계수 계산용) ──
  computeBase() {
    const t = this.topo, n = t.n, X = this.X0, I = t.index;
    this.A0 = new Float32Array(n);
    for (let k = 0; k < I.length; k += 3) {
      const a = I[k], b = I[k + 1], c = I[k + 2];
      const ny = ((X[b * 2 + 1] - X[a * 2 + 1]) * (X[c * 2] - X[a * 2]) - (X[b * 2] - X[a * 2]) * (X[c * 2 + 1] - X[a * 2 + 1])) * 0.5;
      if (ny > 0) { const q = ny / 3; this.A0[a] += q; this.A0[b] += q; this.A0[c] += q; }
    }
    let R = 0; for (let i = 0; i < n; i++) if (t.top[i]) R = Math.max(R, Math.hypot(X[i * 2], X[i * 2 + 1]));
    this.sMax = Math.min(2.6, 2.2 / Math.max(0.3, R));          // 최대 면적: 도마 밖으로 나가지 않도록
    this.Href = this.heightIntegral();
  }
  heightIntegral() { const P = this.P, top = this.topo.top, A0 = this.A0; let H = 0; for (let i = 0; i < this.topo.n; i++) if (top[i]) H += A0[i] * P[i * 3 + 1]; return H; }
  // 높이가 줄어든 만큼 면적이 늘어난다 (s²·H = H_ref). 범위를 제한하고, 실제 적용은 step() 에서 부드럽게.
  updateScale() { this.statsDirty = true; const H = this.heightIntegral(); this.sT = clamp(Math.sqrt(this.Href / Math.max(H, 1e-4)), 0.92, this.sMax); }
  applyScale() { const P = this.P, X = this.X0, s = this.sCur; for (let i = 0, n = this.topo.n; i < n; i++) { P[i * 3] = X[i * 2] * s; P[i * 3 + 2] = X[i * 2 + 1] * s; } }

  // ── 스냅샷 (단계 되돌리기용) ──
  snapshot(key, d) {
    this.snaps[key] = { topo: this.topo, P: this.P.slice(), X0: this.X0.slice(), sCur: this.sCur, sT: this.sT, Href: this.Href, V0: this.V0, solids: d ? d.solids.map(copySolid) : null };
  }
  restore(key, d) {
    const s = this.snaps[key]; if (!s) return false;
    if (s.topo !== this.topo) this.setTopology(s.topo, s.P.slice()); else this.P.set(s.P);
    this.X0 = s.X0.slice(); this.sCur = s.sCur; this.sT = s.sT; this.computeBase(); this.Href = s.Href;
    this.V0 = s.V0; this.E.fill(0); this.Ev.fill(0); this.eActive = false; this.dirty = true; this.rimTopo = null;
    if (d && s.solids) d.solids = s.solids.map(copySolid);
    this.measure(); return true;
  }
  // 위상(정점/삼각형 구성)이 바뀔 때 모든 작업 배열을 다시 만든다
  setTopology(topo, P) {
    const n = topo.n; this.topo = topo; this.P = P;
    this.E = new Float32Array(n * 3); this.Ev = new Float32Array(n * 3);
    this.Y0 = new Float32Array(n); for (let i = 0; i < n; i++) this.Y0[i] = P[i * 3 + 1];
    this.A = new Float32Array(n); this.W = new Float32Array(n); this.touched = new Int32Array(n); this.tc = 0; this.tmp = null; this.tmp2 = null;
    this.rimTopo = null; this.dome = null; this.eActive = false;
    this.X0 = new Float32Array(n * 2); for (let i = 0; i < n; i++) { this.X0[i * 2] = P[i * 3]; this.X0[i * 2 + 1] = P[i * 3 + 2]; }
    this.sCur = 1; this.sT = 1; this.computeBase();
  }
  // 현재 윗면 높이 (x,z). 반죽 바깥이면 -1
  heightAt(x, z) {
    const b = this.bindPoint(x, z); if (!b || b.mn < -1e-4) return -1;
    const P = this.P; return b.w[0] * P[b.a * 3 + 1] + b.w[1] * P[b.b * 3 + 1] + b.w[2] * P[b.c * 3 + 1];
  }
  // 모양 컷 적용: 새 위상(외곽선 안쪽만 남은 입체)으로 교체하고 고체 재료를 새 표면에 다시 붙인다 (바깥에 있던 재료는 함께 제거)
  applyCut(d, topo, P) {
    const A0 = this.P, old = [];
    for (const sd of d.solids) {
      if (!sd.bind) continue; const b = sd.bind, w = b.w;
      const ys = w[0] * A0[b.a * 3 + 1] + w[1] * A0[b.b * 3 + 1] + w[2] * A0[b.c * 3 + 1];
      old.push({ sd, x: w[0] * A0[b.a * 3] + w[1] * A0[b.b * 3] + w[2] * A0[b.c * 3], z: w[0] * A0[b.a * 3 + 2] + w[1] * A0[b.b * 3 + 2] + w[2] * A0[b.c * 3 + 2], y: ys * (1 - b.f) });
    }
    this.setTopology(topo, P); this.anim = null;
    this.volumeAreas(true); this.V0 = this.stats.V;
    const keep = [];
    for (const o of old) {
      const bp = this.bindPoint(o.x, o.z); if (!bp || bp.mn < -1e-3) continue;      // 잘려나간 영역
      const ys = bp.w[0] * P[bp.a * 3 + 1] + bp.w[1] * P[bp.b * 3 + 1] + bp.w[2] * P[bp.c * 3 + 1];
      o.sd.bind = { a: bp.a, b: bp.b, c: bp.c, w: bp.w, f: ys > 1e-4 ? clamp(1 - o.y / ys, 0, 0.85) : 0 }; keep.push(o.sd);
    }
    d.solids = keep;
    for (let i = 0; i < topo.n; i++) if (topo.top[i]) this.E[i * 3 + 1] -= 0.04;   // 잘린 직후 살짝 출렁
    this.eActive = true; this.dirty = true;
  }

  // ── 접촉 지점 주변만 변형하는 공통 헬퍼 ──
  collect(cx, cz, zr) {   // 반경 zr 안의 정점 수집
    const P = this.P, zr2 = zr * zr; let tc = 0;
    for (let i = 0; i < this.topo.n; i++) { const dx = P[i * 3] - cx, dz = P[i * 3 + 2] - cz; if (dx * dx + dz * dz <= zr2) this.touched[tc++] = i; }
    this.tc = tc;
  }
  // 윗면 높이만 이웃 평균으로 살짝 섞어 뾰족함/주름 폭주 방지
  smooth(amount = 0.22) {
    const P = this.P, T = this.touched, top = this.topo.top, { nStart, nList } = this.topo;
    const tmp = this.tmp || (this.tmp = new Float32Array(T.length));
    for (let k = 0; k < this.tc; k++) {
      const i = T[k]; if (!top[i]) { tmp[k] = P[i * 3 + 1]; continue; }
      let s = 0, c = 0;
      for (let q = nStart[i]; q < nStart[i + 1]; q++) { const j = nList[q]; if (top[j]) { s += P[j * 3 + 1]; c++; } }
      tmp[k] = c ? P[i * 3 + 1] + (s / c - P[i * 3 + 1]) * amount : P[i * 3 + 1];
    }
    for (let k = 0; k < this.tc; k++) { const i = T[k]; if (top[i]) P[i * 3 + 1] = Math.max(0, tmp[k]); }
  }
  clearW() { const W = this.W, T = this.touched; for (let k = 0; k < this.tc; k++) W[T[k]] = 0; }

  // ── 누르기: 닿은 곳은 아래로(floor 까지만), 눌린 부피는 주변 고리로 조금씩 밀려 올라간다 ──
  pressAt(cx, cz, o = {}) {
    const { rf = 0.5, rate = 1.6, dt = 0.016, floor = 0.5, yMin = 0.22, el = 0.3, soft = 0.5 } = o;
    const P = this.P, E = this.E, W = this.W, top = this.topo.top, Y0 = this.Y0, A0 = this.A0;
    const zr = rf * 3.2, k = 1 - Math.exp(-rate * (0.75 + 0.5 * soft) * Math.min(dt, 0.05));      // 프레임 시간 상한 (탭 지연 시 폭주 방지)
    this.collect(cx, cz, zr);
    let removed = 0;
    for (let q = 0; q < this.tc; q++) {
      const i = this.touched[q], i3 = i * 3, d = Math.hypot(P[i3] - cx, P[i3 + 2] - cz);
      if (top[i] && d < rf) {
        const w = 1 - ss(0, 1, d / rf), lim = Math.max(yMin, Y0[i] * floor), y = P[i3 + 1];
        if (y > lim) { const dy = Math.min((y - lim) * w * k, 0.04); P[i3 + 1] -= dy; E[i3 + 1] -= dy * el; removed += A0[i] * dy; }     // 한 번에 최대 0.04
      }
      W[i] = top[i] ? ss(0.35 * rf, rf, d) * (1 - ss(rf, zr, d)) : 0;
    }
    if (removed > 0) {
      let S = 0; for (let q = 0; q < this.tc; q++) { const i = this.touched[q]; if (W[i] > 0) S += A0[i] * W[i]; }
      if (S > 1e-6) {
        const b = removed / S;
        for (let q = 0; q < this.tc; q++) { const i = this.touched[q], w = W[i]; if (w <= 0) continue; const y = P[i * 3 + 1]; P[i * 3 + 1] += Math.min(b * w, 0.25 * Math.max(y, 0.12)); }   // 이웃 높이의 25% 이내만 → 뾰족하게 솟지 않음
      }
      this.smooth(0.2);
    }
    this.clearW(); this.updateScale(); this.eActive = true; this.dirty = true;
    return removed;
  }

  // ── 드래그: 손가락 방향으로 반죽이 밀려가며 늘어남. 이웃 높이의 볼록결합(풍상 확산) → 새 극값/스파이크가 생기지 않는다 ──
  dragAt(cx, cz, mx, mz, o = {}) {
    const { rf = 0.5, el = 0.3, phase = 0, knead = 0 } = o;
    const m = Math.hypot(mx, mz); if (m < 1e-6) return;
    const P = this.P, E = this.E, top = this.topo.top, { nStart, nList } = this.topo, ux = mx / m, uz = mz / m, zr = rf * 1.5;
    this.collect(cx, cz, zr);
    const T = this.touched, tc = this.tc, out = this.tmp2 || (this.tmp2 = new Float32Array(T.length));
    for (let k = 0; k < tc; k++) {
      const i = T[k], i3 = i * 3; if (!top[i]) { out[k] = P[i3 + 1]; continue; }
      const w = 1 - ss(0, 1, Math.hypot(P[i3] - cx, P[i3 + 2] - cz) / zr);
      let sw = 0, sh = 0, sd = 0;
      for (let q = nStart[i]; q < nStart[i + 1]; q++) {                    // 진행 방향 "뒤쪽" 이웃에서 높이를 가져온다
        const j = nList[q]; if (!top[j]) continue; const dx = P[i3] - P[j * 3], dz = P[i3 + 2] - P[j * 3 + 2], dist = Math.hypot(dx, dz) || 1, c = (dx * ux + dz * uz) / dist;
        if (c > 0.2) { const wj = c * c; sw += wj; sh += wj * P[j * 3 + 1]; sd += wj * dist; }
      }
      if (sw > 1e-6) { const a = clamp(m * 0.9 * w / (sd / sw), 0, 0.6), y = P[i3 + 1]; out[k] = y + (sh / sw - y) * a; } else out[k] = P[i3 + 1];
    }
    for (let k = 0; k < tc; k++) {
      const i = T[k], i3 = i * 3; if (!top[i]) continue;
      const d = Math.hypot(P[i3] - cx, P[i3 + 2] - cz), w = 1 - ss(0, 1, d / zr);
      const dy = out[k] - P[i3 + 1], y = out[k] + 0.012 * (1 - 0.8 * knead) * Math.sin(phase + d * 16) * w * clamp(P[i3 + 1] / 0.25);   // 눌린 주름: 치댈수록 약해짐
      const ahead = ((P[i3] - cx) * ux + (P[i3 + 2] - cz) * uz) / zr;   // 진행 방향 앞쪽은 살짝 접히듯 솟았다가(탄성) 가라앉는다
      P[i3 + 1] = Math.max(0, y); E[i3 + 1] += dy * el * 0.5 + (ahead > 0 ? 0.35 : -0.15) * Math.min(m, 0.1) * w * Math.abs(ahead) * 0.5;
    }
    this.smooth(0.15 + 0.2 * knead); this.updateScale(); this.eActive = true; this.dirty = true;
  }

  // ── 밀대: 밀대 선분(길이 2*halfL, 방향 ax,az)이 지나간 영역만 점진적으로 gMin 까지 낮아진다. 면적은 부피 보존식으로 넓어짐 ──
  rollAt(cx, cz, ax, az, step, o = {}) {
    const { halfL = 1.1, gMin = 0.24, el = 0.12, soft = 0.5 } = o;      // 최소 두께 ≈ 1.2cm: 종이/쿠키 반죽처럼 얇아지지 않는다
    const P = this.P, E = this.E, top = this.topo.top;
    const k = 1 - Math.exp(-(1.5 + 0.6 * soft) * Math.min(step, 0.15));
    this.collect(cx, cz, halfL + 0.6);
    let topY = 0, cnt = 0;
    for (let q = 0; q < this.tc; q++) {
      const i = this.touched[q], i3 = i * 3; if (!top[i]) continue;
      const dx = P[i3] - cx, dz = P[i3 + 2] - cz, u = dx * ax + dz * az, v = -dx * az + dz * ax;
      const w = (1 - ss(halfL - 0.3, halfL + 0.1, Math.abs(u))) * (1 - ss(0.12, 0.4, Math.abs(v))), y = P[i3 + 1];
      if (w > 0.2 && y > topY) topY = y;
      if (w > 0 && y > gMin) { const dy = (y - gMin) * w * k; P[i3 + 1] -= dy; E[i3 + 1] -= dy * el; cnt++; }
    }
    if (cnt) this.smooth(0.2);
    this.clearW(); this.updateScale(); this.eActive = true; this.dirty = true;
    return { mean: 0, topY };
  }

  // ── 프레임 갱신: 면적 확대 계수의 부드러운 추종 + 탄성 스프링(높이 방향) ──
  step(dt) {
    if (Math.abs(this.sCur - this.sT) > 1e-4) { this.sCur += (this.sT - this.sCur) * (1 - Math.exp(-6 * Math.min(dt, 0.05))); this.applyScale(); this.dirty = true; }
    if (this.eActive) {
      const E = this.E, Ev = this.Ev, h = Math.min(dt, 0.033); let m = 0;      // 스프링 적분 시간 상한 (불안정 방지)
      for (let i = 0; i < E.length; i++) {
        Ev[i] += (-80 * E[i] - 9 * Ev[i]) * h; E[i] += Ev[i] * h;
        if (E[i] > 0.1) E[i] = 0.1; else if (E[i] < -0.1) E[i] = -0.1;
        const a = Math.abs(E[i]) + Math.abs(Ev[i]); if (a > m) m = a;
      }
      if (m < 1e-4) { E.fill(0); Ev.fill(0); this.eActive = false; }
      this.dirty = true;
    }
  }

  // ── 윗면 위 (x,z)가 속한 삼각형 + 무게중심 좌표 (재료/토핑을 반죽에 붙이기 위함) ──
  bindPoint(x, z) {
    const P = this.P, I = this.topo.index, tt = this.topo.topTris; let best = null, bestMin = -1e9;
    for (let q = 0; q < tt.length; q++) {
      const t = tt[q], ia = I[t], ib = I[t + 1], ic = I[t + 2];
      const ax = P[ia * 3], az = P[ia * 3 + 2], bx = P[ib * 3], bz = P[ib * 3 + 2], cx = P[ic * 3], cz = P[ic * 3 + 2];
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(det) < 1e-9) continue;
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, l3 = 1 - l1 - l2;
      const mn = Math.min(l1, l2, l3);
      if (mn > bestMin) { bestMin = mn; best = { a: ia, b: ib, c: ic, w: [l1, l2, l3], mn }; if (mn >= -1e-5) break; }
    }
    if (best) { best.mn = bestMin; const w = best.w.map(v => clamp(v, 0, 1)), s = w[0] + w[1] + w[2] || 1; best.w = w.map(v => v / s); }
    return best;
  }

  // ── 발효 팽창용: 외곽(림)에서 안쪽으로의 그래프 거리 → 돔 프로파일 (림 0, 중심부 1) ──
  ensureRim() {
    const t = this.topo; if (this.rimTopo === t && this.dome) return;
    const n = t.n, P = this.P, top = t.top, { nStart, nList } = t, dist = new Float32Array(n).fill(1e9), q = [];
    for (let i = 0; i < n; i++) {
      if (!top[i]) continue;
      for (let k = nStart[i]; k < nStart[i + 1]; k++) if (!top[nList[k]]) { dist[i] = 0; q.push(i); break; }
    }
    for (let h = 0; h < q.length; h++) {                       // 최단거리 전파 (간선 길이는 수평 거리)
      const u = q[h];
      for (let k = nStart[u]; k < nStart[u + 1]; k++) {
        const v = nList[k]; if (!top[v]) continue;
        const w = Math.hypot(P[u * 3] - P[v * 3], P[u * 3 + 2] - P[v * 3 + 2]);
        if (dist[u] + w < dist[v] - 1e-6) { dist[v] = dist[u] + w; q.push(v); }
      }
    }
    let Rin = 0.2; for (let i = 0; i < n; i++) if (top[i] && dist[i] < 1e8 && dist[i] > Rin) Rin = dist[i];
    const dome = new Float32Array(n);
    for (let i = 0; i < n; i++) if (top[i] && dist[i] < 1e8) dome[i] = Math.pow(Math.sin(Math.min(1, dist[i] / Rin) * Math.PI / 2), 0.8);
    if (!this.nz || this.nz.length !== n) { this.nz = new Float32Array(n); for (let i = 0; i < n; i++) this.nz[i] = Math.sin(i * 12.9898) * 43758.5453 % 1; }
    this.rimDist = dist; this.dome = dome; this.Rin = Rin; this.rimTopo = t;
  }
  volumeOf(arr) {
    const I = this.topo.index; let V = 0;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      V += (arr[a] * (arr[b + 1] * arr[c + 2] - arr[b + 2] * arr[c + 1]) - arr[a + 1] * (arr[b] * arr[c + 2] - arr[b + 2] * arr[c]) + arr[a + 2] * (arr[b] * arr[c + 1] - arr[b + 1] * arr[c])) / 6;
    }
    return V;
  }

  // 굽기 중 외곽선이 부드러워지고(날카로운 꼭짓점이 둥글게) 옆으로 살짝 부푸는 XZ 변위장 D (위상당 1회 계산).
  //  림 변위 = (평활화된 외곽선 − 원래 외곽선) → 안쪽으로 조화 확장(자코비). 모든 정점은 중심에서 바깥으로 약간(swell) 부푼다. 변위량은 상한이 있다.
  ensureSoft() {
    const t = this.topo; if (this.softTopo === t) return; this.ensureRim();
    const n = t.n, P = this.P, top = t.top, { nStart, nList } = t, dist = this.rimDist, D = new Float32Array(n * 2);
    let cx = 0, cz = 0, c = 0; for (let i = 0; i < n; i++) if (top[i]) { cx += P[i * 3]; cz += P[i * 3 + 2]; c++; } cx /= c || 1; cz /= c || 1;
    const rim = []; for (let i = 0; i < n; i++) if (top[i] && dist[i] === 0) rim.push(i);
    const S = new Map(); for (const i of rim) S.set(i, [P[i * 3], P[i * 3 + 2]]);
    for (let it = 0; it < 18; it++) {                                   // 외곽선 평활화 (이웃 림 정점 평균)
      const nx = new Map();
      for (const i of rim) { let sx = 0, sz = 0, k = 0; for (let q = nStart[i]; q < nStart[i + 1]; q++) { const j = nList[q]; if (S.has(j)) { sx += S.get(j)[0]; sz += S.get(j)[1]; k++; } } const s = S.get(i); nx.set(i, k ? [s[0] + (sx / k - s[0]) * 0.5, s[1] + (sz / k - s[1]) * 0.5] : s); }
      for (const [i, v] of nx) S.set(i, v);
    }
    for (const i of rim) { const s = S.get(i); D[i * 2] = clamp(s[0] - P[i * 3], -0.25, 0.25); D[i * 2 + 1] = clamp(s[1] - P[i * 3 + 2], -0.25, 0.25); }
    const fixed = new Uint8Array(n); for (const i of rim) fixed[i] = 1;
    const tmp = new Float32Array(n * 2);
    for (let it = 0; it < 40; it++) {                                   // 림 변위를 안쪽으로 번지게 (조화 확장)
      tmp.set(D);
      for (let i = 0; i < n; i++) { if (!top[i] || fixed[i] || dist[i] > 1e8) continue; let sx = 0, sz = 0, k = 0; for (let q = nStart[i]; q < nStart[i + 1]; q++) { const j = nList[q]; if (top[j]) { sx += D[j * 2]; sz += D[j * 2 + 1]; k++; } } if (k) { tmp[i * 2] = sx / k; tmp[i * 2 + 1] = sz / k; } }
      D.set(tmp);
    }
    this.soft = D; this.cen = [cx, cz]; this.softTopo = t;
  }

  // ── 렌더 배열 작성: P+E 에 발효 팽창 / 오븐 스프링을 정점 단위로 더한다 ──
  //  - 높이: 외곽선까지의 거리(림 거리)로 만든 두 겹 돔(좁은 폭: 팔·꼭짓점도 통통 / 넓은 폭: 중심부 전체 볼륨) + 완만한 비대칭
  //  - XZ: 외곽선 평활화(모서리 둥글어짐) + 중심에서 바깥으로 약간 팽창. 윗면 벽(림)은 아래쪽 바닥보다 더 퍼진다 → 통통한 옆면
  //  - 균일 scale 이 아니다. 모든 값에 상한이 있어 삼각형이 뒤집히지 않는다.
  render(out, d) {
    const P = this.P, E = this.E, n = this.topo.n, top = this.topo.top;
    const f = d.ferment || 0, bk = d.bake || 0, pot = d.fermentPotential ?? 0;
    const g = f * pot + 0.25 * pot * ss(0.05, 0.5, Math.min(bk, 1.2));
    if (g > 1e-4) { this.ensureRim(); this.ensureSoft(); }
    const dome = this.dome, dist = this.rimDist, Rin = this.Rin || 1, soft = this.soft, cen = this.cen, m = this.topo.m;
    const dcap = Math.max(0.2, Rin * 0.55), rise0 = Math.min(0.75, 0.18 + 0.48 * Rin), capH = 1.25 * Math.max(0.4, Rin);
    const gs = Math.min(1, g), swell = 0.1 * gs, lump = (d.baked || bk > 0 ? 0 : 0.016) * (1 - Math.min(1, d.knead || 0));
    for (let i = 0; i < n; i++) {
      const i3 = i * 3; let x = P[i3] + E[i3], z = P[i3 + 2] + E[i3 + 2], y = Math.max(0, P[i3 + 1] + E[i3 + 1]);
      if (g > 1e-4 && soft) {
        let ti = i, wb = 1; if (!top[i]) { if (m && i >= m) { ti = i - m; wb = 0.2; } else ti = -1; }     // 바닥 정점은 짝이 되는 윗면 정점의 변위를 약하게 따른다
        if (ti >= 0) { x += (soft[ti * 2] * gs + (P[ti * 3] - cen[0]) * swell) * wb; z += (soft[ti * 2 + 1] * gs + (P[ti * 3 + 2] - cen[1]) * swell) * wb; }
        if (top[i] && dist[i] < 1e8) {
          const dl = Math.pow(Math.sin(Math.min(1, dist[i] / dcap) * Math.PI / 2), 0.85), dg = dome[i], ds = Math.pow(Math.sin(Math.min(1, dist[i] / 0.24) * Math.PI / 2), 0.6), mix = 0.4 * ds + 0.35 * dl + 0.25 * dg;     // ds: 외곽선 바로 안쪽에서 가파르게 올라오는 둥근 어깨(수직 단면 제거)
          const asym = 1 + 0.13 * Math.sin(2.3 * x + 0.7 * z + 1.1) + 0.09 * Math.sin(1.7 * z - 1.9 * x + 0.4);                 // 위치에 따라 조금씩 다른 부풀기
          const cp = Math.max(capH, 2.5 * y + 0.25); y = y * (1 + 0.5 * g * mix) + g * rise0 * mix * asym; y = cp * Math.tanh(y / cp);     // 원래 높이에 비례한 상한: 이미 두꺼운 반죽도 ×1.5~2 로 부푼다
        }
      }
      if (lump > 0 && top[i]) y += lump * (Math.sin(7.3 * x + 3.1 * z) + 0.8 * Math.sin(5.1 * z - 4.7 * x + 1.3) + 0.5 * Math.sin(12 * x + 9 * z)) * Math.min(1, y / 0.12);     // 덜 치댄 반죽의 울퉁불퉁함: 치댈수록 매끈해진다
      out[i3] = x; out[i3 + 1] = Math.max(0, y); out[i3 + 2] = z;
    }
  }
}
