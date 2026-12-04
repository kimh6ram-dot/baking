// 펴 바른 생크림 + 짜 놓은 크림의 눌림.
//  - 두께와 색은 CreamSurface(케이크 윗면·모서리·옆면·판) 정점마다 저장한다. 부피 = Σ 두께×정점 면적
//  - 짜 놓은 크림은 정점마다 "바로 아래 표면점 + 높이"를 갖는다. 스패츌러가 닿은 표면점 위의 정점만 점점 낮아지고
//    (e.k: 1=원래 모양, 0=완전히 흡수) 줄어든 만큼의 부피가 표면 크림으로 옮겨진다 → 사라지지도, 두 겹으로 남지도 않는다
import * as THREE from 'three';
import { CreamSurface, edgeDist } from './creamSurface.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const COAT = 0.034;               // 여러 번 문질렀을 때 남는 매끈한 크림층 두께
const PILE = 0.065;                      // 칼날 앞에 밀려 쌓이는 크림의 최대 두께
const LEVEL_MAX = 0.055;                 // 고르게 편 면의 최대 높이(남는 크림은 아직 얇은 곳으로)
const MAXT = 0.09;                        // 한 곳에 남을 수 있는 최대 두께(넘치면 칼날에 실린다)
const SHOW = 0.01;                       // 이보다 얇은 크림은 그리지 않는다
const BLADE_HALF = 0.13, BLADE_U0 = -0.12, BLADE_U1 = 0.17;      // 금속 헤드가 닿는 영역(접촉점 기준, 칼날 축 방향 u0~u1, 반폭)
const BLADE_DEPTH = 0.22;                // 접촉 평면에서 위아래로 이만큼까지의 표면이 닿는다(둥근 모서리)
const PRESS_LEN = 0.14;                  // 이 거리를 문지를 때마다 짠 크림의 높이가 1/e 로 준다
const VANILLA = new THREE.Color().setRGB(1, 244 / 255, 220 / 255, THREE.SRGBColorSpace);

// 크림 색 섞기: 지각 색공간(OKLab)에서 섞되 채도는 두 색의 평균을 유지한다. 그대로 평균 내면 보색끼리 섞일 때 회갈색이 되므로, 색상만 중간으로 옮기고 파스텔의 선명함은 남긴다
const toLab = (r, g, b, o) => { const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); o[0] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s; o[1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s; o[2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s; return o; };
const _a = [0, 0, 0], _b = [0, 0, 0];
export function mixCream(K, i, r, g, b, w) {
  if (w <= 0) return;
  if (Math.abs(K[i] - r) + Math.abs(K[i + 1] - g) + Math.abs(K[i + 2] - b) < 1e-4) return;
  const A = toLab(K[i], K[i + 1], K[i + 2], _a), B = toLab(r, g, b, _b), mean = Math.hypot(A[1], A[2]) * (1 - w) + Math.hypot(B[1], B[2]) * w;
  const L = Math.min(0.975, A[0] + (B[0] - A[0]) * w); let a = A[1] + (B[1] - A[1]) * w, bb = A[2] + (B[2] - A[2]) * w;
  let len = Math.hypot(a, bb);
  if (len < mean * 0.25) { const D = w < 0.5 ? A : B; a = D[1]; bb = D[2]; len = Math.hypot(a, bb); }          // 정반대 색이 반반이면 더 많은 쪽 색상을 따른다
  if (len > 1e-5) { const f = mean / len; a *= f; bb *= f; }
  const l = (L + 0.3963377774 * a + 0.2158037573 * bb) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * bb) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * bb) ** 3;
  K[i] = clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s); K[i + 1] = clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s); K[i + 2] = clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
}

