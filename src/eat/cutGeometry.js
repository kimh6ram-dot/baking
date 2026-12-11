// 수직 평면으로 메시를 실제로 나눈다(가짜 선·클리핑 셰이더 없음).
//  mesh = { index: number[], attrs: { position: {a:number[], n:3}, ... } }  — 좌표는 모두 같은 공간(월드)
//  split → 평면 양쪽의 새 메시 + 단면 선분. capPolygons → 선분을 닫힌 고리로 이어 단면을 삼각형으로 채운다.
import * as THREE from 'three';

const EPS = 1e-5;
const empty = like => ({ index: [], attrs: Object.fromEntries(Object.entries(like.attrs).map(([k, v]) => [k, { a: [], n: v.n }])) });

export function fromGeometry(geo, matrix = null, drawOnly = false) {
  const attrs = {}, nm = matrix ? new THREE.Matrix3().getNormalMatrix(matrix) : null, v = new THREE.Vector3();
  for (const name of ['position', 'normal', 'color', 'uv']) {
    const at = geo.attributes[name]; if (!at) continue; const n = at.itemSize, a = new Array(at.count * n);
    for (let i = 0; i < at.count; i++) {
      for (let k = 0; k < n; k++) a[i * n + k] = at.array[i * n + k];
      if (matrix && (name === 'position' || name === 'normal')) {
        v.set(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]); if (name === 'position') v.applyMatrix4(matrix); else v.applyMatrix3(nm).normalize();
        a[i * 3] = v.x; a[i * 3 + 1] = v.y; a[i * 3 + 2] = v.z;
      }
    }
    attrs[name] = { a, n };
  }
  const src = geo.index ? geo.index.array : null, count = src ? src.length : geo.attributes.position.count, end = drawOnly && Number.isFinite(geo.drawRange.count) ? Math.min(count, geo.drawRange.count) : count, index = [];
  for (let i = 0; i + 2 < end; i += 3) { const a = src ? src[i] : i, b = src ? src[i + 1] : i + 1, c = src ? src[i + 2] : i + 2; if (a !== b && b !== c && a !== c) index.push(a, b, c); }
  return { index, attrs };
}

export function toGeometry(mesh) {
  const g = new THREE.BufferGeometry();
  for (const [name, at] of Object.entries(mesh.attrs)) if (name !== 'base') g.setAttribute(name, new THREE.Float32BufferAttribute(at.a, at.n));
  g.setIndex(mesh.index); if (!mesh.attrs.normal) g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

// 평면: 점 p0, 수평 법선 n (또는 field(x,z) 부호 거리로 곡면). 반환 { sides: [+쪽, -쪽], segments: [[A, B]] }  A,B = { 속성이름: [값] }
export function split(mesh, p0, n, field) {
  const P = mesh.attrs.position.a, count = P.length / 3, dist = new Float64Array(count);
  for (let i = 0; i < count; i++) { const d = field ? field(P[i * 3], P[i * 3 + 2]) : (P[i * 3] - p0.x) * n.x + (P[i * 3 + 2] - p0.z) * n.z; dist[i] = Math.abs(d) < EPS ? EPS : d; }
  const names = Object.keys(mesh.attrs), cut = new Map();
  const crossing = (i, j) => {
    if (i > j) [i, j] = [j, i];
    const key = i * count + j; let v = cut.get(key);
    if (!v) { const t = dist[i] / (dist[i] - dist[j]); v = { key }; for (const nm of names) { const { a, n: s } = mesh.attrs[nm]; v[nm] = Array.from({ length: s }, (_, k) => a[i * s + k] + (a[j * s + k] - a[i * s + k]) * t); } cut.set(key, v); }
    return v;
  };
  const sides = [1, -1].map(() => empty(mesh)), maps = [new Map(), new Map()];
  const emit = (side, v) => {
    const out = sides[side], key = typeof v === 'number' ? v : -1 - v.key; let id = maps[side].get(key);
    if (id === undefined) {
      id = out.attrs.position.a.length / 3; maps[side].set(key, id);
      for (const nm of names) { const { a, n: s } = mesh.attrs[nm]; for (let k = 0; k < s; k++) out.attrs[nm].a.push(typeof v === 'number' ? a[v * s + k] : v[nm][k]); }
    }
    return id;
  };
  const segments = [], I = mesh.index;
  for (let t = 0; t < I.length; t += 3) {
    const tri = [I[t], I[t + 1], I[t + 2]], pos = tri.map(i => dist[i] > 0);
    if (pos[0] === pos[1] && pos[1] === pos[2]) { const s = pos[0] ? 0 : 1; sides[s].index.push(...tri.map(i => emit(s, i))); continue; }
    const poly = [[], []], hits = [];
    for (let e = 0; e < 3; e++) {
      const i = tri[e], j = tri[(e + 1) % 3]; poly[dist[i] > 0 ? 0 : 1].push(i);
      if ((dist[i] > 0) !== (dist[j] > 0)) { const v = crossing(i, j); poly[0].push(v); poly[1].push(v); hits.push(v); }
    }
    for (const s of [0, 1]) { const ids = poly[s].map(v => emit(s, v)); for (let k = 1; k + 1 < ids.length; k++) sides[s].index.push(ids[0], ids[k], ids[k + 1]); }
    segments.push([hits[0], hits[1]]);
  }
  return { sides, segments };
}

const keyOf = p => `${Math.round(p[0] * 4000)},${Math.round(p[1] * 4000)},${Math.round(p[2] * 4000)}`;

// 단면 선분 → 닫힌 고리들(각 원소 = 선분 끝점 객체)
export function loops(segments) {
  const node = new Map(), adj = new Map();
  for (const [a, b] of segments) {
    const ka = keyOf(a.position), kb = keyOf(b.position); if (ka === kb) continue;
    node.set(ka, a); node.set(kb, b);
    if (!adj.has(ka)) adj.set(ka, new Set()); if (!adj.has(kb)) adj.set(kb, new Set());
    adj.get(ka).add(kb); adj.get(kb).add(ka);
  }
  const out = [], seen = new Set();
  const starts = [...adj.keys()].sort((a, b) => adj.get(a).size - adj.get(b).size);       // 끊긴 끝에서 먼저 시작
  for (const s of starts) {
    if (seen.has(s)) continue; const loop = []; let k = s;
    while (k && !seen.has(k)) { seen.add(k); loop.push(node.get(k)); k = [...adj.get(k)].find(q => !seen.has(q)); }
    if (loop.length >= 3) out.push(loop);
  }
  return out;
}

export const inPoly = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };

