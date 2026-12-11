// 한 입 베어 먹기: 이빨 자국 모양(톱니 원호)의 수직 곡면으로 조각을 실제로 파내고, 파인 자리에 속살 단면을 채운다.
import * as THREE from 'three';
import { split, skinEdge, loops, inPoly, footprint } from './cutGeometry.js';

const TOOTH = 0.2, DEPTH = 0.065, FINE = 0.04;      // 이 하나의 폭, 이 자국 깊이, 자국 근처 삼각형의 최대 변 길이
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// 베어 무는 모양: 중심 B, 반지름 R 인 원 + 케이크 쪽으로 볼록한 이 자국. sd > 0 이 남는 쪽
function biteShape(bx, bz, R, a0) {
  const radius = th => R + DEPTH * Math.abs(Math.sin(Math.PI * th * R / TOOTH));
  const angle = (x, z) => { const t = Math.atan2(z - bz, x - bx) - a0; return t - Math.PI * 2 * Math.round(t / (Math.PI * 2)); };
  const at = u => { const th = u / R, r = radius(th); return [bx + Math.cos(th + a0) * r, bz + Math.sin(th + a0) * r]; };
  const normal = u => {                                    // 파인 쪽(입 안)을 향한다
    const th = u / R, c = Math.cos(th + a0), s = Math.sin(th + a0), k = Math.PI * R / TOOTH;
    const slope = DEPTH * k * Math.cos(th * k) * Math.sign(Math.sin(th * k)) / radius(th);
    const x = -(c + s * slope), z = -(s - c * slope), l = Math.hypot(x, z); return [x / l, 0, z / l];
  };
  const u = (x, z) => angle(x, z) * R;
  return { sd: (x, z) => Math.hypot(x - bx, z - bz) - radius(angle(x, z)), u, at, normal, project: (x, z) => at(u(x, z)) };
}

// 표시된 변의 가운데에 점을 넣어 삼각형을 나눈다(이웃 삼각형도 같은 변은 같이 나뉘어 틈이 없다)
function subdivide(mesh, needs, midpoint) {
  for (let pass = 0; pass < 8; pass++) {
    const cache = new Map(), out = [], I = mesh.index; let changed = false;
    const mid = (a, b) => {
      const key = a < b ? a + ',' + b : b + ',' + a; if (cache.has(key)) return cache.get(key);
      let id = -1;
      if (needs(a, b)) { id = mesh.attrs.position.a.length / 3; midpoint(a, b); changed = true; }
      cache.set(key, id); return id;
    };
    for (let t = 0; t < I.length; t += 3) {
      const v = [I[t], I[t + 1], I[t + 2]], m = [mid(v[0], v[1]), mid(v[1], v[2]), mid(v[2], v[0])], n = m.filter(x => x >= 0).length;
      if (!n) { out.push(...v); continue; }
      if (n === 3) { out.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]); continue; }
      let r = 0; while (n === 1 ? m[r] < 0 : m[(r + 2) % 3] >= 0) r++;               // 1변: 그 변을 0번으로, 2변: 안 나뉘는 변을 2번으로
      const a = v[r], b = v[(r + 1) % 3], c = v[(r + 2) % 3], ab = m[r], bc = m[(r + 1) % 3];
      if (n === 1) out.push(a, ab, c, ab, b, c); else out.push(ab, b, bc, a, ab, bc, a, bc, c);
    }
    mesh.index = out; if (!changed) break;
  }
  return mesh;
}
const pushMid = (mesh, a, b) => { for (const { a: arr, n } of Object.values(mesh.attrs)) for (let k = 0; k < n; k++) arr.push((arr[a * n + k] + arr[b * n + k]) / 2); };

// 자국이 지나가는 곳의 삼각형만 잘게 (원본 배열은 건드리지 않는다)
function refine(mesh, shape) {
  const copy = { index: mesh.index.slice(), attrs: Object.fromEntries(Object.entries(mesh.attrs).map(([k, v]) => [k, { a: v.a.slice(), n: v.n }])) };
  const P = copy.attrs.position.a;
  return subdivide(copy, (a, b) => {
    const ax = P[a * 3], az = P[a * 3 + 2], bx = P[b * 3], bz = P[b * 3 + 2], len = Math.hypot(bx - ax, P[b * 3 + 1] - P[a * 3 + 1], bz - az);
    return len > FINE && Math.min(Math.abs(shape.sd(ax, az)), Math.abs(shape.sd(bx, bz)), Math.abs(shape.sd((ax + bx) / 2, (az + bz) / 2))) < len;
  }, (a, b) => pushMid(copy, a, b));
}

