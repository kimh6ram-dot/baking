// 생크림이 올라가는 "하나의 3D 표면": 케이크의 윗면·둥근 모서리·옆면(실제 삼각형) + 케이크 둘레의 판.
//  - 크림 두께는 이 표면의 정점마다 저장한다(위에서 내려다본 높이 격자는 옆면을 표현하지 못한다)
//  - 짜 놓은 크림의 접지·눌림, 스패츌러 접촉이 모두 같은 표면을 기준으로 한다. 좌표는 모두 dough.group 로컬
import * as THREE from 'three';

const CELL = 0.12, MAX_EDGE = 0.062, PLATE_STEP = 0.062;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const key = (i, j, k) => ((i + 64) * 128 + (j + 64)) * 128 + (k + 64);
const cell = v => Math.floor(v / CELL);

export class CreamSurface {
  // A: 정점 좌표, I: 인덱스, topTris: 윗면 삼각형 시작 위치들, plate: { x0, x1, z0, z1, y } (선택)
  constructor(A, I, topTris, plate = null) {
    const P = [], Nn = [], map = new Map();
    const vert = i => { let v = map.get(i); if (v === undefined) { v = P.length / 3; map.set(i, v); P.push(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]); Nn.push(0, 0, 0); } return v; };
    let tris = []; for (let q = 0; q < topTris.length; q++) { const t = topTris[q]; tris.push([vert(I[t]), vert(I[t + 1]), vert(I[t + 2])]); }
    for (const [a, b, c] of tris) {
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2], n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (const i of [a, b, c]) for (let k = 0; k < 3; k++) Nn[i * 3 + k] += n[k];
    }
    let up = 0; for (let i = 1; i < Nn.length; i += 3) up += Nn[i]; const sg = up < 0 ? -1 : 1;
    const unit = i => { const l = Math.hypot(Nn[i], Nn[i + 1], Nn[i + 2]) || 1; Nn[i] /= l; Nn[i + 1] /= l; Nn[i + 2] /= l; };
    for (let i = 0; i < Nn.length; i += 3) { Nn[i] *= sg; Nn[i + 1] *= sg; Nn[i + 2] *= sg; unit(i); }
    this.outline = boundary(tris, P);
    // 바닥에 닿는 외곽선의 법선은 바깥 수평 방향 → 마감이 판에 붙어 고르게 이어진다
    let cx = 0, cz = 0; for (let i = 0; i < P.length; i += 3) { cx += P[i]; cz += P[i + 2]; } cx /= P.length / 3; cz /= P.length / 3; this.cen = [cx, cz];
    for (let i = 0; i < P.length; i += 3) { if (P[i + 1] > 0.02) continue; const h = Math.hypot(Nn[i], Nn[i + 2]); if (h > 0.1) { Nn[i] /= h; Nn[i + 2] /= h; Nn[i + 1] = 0; } }
    // 긴 변만 나눈다(공유 변 기준이라 틈이 생기지 않는다): 가파른 옆면의 길쭉한 삼각형도 촘촘해진다
    const len = (u, v) => Math.hypot(P[u * 3] - P[v * 3], P[u * 3 + 1] - P[v * 3 + 1], P[u * 3 + 2] - P[v * 3 + 2]);
    for (let round = 0; round < 6; round++) {
      const mid = new Map(), m = (u, v) => {
        if (len(u, v) <= MAX_EDGE) return -1;
        const k = u < v ? u * 100000 + v : v * 100000 + u; let w = mid.get(k);
        if (w === undefined) { w = P.length / 3; mid.set(k, w); for (let c = 0; c < 3; c++) { P.push((P[u * 3 + c] + P[v * 3 + c]) / 2); Nn.push(Nn[u * 3 + c] + Nn[v * 3 + c]); } unit(w * 3); }
        return w;
      };
      const out = [];
      for (const [a, b, c] of tris) {
        const ab = m(a, b), bc = m(b, c), ca = m(c, a), n = (ab >= 0) + (bc >= 0) + (ca >= 0);
        if (!n) out.push([a, b, c]);
        else if (n === 3) out.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
        else {
          // 돌려서 나뉜 변이 ab(와 bc)에 오게 한다
          let [p, q, r, pq, qr] = ab >= 0 && (n === 1 || bc >= 0) ? [a, b, c, ab, bc] : bc >= 0 && (n === 1 || ca >= 0) ? [b, c, a, bc, ca] : [c, a, b, ca, ab];
          if (n === 1) out.push([p, pq, r], [pq, q, r]); else out.push([pq, q, qr], [p, pq, qr], [p, qr, r]);
        }
      }
      tris = out; if (!mid.size) break;
    }
    this.nCake = P.length / 3;
    if (plate) {
      const nx = Math.ceil((plate.x1 - plate.x0) / PLATE_STEP), nz = Math.ceil((plate.z1 - plate.z0) / PLATE_STEP), inner = new Uint8Array((nx + 1) * (nz + 1)), id = new Int32Array((nx + 1) * (nz + 1)).fill(-1);
      const xz = (i, j) => [plate.x0 + (plate.x1 - plate.x0) * i / nx, plate.z0 + (plate.z1 - plate.z0) * j / nz];
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const [x, z] = xz(i, j); inner[j * (nx + 1) + i] = inside(x, z, this.outline) && edgeDist(x, z, this.outline) > 0.1 ? 1 : 0; }      // 케이크 밑에 깊이 가려지는 곳은 만들지 않는다
      const pv = (i, j) => { const k = j * (nx + 1) + i; if (id[k] < 0) { id[k] = P.length / 3; const [x, z] = xz(i, j); P.push(x, plate.y, z); Nn.push(0, 1, 0); } return id[k]; };
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const k = j * (nx + 1) + i; if (inner[k] && inner[k + 1] && inner[k + nx + 1] && inner[k + nx + 2]) continue;
        const a = pv(i, j), b = pv(i + 1, j), c = pv(i, j + 1), d = pv(i + 1, j + 1); tris.push([a, c, b], [b, c, d]);
      }
    }
    this.P = Float32Array.from(P); this.N = Float32Array.from(Nn); this.n = P.length / 3;
    this.index = new Uint32Array(tris.length * 3); tris.forEach((t, k) => this.index.set(t, k * 3));
    this.buildTopology(); this.buildGrids();
  }
  buildTopology() {
    const { n, index, P } = this, area = this.area = new Float32Array(n), nb = Array.from({ length: n }, () => new Set());
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Triangle();
    for (let i = 0; i < index.length; i += 3) {
      const u = index[i], v = index[i + 1], w = index[i + 2]; t.set(a.fromArray(P, u * 3), b.fromArray(P, v * 3), c.fromArray(P, w * 3));
      const s = t.getArea() / 3; area[u] += s; area[v] += s; area[w] += s;
      nb[u].add(v).add(w); nb[v].add(u).add(w); nb[w].add(u).add(v);
    }
    for (let v = 0; v < n; v++) area[v] = Math.max(area[v], 2e-4);
    this.nStart = new Int32Array(n + 1); for (let v = 0; v < n; v++) this.nStart[v + 1] = this.nStart[v] + nb[v].size;
    this.nList = new Int32Array(this.nStart[n]); for (let v = 0; v < n; v++) { let k = this.nStart[v]; for (const q of nb[v]) this.nList[k++] = q; }
  }
  buildGrids() {
    const { P, index, n } = this, push = (m, k, v) => { let l = m.get(k); if (!l) m.set(k, l = []); l.push(v); };
    this.vGrid = new Map(); for (let v = 0; v < n; v++) push(this.vGrid, key(cell(P[v * 3]), cell(P[v * 3 + 1]), cell(P[v * 3 + 2])), v);
    this.tGrid = new Map(); this.stamp = new Int32Array(index.length / 3); this.tick = 0;
    for (let t = 0; t < index.length / 3; t++) {
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let e = 0; e < 3; e++) for (let k = 0; k < 3; k++) { const x = P[index[t * 3 + e] * 3 + k]; lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); }
      for (let i = cell(lo[0]); i <= cell(hi[0]); i++) for (let j = cell(lo[1]); j <= cell(hi[1]); j++) for (let k = cell(lo[2]); k <= cell(hi[2]); k++) push(this.tGrid, key(i, j, k), t);
    }
  }
  // 반경 R 안의 정점마다 fn(v)
  near(x, y, z, R, fn) {
    const { P } = this;
    for (let i = cell(x - R); i <= cell(x + R); i++) for (let j = cell(y - R); j <= cell(y + R); j++) for (let k = cell(z - R); k <= cell(z + R); k++) {
      const l = this.vGrid.get(key(i, j, k)); if (!l) continue;
      for (const v of l) { const dx = P[v * 3] - x, dy = P[v * 3 + 1] - y, dz = P[v * 3 + 2] - z; if (dx * dx + dy * dy + dz * dz <= R * R) fn(v); }
    }
  }
  // 광선과 표면의 가장 가까운 교점. 반환: { t, tri, u, v } 또는 null (o, d 는 [x,y,z], d 는 단위 벡터)
  ray(ox, oy, oz, dx, dy, dz, max = 1) {
    const { P, index, tGrid, stamp } = this, tick = ++this.tick; let best = null, bt = max;
    const step = CELL * 0.5;
    for (let s = 0; s <= max + step && s - CELL <= bt; s += step) {
      const m = Math.min(s, max), l = tGrid.get(key(cell(ox + dx * m), cell(oy + dy * m), cell(oz + dz * m))); if (!l) continue;
      for (const t of l) {
        if (stamp[t] === tick) continue; stamp[t] = tick;
        const a = index[t * 3] * 3, b = index[t * 3 + 1] * 3, c = index[t * 3 + 2] * 3;
        const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2], e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-10) continue;
        const tx = ox - P[a], ty = oy - P[a + 1], tz = oz - P[a + 2], u = (tx * px + ty * py + tz * pz) / det; if (u < -1e-4 || u > 1.0001) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) / det; if (v < -1e-4 || u + v > 1.0002) continue;
        const h = (e2x * qx + e2y * qy + e2z * qz) / det; if (h >= 0 && h < bt) { bt = h; best = { t: h, tri: t, u, v }; }
      }
    }
    return best;
  }
  // 표면에서 가장 가까운 점. hint 이내에서 먼저 찾는다. 반환: { x, y, z, tri, b: [w0,w1,w2], d }
  closest(x, y, z, hint = CELL) {
    const { P, index, tGrid, stamp } = this, T = this._T || (this._T = new THREE.Triangle()), p = this._p || (this._p = new THREE.Vector3()), q = this._q || (this._q = new THREE.Vector3());
    p.set(x, y, z); let best = null, bd = 1e9;
    for (let R = Math.max(0.03, hint); ; R *= 2) {
      const tick = ++this.tick;
      for (let i = cell(x - R); i <= cell(x + R); i++) for (let j = cell(y - R); j <= cell(y + R); j++) for (let k = cell(z - R); k <= cell(z + R); k++) {
        const l = tGrid.get(key(i, j, k)); if (!l) continue;
        for (const t of l) {
          if (stamp[t] === tick) continue; stamp[t] = tick;
          T.a.fromArray(P, index[t * 3] * 3); T.b.fromArray(P, index[t * 3 + 1] * 3); T.c.fromArray(P, index[t * 3 + 2] * 3); T.closestPointToPoint(p, q);
          const d = q.distanceToSquared(p); if (d < bd) { bd = d; best = { x: q.x, y: q.y, z: q.z, tri: t }; }
        }
      }
      if ((best && bd <= R * R) || R > 6) break;
    }
    if (!best) return null;
    T.a.fromArray(P, index[best.tri * 3] * 3); T.b.fromArray(P, index[best.tri * 3 + 1] * 3); T.c.fromArray(P, index[best.tri * 3 + 2] * 3);
    const bc = T.getBarycoord(q.set(best.x, best.y, best.z), p); const w = bc ? [clamp(p.x), clamp(p.y), clamp(p.z)] : [1, 0, 0], s = w[0] + w[1] + w[2] || 1;
    best.b = [w[0] / s, w[1] / s, w[2] / s]; best.d = Math.sqrt(bd); return best;
  }
  // 삼각형 위 무게중심좌표의 법선
  normalAt(tri, b, out) {
    const { N, index } = this; out[0] = out[1] = out[2] = 0;
    for (let e = 0; e < 3; e++) { const v = index[tri * 3 + e] * 3; for (let k = 0; k < 3; k++) out[k] += N[v + k] * b[e]; }
    const l = Math.hypot(out[0], out[1], out[2]) || 1; out[0] /= l; out[1] /= l; out[2] /= l; return out;
  }
}

