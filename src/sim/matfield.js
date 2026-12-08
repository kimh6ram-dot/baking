// 재료·반죽 "위치 기반" 시뮬레이션: 보울/도마 위의 80×80 2.5D 높이장.
//  각 셀(한 변 PX)에 재료별 높이(=부피/셀면적)를 따로 저장한다:
//    Fd 마른 가루(밀가루+맛 분말) · L 액체(우유·흰자·녹은 버터) · Dg 젖은 반죽 · Yk 노른자 덩어리
//    Cy/Cb/Cf 노른자·버터·맛 가루의 색 농도(재료를 따라 움직이고 섞이며 퍼진다) · S 주걱이 최근 휘저은 정도 · Ee 탄성 변위(스프링)
//  - 투입: 실제로 떨어진 위치의 셀에 질량을 더한다 (중앙으로 자동 이동 없음)
//  - 섞기/치대기: 주걱·손이 지나간 셀의 질량을 이동 방향으로 "보존 이송"한다 (앞에 쌓이고 뒤에 골이 생김). 접촉하지 않은 셀은 그대로.
//  - 흐름: 가루=안식각, 액체=표면장력 이상의 높이차만 낮은 곳으로, 반죽=점성(큰 높이차만) → 임의로 원형으로 복원되지 않는다
//  - 젖음: 주걱이 휘저은 곳의 가루+액체만 반죽(Dg)으로 변한다. 섞임 정도는 이 상태에서 계산한다 (마우스 이동 거리가 아님)
//  - 렌더: 높이 → 메시 정점, 조성 → 색 텍스처. 내부 데이터와 보이는 형태가 같은 배열이다.
import * as THREE from 'three';

export const N = 80, E = 1.62, PX = (2 * E) / N, AREA = PX * PX, GV = 96;
// 'amount' 한 단위가 만드는 질량(셀 높이의 합). 반죽 총 부피 ≈ 0.8 이 되도록 맞춘 값
// 유리 볼 안쪽 곡면 프로파일(world.js makeBowl 의 안쪽 점들): 반경 r → 바닥으로부터의 높이. 높이장은 이 곡면 "위"의 재료 두께를 저장한다.
const BOWL_IN = [[0, 0.02], [0.92, 0.06], [1.32, 0.26], [1.68, 0.74], [1.97, 1.3], [2.04, 1.62]];
export const bowlSurface = r => { if (r <= 0) return 0; for (let k = 1; k < BOWL_IN.length; k++) { const [r1, y1] = BOWL_IN[k]; if (r <= r1) { const [r0, y0] = BOWL_IN[k - 1]; return Math.max(0, y0 + (y1 - y0) * (r - r0) / (r1 - r0) - 0.03); } } return BOWL_IN[BOWL_IN.length - 1][1]; };
export const BOWL_R = 1.55, BOWL_RC = 1.49;      // 유효 셀 반경 / 투입 중심 최대 반경(이중선형 4셀이 모두 유효 영역 안)
export const KMASS ={ flour: 1.79, milk: 2.44, yolk: 10, white: 30, butter: 58, powder: 1.79 };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const gi = x => (x + E) / PX - 0.5;                       // 월드 → 셀 좌표(셀 중심 기준)
const cx = i => (i + 0.5) * PX - E;                       // 셀 → 월드
const hexRGB = h => { const c = new THREE.Color(h); const o = c.getRGB({}, THREE.SRGBColorSpace); return [o.r, o.g, o.b]; };
const C_FLOUR = hexRGB('#FBF4E2'), C_MILK = hexRGB('#F6F3E8'), C_DOUGH0 = hexRGB('#E8D6A6'), C_YOLK = hexRGB('#F5A00A'), C_YTINT = hexRGB('#F6B224'), C_BUTTER = hexRGB('#FBD95A');
export const FIELDS = ['Fd', 'L', 'Dg', 'Yk', 'Cy', 'Cb', 'Cf', 'Ew'];      // Ew: L 중에서 아직 풀리지 않은 날달걀 흰자 몫(투명하게 그린다)
const MOB = { Fd: 0.5, L: 1.0, Dg: 0.85, Yk: 0.7, Cy: 1.0, Cb: 1.0, Cf: 1.0, Ew: 1.0 };      // 주걱에 얼마나 잘 밀리는가

