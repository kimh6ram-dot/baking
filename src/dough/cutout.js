// 외곽선(폴리곤, xz 평면) → 입체 반죽 메시.
//  - 외곽선을 균일하게 재샘플하고 내부에 육각 격자점을 채워 델로네 삼각분할
//  - 윗면 높이는 "기존 반죽 표면"을 샘플링 (두께·굴곡 유지), 가장자리는 둥근 베벨로 0까지 내려감
//  - 바닥은 평평한 복제 정점 (외곽 정점은 윗면과 공유 → 닫힌 입체)
//  - 삼각분할이 외곽선과 어긋나면(닫힘 검사 실패) 간격을 바꿔 재시도, 마지막엔 earcut + 세분화로 대체
import * as THREE from 'three';
import Delaunator from 'delaunator';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export function polyArea(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; }
export function polyCentroid(p) { let x = 0, z = 0; for (const q of p) { x += q[0]; z += q[1]; } return [x / p.length, z / p.length]; }
export function pip(x, z, p) {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const xi = p[i][0], zi = p[i][1], xj = p[j][0], zj = p[j][1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
export function distPoly(x, z, p) {
  let best = 1e9;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], ex = b[0] - a[0], ez = b[1] - a[1], l2 = ex * ex + ez * ez;
    const t = l2 > 0 ? clamp(((x - a[0]) * ex + (z - a[1]) * ez) / l2) : 0;
    const d = Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t); if (d < best) best = d;
  }
  return best;
}
export function resample(p, h) {
  const n0 = p.length; let per = 0; const seg = [];
  for (let i = 0; i < n0; i++) { const a = p[i], b = p[(i + 1) % n0], l = Math.hypot(b[0] - a[0], b[1] - a[1]); seg.push(l); per += l; }
  const n = Math.max(16, Math.round(per / h)), step = per / n, out = []; let i = 0, acc = 0;
  for (let k = 0; k < n; k++) {
    const target = k * step;
    while (acc + seg[i] < target && i < n0 - 1) { acc += seg[i]; i++; }
    const a = p[i], b = p[(i + 1) % n0], t = seg[i] > 0 ? (target - acc) / seg[i] : 0;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}
export function smoothPoly(p, iters = 2, a = 0.5) {
  for (let k = 0; k < iters; k++) p = p.map((q, i) => { const u = p[(i + p.length - 1) % p.length], v = p[(i + 1) % p.length]; return [q[0] + ((u[0] + v[0]) / 2 - q[0]) * a, q[1] + ((u[1] + v[1]) / 2 - q[1]) * a]; });
  return p;
}
function segCross(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
  return o1 * o2 < 0 && o3 * o4 < 0;
}
export function selfIntersects(p, tol = 0) {
  const n = p.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;                    // 이웃한 변
    if (tol && i < tol && j > n - 1 - tol) continue;          // 시작/끝 겹침(닫는 부분) 허용
    if (segCross(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n])) return true;
  }
  return false;
}

// 격자/델로네 삼각분할 시도. 성공 시 { pts, tris } (pts[0..nb) = 외곽 정점)
function triangulate(B, hh, attempt, poly) {
  const nb = B.length, pts = B.slice();
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const [x, z] of B) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const dz = hh * 0.866, ox = attempt * 0.31 * hh, oz = attempt * 0.17 * hh;
  for (let row = 0, z = z0 + dz * 0.5 + oz; z < z1; z += dz, row++) {
    for (let x = x0 + ((row & 1) ? hh / 2 : 0) + ox; x < x1; x += hh) if (pip(x, z, B) && distPoly(x, z, B) >= 0.62 * hh) pts.push([x, z]);
  }
  const del = Delaunator.from(pts), T = del.triangles, tris = [];
  for (let t = 0; t < T.length; t += 3) {
    let a = T[t], b = T[t + 1], c = T[t + 2];
    const cx = (pts[a][0] + pts[b][0] + pts[c][0]) / 3, cz = (pts[a][1] + pts[b][1] + pts[c][1]) / 3;
    if (!pip(cx, cz, B)) continue;
    const ny = (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]) - (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]);
    if (Math.abs(ny) < 1e-10) continue;
    if (ny < 0) { const s = b; b = c; c = s; }
    tris.push([a, b, c]);
  }
  // 닫힘 검사: 외곽 변은 1번, 나머지 변은 정확히 2번, 사용되지 않은 정점 없음
  const cnt = new Map(), key = (u, v) => u < v ? u * 100000 + v : v * 100000 + u, used = new Uint8Array(pts.length);
  for (const [a, b, c] of tris) { for (const [u, v] of [[a, b], [b, c], [c, a]]) cnt.set(key(u, v), (cnt.get(key(u, v)) || 0) + 1); used[a] = used[b] = used[c] = 1; }
  for (let i = 0; i < nb; i++) { if (cnt.get(key(i, (i + 1) % nb)) !== 1) return null; if (!used[i]) return null; }
  for (const [k, c] of cnt) { if (c > 2) return null; if (c === 1) { const u = Math.floor(k / 100000), v = k % 100000; if (!(u < nb && v < nb && ((v - u + nb) % nb === 1 || (u - v + nb) % nb === 1))) return null; } }
  // 사용되지 않은 내부 정점 제거 (재색인)
  const map = new Int32Array(pts.length).fill(-1), P2 = []; let m = 0;
  for (let i = 0; i < pts.length; i++) if (i < nb || used[i]) { map[i] = m++; P2.push(pts[i]); }
  return { pts: P2, tris: tris.map(t => [map[t[0]], map[t[1]], map[t[2]]]) };
}