export class IcingLayer {
  constructor(parent) {
    this.surf = null; this.n = 0; this.C = new Float32Array(0); this.K = new Float32Array(0); this.cen = [0, 0];
    this.geo = new THREE.BufferGeometry();
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshPhysicalMaterial({ vertexColors: true, alphaTest: 0.5, roughness: 0.5, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.55, emissive: '#3b2f1d', emissiveIntensity: 0.2 }));
    this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.visible = false; parent.add(this.mesh);
    this.dirty = false; this.mass = 0; this.rev = 0; this.version = 0; this.blade = [[], []];      // 칼날에 실린 크림: [케이크 몫, 판 몫], 색마다 { v: 부피, r, g, b }
  }
  get load() { return this.blade[0].reduce((s, b) => s + b.v, 0); }
  get pload() { return this.blade[1].reduce((s, b) => s + b.v, 0); }
  reset() { this.blade = [[], []]; this.C.fill(0); for (let i = 0; i < this.K.length; i += 3) { this.K[i] = VANILLA.r; this.K[i + 1] = VANILLA.g; this.K[i + 2] = VANILLA.b; } this.mass = 0; this.dirty = true; this.mesh.visible = false; }
  snapshot() { return { C: this.C.slice(), K: this.K.slice(), blade: this.blade.map(l => l.map(b => ({ ...b }))), version: this.version }; }
  restore(s) { this.blade = [[], []]; if (s.version === this.version) { this.C.set(s.C); this.K.set(s.K); this.blade = s.blade.map(l => l.map(b => ({ ...b }))); } this.dirty = true; this.recount(); }
  recount() { let m = 0; const A = this.surf && this.surf.area; for (let v = 0; v < this.n; v++) m += this.C[v] * A[v]; this.mass = m; }

  // 케이크 모양(과 판)으로 표면을 만든다. 모양이 그대로면 펴 바른 크림을 유지한 채 다시 쓰지 않는다
  setBase(dm, plate = null) {
    const A = dm.arr, I = dm.topo.index, tt = dm.topo.topTris;
    let sig = 0; for (let q = 0; q < tt.length; q += 7) { const i = I[tt[q]] * 3; sig += A[i] * 1.3 + A[i + 1] * 2.1 + A[i + 2] * 0.7; }
    const same = this.surf && this.sig && this.sig.n === dm.topo.n && Math.abs(this.sig.s - sig) < 0.05 && (!plate || this.sig.plate);
    if (same) return;
    let rect = null;
    if (plate) {                                                            // 판 위에서 칼날이 닿을 수 있는 범위(가장자리 0.1 안쪽)
      plate.updateMatrixWorld(true);                                      // 케이크 그룹의 지금 위치(오븐에서 나오는 중일 수 있음)에는 의존하지 않는다
      const pts = [[-2.15, -1.8], [2.15, -1.8], [-2.15, 1.8], [2.15, 1.8]].map(([x, y]) => plate.localToWorld(new THREE.Vector3(x, y, 0)));
      rect = { x0: Math.min(...pts.map(p => p.x)), x1: Math.max(...pts.map(p => p.x)), z0: Math.min(...pts.map(p => p.z)), z1: Math.max(...pts.map(p => p.z)), y: plate.userData.top };
    }
    const s = this.surf = new CreamSurface(A, I, tt, rect); this.sig = { n: dm.topo.n, s: sig, plate: !!plate }; this.cen = s.cen; this.version++;
    this.n = s.n; this.C = new Float32Array(s.n); this.K = new Float32Array(s.n * 3); this.Td = new Float32Array(s.n); this.Ta = new Float32Array(s.n); this.tmp = new Float32Array(s.n); this.alpha = new Float32Array(s.n); this.mark = new Int32Array(s.n); this.tick = 0;
    this.geo.dispose(); const geo = this.geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(s.P.slice(), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(s.n * 4), 4)); geo.setIndex(new THREE.BufferAttribute(s.index.slice(), 1)); geo.setDrawRange(0, 0); this.mesh.geometry = geo;
    this.reset();
  }
  // 외곽선까지의 거리와 바깥 방향(딸기 방향 등)
  edgeInfo(x, z) {
    const E = this.surf.outline; let dist = edgeDist(x, z, E), ox = 0, oz = 0;
    for (const [x0, z0, x1, z1] of E) { const ex = (x0 + x1) / 2 - x, ez = (z0 + z1) / 2 - z, d = Math.hypot(ex, ez); if (d > dist + 0.15 || d < 1e-4) continue; const w = Math.exp(-Math.max(0, d - dist) / 0.04) / d; ox += ex * w; oz += ez * w; }
    let l = Math.hypot(ox, oz); if (l < 1e-3) { ox = x - this.cen[0]; oz = z - this.cen[1]; l = Math.hypot(ox, oz); } if (l < 1e-3) return { dist: 9, ox: 0, oz: 0 };
    return { dist, ox: ox / l, oz: oz / l };
  }
  // 처음부터 발라 둔 크림(메인 화면): fn(x,y,z,케이크 위인지) 가 true 인 정점에 thick 두께
  coat(fn, color, thick) { const { P, nCake, n } = this.surf; for (let v = 0; v < n; v++) if (fn(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], v < nCake)) { this.C[v] = thick; color.toArray(this.K, v * 3); } this.dirty = true; this.recount(); this.flush(); }
  thickAt(tri, b, arr = this.C) { const I = this.surf.index; return arr[I[tri * 3]] * b[0] + arr[I[tri * 3 + 1]] * b[1] + arr[I[tri * 3 + 2]] * b[2]; }
  add(v, volume, r, g, b, blend = 1) { if (volume <= 0) return; const t = volume / this.surf.area[v]; mixCream(this.K, v * 3, r, g, b, this.C[v] < 0.003 ? 1 : t / (this.C[v] + t) * blend); this.C[v] += t; }
  // 칼날에 실은 크림. 케이크에서 긁은 몫(load)은 케이크에만, 판에서 긁은 몫(pload)은 판에만 다시 발린다 → 판에 엉뚱한 얼룩이 생기지 않는다
  // 칼날에 싣기: 색이 다르면 섞지 않고 따로 쌓는다(네 색을 한 통에 섞으면 탁한 회갈색이 된다)
  load_(plate, volume, r, g, b) {
    if (volume <= 0) return; const list = this.blade[plate ? 1 : 0];
    for (let i = list.length - 1; i >= 0 && i >= list.length - 4; i--) { const c = list[i]; if (Math.abs(c.r - r) + Math.abs(c.g - g) + Math.abs(c.b - b) < 0.06) { c.v += volume; if (i !== list.length - 1) { list.splice(i, 1); list.push(c); } return; } }
    list.push({ v: volume, r, g, b }); if (list.length > 24) { const old = list.shift(); list[0].v += old.v; }
  }
  carry(v, volume) { this.load_(v >= this.surf.nCake, volume, this.K[v * 3], this.K[v * 3 + 1], this.K[v * 3 + 2]); }
  // 칼날에서 내려놓기: 방금 긁은 색부터 → 원래 있던 자리 근처에 남는다
  unload(side, v, volume) {
    const list = this.blade[side];
    while (volume > 1e-10 && list.length) { const c = list[list.length - 1], t = Math.min(volume, c.v); this.add(v, t, c.r, c.g, c.b); c.v -= t; volume -= t; if (c.v <= 1e-10) list.pop(); }
  }
  // list 의 정점들을 upto 두께까지 채운다(실린 양의 share 만큼만 사용)
  fill(side, list, upto, share = 1) {
    const { area } = this.surf, C = this.C, have = side ? this.pload : this.load; if (have <= 1e-7) return false;
    let need = 0; for (const v of list) need += Math.max(0, upto - C[v]) * area[v]; if (need <= 1e-7) return false;
    const f = Math.min(need, have * share) / need; for (const v of list) if (C[v] < upto) this.unload(side, v, (upto - C[v]) * f * area[v]);
    return true;
  }

  // 헤드가 닿는 곳인가: 접촉점 p, 표면 법선 n, 칼날 축 a. 점 q 와 그 점의 법선
  touches(px, py, pz, n, a, qx, qy, qz, mx, my, mz) {
    const rx = qx - px, ry = qy - py, rz = qz - pz, h = rx * n.x + ry * n.y + rz * n.z; if (Math.abs(h) > BLADE_DEPTH || mx * n.x + my * n.y + mz * n.z < 0.2) return false;
    const u = rx * a.x + ry * a.y + rz * a.z, c = clamp(u, BLADE_U0, BLADE_U1), dx = rx - n.x * h - a.x * c, dy = ry - n.y * h - a.y * c, dz = rz - n.z * h - a.z * c;
    return dx * dx + dy * dy + dz * dz <= BLADE_HALF * BLADE_HALF;
  }

  // ── 짜 놓은 크림 → 표면 기준 좌표. mesh.geometry.userData: orig(원래 정점), ref(아래 표면점·높이), vol(부피) ──
  prepare(geo) {
    const U = geo.userData; if (U.ref && U.ref.version === this.version) return U.ref;
    const s = this.surf, O = U.orig, m = O.length / 3, ref = { version: this.version, aP: new Float32Array(m * 3), aN: new Float32Array(m * 3), tri: new Int32Array(m), b: new Float32Array(m * 3), h: new Float32Array(m), sum: 0, vol: 0, box: new THREE.Box3() };
    const n = [0, 0, 0]; let hint = 0.12, lx = 0, ly = 0, lz = 0;
    for (let v = 0; v < m; v++) {
      const x = O[v * 3], y = O[v * 3 + 1], z = O[v * 3 + 2], c = s.closest(x, y, z, v ? hint + Math.hypot(x - lx, y - ly, z - lz) : 0.12); hint = c.d; lx = x; ly = y; lz = z;
      ref.aP.set([c.x, c.y, c.z], v * 3); ref.tri[v] = c.tri; ref.b.set(c.b, v * 3); s.normalAt(c.tri, c.b, n); ref.aN.set(n, v * 3);
      const h = Math.max(0, (x - c.x) * n[0] + (y - c.y) * n[1] + (z - c.z) * n[2]); ref.h[v] = h; ref.sum += h; ref.box.expandByPoint(_v.set(c.x, c.y, c.z));
    }
    const I = U.index; let vol = 0;
    for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; vol += O[a] * (O[b + 1] * O[c + 2] - O[b + 2] * O[c + 1]) - O[a + 1] * (O[b] * O[c + 2] - O[b + 2] * O[c]) + O[a + 2] * (O[b] * O[c + 1] - O[b + 1] * O[c]); }
    ref.vol = Math.abs(vol / 6) * 0.8;                                       // 겹친 속살 몫은 빼고
    return U.ref = ref;
  }
  // 한 걸음: creams = [{ e, geo, color, k }]. 닿은 표면점 위의 크림 정점만 낮추고 줄어든 부피를 그 자리에 쌓는다
  press(creams, p, n, a, moved) {
    let changed = false; const factor = Math.exp(-moved / PRESS_LEN), I = this.surf.index;
    for (const cr of creams) {
      const ref = this.prepare(cr.geo); if (ref.box.distanceToPoint(p) > 0.4 || ref.sum <= 0) continue;
      const { aP, aN, h, tri, b } = ref, k = cr.k, col = cr.color;
      for (let v = 0; v < h.length; v++) {
        if (k[v] <= 0 || !this.touches(p.x, p.y, p.z, n, a, aP[v * 3], aP[v * 3 + 1], aP[v * 3 + 2], aN[v * 3], aN[v * 3 + 1], aN[v * 3 + 2])) continue;
        const bb = [b[v * 3], b[v * 3 + 1], b[v * 3 + 2]], skin = this.thickAt(tri[v], bb);
        let next = k[v] * factor; if (next * h[v] < Math.max(COAT * 0.7, skin * 0.8) || next < 0.04) next = 0;
        const vol = ref.vol * h[v] * (k[v] - next) / ref.sum;
        this.load_(tri[v] >= 0 && I[tri[v] * 3] >= this.surf.nCake, vol, col.r, col.g, col.b);      // 표면의 몇 정점에 바로 쌓지 않고 칼날에 실어, 지나가는 면에 고르게 내려놓는다
        k[v] = next; cr.touched = changed = true;
      }
    }
    return changed;
  }
  // 눌림 상태(e.k)를 짠 크림 메시에 반영. 낮아질수록 깍지 골 무늬·음영·법선도 표면을 따라 사라진다
  applyPress(e, geo) {
    const U = geo.userData, k = e.k;
    if (!k && !U.pressed) return;
    const pos = geo.attributes.position.array, col = geo.attributes.color.array, nrm = geo.attributes.normal.array, idx = geo.index.array;
    if (!k) { pos.set(U.orig); col.set(U.col); nrm.set(U.nrm); idx.set(U.index); U.pressed = false; }
    else {
      const ref = this.prepare(geo), { aP, aN, tri, b } = ref, base = U.tone;
      for (let v = 0; v < k.length; v++) {
        const t = k[v], i = v * 3;
        if (t >= 1) { for (let c = 0; c < 3; c++) { pos[i + c] = U.orig[i + c]; col[i + c] = U.col[i + c]; nrm[i + c] = U.nrm[i + c]; } continue; }
        const under = t > 0 ? 0 : this.thickAt(tri[v], [b[i], b[i + 1], b[i + 2]], this.Td) * 0.5 - 0.008;
        const flat = 1 - t * t;
        for (let c = 0; c < 3; c++) {
          pos[i + c] = t > 0 ? aP[i + c] + (U.orig[i + c] - aP[i + c]) * t : aP[i + c] + aN[i + c] * under;
          col[i + c] = U.col[i + c] + (base[c] - U.col[i + c]) * flat;
          nrm[i + c] = U.nrm[i + c] * (1 - flat) + aN[i + c] * flat;
        }
      }
      for (let i = 0; i < idx.length; i += 3) {                              // 완전히 흡수된 삼각형은 그리지 않는다(표면 크림이 대신한다)
        const a = U.index[i], b2 = U.index[i + 1], c = U.index[i + 2], gone = k[a] <= 0 && k[b2] <= 0 && k[c] <= 0;
        idx[i] = gone ? 0 : a; idx[i + 1] = gone ? 0 : b2; idx[i + 2] = gone ? 0 : c;
      }
      U.pressed = true;
    }
    for (const at of ['position', 'color', 'normal']) geo.attributes[at].needsUpdate = true; geo.index.needsUpdate = true; geo.computeBoundingSphere(); geo.boundingBox = null;
  }

  // 표면 크림 한 걸음: p 접촉점, n 법선, d 이동 방향(접선), a 칼날 축, moved 이동 거리
  stroke(p, n, d, a, moved) {
    const s = this.surf, { P, N, area } = s, C = this.C, under = [], front = [];
    s.near(p.x, p.y, p.z, 0.4, v => {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], fw = (x - p.x) * d.x + (y - p.y) * d.y + (z - p.z) * d.z;
      if (this.touches(p.x, p.y, p.z, n, a, x, y, z, N[v * 3], N[v * 3 + 1], N[v * 3 + 2])) under.push(v);
      else if (fw > 0 && this.touches(p.x + d.x * 0.09, p.y + d.y * 0.09, p.z + d.z * 0.09, n, a, x, y, z, N[v * 3], N[v * 3 + 1], N[v * 3 + 2])) front.push(v);
    });
    let changed = false;
    // 칼날은 닿은 면을 한 높이로 고른다: 그보다 두꺼운 곳은 깎아 싣고, 얇은 곳은 아래에서 채운다
    let vol = 0, A = 0; for (const v of under) if (C[v] > 0.004) { vol += C[v] * area[v]; A += area[v]; }
    const level = clamp(A ? vol / A : 0, COAT, LEVEL_MAX), rate = 1 - Math.exp(-moved / 0.07);
    for (const v of under) {
      if (C[v] <= level + 0.001) continue; const t = Math.max(Math.max(0, C[v] - MAXT), (C[v] - level) * rate); this.carry(v, t * area[v]); C[v] -= t; changed = true;
    }
    const give = (all, upto, share) => { for (const side of [0, 1]) if (this.fill(side, all.filter(v => (v >= s.nCake) === !!side), upto, share)) changed = true; };
    give(under, level, 1); give(front, PILE, 0.3);                                // 지나가는 면을 기준 높이까지 채우고, 남는 것은 칼날 앞에 얕게 밀린다
    const zone = under.concat(front);
    if (zone.some(v => C[v] > 0.003)) { this.fillGaps(under); this.relax(zone, 10); this.dirty = true; }
    return changed;
  }
  // 크림에 둘러싸인 작은 틈: 주변에서 조금씩 끌어와 메운다(부피 보존)
  fillGaps(cells) {
    const { area, nStart, nList } = this.surf, C = this.C;
    for (const v of cells) {
      if (C[v] >= SHOW * 1.5) continue; let c = 0, total = nStart[v + 1] - nStart[v], sum = 0; for (let k = nStart[v]; k < nStart[v + 1]; k++) { const q = nList[k]; if (C[q] >= SHOW * 1.5) { c++; sum += C[q] * area[q]; } }
      if (c < total * 0.6) continue; const need = Math.min(COAT * 0.8 - C[v], sum / area[v] * 0.25) * area[v]; if (need <= 0) continue;
      for (let k = nStart[v]; k < nStart[v + 1]; k++) { const q = nList[k]; if (C[q] < SHOW * 1.5) continue; const take = need * C[q] * area[q] / sum; C[q] -= take / area[q]; this.add(v, take, this.K[q * 3], this.K[q * 3 + 1], this.K[q * 3 + 2]); }
    }
  }
  // 이웃 정점 사이 높이차를 줄인다(부피 보존). 크림이 있는 정점끼리만 섞어 외곽이 번져 나가지 않는다
  relax(cells, iters) {
    const { area, nStart, nList } = this.surf, C = this.C;
    for (let it = 0; it < iters; it++) for (const v of cells) {
      if (C[v] < 0.003) continue;
      for (let k = nStart[v]; k < nStart[v + 1]; k++) {
        const q = nList[k], diff = C[v] - C[q]; if (C[q] < 0.003 || diff <= 0) continue;
        const vol = diff * 0.12 * Math.min(area[v], area[q]); C[v] -= vol / area[v]; this.add(q, vol, this.K[v * 3], this.K[v * 3 + 1], this.K[v * 3 + 2], 0.25);      // 높이 고르기는 색을 조금만 번지게 한다(색 결이 남음)
      }
    }
  }
  // 손을 떼면 칼날에 실려 있던 크림을 주변의 낮은 곳, 그다음 이미 발린 면의 얇은 곳에 내려놓는다. 높이 한도를 넘는 몫은 칼날에 남아 다음 문지름에서 발린다(버리지도, 한곳에 쌓지도 않는다)
  settle(p) {
    if (!this.surf) return;
    const { nCake } = this.surf, C = this.C, near = [];
    this.surf.near(p.x, p.y, p.z, 0.3, v => { if (C[v] >= SHOW) near.push(v); });
    for (const side of [0, 1]) {
      this.fill(side, near.filter(v => (v >= nCake) === !!side), PILE);
      const all = []; for (let v = side ? nCake : 0, end = side ? this.n : nCake; v < end; v++) if (C[v] >= SHOW) all.push(v);
      this.fill(side, all, LEVEL_MAX); this.fill(side, all, MAXT);
    }
    this.relax(near, 3); this.dirty = true;
  }

  // 변경 시: 정점 높이(표면 + 두께) + 알파 + 색
  flush() {
    if (!this.dirty || !this.surf) return; this.dirty = false; this.rev++;
    const s = this.surf, { P, N, n, nStart, nList, index } = s, C = this.C, Td = this.Td, T = this.tmp, alpha = this.alpha;
    const smooth = (arr, iters) => { for (let it = 0; it < iters; it++) { for (let v = 0; v < n; v++) { let sum = arr[v] * 4, w = 4; for (let k = nStart[v]; k < nStart[v + 1]; k++) { sum += arr[nList[k]]; w++; } T[v] = sum / w; } arr.set(T); } };
    Td.set(C); smooth(Td, 2); const Ta = this.Ta; Ta.set(Td); smooth(Ta, 3);                  // Td: 높이용, Ta: 경계(마감선)용
    const geo = this.geo, pos = geo.attributes.position.array, col = geo.attributes.color.array; let m = 0, mass = 0;
    for (let v = 0; v < n; v++) {
      const t = Td[v], a = alpha[v] = clamp(0.5 + (Ta[v] - SHOW) / 0.006), th = 0.004 + t * (0.55 + 0.45 * ss(0.5, 0.9, a)), i = v * 3;
      pos[i] = P[i] + N[i] * th; pos[i + 1] = Math.max(0.004, P[i + 1] + N[i + 1] * th); pos[i + 2] = P[i + 2] + N[i + 2] * th;
      col[v * 4] = this.K[i]; col[v * 4 + 1] = this.K[i + 1]; col[v * 4 + 2] = this.K[i + 2]; col[v * 4 + 3] = a; mass += C[v] * s.area[v];
    }
    this.mass = mass;
    // 아직 크림이 없는 정점은 이웃 크림 색을 따른다(경계에 바닐라색 테두리가 끼지 않게)
    for (let v = 0; v < n; v++) { if (C[v] > 0.002) continue; let best = 0.002, q = -1; for (let k = nStart[v]; k < nStart[v + 1]; k++) if (C[nList[k]] > best) { best = C[nList[k]]; q = nList[k]; } if (q >= 0) for (let c = 0; c < 3; c++) col[v * 4 + c] = this.K[q * 3 + c]; }
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    const out = geo.index.array; out.set(index); geo.setDrawRange(0, Infinity); geo.computeVertexNormals();
    const nr = geo.attributes.normal.array;
    for (let i = 0; i < n * 3; i += 3) { const x = nr[i] * 0.45 + N[i] * 0.55, y = nr[i + 1] * 0.45 + N[i + 1] * 0.55, z = nr[i + 2] * 0.45 + N[i + 2] * 0.55, l = Math.hypot(x, y, z) || 1; nr[i] = x / l; nr[i + 1] = y / l; nr[i + 2] = z / l; }
    for (let i = 0; i < index.length; i += 3) { const a = index[i], b = index[i + 1], c = index[i + 2]; if (alpha[a] > 0.5 || alpha[b] > 0.5 || alpha[c] > 0.5) { out[m++] = a; out[m++] = b; out[m++] = c; } }
    geo.setDrawRange(0, m); geo.index.needsUpdate = true; geo.computeBoundingSphere(); this.mesh.visible = m > 0;
  }
}
const _v = new THREE.Vector3();
