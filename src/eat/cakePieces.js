// 완성한 케이크를 복사해 "먹기용" 조각 데이터를 만든다. 원본 반죽·장식 메시는 읽기만 하고 바꾸지 않는다.
//  - 빵: 닫힌 입체를 평면으로 나누고 단면(맛별 속살)을 새로 채운다
//  - 펴 바른 생크림: 같이 나뉘고, 단면에는 케이크 표면까지 크림 두께 띠가 생긴다
//  - 짜 놓은 크림·펜 선: 선에서 함께 잘린다
//  - 토핑·스프링클: 놓인 위치의 조각을 따라간다. 생일초는 치운다. 판 위 장식은 판에 남는다
import * as THREE from 'three';
import { fromGeometry, toGeometry, split, capMesh, skinEdge, components, centroid, footprint, triCount } from './cutGeometry.js';

export const CRUMB = { plain: '#F7E0A4', choco: '#7B4A30', matcha: '#ABC878', berry: '#F5B9BE' };

// 속살 질감: 맛 색 바탕에 작은 기공
function crumbTexture(flavor) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), base = new THREE.Color(CRUMB[flavor] || CRUMB.plain);
  g.fillStyle = '#' + base.getHexString(); g.fillRect(0, 0, 256, 256);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const dark = '#' + base.clone().multiplyScalar(0.74).getHexString(), light = '#' + base.clone().lerp(new THREE.Color('#ffffff'), 0.35).getHexString();
  for (let i = 0; i < 560; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 0.8 + Math.pow(rnd(), 3) * 4.2, hole = rnd() < 0.62;
    for (const [dx, dy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]]) {
      g.globalAlpha = hole ? 0.55 : 0.7; g.fillStyle = hole ? dark : light; g.beginPath(); g.ellipse(x + dx, y + dy, r, r * 0.72, rnd(), 0, Math.PI * 2); g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

const worldPos = o => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
function rigidClone(obj) {
  const c = obj.clone(true); c.matrix.copy(obj.matrixWorld); c.matrix.decompose(c.position, c.quaternion, c.scale);
  c.traverse(o => { if (o.userData) delete o.userData.flame; });
  return c;
}

// 현재 장면 → { cake: 조각 하나, plate: THREE.Group(판 위 장식), materials }
export function captureCake(world, dough) {
  const dm = world.dough, decor = world.decor;
  dm.group.updateMatrixWorld(true);
  const plate = new THREE.Group(), parts = [], rigid = [];
  const cap = new THREE.MeshLambertMaterial({ map: crumbTexture(dough.flavor) });
  const edge = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, emissive: '#3b2f1d', emissiveIntensity: 0.18, side: THREE.DoubleSide });
  parts.push({ mesh: fromGeometry(dm.mesh.geometry, dm.mesh.matrixWorld), mat: dm.mat, role: 'solid' });

  for (const m of dm.solidMeshes || []) if (m.visible) rigid.push(rigidClone(m));

  // 펴 바른 생크림: 케이크 위 삼각형은 조각을 따라가고, 판 위 삼각형은 판에 남는다
  const ic = decor.icing;
  if (ic.mesh.visible && ic.surf) {
    ic.flush();
    const all = fromGeometry(ic.mesh.geometry, ic.mesh.matrixWorld, true), nCake = ic.surf.nCake, P = ic.surf.P, v = new THREE.Vector3(), base = new Array(P.length);
    for (let i = 0; i < P.length / 3; i++) { v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(ic.mesh.matrixWorld); base[i * 3] = v.x; base[i * 3 + 1] = v.y; base[i * 3 + 2] = v.z; }
    all.attrs.base = { a: base, n: 3 };
    const on = [], off = [];
    for (let t = 0; t < all.index.length; t += 3) { const tri = all.index.slice(t, t + 3); (tri.every(i => i < nCake) ? on : off).push(...tri); }
    if (on.length) parts.push({ mesh: { index: on, attrs: all.attrs }, mat: ic.mesh.material, role: 'skin' });
    if (off.length) { const m = new THREE.Mesh(toGeometry({ index: off, attrs: all.attrs }), ic.mesh.material); m.receiveShadow = true; plate.add(m); }
  }

  for (const e of dough.decor) {
    const rec = decor.map.get(e.id); if (!rec) continue;
    rec.obj.updateMatrixWorld(true);
    if (e.kind === 'item' && e.type === 'candle') continue;                       // 생일초는 불을 끄고 치운다
    if (e.surf === 'plate') { plate.add(rigidClone(rec.obj)); continue; }
    if (e.kind === 'cream') {
      const m = rec.obj.children[0]; parts.push({ mesh: fromGeometry(m.geometry, m.matrixWorld), mat: m.material, role: 'closed' });
    } else if (e.kind === 'stroke') {
      rec.obj.traverse(o => { if (!o.isMesh) return; if (o.geometry.type === 'TubeGeometry') parts.push({ mesh: fromGeometry(o.geometry, o.matrixWorld), mat: o.material, role: 'open' }); else rigid.push(rigidClone(o)); });
    } else rigid.push(rigidClone(rec.obj));
  }

  // 스프링클·슈가파우더: 알갱이마다 위치를 갖는다
  const grains = [];
  for (const im of [decor.sprMesh, decor.sugMesh]) {
    im.updateMatrixWorld(true);
    for (let i = 0; i < im.count; i++) {
      const m = new THREE.Matrix4(), color = new THREE.Color(1, 1, 1);
      im.getMatrixAt(i, m); m.premultiply(im.matrixWorld); if (im.instanceColor) im.getColorAt(i, color);
      grains.push({ src: im, m, color, p: new THREE.Vector3().setFromMatrixPosition(m) });
    }
  }
  return { cake: { parts, rigid, grains, offset: new THREE.Vector3() }, plate, materials: { cap, edge } };
}