export class MatField {
  constructor(parent) {
    const n = N * N; this.n = n;
    for (const k of FIELDS) this[k] = new Float32Array(n);
    this.yolks = []; this.yolkMeshes = []; this.D3 = new Float32Array(n); this.ewA = new Float32Array(n); this.ewB = new Float32Array(n); this.parent = parent; this.makeWhite(parent);
    this.S = new Float32Array(n); this.Ee = new Float32Array(n); this.Ev = new Float32Array(n);
    this.T = {}; for (const k of FIELDS) this.T[k] = new Float32Array(n); this.D1 = new Float32Array(n); this.D2 = new Float32Array(n);
    this.grain = new Float32Array(n); for (let i = 0; i < n; i++) this.grain[i] = 1 + (Math.random() - 0.5) * 0.04;
    const cv = this.canvas = document.createElement('canvas'); cv.width = cv.height = N; this.cx2 = cv.getContext('2d'); this.img = this.cx2.createImageData(N, N);
    const tex = this.tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = tex.magFilter = THREE.LinearFilter;
    const geo = this.geo = new THREE.PlaneGeometry(2 * E, 2 * E, GV, GV); geo.rotateX(-Math.PI / 2);
    const bump = this.bump = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 700; i++) { const r = 1.5 + Math.random() * 6, x = Math.random() * 128, y = Math.random() * 128, v = Math.random() < 0.5 ? 0 : 255; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${v},${v},${v},0.22)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(7, 7); return t; })();
    this.mesh = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ map: tex, bumpMap: bump, bumpScale: 0.8, alphaTest: 0.5, specular: 0x2a241c, shininess: 26 }));       // 표면 요철(반죽 결)이 흐려지지 않게 별도 디테일 맵
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.position.y = 0.003; parent.add(this.mesh);
    this.mode = 'bowl'; this.flavorColor = [0.6, 0.7, 0.4]; this.butter = []; this.mass0 = 0; this.stirred = false; this.rolled = false;
    this.stats = { M: 0, Fd: 0, L: 0, Dg: 0, Yk: 0, q: 0, even: 1, mix: 0, area: 0, thick: 0 }; this.statT = 0; this.dirty = true; this.t = 0; this.lump = 0; this.doughColor = [0.9, 0.85, 0.7]; this.mixProg = 0;
    this.bnd = { x0: 0, x1: 0, z0: 0, z1: 0 };
  }
  reset() { this.rolled = false; for (const k of FIELDS) this[k].fill(0); this.S.fill(0); this.Ee.fill(0); this.Ev.fill(0); this.butter = []; this.yolks = []; this.mass0 = 0; this.stirred = false; this.mixProg = 0; this.creep = 0; this.dirty = true; this.stats.mix = 0; this.syncYolks(); this.white.visible = false; }

  // ── 영역 ──
  bowlY(x, z) { return this.mode === 'bowl' ? bowlSurface(Math.hypot(x, z)) : 0; }      // 볼 곡면 높이(도마 모드는 평면)
  inside(x, z) { return this.mode === 'bowl' ? Math.hypot(x, z) <= BOWL_R : (Math.abs(x) <= 1.55 && Math.abs(z) <= 1.55); }
  clampPos(x, z) { if (this.mode === 'bowl') { const r = Math.hypot(x, z); if (r > BOWL_RC) { x *= BOWL_RC / r; z *= BOWL_RC / r; } return [x, z]; } return [clamp(x, -1.55, 1.55), clamp(z, -1.55, 1.55)]; }
  cellOK(i, j) { return i >= 0 && j >= 0 && i < N && j < N && this.inside(cx(i), cx(j)); }

  // ── 질량 더하기 (보존): 점/원반 ──
  splat(arr, x, z, m) {
    [x, z] = this.clampPos(x, z); const gx = gi(x), gz = gi(z), i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
    const put = (a, b, w) => { if (a >= 0 && b >= 0 && a < N && b < N) { if (this.mode === 'bowl' && !this.cellOK(a, b)) { const ox = cx(a), oz = cx(b), r = Math.hypot(ox, oz) || 1, q = (BOWL_RC - 0.02) / r; a = clamp(Math.round(gi(ox * q)), 0, N - 1); b = clamp(Math.round(gi(oz * q)), 0, N - 1); } arr[b * N + a] += m * w; } };      // 유효 영역(볼 안) 밖 셀로 가는 질량은 안쪽 셀로
    put(i, j, (1 - fx) * (1 - fz)); put(i + 1, j, fx * (1 - fz)); put(i, j + 1, (1 - fx) * fz); put(i + 1, j + 1, fx * fz);
  }
  disc(arr, x, z, R, total) {
    [x, z] = this.clampPos(x, z); const ri = Math.ceil(R / PX) + 1, ci = Math.round(gi(x)), cj = Math.round(gi(z)); let sw = 0; const list = [];
    for (let j = cj - ri; j <= cj + ri; j++) for (let i = ci - ri; i <= ci + ri; i++) { if (!this.cellOK(i, j)) continue; const d = Math.hypot(cx(i) - x, cx(j) - z) / R; if (d >= 1) continue; const w = (1 - d * d); list.push([j * N + i, w]); sw += w; }
    if (sw <= 0) { this.splat(arr, x, z, total); return; } for (const [p, w] of list) arr[p] += total * w / sw;
  }
  addFlour(x, z, m, powder = false) { this.splat(this.Fd, x, z, m); if (powder) this.splat(this.Cf, x, z, m); this.mass0 += m; this.dirty = true; }
  addMilk(x, z, m) { this.disc(this.L, x, z, 0.25, m); this.mass0 += m; this.dirty = true; }
  addEgg(x, z) { this.spreadEgg(this.beginEgg(x, z), 1); }
  // 날계란이 닿는 순간: 노른자는 그 자리에 봉긋하게, 흰자는 spreadEgg 로 불규칙한 외곽을 만들며 퍼진다
  beginEgg(x, z) {
    [x, z] = this.clampPos(x, z); const y = { x, z, vol: 1, base: this.baseAt(x, z), born: this.t };
    this.disc(this.Yk, x, z, 0.19 * 1.1, KMASS.yolk); this.yolks.push(y); this.mass0 += KMASS.yolk + KMASS.white; this.dirty = true;
    return { x, z, done: 0, a: Math.random() * 6.28, b: Math.random() * 6.28, c: Math.random() * 6.28 };
  }
  spreadEgg(e, upto) {
    const frac = Math.min(1, upto) - e.done; if (frac <= 1e-4) return; e.done = Math.min(1, upto);
    const R = 0.27 + 0.25 * e.done, ri = Math.ceil(R * 1.4 / PX) + 1, ci = Math.round(gi(e.x)), cj = Math.round(gi(e.z)), list = []; let sw = 0;
    for (let j = cj - ri; j <= cj + ri; j++) for (let i = ci - ri; i <= ci + ri; i++) {
      if (!this.cellOK(i, j)) continue; const dx = cx(i) - e.x, dz = cx(j) - e.z, th = Math.atan2(dz, dx);
      const d = Math.hypot(dx, dz) / (R * (1 + 0.2 * Math.sin(2 * th + e.a) + 0.17 * Math.sin(3 * th + e.b) + 0.09 * Math.sin(5 * th + e.c))); if (d >= 1) continue;
      const w = 1 - d * d * d * d; list.push([j * N + i, w]); sw += w;
    }
    const m = KMASS.white * frac; if (sw <= 0) { this.splat(this.L, e.x, e.z, m); this.splat(this.Ew, e.x, e.z, m); } else for (const [p, w] of list) { this.L[p] += m * w / sw; this.Ew[p] += m * w / sw; }
    this.dirty = true;
  }
  // 날계란 아래에 깔린 재료(가루·반죽·우유)의 높이
  baseAt(x, z) { const i = Math.round(gi(x)), j = Math.round(gi(z)); if (i < 0 || j < 0 || i >= N || j >= N) return 0; const p = j * N + i; return this.Fd[p] + this.Dg[p] + Math.max(0, this.L[p] - this.Ew[p]); }
  makeWhite(parent) {
    const g = new THREE.PlaneGeometry(2 * E, 2 * E, GV, GV); g.rotateX(-Math.PI / 2); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4), 4));
    this.white = new THREE.Mesh(g, new THREE.MeshPhongMaterial({ vertexColors: true, transparent: true, depthWrite: false, specular: 0xffffff, shininess: 140, emissive: '#3a3422', emissiveIntensity: 0.35 }));
    this.white.frustumCulled = false; this.white.renderOrder = 2; this.white.visible = false; this.white.position.y = 0.006; parent.add(this.white);
    this.yolkGeo = new THREE.SphereGeometry(1, 22, 16); this.yolkMat = new THREE.MeshStandardMaterial({ color: '#FFA812', roughness: 0.16, emissive: '#7A3600', emissiveIntensity: 0.32 });
    this.glintMat = new THREE.MeshBasicMaterial({ color: '#FFF3C4', transparent: true, opacity: 0.85 });
  }
  syncYolks() {
    const M = this.yolkMeshes;
    while (M.length > this.yolks.length) this.parent.remove(M.pop());
    while (M.length < this.yolks.length) { const g = new THREE.Mesh(this.yolkGeo, this.yolkMat), s = new THREE.Mesh(this.yolkGeo, this.glintMat); s.position.set(-0.36, 0.84, 0.36); s.scale.set(0.16, 0.1, 0.12); g.add(s); g.castShadow = true; this.parent.add(g); M.push(g); }
    this.yolks.forEach((y, k) => {
      if (y.base == null) y.base = this.baseAt(y.x, y.z);
      const a = clamp((this.t - y.born) / 0.22), e = a * (2 - a), v = 0.35 + 0.65 * clamp(y.vol), r = (0.165 + 0.035 * e) * v, h = (0.17 - 0.045 * e) * v;      // 닿을 때 살짝 눌리며 안착(튀지 않음)
      M[k].scale.set(r, h, r); M[k].position.set(y.x, (this.mode === 'bowl' ? bowlSurface(Math.hypot(y.x, y.z)) : 0) + y.base + h * 0.55, y.z); M[k].visible = this.mode === 'bowl';
    });
  }
  // 가장자리가 격자 모양으로 각지지 않게 표시용 흰자 두께만 부드럽게 다듬는다
  softenWhite() {
    let Ew = this.Ew;
    for (let it = 0; it < 3; it++) { const out = it % 2 ? this.ewB : this.ewA; for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const p = j * N + i; out[p] = (4 * Ew[p] + 2 * (Ew[p - 1] + Ew[p + 1] + Ew[p - N] + Ew[p + N]) + Ew[p - N - 1] + Ew[p - N + 1] + Ew[p + N - 1] + Ew[p + N + 1]) / 16; } Ew = out; }
    this.ewSoft = Ew;
  }
  renderWhite() {
    this.syncYolks(); const w = this.white; let any = 0; for (let p = 0; p < this.n; p++) if (this.Ew[p] > 0.004) { any = 1; break; }
    w.visible = !!any && this.mode === 'bowl'; if (!w.visible) return;
    const pos = w.geometry.attributes.position, col = w.geometry.attributes.color.array, { Fd, L, Dg } = this;
    const Ew = this.ewSoft;
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v), z = pos.getZ(v), gx = clamp(gi(x), 0, N - 1.001), gz = clamp(gi(z), 0, N - 1.001), i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, p = j * N + i;
      const mix = f => f(p) * (1 - fx) * (1 - fz) + f(p + 1) * fx * (1 - fz) + f(p + N) * (1 - fx) * fz + f(p + N + 1) * fx * fz;
      const ew = mix(q => Ew[q]), base = mix(q => Fd[q] + Dg[q] + Math.max(0, L[q] - Ew[q]));
      let bump = 0; for (const y of this.yolks) { const d2 = (x - y.x) ** 2 + (z - y.z) ** 2; if (d2 < 0.2) bump = Math.max(bump, 0.045 * Math.exp(-d2 / 0.055) * clamp(y.vol)); }      // 노른자를 감싸는 도톰한 흰자
      const a = ss(0.006, 0.026, ew), rim = a * (1 - ss(0.024, 0.05, ew));
      pos.setY(v, base + ew + bump * a + (this.mode === 'bowl' ? bowlSurface(Math.hypot(x, z)) : 0));
      const wetSolid = Math.min(1, base * 14);      // 가루·반죽 위에서는 옅은 호박빛 액체로, 가장자리는 번들거리게
      col[v * 4] = 0.86 + 0.14 * rim; col[v * 4 + 1] = 0.8 + 0.2 * rim - 0.08 * wetSolid * (1 - rim); col[v * 4 + 2] = 0.52 + 0.4 * rim - 0.22 * wetSolid * (1 - rim); col[v * 4 + 3] = a * (0.4 + 0.24 * rim + bump * 2.4);
    }
    pos.needsUpdate = true; w.geometry.attributes.color.needsUpdate = true; w.geometry.computeVertexNormals();
  }
  addButter(x, z, sd) { const [px, pz] = this.clampPos(x, z); const b = { x: px, z: pz, vol: 1, sd }; this.butter.push(b); sd.melt = 0; this.mass0 += KMASS.butter; return b; }
  removeFlavor() { // 맛을 바꿀 때: 분말 색 농도와 그만큼의 마른 가루를 제거 (섞기 전에만 가능)
    let sc = 0; for (let p = 0; p < this.n; p++) sc += this.Cf[p]; if (sc <= 0) return;
    for (let p = 0; p < this.n; p++) { const c = this.Cf[p]; if (c <= 0) continue; const take = Math.min(this.Fd[p], c); this.Fd[p] -= take; this.Cf[p] = 0; }
    this.mass0 = Math.max(0, this.mass0 - sc); this.dirty = true;
  }

  // ── 높이/접촉 ──
  total(p) { return this.Fd[p] + this.L[p] + this.Dg[p] + this.Yk[p]; }
  surf(p) { return this.total(p) + this.Ee[p] * Math.min(1, this.Dg[p] * 6); }
  heightAt(x, z) {
    const gx = gi(x), gz = gi(z), i = Math.floor(gx), j = Math.floor(gz); if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return this.bowlY(x, z);
    const fx = gx - i, fz = gz - j, p = j * N + i;
    return this.bowlY(x, z) + this.surf(p) * (1 - fx) * (1 - fz) + this.surf(p + 1) * fx * (1 - fz) + this.surf(p + N) * (1 - fx) * fz + this.surf(p + N + 1) * fx * fz;
  }
  coverAt(x, z, r = 0.3, th = 0.03) {                                // (x,z) 주변 반경 r 안에 재료가 있는가
    const ci = Math.round(gi(x)), cj = Math.round(gi(z)), ri = Math.round(r / PX);
    for (let dj = -ri; dj <= ri; dj += 2) for (let di = -ri; di <= ri; di += 2) { if (di * di + dj * dj > ri * ri) continue; const i = ci + di, j = cj + dj; if (i >= 0 && j >= 0 && i < N && j < N && this.total(j * N + i) > th) return true; }
    return false;
  }
  doughAt(x, z, r = 0.3, th = 0.06) { const ci = Math.round(gi(x)), cj = Math.round(gi(z)), ri = Math.round(r / PX); for (let dj = -ri; dj <= ri; dj += 2) for (let di = -ri; di <= ri; di += 2) { if (di * di + dj * dj > ri * ri) continue; const i = ci + di, j = cj + dj; if (i >= 0 && j >= 0 && i < N && j < N && this.Dg[j * N + i] > th) return true; } return false; }

  // ── 보존 이송: (px,pz) 주변 반경 R 의 재료를 이동량 (mx,mz) 쪽으로 민다. gain: 얼마나 잘 따라오는가 ──
  push(px, pz, mx, mz, o = {}) {
    if (!Number.isFinite(px + pz + mx + mz)) return; const L0 = Math.min(Math.hypot(mx, mz), 0.4), n = Math.max(1, Math.ceil(L0 / 0.09));      // 빠른 드래그: 한 번에 먼 거리를 옮기지 않고 서브스텝으로 나눠 이송(질량이 한 곳에 몰려 찢기거나 솟지 않게)
    if (n > 1) { const k = L0 / Math.hypot(mx, mz), sx = mx * k / n, sz = mz * k / n, o2 = { ...o, gain: (o.gain ?? 0.5) / n }; for (let s = 0; s < n; s++) this._push(px + sx * s, pz + sz * s, sx, sz, o2); } else this._push(px, pz, mx, mz, o);
    this.relaxSpikes(0.06, 3);
  }
  _push(px, pz, mx, mz, o = {}) {
    const len = Math.hypot(mx, mz); if (len < 1e-5) return; const { R = 0.5, gain = 0.5, only = null, kdisp = 1.25, stir = 1 } = o;
    const cap = 0.4, k = len > cap ? cap / len : 1; mx *= k; mz *= k;
    const ks = only || FIELDS, T = this.T; for (const f of ks) T[f].set(this[f]);
    const ri = Math.ceil(R / PX) + 1, ci = Math.round(gi(px)), cj = Math.round(gi(pz)), dx = mx * kdisp, dz = mz * kdisp;
    for (let j = Math.max(0, cj - ri); j <= Math.min(N - 1, cj + ri); j++) for (let i = Math.max(0, ci - ri); i <= Math.min(N - 1, ci + ri); i++) {
      const x = cx(i), z = cx(j), d = Math.hypot(x - px, z - pz); if (d >= R) continue; let w = 1 - d / R; w = w * w * (3 - 2 * w); const p = j * N + i;
      if (this.total(p) < 1e-4) continue;
      this.S[p] = Math.max(this.S[p], clamp(w * 1.4 * stir, 0, 1));
      for (const f of ks) { const v = this[f][p]; if (v <= 0) continue; const mv = v * clamp(w * gain * MOB[f] * 1.6, 0, 0.9); if (mv <= 0) continue; T[f][p] -= mv; this.splat(T[f], x + dx * (0.6 + 0.4 * w), z + dz * (0.6 + 0.4 * w), mv); }
    }
    for (const f of ks) this[f].set(T[f]);
    for (const b of this.butter) { const d = Math.hypot(b.x - px, b.z - pz); if (d < R) { let w = 1 - d / R; w = w * w * (3 - 2 * w); const [nx, nz] = this.clampPos(b.x + dx * w * 0.7, b.z + dz * w * 0.7); b.x = nx; b.z = nz; this.S[Math.round(gi(b.z)) * N + Math.round(gi(b.x))] = 1; } }
    for (const y of this.yolks) { const d = Math.hypot(y.x - px, y.z - pz); if (d < R) { let w = 1 - d / R; w = w * w * (3 - 2 * w); [y.x, y.z] = this.clampPos(y.x + dx * w * 0.7, y.z + dz * w * 0.7); y.base = null; this.S[Math.round(gi(y.z)) * N + Math.round(gi(y.x))] = 1; } }
    this.stirred = true; this.dirty = true; if (this.mixProg > 0.9) this.creep = Math.min(0.2, (this.creep || 0) + 0.0015);      // 거의 다 섞인 뒤에는 계속 저으면 남은 가장자리 재료가 자연히 합쳐진다(끝없이 늘어지지 않게)
  }

  // ── 매 프레임: 흐름 · 젖음 · 노른자 터짐 · 버터 녹음 · 탄성 ──
  update(d, dt) {
    dt = Math.min(dt, 0.05); this.t += dt; const fr = dt * 60, { Fd, L, Dg, Yk, Cy, Cb, Cf, S, Ee, Ev, D1 } = this;
    // 1) 흐름 (4이웃, 보존). 높이 = 고체 합(가루+반죽+노른자) / 액체는 그 위 높이를 일부 반영
    const D3 = this.D3, flow = (arr, surfFn, rep, rate, maxFrac, rider = null) => {
      D1.fill(0); if (rider) D3.fill(0);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const p = j * N + i, m = arr[p]; if (m <= 1e-5) continue; const s0 = surfFn(p); let out = 0; const nb = [[i - 1, j, p - 1], [i + 1, j, p + 1], [i, j - 1, p - N], [i, j + 1, p + N]], fl = [0, 0, 0, 0];
        for (let q = 0; q < 4; q++) { const [a, b, pq] = nb[q]; if (!this.cellOK(a, b)) continue; const df = s0 - surfFn(pq) - rep; if (df > 0) { fl[q] = df * rate * fr; out += fl[q]; } }
        if (out <= 0) continue; const sc = out > m * maxFrac ? m * maxFrac / out : 1;
        for (let q = 0; q < 4; q++) if (fl[q] > 0) { const v = fl[q] * sc; D1[p] -= v; D1[nb[q][2]] += v; if (rider && rider[p] > 0) { const u = v * Math.min(1, rider[p] / m); D3[p] -= u; D3[nb[q][2]] += u; } }
      }
      for (let p = 0; p < this.n; p++) arr[p] = Math.max(0, arr[p] + D1[p]);
      if (rider) for (let p = 0; p < this.n; p++) if (D3[p]) rider[p] = Math.max(0, rider[p] + D3[p]);
    };
    this.ensureBowl(); const BW = this.bw;
    for (let k = 0; k < 4; k++) flow(Fd, p => BW[p] + Fd[p] + Dg[p] + Yk[p], 0.035, 0.3, 0.55);
    this.blur(Fd, 0.05 * fr);                                                        // 가루 더미 꼭대기가 바늘처럼 솟지 않게 아주 약하게 퍼짐(보존)                        // 가루: 안식각 (경사가 가파른 곳만 흘러내림)
    for (let k = 0; k < 2; k++) flow(Dg, p => BW[p] + Dg[p] + Fd[p] + Yk[p], 0.045, 0.2, 0.4);                          // 반죽: 점성 (큰 높이차만, 골을 천천히 메움)
    flow(L, p => BW[p] + L[p] + 0.5 * Yk[p] - 0.2 * (Fd[p] + Dg[p]), 0.012, 0.25, 0.4, this.Ew);           // 액체: 표면장력 이상이면 낮은 곳으로 (밀가루 더미를 피해 흐름)
    this.relaxSpikes(0.07, 2);
    // 2) 젖음: 휘저은 곳의 가루+액체 → 반죽 (질량 보존)
    for (let p = 0; p < this.n; p++) {
      const s = S[p]; if (s <= 0.01) continue; S[p] = s * Math.exp(-1.6 * dt);
      if (this.Ew[p] > 0) this.Ew[p] = Math.min(this.Ew[p] * Math.exp(-5 * s * dt), L[p]);      // 저은 곳의 흰자는 풀려서 다른 액체와 섞인다
      const f = Fd[p], l = L[p];
      if (f > 1e-4 && l > 1e-4) { const t = Math.min(f, l / 0.8) * (1 - Math.exp(-1.1 * s * dt)); Fd[p] -= t; L[p] -= 0.8 * t; Dg[p] += 1.8 * t; }
      if (Dg[p] > 0.02) {                                                          // 젖은 반죽은 닿은 액체/가루를 계속 빨아들이며 치대진다 (휘저은 곳만)
        const a = L[p] * (1 - Math.exp(-1.1 * s * dt)), c = Fd[p] * (1 - Math.exp(-0.65 * s * dt)); L[p] -= a; Fd[p] -= c; Dg[p] += a + c;
      }
      if (Yk[p] > 1e-4 && s > 0.25) { const b = Yk[p] * (1 - Math.exp(-5 * s * dt)); Yk[p] -= b; L[p] += b; Cy[p] += b; }       // 주걱에 닿은 노른자가 터져 주변에 섞인다
    }
    // 주걱이 닿은 노른자는 터진다
    for (let k = this.yolks.length - 1; k >= 0; k--) {
      const y = this.yolks[k], s = S[Math.round(gi(y.z)) * N + Math.round(gi(y.x))] || 0; if (s <= 0.25) continue; y.vol -= 4 * s * dt; if (y.vol > 0) continue;
      this.yolks.splice(k, 1); if (!this.yolks.length) for (let p = 0; p < this.n; p++) if (Yk[p] > 0) { L[p] += Yk[p]; Cy[p] += Yk[p]; Yk[p] = 0; }
    }
    // 2.5) 마무리: 반죽이 어느 정도 만들어지면, 반죽 가까이에 남은 마른 가루는 반죽이 굴러가며 자연스럽게 흡수한다 (멀리 떨어진 가루는 그대로)
    const gather = ss(0.58, 0.95, this.mixProg);
    if (gather > 0.01) {
      const R = 2, k = 1 - Math.exp(-0.6 * gather * dt);
      for (let j = R; j < N - R; j++) for (let i = R; i < N - R; i++) { const p = j * N + i; if (Fd[p] < 1e-4) continue; let near = 0; for (let dj = -R; dj <= R && !near; dj++) for (let di = -R; di <= R; di++) if (Dg[p + dj * N + di] > 0.05) { near = 1; break; } if (near) { const c = Fd[p] * k + Math.min(Fd[p], 0.002); Dg[p] += c; Fd[p] -= c; if (Fd[p] < 0) { Dg[p] += Fd[p]; Fd[p] = 0; } } }
    }
    // 3) 색 농도 섞임 (주걱이 휘저은 곳은 이웃과 색을 나눠 갖는다)
    this.diffuseTints(dt);
    // 4) 버터: 휘저어질수록 녹아 액체로 스며든다
    for (const b of this.butter) {
      if (b.vol <= 0) continue; const p = Math.round(gi(b.z)) * N + Math.round(gi(b.x)), s = S[p] || 0, wet = this.Dg[p] + this.L[p] > 0.05 ? 1 : 0;
      const m = Math.min(b.vol, (0.012 * wet + 0.5 * s * s) * dt); if (m <= 0) { b.sd.melt = 1 - b.vol; continue; }
      b.vol -= m; const mass = m * KMASS.butter; this.disc(L, b.x, b.z, 0.22, mass); this.disc(Cb, b.x, b.z, 0.22, mass); b.sd.melt = 1 - b.vol; if (b.vol < 0.03) { b.vol = 0; b.sd.melt = 1; }
    }
    // 5) 탄성 스프링 (눌린 자국이 부드럽게 일부 복원; 영구 변형은 질량 이동으로 이미 반영됨)
    for (let p = 0; p < this.n; p++) { if (Ee[p] === 0 && Ev[p] === 0) continue; Ev[p] += (-90 * Ee[p] - 11 * Ev[p]) * dt; Ee[p] = clamp(Ee[p] + Ev[p] * dt, -0.2, 0.2); if (Math.abs(Ee[p]) < 1e-4 && Math.abs(Ev[p]) < 1e-3) { Ee[p] = 0; Ev[p] = 0; } }
    this.dirty = true;
  }
  ensureBowl() { if (this._bwMode === this.mode && this.bw) return; this._bwMode = this.mode; const bw = this.bw || (this.bw = new Float32Array(this.n)); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) bw[j * N + i] = this.mode === 'bowl' ? bowlSurface(Math.hypot(cx(i), cx(j))) : 0; }
  // 뾰족한 돌기 제거(보존): 주변(재료가 있는) 이웃 평균보다 lim 이상 솟은 반죽 셀은 초과분을 이웃에 나눠준다. 가장자리(이웃이 비어 있는 쪽)는 건드리지 않아 외곽이 번지지 않는다.
  relaxSpikes(lim = 0.07, iters = 2) {
    const { Dg, D1 } = this;
    for (let it = 0; it < iters; it++) {
      D1.fill(0); let any = false;
      for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
        const p = j * N + i, h = Dg[p]; if (h < lim) continue; let sum = 0, c = 0; const nb = [p - 1, p + 1, p - N, p + N];
        for (const q of nb) if (Dg[q] > 0.02) { sum += Dg[q]; c++; } if (!c) continue;
        const ex = h - (sum / c + lim); if (ex <= 0) continue; const mv = ex * 0.6, share = mv / c; D1[p] -= mv; for (const q of nb) if (Dg[q] > 0.02) D1[q] += share; any = true;
      }
      if (!any) break; for (let p = 0; p < this.n; p++) { const v = Dg[p] + D1[p]; Dg[p] = v > 0 ? v : 0; }
    }
  }
  blur(arr, c) {
    const D = this.D2; D.fill(0); c = Math.min(c, 0.2);
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const p = j * N + i; if (arr[p] <= 1e-5 && arr[p + 1] <= 1e-5 && arr[p + N] <= 1e-5) continue; if (this.mode === 'bowl' && !this.cellOK(i, j)) continue; for (const q of [p + 1, p + N]) { if (this.mode === 'bowl' && !this.cellOK(q % N, (q / N) | 0)) continue; const f = (arr[p] - arr[q]) * c * 0.5; D[p] -= f; D[q] += f; } }
    for (let p = 0; p < this.n; p++) arr[p] = Math.max(0, arr[p] + D[p]);
  }
  diffuseTints(dt) {
    const { S, D1 } = this, arrs = [this.Cy, this.Cb, this.Cf];
    for (const a of arrs) {
      D1.fill(0);
      for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
        const p = j * N + i; const s = S[p]; const c = 0.004 + 0.12 * s + 0.12 * ss(0.6, 0.95, this.mixProg); if (a[p] <= 0 && a[p - 1] <= 0 && a[p + 1] <= 0 && a[p - N] <= 0 && a[p + N] <= 0) continue;
        const tp = this.total(p); if (tp < 1e-3) continue;
        for (const q of [p + 1, p + N]) { const tq = this.total(q); if (tq < 1e-3) continue; const cc = Math.max(c, 0.004 + 0.12 * S[q]) * 0.5, flux = (a[p] / tp - a[q] / tq) * cc * Math.min(tp, tq) * dt * 60; D1[p] -= flux; D1[q] += flux; }
      }
      for (let p = 0; p < this.n; p++) a[p] = Math.max(0, a[p] + D1[p]);
    }
  }

  // ── 통계 / 섞임 정도 ──
  computeStats(dough) {
    const { Fd, L, Dg, Yk, Cy, Cb, Cf } = this; let sF = 0, sL = 0, sD = 0, sY = 0, area = 0, th = 0, nT = 0, mean = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    const tint = new Float32Array(this.n);
    for (let p = 0; p < this.n; p++) {
      sF += Fd[p]; sL += L[p]; sD += Dg[p]; sY += Yk[p]; const t = Fd[p] + L[p] + Dg[p] + Yk[p];
      if (t > 0.04) { area++; const i = p % N, j = (p / N) | 0; const x = cx(i), z = cx(j); if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
      if (Dg[p] > 0.06) { th += Dg[p]; nT++; }
      if (t > 0.05) { const v = clamp((Cy[p] + Cb[p]) / t * 3); tint[p] = v; mean += v; }
    }
    const M = sF + sL + sD + sY, cnt = Math.max(1, area); mean /= cnt; let dev = 0; for (let p = 0; p < this.n; p++) if (this.total(p) > 0.05) dev += Math.abs(tint[p] - mean); dev /= cnt;
    let q = M > 1e-3 ? sD / M : 0, even = 1 - clamp(dev * 3.5), mix = this.stirred ? clamp((q / 0.9) * (0.96 + 0.04 * even)) : 0;
    if (mix > 0.9) mix = Math.min(1, mix + (this.creep || 0)); this.stats = { M, Fd: sF, L: sL, Dg: sD, Yk: sY, q, even, mix, area: area * AREA, thick: nT ? th / nT : 0 }; this.bnd = { x0, x1, z0, z1 }; this.mixProg = mix; return this.stats;
  }
  thicknessCm() { return this.stats.thick * 5; }

  // 남은 가루/액체/노른자를 반죽으로 확정 (섞기를 마치고 다음 단계로 갈 때). 위치와 형태는 그대로 유지, 질량 보존
  finalize() {
    const { Fd, L, Dg, Yk } = this; for (let p = 0; p < this.n; p++) { const f = Fd[p], l = L[p], y = Yk[p]; if (f + l + y > 0) { Dg[p] += f + l + y; Fd[p] = L[p] = Yk[p] = 0; } }
    this.Ew.fill(0); this.yolks = []; this.syncYolks(); this.white.visible = false;
    for (const b of this.butter) { if (b.vol > 0) { this.disc(Dg, b.x, b.z, 0.22, b.vol * KMASS.butter); b.vol = 0; b.sd.melt = 1; } }
    this.dirty = true;
  }
  // 테스트/되돌아오기용: 보울 안에 재료를 한 번에 놓는다 (위치는 인자로)
  seedDemo(flavorMass = 0) {
    this.reset(); this.addFlour(-0.15, 0.05, 268); this.addMilk(0.35, 0.1, 122); this.addEgg(-0.2, 0.3); if (flavorMass) this.addFlour(0, -0.1, flavorMass, true);
    for (let k = 0; k < 40; k++) this.update({}, 0.05);
  }

  // ── 반죽 도구 (도마 위, 'board' 모드) ──
  // 손가락 누르기: 접촉 지점이 눌리고 눌린 질량은 주변 고리로 밀려난다 (총량 보존). 탄성 변위는 별도로 스프링 복원.
  press(px, pz, rad, rate, dt, floor = 0.25) {
    const ri = Math.ceil(rad * 2.2 / PX) + 1, ci = Math.round(gi(px)), cj = Math.round(gi(pz)), cells = [];
    let removed = 0, sw = 0; const ring = [];
    for (let j = Math.max(1, cj - ri); j <= Math.min(N - 2, cj + ri); j++) for (let i = Math.max(1, ci - ri); i <= Math.min(N - 2, ci + ri); i++) {
      const d = Math.hypot(cx(i) - px, cx(j) - pz), p = j * N + i;
      if (d < rad) { const w = 1 - ss(0, 1, d / rad), h = this.Dg[p]; if (h > floor) { const dy = Math.min((h - floor) * w * (1 - Math.exp(-rate * dt)) * 0.5, 0.02); this.Dg[p] -= dy; removed += dy; } if (h > 0.06) this.Ee[p] = Math.min(this.Ee[p], -0.16 * w); }       // 소성(영구) 눌림은 조금, 탄성 눌림은 크게(손을 떼면 스프링으로 복원)
      else if (d < rad * 2.1) { const w = ss(rad, rad * 1.3, d) * (1 - ss(rad * 1.6, rad * 2.1, d)); if (w > 0 && this.Dg[p] > 0.02) { ring.push([p, w]); sw += w; } }
    }
    if (removed > 0 && sw > 0) for (const [p, w] of ring) this.Dg[p] += removed * w / sw; else if (removed > 0) { this.Dg[Math.round(gi(pz)) * N + Math.round(gi(px))] += removed; }
    this.dirty = true; return removed;
  }
  // 반죽 잡고 끌기: 잡은 지점 주변의 반죽이 이동 방향으로 끌려온다 (점성 있게 일부 따라오고 가장자리가 늘어남)
  // 반죽 잡고 끌기: "잡은 부분(핵심, 작은 반경)"이 마우스를 강하게 따라오고, 주변 반죽은 점성으로 약하게·뒤늦게 딸려온다. 그 밖의 반죽은 움직이지 않는다(전체가 한꺼번에 밀리거나 번지지 않음).
  drag(px, pz, mx, mz) {
    const only = ['Dg', 'Cy', 'Cb', 'Cf', 'L', 'Fd', 'Yk', 'Ew'];
    this.push(px, pz, mx, mz, { R: 0.34, gain: 0.88, only, kdisp: 1.0, stir: 0.2 });
    this.push(px, pz, mx * 0.55, mz * 0.55, { R: 0.52, gain: 0.13, only: ['Dg'], kdisp: 0.9, stir: 0.05 });
    const ri = Math.ceil(0.22 / PX), ci = Math.round(gi(px + mx)), cj = Math.round(gi(pz + mz));
    for (let j = Math.max(0, cj - ri); j <= Math.min(N - 1, cj + ri); j++) for (let i = Math.max(0, ci - ri); i <= Math.min(N - 1, ci + ri); i++) { const d = Math.hypot(cx(i) - px - mx, cx(j) - pz - mz); if (d < 0.22) { const p = j * N + i; if (this.Dg[p] > 0.06) this.Ee[p] = clamp(this.Ee[p] + 0.004 * (1 - d / 0.22), -0.2, 0.2); } }
  }
  // 밀대: 선분(길이 2*halfL) 아래의 반죽을 gMin 까지 누르고, 눌린 질량은 진행 방향(앞쪽)으로 밀려나 면적이 늘어난다 (보존)
  //  기본은 가로(x축) 밀대가 z 방향으로 진행. horiz=true 면 밀대가 z축에 놓여 x 방향으로 진행(dz 자리에 x 이동량)
  roll(cxp, czp, dz, halfL = 1.1, gMin = 0.15, hw = 0.12, horiz = false) {
    const sgn = dz >= 0 ? 1 : -1, ci = Math.round(gi(cxp)), cj = Math.round(gi(czp)), ri = Math.ceil((horiz ? hw + 0.08 : halfL) / PX), rj = Math.ceil((horiz ? halfL : hw + 0.08) / PX), nz = (x, z) => Math.sin(x * 6.1 + z * 3.3) * 0.5 + Math.sin(z * 8.7 - x * 4.1 + 1.7) * 0.5; let any = 0;
    for (let j = Math.max(1, cj - rj); j <= Math.min(N - 2, cj + rj); j++) for (let i = Math.max(1, ci - ri); i <= Math.min(N - 2, ci + ri); i++) {
      const x = cx(i), z = cx(j), u = horiz ? Math.abs(z - czp) : Math.abs(x - cxp), v = horiz ? Math.abs(x - cxp) : Math.abs(z - czp); if (u > halfL) continue;
      const w = (1 - ss(halfL - 0.25, halfL, u)) * (1 - ss(hw * 0.6, hw + 0.08, v)), p = j * N + i, h = this.Dg[p], tgt = gMin * (1 + 0.1 * nz(x, z)); if (w <= 0) continue; if (h > 0.03) this.rolled = true; if (h <= tgt) continue;      // 목표 두께에 위치별 변화 → 균일한 판이 되지 않음
      const dy = (h - tgt) * w * clamp(Math.abs(dz) * 3.2, 0.05, 0.3); this.Dg[p] -= dy; any += dy;                                       // 한 번 지나가면 조금씩만 얇아진다(여러 번 밀어야 펴짐)
      const lat = ((horiz ? z - czp : x - cxp)) / halfL, fo = 0.2 + 0.2 * (0.5 + 0.5 * nz(x * 1.7, z * 1.3)), side = (lat >= 0 ? 1 : -1) * (0.1 + 0.08 * (0.5 + 0.5 * nz(z, x)));
      if (horiz) { this.splat(this.Dg, x + sgn * fo, z + lat * 0.07, dy * 0.72); this.splat(this.Dg, x + sgn * 0.05, z + side, dy * 0.28); }
      else { this.splat(this.Dg, x + lat * 0.07, z + sgn * fo, dy * 0.72); this.splat(this.Dg, x + side, z + sgn * 0.05, dy * 0.28); }      // 눌린 반죽은 진행 방향·바깥으로 불규칙하게 퍼진다
    }
    if (any > 0) { if (horiz) this.smoothFootprint(cxp, czp, hw + 0.1, halfL); else this.smoothFootprint(cxp, czp, halfL, hw + 0.1); }
    this.dirty = true; return any;
  }
  // 밀대가 지난 자리의 주름·요철을 평평하게 정돈(이웃 평균으로 약하게, 보존). 가장자리(빈 이웃)는 건드리지 않는다
  smoothFootprint(cxp, czp, halfL, hw) {
    const { Dg, D1 } = this, ci = Math.round(gi(cxp)), cj = Math.round(gi(czp)), ri = Math.ceil(halfL / PX), rj = Math.ceil(hw / PX); D1.fill(0);
    for (let j = Math.max(1, cj - rj); j <= Math.min(N - 2, cj + rj); j++) for (let i = Math.max(1, ci - ri); i <= Math.min(N - 2, ci + ri); i++) { const p = j * N + i; if (Dg[p] < 0.06) continue; for (const q of [p + 1, p + N]) { if (Dg[q] < 0.06) continue; const f = (Dg[p] - Dg[q]) * 0.18; D1[p] -= f; D1[q] += f; } }
    for (let p = 0; p < this.n; p++) if (D1[p]) Dg[p] += D1[p];
  }
  // 손을 뗀 반죽이 자연스럽게 뭉친다(보존): 같은 부피의 통통한 둥근 덩어리 형상으로 서서히 보간한다. 시뮬레이션이 남긴 주름·회오리가 쌓이지 않는다.
  //  rate = 초당 따라가는 비율, k(0~1) = 치댄 정도(높을수록 요철이 적고 색이 고르다). 밀대로 편 뒤(this.rolled)에는 동작하지 않는다
  kneadRelax(dt, rate, k) {
    if (this.rolled || this.mode !== 'board' || rate <= 0) return; const { Dg, D1 } = this; let M = 0, mx = 0, mz = 0;
    for (let p = 0; p < this.n; p++) { const v = Dg[p]; if (v > 1e-4) { M += v; mx += v * cx(p % N); mz += v * cx((p / N) | 0); } } if (M < 1) return; mx /= M; mz /= M;
    const R = clamp(Math.cbrt(M * AREA / (2.45 * 0.6)), 0.45, 1.05); mx = clamp(mx, -1.5 + R, 1.5 - R); mz = clamp(mz, -1.5 + R, 1.5 - R);
    const rough = 0.16 * (1 - clamp(k)); let sum = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const p = j * N + i, x = cx(i) - mx, z = cx(j) - mz, th = Math.atan2(z, x), rr = R * (1 + rough * 0.35 * (Math.sin(3 * th + 1.3) + 0.6 * Math.sin(5 * th))), u = Math.hypot(x, z) / rr;
      let h = u < 1 ? Math.pow(1 - u * u, 0.62) : 0;       if (h > 0) h *= 1 + rough * (Math.sin(7.3 * x + 4.1 * z) * Math.sin(5.9 * z - 3.2 * x + 0.7)); D1[p] = h; sum += h;
    }
    const a = 1 - Math.exp(-rate * Math.min(dt, 0.05)), scale = M / sum;
    for (let p = 0; p < this.n; p++) { const v = Dg[p] + (D1[p] * scale - Dg[p]) * a; Dg[p] = v > 2e-4 || D1[p] > 0 ? v : 0; }
    this.evenTints(a * (0.35 + 0.65 * clamp(k))); this.dirty = true;
  }
  // 노른자·버터·맛 색이 줄무늬로 남지 않게 반죽 전체의 평균 농도 쪽으로 섞는다
  evenTints(a) {
    const { Dg } = this; for (const C of [this.Cy, this.Cb, this.Cf]) { let sc = 0, sm = 0; for (let p = 0; p < this.n; p++) { sc += C[p]; sm += Dg[p]; } if (sm <= 0) continue; const q = sc / sm; for (let p = 0; p < this.n; p++) C[p] += (q * Dg[p] - C[p]) * a; }
  }
  // 치댄 정도에 따른 표면 정돈: 높이의 아주 작은 요철만 완화 (외곽선은 건드리지 않는다)
  smoothDough(amount) {
    const { Dg, D1 } = this; D1.fill(0);
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const p = j * N + i; if (Dg[p] < 0.12) continue; for (const q of [p + 1, p + N]) { if (Dg[q] < 0.12) continue; const f = (Dg[p] - Dg[q]) * amount * 0.5; D1[p] -= f; D1[q] += f; } }
    for (let p = 0; p < this.n; p++) Dg[p] += D1[p]; this.dirty = true;
  }

  // ── 스냅샷 (단계 되돌리기용) ──
  snapshot() { const o = { butter: this.butter.map(b => ({ ...b })), yolks: this.yolks.map(y => ({ ...y })), mass0: this.mass0, stirred: this.stirred, rolled: this.rolled }; for (const k of FIELDS) o[k] = this[k].slice(); return o; }
  restore(o) { for (const k of FIELDS) this[k].set(o[k]); this.S.fill(0); this.Ee.fill(0); this.Ev.fill(0); this.butter = o.butter.map(b => ({ ...b })); this.yolks = (o.yolks || []).map(y => ({ ...y })); this.mass0 = o.mass0; this.stirred = o.stirred; this.rolled = !!o.rolled; this.dirty = true; }

  // ── 다음 단계(모양/굽기)용 외곽선: 반죽 높이 iso 등고선 중 가장 큰 덩어리 ──
  heightFn() { const H = new Float32Array(this.n); for (let p = 0; p < this.n; p++) H[p] = this.Dg[p] + this.Fd[p] + this.L[p] * 0.5 + this.Yk[p]; return H; }
  smoothed(H, it = 2) { const A = H.slice(), B = new Float32Array(this.n); for (let k = 0; k < it; k++) { for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const p = j * N + i; B[p] = (A[p] * 4 + A[p - 1] + A[p + 1] + A[p - N] + A[p + N]) / 8; } A.set(B); } return A; }
  sampleH(H, x, z) { const gx = clamp(gi(x), 0, N - 1.001), gz = clamp(gi(z), 0, N - 1.001), i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, p = j * N + i; return H[p] * (1 - fx) * (1 - fz) + H[p + 1] * fx * (1 - fz) + H[p + N] * (1 - fx) * fz + H[p + N + 1] * fx * fz; }

  // ── 렌더 ──
  render(dough, ev) {
    const { Fd, L, Dg, Yk, Cy, Cb, Cf } = this, px = this.img.data, fc = this.flavorColor, dc = dough || this.doughColor;
    this.softenWhite(); const soft = this.ewSoft;
    // 표시용 높이: 도마 위에서는 살짝 다듬어 가장자리가 톱니처럼 각지지 않게 (시뮬레이션 값은 바꾸지 않는다)
    const hideY = this.yolks.length > 0, HB = this.hb || (this.hb = new Float32Array(this.n));
    for (let q = 0; q < this.n; q++) HB[q] = Fd[q] + Math.max(0, L[q] - this.Ew[q]) + Dg[q] + (hideY ? 0 : Yk[q]) + this.Ee[q] * Math.min(1, Dg[q] * 6);
    const HS = this.mode === 'board' ? this.smoothed(HB, 5) : null;
    for (let p = 0, o = 0; p < this.n; p++, o += 4) {
      const f = Fd[p], l = Math.max(0, L[p] - this.Ew[p]), g = Dg[p], y = this.yolks.length ? 0 : Yk[p], t = f + l + g + y;
      if (t < 0.012 && !(HS && HS[p] > 0.022)) { px[o] = 240; px[o + 1] = 232; px[o + 2] = 210; px[o + 3] = 0; continue; }
      if (t < 0.012) { px[o] = 232; px[o + 1] = 214; px[o + 2] = 166; px[o + 3] = ss(0.022, 0.07, HS[p]) * 255; continue; }
      const cdo = [C_DOUGH0[0] + (dc[0] - C_DOUGH0[0]) * ev, C_DOUGH0[1] + (dc[1] - C_DOUGH0[1]) * ev, C_DOUGH0[2] + (dc[2] - C_DOUGH0[2]) * ev];
      let r = (f * C_FLOUR[0] + l * C_MILK[0] + g * cdo[0] + y * C_YOLK[0]) / t, gg = (f * C_FLOUR[1] + l * C_MILK[1] + g * cdo[1] + y * C_YOLK[1]) / t, b = (f * C_FLOUR[2] + l * C_MILK[2] + g * cdo[2] + y * C_YOLK[2]) / t;
      const ty = Math.min(0.8, Cy[p] / t * 2.4), tb = Math.min(0.7, Cb[p] / t * 2.2), tf = Math.min(0.92, Cf[p] / t * 3);
      r += (C_YTINT[0] - r) * ty; gg += (C_YTINT[1] - gg) * ty; b += (C_YTINT[2] - b) * ty; r += (C_BUTTER[0] - r) * tb; gg += (C_BUTTER[1] - gg) * tb; b += (C_BUTTER[2] - b) * tb; r += (fc[0] - r) * tf * (1 - 0.5 * ev); gg += (fc[1] - gg) * tf * (1 - 0.5 * ev); b += (fc[2] - b) * tf * (1 - 0.5 * ev);
      const wet = ss(0.008, 0.028, soft[p]);                  // 날흰자가 덮인 가루·반죽은 젖은 색: 흰자가 흰 덩어리처럼 보이지 않게
      if (wet > 0) { r *= 1 - 0.13 * wet; gg *= 1 - 0.19 * wet; b *= 1 - 0.36 * wet; }
      const k = this.grain[p]; px[o] = clamp(r * k) * 255; px[o + 1] = clamp(gg * k) * 255; px[o + 2] = clamp(b * k) * 255; px[o + 3] = ss(0.022, 0.07, HS ? HS[p] : t) * 255;
    }
    this.cx2.putImageData(this.img, 0, 0); this.tex.needsUpdate = true;
    const pos = this.geo.attributes.position, lump = this.lump;
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v), z = pos.getZ(v), gx = clamp(gi(x), 0, N - 1.001), gz = clamp(gi(z), 0, N - 1.001), i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, p = j * N + i;
      const A = HS || HB, h = q => A[q], H = h(p) * (1 - fx) * (1 - fz) + h(p + 1) * fx * (1 - fz) + h(p + N) * (1 - fx) * fz + h(p + N + 1) * fx * fz;
      let y = Math.max(0, H); if (!(y < 3)) y = 0; if (lump > 0 && y > 0.05) y += lump * (Math.sin(9.1 * x + 4.3 * z) + 0.8 * Math.sin(6.2 * z - 5.1 * x + 1.3)) * Math.min(1, y * 4);
      pos.setY(v, y + (this.mode === 'bowl' ? bowlSurface(Math.hypot(x, z)) : 0));
    }
    pos.needsUpdate = true; this.geo.computeVertexNormals(); this.renderWhite(); this.dirty = false;
  }
}