// 대체 경로: earcut 삼각분할 후 3회 세분화 (항상 닫힌 메시)
function fallback(B) {
  const pts = B.slice(), base = THREE.ShapeUtils.triangulateShape(B.map(p => new THREE.Vector2(p[0], p[1])), []);
  let tris = base.map(t => t.slice());
  for (let it = 0; it < 2; it++) {
    const mid = new Map(), out = [];
    const m = (u, v) => { const k = u < v ? u * 100000 + v : v * 100000 + u; if (!mid.has(k)) { pts.push([(pts[u][0] + pts[v][0]) / 2, (pts[u][1] + pts[v][1]) / 2]); mid.set(k, pts.length - 1); } return mid.get(k); };
    for (const [a, b, c] of tris) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); out.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]); }
    tris = out;
  }
  tris = tris.map(([a, b, c]) => ((pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]) - (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) < 0 ? [a, c, b] : [a, b, c]));
  // 세분화로 외곽선 위에 생긴 중점도 외곽 정점이다 → 한 번만 쓰인 변의 정점을 모아 앞쪽으로 재배열 (윗면/바닥이 외곽에서 공유되도록)
  const cnt = new Map(), key = (u, v) => (u < v ? u * 100000 + v : v * 100000 + u);
  for (const [a, b, c] of tris) for (const [u, v] of [[a, b], [b, c], [c, a]]) cnt.set(key(u, v), (cnt.get(key(u, v)) || 0) + 1);
  const isB = new Uint8Array(pts.length); for (const [k, n] of cnt) if (n === 1) { isB[Math.floor(k / 100000)] = 1; isB[k % 100000] = 1; }
  const order = [], rest = []; for (let i = 0; i < pts.length; i++) (isB[i] ? order : rest).push(i);
  const nb = order.length, map = new Int32Array(pts.length); order.concat(rest).forEach((old, ni) => { map[old] = ni; });
  return { pts: order.concat(rest).map(i => pts[i]), tris: tris.map(t => t.map(i => map[i])), nb };
}

// 모든 유향 변이 반대 방향 변과 짝을 이루면 닫힌 방향성 입체
export function isWatertight(idx) {
  const e = new Map();
  for (let k = 0; k < idx.length; k += 3) for (const [u, v] of [[idx[k], idx[k + 1]], [idx[k + 1], idx[k + 2]], [idx[k + 2], idx[k]]]) { const key = u * 100000 + v; if (e.has(key)) return false; e.set(key, 1); }
  for (const key of e.keys()) { const u = Math.floor(key / 100000), v = key % 100000; if (!e.has(v * 100000 + u)) return false; }
  return true;
}

/**
 * @param poly    외곽선 [[x,z],...] (닫힌 폴리곤)
 * @param sampleY (x,z) => 기존 반죽 윗면 높이 (바깥이면 음수)
 * @returns { topo, P, vertexCount, attempts, fallback }
 */
export function buildCutout(poly, sampleY, opts = {}) {
  const area = Math.abs(polyArea(poly)), baseH = clamp(Math.sqrt(area / (0.866 * 1500)), 0.045, 0.12);
  for (let attempt = 0; attempt < (opts.forceFallback ? 0 : 6); attempt++) {
    const hh = baseH * (1 + 0.14 * attempt), B = resample(poly, hh), res = triangulate(B, hh, attempt, poly);
    if (!res) continue;
    const out = assemble(res, B, sampleY, opts);
    if (isWatertight(out.topo.index)) return { ...out, attempts: attempt + 1, fallback: false };
  }
  // 최후 수단 1: earcut + 세분화
  const B = resample(poly, baseH * 1.6), fb = assemble(fallback(B), B, sampleY, opts);
  if (isWatertight(fb.topo.index)) return { ...fb, attempts: 6, fallback: 'earcut' };
  // 최후 수단 2: 같은 넓이의 원 (항상 성공) — 어떤 외곽선이 들어와도 이후 단계가 깨지지 않도록
  const [cx, cz] = polyCentroid(poly), r = Math.sqrt(area / Math.PI), circ = Array.from({ length: 64 }, (_, i) => [cx + Math.cos(i / 64 * 6.2832) * r, cz + Math.sin(i / 64 * 6.2832) * r]);
  for (let attempt = 0; attempt < 6; attempt++) {
    const hh = baseH * (1 + 0.1 * attempt), Bc = resample(circ, hh), res = triangulate(Bc, hh, attempt, circ);
    if (res) { const out = assemble(res, Bc, sampleY, opts); if (isWatertight(out.topo.index)) return { ...out, attempts: 12, fallback: 'circle' }; }
  }
  throw new Error('cutout failed');
}