// 단면 채우기. side 0(+쪽 조각)의 단면은 -n 을, side 1 은 +n 을 향한다. color 가 있으면 단면에도 이어받는다
export function capMesh(segments, p0, n, side, colorSize = 0) {
  const t = { x: -n.z, z: n.x }, face = new THREE.Vector3(n.x, 0, n.z).multiplyScalar(side === 0 ? -1 : 1);
  const mesh = { index: [], attrs: { position: { a: [], n: 3 }, normal: { a: [], n: 3 }, uv: { a: [], n: 2 } } };
  if (colorSize) mesh.attrs.color = { a: [], n: colorSize };
  const rings = loops(segments).map(l => ({ src: l, pts: l.map(v => new THREE.Vector2((v.position[0] - p0.x) * t.x + (v.position[2] - p0.z) * t.z, v.position[1])) }))
    .filter(r => Math.abs(THREE.ShapeUtils.area(r.pts)) > 2e-6);
  for (const r of rings) r.depth = rings.filter(o => o !== r && inPoly(r.pts[0], o.pts)).length;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (const outer of rings) {
    if (outer.depth % 2) continue;
    const holes = rings.filter(h => h.depth === outer.depth + 1 && inPoly(h.pts[0], outer.pts));
    const all = [outer, ...holes], flat = all.flatMap(r => r.src), flat2 = all.flatMap(r => r.pts);
    const faces = THREE.ShapeUtils.triangulateShape(outer.pts.slice(), holes.map(h => h.pts.slice()));
    const base = mesh.attrs.position.a.length / 3;
    flat.forEach((v, i) => {
      mesh.attrs.position.a.push(...v.position); mesh.attrs.normal.a.push(face.x, face.y, face.z); mesh.attrs.uv.a.push(flat2[i].x * 0.9, flat2[i].y * 0.9);
      if (colorSize) for (let k = 0; k < colorSize; k++) mesh.attrs.color.a.push(v.color ? v.color[k] ?? 1 : 1);
    });
    for (const [i, j, k] of faces) {
      if (!flat[i] || !flat[j] || !flat[k]) continue;
      A.fromArray(flat[i].position); B.fromArray(flat[j].position).sub(A); C.fromArray(flat[k].position).sub(A);
      const up = B.cross(C).dot(face) >= 0;
      mesh.index.push(base + i, base + (up ? j : k), base + (up ? k : j));
    }
  }
  return mesh;
}