// 조각 → 화면용 Group
export function buildPieceGroup(piece) {
  const g = new THREE.Group();
  for (const part of piece.parts) {
    if (!part.mesh.index.length) continue;
    const m = new THREE.Mesh(toGeometry(part.mesh), part.mat); m.castShadow = part.role !== 'open'; m.receiveShadow = true; m.userData.owned = true; g.add(m);
  }
  for (const r of piece.rigid) g.add(r);
  for (const src of new Set(piece.grains.map(x => x.src))) {
    const list = piece.grains.filter(x => x.src === src), im = new THREE.InstancedMesh(src.geometry, src.material, list.length);
    list.forEach((x, i) => { im.setMatrixAt(i, x.m); if (src.instanceColor) im.setColorAt(i, x.color); });
    im.frustumCulled = false; g.add(im);
  }
  g.position.copy(piece.offset);
  return g;
}

// 바닥(빵 정점) 기준으로 가장 가까운 조각을 찾는다
function locator(pieces) {
  const samples = pieces.map(pc => { const out = []; for (const part of pc.parts) if (part.role === 'solid') { const P = part.mesh.attrs.position.a; for (let i = 0; i < P.length; i += 9) out.push(P[i], P[i + 2]); } return out; });
  return (x, z, allowed) => {
    let best = -1, d = 1e9;
    for (const i of allowed) { const s = samples[i]; for (let k = 0; k < s.length; k += 2) { const q = (s[k] - x) ** 2 + (s[k + 1] - z) ** 2; if (q < d) { d = q; best = i; } } }
    return { index: best, dist: Math.sqrt(d) };
  };
}

// 조각 하나를 평면(점 p0, 수평 법선 n; 장면 좌표)으로 자른다. 나뉘지 않으면 null
export function cutPiece(piece, p0, n, materials) {
  const local = { x: p0.x - piece.offset.x, z: p0.z - piece.offset.z };
  const solid = piece.parts.filter(p => p.role === 'solid');
  const splits = solid.map(p => split(p.mesh, local, n));
  const segments = splits.flatMap(s => s.segments);
  if (segments.length < 4) return null;
  const pieces = [], sideOf = [[], []];
  for (const side of [0, 1]) {
    const meshes = splits.map(s => s.sides[side]).filter(m => m.index.length), mats = solid.filter((_, i) => splits[i].sides[side].index.length).map(p => p.mat);
    const cap = capMesh(segments, local, n, side);
    if (cap.index.length) { meshes.push(cap); mats.push(materials.cap); }
    if (!meshes.length) return null;
    for (const group of components(meshes)) {
      const parts = group.map((mesh, i) => ({ mesh, mat: mats[i], role: 'solid' })).filter(p => p.mesh.index.length);
      const area = parts.reduce((a, p) => a + footprint(p.mesh), 0);
      sideOf[side].push(pieces.length); pieces.push({ parts, rigid: [], grains: [], offset: piece.offset.clone(), side, area });
    }
  }
  const total = pieces.reduce((a, p) => a + p.area, 0);
  const big = pieces.filter(p => p.area > total * 0.04);
  if (!big.some(p => p.side === 0) || !big.some(p => p.side === 1)) return null;          // 가장자리만 스친 선은 자르지 않는다
  const find = locator(pieces), everyone = pieces.map((_, i) => i);
  const give = (side, mesh, mat, role) => {
    for (const [m] of components([mesh])) {
      if (!triCount(m)) continue; const c = centroid(m), at = find(c.x, c.z, sideOf[side].length ? sideOf[side] : everyone);
      pieces[at.index].parts.push({ mesh: m, mat, role });
    }
  };
  for (const part of piece.parts) {
    if (part.role === 'solid') continue;
    const s = split(part.mesh, local, n);
    for (const side of [0, 1]) {
      if (s.sides[side].index.length) give(side, s.sides[side], part.mat, part.role);
      if (part.role === 'closed' && s.segments.length) { const cap = capMesh(s.segments, local, n, side, part.mesh.attrs.color ? 3 : 0); if (cap.index.length) { delete cap.attrs.uv; give(side, cap, part.mat, 'closed'); } }
      if (part.role === 'skin' && s.segments.length) { const band = skinEdge(s.segments, n, side); if (band.index.length) give(side, band, materials.edge, 'open'); }
    }
  }
  const place = (x, z) => { const side = (x - local.x) * n.x + (z - local.z) * n.z > 0 ? 0 : 1; return find(x, z, sideOf[side].length ? sideOf[side] : everyone).index; };
  for (const obj of piece.rigid) { obj.updateMatrixWorld(true); const p = worldPos(obj); const own = obj.parent ? p.sub(piece.offset) : p; pieces[place(own.x, own.z)].rigid.push(obj); }
  for (const grain of piece.grains) pieces[place(grain.p.x, grain.p.z)].grains.push(grain);
  // 부스러기(아주 작은 덩어리)는 가장 가까운 큰 조각에 붙인다
  const keep = pieces.filter(p => p.area > total * 0.04);
  for (const crumb of pieces) {
    if (keep.includes(crumb)) continue;
    const host = keep.find(k => k.side === crumb.side) || keep[0]; host.parts.push(...crumb.parts); host.rigid.push(...crumb.rigid); host.grains.push(...crumb.grains);
  }
  return keep;
}