function assemble(res, B, sampleY, opts = {}) {
  const { pts, tris } = res, nb = res.nb ?? B.length, m = pts.length, n = 2 * m;   // 윗면 m + 바닥 m (외곽 정점도 분리)

  // 높이: 기존 표면 × 둥근 베벨 (가장자리 0 → 안쪽으로 1/4 타원)
  const P = new Float32Array(n * 3), dd = new Float32Array(m); let Din = 0.12;
  for (let i = nb; i < m; i++) { dd[i] = distPoly(pts[i][0], pts[i][1], B); if (dd[i] > Din) Din = dd[i]; }
  const Dp = Math.min(Din, 0.55);                                   // 돔이 완성되는 외곽선 거리: 너무 큰 모양에서도 윗면이 지나치게 뾰족/평평하지 않게
  for (let i = 0; i < m; i++) {
    const x = pts[i][0], z = pts[i][1];
    let y0 = sampleY(x, z); if (y0 < (opts.plateau ? 0.08 : 0.24)) y0 = opts.plateau ? 0.08 : 0.24;                // 최소 두께 보장 (납작한 쿠키 방지)
    let y = 0;
    if (i >= nb && opts.plateau) { const bw = clamp(0.8 * y0, 0.08, 0.22), t = clamp(dd[i] / bw); y = y0 * Math.sqrt(1 - (1 - t) * (1 - t)); }       // 플레이어가 만든 반죽: 높이장의 두께를 그대로, 가장자리만 둥글게
    else if (i >= nb) { const t = clamp(dd[i] / Dp); y = (y0 * 1.15 + 0.04) * Math.pow(Math.sqrt(1 - (1 - t) * (1 - t)), 0.9); }   // 외곽 0 → 안쪽으로 둥글게 솟는 곡면(날카로운 꺾임 없음)
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
  }
  for (let i = 0; i < m; i++) { const j = m + i; P[j * 3] = pts[i][0]; P[j * 3 + 1] = 0; P[j * 3 + 2] = pts[i][1]; }
  const bot = i => m + i;

  // 외곽(한 번만 쓰인 유향 변) → 두께 0 의 벽 삼각형으로 윗면/바닥 외곽을 이어 닫힌 입체로 만든다
  const dir = new Set(); for (const [a, b, c] of tris) { dir.add(a * 100000 + b); dir.add(b * 100000 + c); dir.add(c * 100000 + a); }
  const rim = []; for (const k of dir) { const u = Math.floor(k / 100000), v = k % 100000; if (u < nb && v < nb && !dir.has(v * 100000 + u)) rim.push([u, v]); }
  const idx = new (n > 65000 ? Uint32Array : Uint16Array)(tris.length * 6 + rim.length * 6);
  tris.forEach(([a, b, c], k) => { idx[k * 3] = a; idx[k * 3 + 1] = b; idx[k * 3 + 2] = c; });
  const off = tris.length * 3;
  tris.forEach(([a, b, c], k) => { idx[off + k * 3] = bot(a); idx[off + k * 3 + 1] = bot(c); idx[off + k * 3 + 2] = bot(b); });

  let w = tris.length * 6;
  for (const [u, v] of rim) { idx[w++] = v; idx[w++] = u; idx[w++] = bot(u); idx[w++] = v; idx[w++] = bot(u); idx[w++] = bot(v); }

  // 인접 리스트, 플래그, UV
  const sets = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; sets[a].add(b); sets[a].add(c); sets[b].add(a); sets[b].add(c); sets[c].add(a); sets[c].add(b); }
  const nStart = new Uint32Array(n + 1); let tot = 0;
  for (let i = 0; i < n; i++) { nStart[i] = tot; tot += sets[i].size; } nStart[n] = tot;
  const nList = new Uint32Array(tot); let q = 0; for (let i = 0; i < n; i++) for (const j of sets[i]) nList[q++] = j;
  const top = new Uint8Array(n), uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { top[i] = i < m ? 1 : 0; uv[i * 2] = P[i * 3] * 0.5 + 0.5; uv[i * 2 + 1] = P[i * 3 + 2] * 0.5 + 0.5; }
  const topTris = new Int32Array(tris.length); for (let k = 0; k < tris.length; k++) topTris[k] = k * 3;
  return { topo: { n, m, U: null, index: idx, nStart, nList, top, uv, topTris }, P, vertexCount: n };
}