// 파인 면 채우기: 곡면을 (u, 높이) 평면에 펼쳐 삼각형을 만든 뒤 다시 감는다
function biteCap(segments, shape, colorSize = 0) {
  const mesh = { index: [], attrs: { position: { a: [], n: 3 }, normal: { a: [], n: 3 }, uv: { a: [], n: 2 } } };
  if (colorSize) mesh.attrs.color = { a: [], n: colorSize };
  const rings = loops(segments).map(l => ({ src: l, pts: l.map(v => new THREE.Vector2(shape.u(v.position[0], v.position[2]), v.position[1])) })).filter(r => Math.abs(THREE.ShapeUtils.area(r.pts)) > 2e-6);
  for (const r of rings) r.depth = rings.filter(o => o !== r && inPoly(r.pts[0], o.pts)).length;
  for (const outer of rings) {
    if (outer.depth % 2) continue;
    const holes = rings.filter(h => h.depth === outer.depth + 1 && inPoly(h.pts[0], outer.pts));
    const all = [outer, ...holes], flat = all.flatMap(r => r.src), flat2 = all.flatMap(r => r.pts), base = mesh.attrs.position.a.length / 3;
    const faces = THREE.ShapeUtils.triangulateShape(outer.pts.slice(), holes.map(h => h.pts.slice()));
    flat.forEach((v, i) => {
      mesh.attrs.position.a.push(...v.position); mesh.attrs.normal.a.push(...shape.normal(flat2[i].x)); mesh.attrs.uv.a.push(flat2[i].x * 0.9, flat2[i].y * 0.9);
      if (colorSize) for (let k = 0; k < colorSize; k++) mesh.attrs.color.a.push(v.color ? v.color[k] ?? 1 : 1);
    });
    for (const [i, j, k] of faces) {
      const a = flat2[i], b = flat2[j], c = flat2[k]; if (!a || !b || !c) continue;
      const ccw = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) >= 0;
      mesh.index.push(base + i, base + (ccw ? j : k), base + (ccw ? k : j));
    }
  }
  // 긴 대각선은 곡면에서 뜨므로 안쪽 변만 나눠 곡면에 다시 붙인다(테두리 변은 그대로 → 겉면과 틈 없음)
  const uses = new Map(), key = (a, b) => (a < b ? a + ',' + b : b + ',' + a), uv = mesh.attrs.uv.a;
  const count = () => { uses.clear(); for (let t = 0; t < mesh.index.length; t += 3) for (let e = 0; e < 3; e++) { const k = key(mesh.index[t + e], mesh.index[t + (e + 1) % 3]); uses.set(k, (uses.get(k) || 0) + 1); } };
  let seen = null;
  subdivide(mesh, (a, b) => { if (seen !== mesh.index) { seen = mesh.index; count(); } return uses.get(key(a, b)) > 1 && Math.abs(uv[a * 2] - uv[b * 2]) / 0.9 > FINE * 1.5; }, (a, b) => {
    pushMid(mesh, a, b);
    const i = uv.length / 2 - 1, u = uv[i * 2] / 0.9, [x, z] = shape.at(u), P = mesh.attrs.position.a, N = mesh.attrs.normal.a;
    P[i * 3] = x; P[i * 3 + 2] = z; [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]] = shape.normal(u);
  });
  return mesh;
}

const solidArea = parts => parts.reduce((s, p) => s + (p.role === 'solid' ? footprint(p.mesh) : 0), 0);
const solidPoints = piece => { const out = []; for (const p of piece.parts) if (p.role === 'solid') { const P = p.mesh.attrs.position.a; for (let i = 0; i < P.length; i += 3) out.push([P[i], P[i + 2]]); } return out; };

// 조각을 (tx, tz) 쪽에서 한 입 베어 문다. 거의 안 남으면 false (그때는 남은 것을 통째로 먹는다)
export function bitePiece(piece, tx, tz, fallback, materials) {
  const pts = solidPoints(piece), cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  piece.area0 = piece.area0 || solidArea(piece.parts);
  let dx = tx - cx, dz = tz - cz, l = Math.hypot(dx, dz);
  if (l < 0.12) { dx = fallback.x; dz = fallback.z; l = Math.hypot(dx, dz) || 1; }
  dx /= l; dz /= l;
  const along = p => (p[0] - cx) * dx + (p[1] - cz) * dz, side = p => (p[1] - cz) * dx - (p[0] - cx) * dz;
  const width = pts.reduce((m, p) => Math.max(m, side(p)), -9) - pts.reduce((m, p) => Math.min(m, side(p)), 9), R = clamp(width * 0.42, 0.3, 0.65);
  let hi = -9, lo = 9; for (const p of pts) if (Math.abs(side(p)) < R) { hi = Math.max(hi, along(p)); lo = Math.min(lo, along(p)); }
  if (hi < lo) return false;
  piece.depth = piece.depth || clamp((hi - lo) * 0.34, 0.26, 0.6);
  const dist = hi - Math.min(piece.depth, R * 1.5) + R, shape = biteShape(cx + dx * dist, cz + dz * dist, R, Math.atan2(-dz, -dx)), plane = { x: 0, z: 0 };

  const parts = [], segments = [];
  for (const part of piece.parts) {
    const s = split(refine(part.mesh, shape), plane, plane, shape.sd), rest = s.sides[0];
    if (rest.index.length) parts.push({ mesh: rest, mat: part.mat, role: part.role });
    if (part.role === 'solid') segments.push(...s.segments);
    else if (s.segments.length && part.role === 'closed') { const cap = biteCap(s.segments, shape, part.mesh.attrs.color ? 3 : 0); if (cap.index.length) { delete cap.attrs.uv; parts.push({ mesh: cap, mat: part.mat, role: 'closed' }); } }
    else if (s.segments.length && part.role === 'skin') { const band = skinEdge(s.segments, null, 0, shape); if (band.index.length) parts.push({ mesh: band, mat: materials.edge, role: 'open' }); }
  }
  const cap = biteCap(segments, shape); if (cap.index.length) parts.push({ mesh: cap, mat: materials.cap, role: 'solid' });
  if (solidArea(parts) < piece.area0 * 0.28) return false;

  // 입에 들어간 장식은 같이 먹는다
  const v = new THREE.Vector3(), at = [cx + dx * hi, cz + dz * hi];
  piece.parts = parts;
  piece.rigid = piece.rigid.filter(o => { o.updateWorldMatrix(true, true); v.setFromMatrixPosition(o.matrixWorld); if (o.parent) v.sub(piece.offset); return shape.sd(v.x, v.z) > 0; });
  piece.grains = piece.grains.filter(g => shape.sd(g.p.x, g.p.z) > 0);
  return { x: at[0], z: at[1], dx, dz };
}
