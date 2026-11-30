// 꾸미기 레이어: 빵 표면의 삼각형 + 무게중심좌표에 바인딩된 3D 장식물들.
//  - 펜: 표면 접촉점들을 CatmullRomCurve3 로 보간 → TubeGeometry (표면 법선 방향으로 반지름의 절반만큼 띄워 떠 있지도, 묻히지도 않게)
//  - 토핑: 표면 법선에 맞춰 세워 놓는 3D 오브젝트(딸기/초콜릿 칩/아몬드)
//  - 스프링클/슈가파우더: 표면에 닿은 점마다 작은 입자 (InstancedMesh)
// 모든 것이 dough.group 의 자식이라 빵과 함께 회전/이동한다. 데이터(d.decor)는 반죽 데이터와 함께 저장된다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const PENS = {
  choco: { name: '초콜릿 펜', color: '#3A2113' },
  white: { name: '화이트 펜', color: '#F6EFE6' },
  strawberryPen: { name: '딸기 펜', color: '#F28CA5' },
  matchaPen: { name: '말차 펜', color: '#8DB85C' },
};
export const PEN_R = 0.045;
export const SPRINKLE_COLORS = ['#FF6FA3', '#FFFFFF', '#FFD84D', '#6EC6FF', '#7AD67A', '#B48CFF'];
export const MAX_SPRINKLE = 5000, MAX_SUGAR = 12000;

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
function chipGeo() {
  const g = new THREE.LatheGeometry([[0, 0], [0.075, 0], [0.07, 0.025], [0.04, 0.075], [0, 0.1]].map(p => new THREE.Vector2(p[0], p[1])), 8); g.computeVertexNormals(); return g;
}
function almondGeo() {
  const g = new THREE.SphereGeometry(1, 14, 10); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), t = Math.min(1, Math.max(0, (x + 0.2) / 1.2));
    p.setXYZ(i, x * 0.17, y * 0.05 * (1 - 0.3 * t), z * 0.1 * (1 - 0.6 * t * t));
  }
  g.computeVertexNormals(); return g;
}

const TOPPING = {
  strawberry: { geo: strawberryGeo(), mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), lift: 0.11, tilt: [1.0, 1.35], scale: [0.7, 0.9] },
  chip: { geo: chipGeo(), mat: new THREE.MeshStandardMaterial({ color: '#3B2316', roughness: 0.35 }), lift: -0.012, tilt: [0, 0.25], scale: [0.9, 1.2] },
  almond: { geo: almondGeo(), mat: new THREE.MeshStandardMaterial({ color: '#C99B62', roughness: 0.85 }), lift: 0.022, tilt: [0, 0.15], scale: [0.9, 1.25] },
};
export const TOPPING_KEYS = Object.keys(TOPPING);
export const rand = (a, b) => a + Math.random() * (b - a);
export function randomItem(type) { const t = TOPPING[type]; return { yaw: rand(0, 6.283), tilt: rand(t.tilt[0], t.tilt[1]), scale: rand(t.scale[0], t.scale[1]) }; }

const UP = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