// 윗면 삼각형의 바깥 변(= 케이크가 판에 닿는 외곽선): [[x0,z0,x1,z1], ...]
function boundary(tris, P) {
  const dir = new Set(); for (const [a, b, c] of tris) { dir.add(a * 100000 + b); dir.add(b * 100000 + c); dir.add(c * 100000 + a); }
  const out = []; for (const k of dir) { const u = Math.floor(k / 100000), v = k % 100000; if (!dir.has(v * 100000 + u)) out.push([P[u * 3], P[u * 3 + 2], P[v * 3], P[v * 3 + 2]]); }
  return out;
}
export function inside(x, z, edges) {
  let c = false;
  for (const [x0, z0, x1, z1] of edges) if ((z0 > z) !== (z1 > z) && x < (x1 - x0) * (z - z0) / (z1 - z0) + x0) c = !c;
  return c;
}
export function edgeDist(x, z, edges) {
  let best = 1e9;
  for (const [x0, z0, x1, z1] of edges) { const ex = x1 - x0, ez = z1 - z0, l2 = ex * ex + ez * ez, t = l2 > 0 ? clamp(((x - x0) * ex + (z - z0) * ez) / l2) : 0, d = Math.hypot(x - x0 - ex * t, z - z0 - ez * t); if (d < best) best = d; }
  return best;
}