// 펴 바른 크림의 단면: 바깥면의 잘린 선에서 케이크 표면(base)까지 띠를 내려 크림 두께가 보이게 한다
export function skinEdge(segments, n, side, curve) {
  const face = curve ? new THREE.Vector3() : new THREE.Vector3(n.x, 0, n.z).multiplyScalar(side === 0 ? -1 : 1), mesh = { index: [], attrs: { position: { a: [], n: 3 }, normal: { a: [], n: 3 }, color: { a: [], n: 3 } } };
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (const [a, b] of segments) {
    if (!a.base || !b.base) continue;
    const quad = [a.position, b.position, b.base, a.base], id = mesh.attrs.position.a.length / 3;
    if (curve) face.fromArray(curve.normal(curve.u(a.position[0], a.position[2])));
    quad.forEach((p, i) => {
      const onPlane = i < 2 ? p : curve ? (([x, z]) => [x, p[1], z])(curve.project(p[0], p[2])) : [p[0] - n.x * ((p[0] - a.position[0]) * n.x + (p[2] - a.position[2]) * n.z), p[1], p[2] - n.z * ((p[0] - a.position[0]) * n.x + (p[2] - a.position[2]) * n.z)];
      const col = (i === 0 || i === 3 ? a : b).color || [1, 1, 1];
      mesh.attrs.position.a.push(...onPlane); mesh.attrs.normal.a.push(face.x, face.y, face.z); mesh.attrs.color.a.push(col[0], col[1], col[2]);
    });
    A.fromArray(a.position); B.fromArray(b.position).sub(A); C.fromArray(mesh.attrs.position.a, (id + 2) * 3).sub(A);
    const up = B.cross(C).dot(face) >= 0;
    mesh.index.push(...(up ? [id, id + 1, id + 2, id, id + 2, id + 3] : [id, id + 2, id + 1, id, id + 3, id + 2]));
  }
  return mesh;
}

// 여러 메시를 함께 보고 이어진 덩어리로 나눈다. 반환: [메시마다의 부분 메시 배열]
export function components(meshes) {
  const parent = [], idOf = new Map();
  const find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const vid = meshes.map(m => { const P = m.attrs.position.a, out = new Int32Array(P.length / 3); for (let i = 0; i < out.length; i++) { const k = keyOf([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]); let id = idOf.get(k); if (id === undefined) { id = parent.length; parent.push(id); idOf.set(k, id); } out[i] = id; } return out; });
  meshes.forEach((m, mi) => { for (let t = 0; t < m.index.length; t += 3) { const a = find(vid[mi][m.index[t]]); for (const q of [1, 2]) { const b = find(vid[mi][m.index[t + q]]); if (a !== b) parent[b] = a; } } });
  const groups = new Map();
  meshes.forEach((m, mi) => {
    for (let t = 0; t < m.index.length; t += 3) {
      const root = find(vid[mi][m.index[t]]); let g = groups.get(root);
      if (!g) groups.set(root, g = meshes.map(src => ({ mesh: empty(src), map: new Map() })));
      const { mesh, map } = g[mi];
      for (let q = 0; q < 3; q++) {
        const v = m.index[t + q]; let id = map.get(v);
        if (id === undefined) { id = mesh.attrs.position.a.length / 3; map.set(v, id); for (const [nm, at] of Object.entries(m.attrs)) for (let k = 0; k < at.n; k++) mesh.attrs[nm].a.push(at.a[v * at.n + k]); }
        mesh.index.push(id);
      }
    }
  });
  return [...groups.values()].map(g => g.map(x => x.mesh));
}

export const triCount = m => m.index.length / 3;
export function centroid(mesh) { const P = mesh.attrs.position.a, c = new THREE.Vector3(); for (let i = 0; i < P.length; i += 3) { c.x += P[i]; c.y += P[i + 1]; c.z += P[i + 2]; } return c.multiplyScalar(3 / Math.max(3, P.length)); }
// 위에서 본 넓이(부스러기 판정용)
export function footprint(mesh) { const P = mesh.attrs.position.a, I = mesh.index; let s = 0; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ny = (P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2]); if (ny > 0) s += ny / 2; } return s; }