export class DecorLayer {
  constructor(dm) {
    this.dm = dm; this.group = new THREE.Group(); dm.group.add(this.group);
    this.map = new Map(); this.penMats = {};
    this.sprMesh = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.011, 0.05, 2, 6), new THREE.MeshStandardMaterial({ roughness: 0.5 }), MAX_SPRINKLE);
    this.sugMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 5, 4), new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 1 }), MAX_SUGAR);
    for (const m of [this.sprMesh, this.sugMesh]) { m.count = 0; m.frustumCulled = false; m.castShadow = false; this.group.add(m); }
    this.sprMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPRINKLE * 3), 3);
    this.dustSig = '';
  }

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
    const A = this.dm.arr, N = this.dm.geo.attributes.normal.array, w = b.w, a = b.a * 3, bb = b.b * 3, c = b.c * 3;
    p.set(w[0] * A[a] + w[1] * A[bb] + w[2] * A[c], w[0] * A[a + 1] + w[1] * A[bb + 1] + w[2] * A[c + 1], w[0] * A[a + 2] + w[1] * A[bb + 2] + w[2] * A[c + 2]);
    n.set(w[0] * N[a] + w[1] * N[bb] + w[2] * N[c], w[0] * N[a + 1] + w[1] * N[bb + 1] + w[2] * N[c + 1], w[0] * N[a + 2] + w[1] * N[bb + 2] + w[2] * N[c + 2]).normalize();
    return { p, n };
  }

  penMat(color) { return this.penMats[color] || (this.penMats[color] = new THREE.MeshStandardMaterial({ color, roughness: 0.32 })); }
  buildStroke(e) {
    const g = new THREE.Group(), mat = this.penMat(e.color), r = e.r;
    const pts = [];
    for (const b of e.pts) { const s = this.surface(b); const p = s.p.clone().addScaledVector(s.n, r * 0.5); if (!pts.length || pts[pts.length - 1].distanceTo(p) > 1e-4) pts.push(p); }
    const cap = p => { const m = new THREE.Mesh(this.capGeo || (this.capGeo = new THREE.SphereGeometry(1, 10, 8)), mat); m.position.copy(p); m.scale.setScalar(r * 1.04); m.castShadow = true; g.add(m); };
    if (pts.length === 1) { cap(pts[0]); return g; }
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.min(1500, Math.max(8, pts.length * 3)), r, 8, false), mat); tube.castShadow = true; g.add(tube);
    cap(pts[0]); cap(pts[pts.length - 1]);
    return g;
  }
  buildItem(e) {
    const t = TOPPING[e.type], m = new THREE.Mesh(t.geo, t.mat), s = this.surface(e.bind); m.castShadow = true;
    _q.setFromUnitVectors(UP, s.n); _q2.setFromEuler(_e.set(e.tilt, e.yaw, 0, 'YXZ'));   // 법선 정렬 후 방위(yaw)·기울기(tilt)
    m.quaternion.copy(_q).multiply(_q2); m.scale.setScalar(e.scale);
    m.position.copy(s.p).addScaledVector(s.n, t.lift * e.scale);
    return m;
  }
  dispose(obj) { obj.traverse(o => { if (o.isMesh && o.geometry && o.geometry !== this.capGeo && !Object.values(TOPPING).some(t => t.geo === o.geometry)) o.geometry.dispose(); }); }

  sync(entries) {
    const live = new Set();
    for (const e of entries) {
      if (e.kind === 'dust') continue; live.add(e.id);
      let rec = this.map.get(e.id);
      if (rec && rec.ver !== e.ver) { this.group.remove(rec.obj); this.dispose(rec.obj); rec = null; }
      if (!rec) { const obj = e.kind === 'stroke' ? this.buildStroke(e) : this.buildItem(e); this.group.add(obj); rec = { obj, ver: e.ver }; this.map.set(e.id, rec); }
    }
    for (const [id, rec] of this.map) if (!live.has(id)) { this.group.remove(rec.obj); this.dispose(rec.obj); this.map.delete(id); }
    this.syncDust(entries);
  }
  syncDust(entries) {
    let sig = ''; for (const e of entries) if (e.kind === 'dust') sig += e.id + ':' + e.items.length + ',';
    if (sig === this.dustSig) return; this.dustSig = sig;
    let ns = 0, ng = 0; const col = new THREE.Color();
    for (const e of entries) {
      if (e.kind !== 'dust') continue;
      for (const it of e.items) {
        const s = this.surface(it.bind); _q.setFromUnitVectors(UP, s.n);
        if (e.type === 'sprinkle') {
          if (ns >= MAX_SPRINKLE) continue;
          _q2.setFromEuler(_e.set(Math.PI / 2, it.yaw, 0, 'YXZ')); _q.multiply(_q2);
          _v.copy(s.p).addScaledVector(s.n, 0.011); _s.set(1, 1, 1); _m.compose(_v, _q, _s); this.sprMesh.setMatrixAt(ns, _m);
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
