// 반죽 메시.
//  - 섞기 단계(믹싱 볼 안): 재료 비율·섞임에서 매 프레임 계산되는 파라미터 모드
//  - 치대기 이후: freeze() 로 정점 좌표를 확정해 DoughBody(영구 정점 변형)로 전환. 이후 모든 형태는 정점 배열이 보존한다.
//  - 초콜릿 칩 등 고체 재료와 토핑은 반죽 표면 삼각형에 바인딩되어 변형을 따라 이동한다.
import * as THREE from 'three';
import { doughTexture, crustTexture } from './textures.js';
import { BY_ID } from '../data/ingredients.js';
import { DoughBody, TOPO } from './doughBody.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const SOLID_GEO = {
  butter: new RoundedBoxGeometry(1, 1, 1, 3, 0.14),
  cheese: new THREE.BoxGeometry(1, 1, 1),
  choco: new THREE.DodecahedronGeometry(0.5, 0),
  raisin: new THREE.IcosahedronGeometry(0.5, 0),
};

// 굽기 질감 셰이더 조각 (MeshLambertMaterial 확장)
const CRUST_DECL = `#include <common>
varying vec3 vWN;
uniform float uFlat;
uniform float uBake;
uniform vec3 uFlavor;
uniform sampler2D uCrust;`;
const CRUST_APPLY = `#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D(map, vMapUv);
  sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, vec3(1.0), uFlat);     // 구워지면 반죽의 점 질감이 사라진다
  diffuseColor *= sampledDiffuseColor;
#endif
if (uBake > 0.0) {
  vec3 cm = texture2D(uCrust, vMapUv * 1.3).rgb;
  float k = uBake;
  float dark = 0.07 * uFlavor.x * cm.r * smoothstep(0.3, 0.9, k) + 0.04 * uFlavor.y * cm.g * smoothstep(0.8, 1.3, k) + 0.2 * uFlavor.z * cm.b * smoothstep(0.15, 0.9, k);      // 점 노이즈는 약하게, 넓고 부드러운 구움 얼룩 위주
  diffuseColor.rgb *= 1.0 - clamp(dark, 0.0, 0.8);
}`;

// 맛별 구움색(가장자리/표면에 입혀지는 색). 기본 반죽색은 유지한 채 이쪽으로 점진적으로 변한다
const hexToRgbLocal = h => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const FLAVOR_CRUST = { plain: [0.72, 0.40, 0.14], choco: [0.20, 0.12, 0.07], matcha: [0.33, 0.34, 0.14], berry: [0.60, 0.30, 0.20] };
// 맛별 굽기 질감 가중치 [기공, 갈라짐, 얼룩]
const FLAVOR_TEX = { plain: [1, 1, 1], choco: [0.9, 1.6, 0.8], matcha: [1.6, 0.8, 0.9], berry: [0.9, 0.8, 1.9] };

// 가벼운 절차적 환경맵: 어두운 따뜻한 방 + 위쪽/왼쪽 큰 소프트박스 → 봉긋한 윗면에 넓고 부드러운 하이라이트
let _env = null;
function breadEnv() {
  if (_env) return _env; const W = 256, H = 128, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#fff3dc'); gr.addColorStop(0.45, '#8a6a4a'); gr.addColorStop(1, '#2c1d12'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  const box = (x, y, w, h, a) => { g.fillStyle = `rgba(255,248,232,${a})`; g.filter = 'blur(6px)'; g.fillRect(x, y, w, h); g.filter = 'none'; };
  box(40, 14, 70, 34, 1); box(150, 22, 44, 20, 0.7);
  _env = new THREE.CanvasTexture(c); _env.mapping = THREE.EquirectangularReflectionMapping; _env.colorSpace = THREE.SRGBColorSpace; return _env;
}

// 플레인 구움 팔레트(밝은 빵색 → 황금 → 진한 갈색). 정지점 사이를 연속 보간
const PLAIN_BASE = [0.93, 0.86, 0.66];
const FLAVOR_TONE = { plain: 0, choco: 0.85, matcha: 0.75, berry: 0.7 };
const PAL = [[0, '#F9E6B1'], [0.22, '#F5D58D'], [0.42, '#F1AF50'], [0.66, '#E58C2C'], [1, '#BC5C16']].map(([t, h]) => [t, new THREE.Color(h)]);
const _pc = [0, 0, 0];
// side(측면) / mid(중간) / top(윗면) — 렌더링 결과를 보고 조정한 값. 플레인은 기존 5단 팔레트를 그대로 쓴다.
const FLAVOR_PAL = {
  berry: { side: '#F7D0C2', mid: '#EBA09B', top: '#CE7670' },
  matcha: { side: '#C4D9A2', mid: '#99B563', top: '#6F8B3C' },
  choco: { side: '#946349', mid: '#65391F', top: '#3F2214' },
};
const PALS = { plain: PAL }; for (const [k, p] of Object.entries(FLAVOR_PAL)) { const s = new THREE.Color(p.side); PALS[k] = [[0, '#' + s.clone().lerp(new THREE.Color('#ffffff'), 0.18).getHexString()], [0.26, p.side], [0.58, p.mid], [1, p.top]].map(([t, h]) => [t, new THREE.Color(h)]); }
function palette(v, out, flavor = 'plain') {
  const PAL = PALS[flavor] || PALS.plain; let i = 0; while (i < PAL.length - 2 && v > PAL[i + 1][0]) i++; const [t0, c0] = PAL[i], [t1, c1] = PAL[i + 1], t = clamp((v - t0) / (t1 - t0)), s = t * t * (3 - 2 * t);
  out[0] = c0.r + (c1.r - c0.r) * s; out[1] = c0.g + (c1.g - c0.g) * s; out[2] = c0.b + (c1.b - c0.b) * s;
}

export class DoughMesh {
  constructor() {
    this.group = new THREE.Group();
    this.topo = TOPO; this.geo = this.makeGeo(TOPO); this.arr = this.geo.attributes.position.array; this.col = this.geo.attributes.color.array;
    const n = TOPO.n; this.noise = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = TOPO.U[i * 3], y = TOPO.U[i * 3 + 1], z = TOPO.U[i * 3 + 2];
      this.noise[i] = Math.sin(x * 3.1 + y * 2.3) * 0.5 + Math.sin(z * 4.7 + x * 1.9) * 0.35 + (Math.random() * 2 - 1) * 0.15;
    }
    this.mat = new THREE.MeshPhysicalMaterial({ map: doughTexture(), color: 0xffffff, vertexColors: true, metalness: 0, roughness: 0.8, clearcoat: 0, clearcoatRoughness: 0.28, specularIntensity: 0.6, envMap: breadEnv(), envMapIntensity: 0.0 });   // 구우면 clearcoat/환경 반사로 윤기
    // 굽기 질감: 기공(R)·작은 갈라짐(G)·노릇한 얼룩(B) 마스크를 굽기 정도(uBake)에 따라 점진적으로 드러낸다
    this.uFlat = { value: 0 }; this.uBake = { value: 0 }; this.uFlavor = { value: new THREE.Vector3(1, 1, 1) }; this.uCrust = { value: crustTexture() };
    this.mat.onBeforeCompile = sh => {
      sh.uniforms.uFlat = this.uFlat; sh.uniforms.uBake = this.uBake; sh.uniforms.uFlavor = this.uFlavor; sh.uniforms.uCrust = this.uCrust;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', CRUST_DECL)
        .replace('#include <map_fragment>', CRUST_APPLY)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  float topMask = smoothstep(0.25, 0.8, vWN.y);
  roughnessFactor = mix(min(1.0, roughnessFactor + 0.3), roughnessFactor, topMask);     // 윗면은 매끈(광택), 옆면은 거칠게(은은)`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
  #ifdef USE_CLEARCOAT
  material.clearcoat *= topMask;
  #endif                                                          // 계란물 같은 윤기는 봉긋한 윗면에 집중`);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', 'varying vec3 vWN;\n#include <common>').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vWN = normalize(mat3(modelMatrix) * normal);');
    };
    this.mesh = new THREE.Mesh(this.geo, this.mat); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    this.solidMeshes = []; this.solidGroup = new THREE.Group(); this.group.add(this.solidGroup);
    this.dims = { R: 1, H: 1 }; this.matMap = {}; this.mixedT = 0; this.bounce = 0; this.swirl = 0; this.pileFn = null;
  }

  makeGeo(topo) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(topo.U ? new Float32Array(topo.U) : new Float32Array(topo.n * 3), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(topo.uv, 2));
    geo.setIndex(new THREE.BufferAttribute(topo.index, 1));
    geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(topo.n * 3).fill(1), 3)); geo.attributes.color.setUsage(THREE.DynamicDrawUsage);
    return geo;
  }
  // 모양 컷으로 정점/삼각형 구성이 바뀌면 지오메트리를 새로 만든다
  syncTopology(topo) {
    if (topo === this.topo) return;
    const old = this.geo; this.topo = topo; this.geo = this.makeGeo(topo); this.arr = this.geo.attributes.position.array; this.col = this.geo.attributes.color.array;
    this.mesh.geometry = this.geo; old.dispose();
  }

  // 파라미터 기반 반죽 크기 (섞기 단계용)
  computeDims(d, time) {
    const p = d.params, soft = p.softness, firm = p.firmness;
    const R0 = 0.4 + 0.66 * Math.sqrt(clamp(p.volume / 600));
    let R = R0 * lerp(0.92, 1.15, soft);                          // 수분↑ → 넓게 퍼짐
    let H = R0 * lerp(1.0, 0.5, soft) * (0.92 + 0.2 * firm);        // 수분↑ 낮고 질척, 강력분↑ 높고 단단
    H *= 1 + 0.025 * soft * Math.sin(time * 3);
    const b = this.bounce || 0; R *= 1 + 0.09 * b; H *= 1 - 0.14 * b;   // 완성 시 '뭉쳐지는' 바운스
    return { R, H };
  }
  paramFill(out, d, time, appear, loose, rotY = 0) {
    let { R, H } = this.computeDims(d, time);
    R *= lerp(0.85, 1, appear); H *= lerp(0.5, 1, appear);
    this.dims = { R, H };
    const amp = 0.16 * loose + 0.012 + 0.03 * d.params.softness * (1 - loose);
    const U = TOPO.U, c = Math.cos(rotY), s = Math.sin(rotY);
    for (let i = 0; i < TOPO.n; i++) {
      const w = 1 + this.noise[i] * amp, x = U[i * 3] * R * w, z = U[i * 3 + 2] * R * w, y = U[i * 3 + 1];
      out[i * 3] = x * c + z * s; out[i * 3 + 2] = -x * s + z * c; out[i * 3 + 1] = y > 0 ? y * H * w : 0;
    }
  }

  // 믹싱이 끝난 반죽의 정점을 확정 → 이후 정점 단위 영구 변형
  freeze(d) {
    if (d.body) return d.body;
    const out = new Float32Array(TOPO.U.length), rot = this.group.rotation.y; this.bounce = 0;
    this.paramFill(out, d, 0, 1, 0, rot);
    this.group.rotation.y = 0;
    const body = new DoughBody(out), { R, H } = this.dims, c = Math.cos(rot), s = Math.sin(rot);
    for (const sd of d.solids) {                                      // 고체 재료를 표면 삼각형에 바인딩
      const hx = sd.home[0] * R, hz = sd.home[2] * R, x = hx * c + hz * s, z = -hx * s + hz * c, y = sd.home[1] * H;
      const b = body.bindPoint(x, z); if (!b) continue;
      const P = body.P, ys = b.w[0] * P[b.a * 3 + 1] + b.w[1] * P[b.b * 3 + 1] + b.w[2] * P[b.c * 3 + 1];
      sd.bind = { a: b.a, b: b.b, c: b.c, w: b.w, f: ys > 1e-4 ? clamp(1 - y / ys, 0, 0.85) : 0 };
    }
    d.body = body; return body;
  }

  update(d, dt, time) {
    const p = d.params, body = d.body;
    this.syncTopology(body ? body.topo : TOPO);
    if (body) {
      body.step(dt); body.render(this.arr, d);
      this.mesh.visible = true;
      this.geo.attributes.position.needsUpdate = true; this.geo.computeVertexNormals(); this.geo.computeBoundingSphere();
      if (d.bake > 0.001) { const nrm = this.geo.attributes.normal; this.relax(nrm.array, 3, 1, 0.55); nrm.needsUpdate = true; }      // 구워진 빵: 법선도 부드럽게(옆면 줄무늬 제거)
    } else { this.mesh.visible = false; this.syncSolids(d); return; }       // 반죽(body) 이전에는 MatField(재료·반죽 높이장)가 그려진다. 중앙에 새 구체를 만들지 않는다.
    this.updateColors(d, body); this.uBake.value = d.bake || 0;
    { const bk = d.bake || 0, gl = ss(0.08, 0.55, bk) * (1 - 0.45 * ss(1.1, 1.6, bk)), m = this.mat;      // 구울수록 윗면 윤기↑ (너무 구우면 약해짐). 생반죽은 은은한 수분감만
      this.uFlat.value = ss(0.05, 0.4, bk); m.roughness = 0.8 - 0.52 * gl - 0.1 * (bk > 0 ? 0 : (d.knead || 0)); m.clearcoat = 0.62 * gl; m.envMapIntensity = 0.12 + 0.95 * gl; m.specularIntensity = 0.5 + 0.4 * gl; }
    const fl = FLAVOR_TEX[d.flavor] || FLAVOR_TEX.plain; this.uFlavor.value.set(fl[0], fl[1], fl[2]);   // 맛에 따라 기공/갈라짐/얼룩 강도가 달라진다
    this.syncSolids(d);
  }

  // 정점 색: 재료 기본색에서 출발해 굽기 정도에 따라 갈변. 윗면·가장자리가 먼저/더 진하게 익고 바닥은 덜 익는다.
  // 갈변 목표색은 재료색에 따라 달라진다 (밀가루 반죽=황금갈색, 말차/코코아=자기 색을 어둡게 유지).
  updateColors(d, body) {
    const base = d.params.color, b = d.bake || 0, col = this.col, n = this.topo.n, A = this.arr;
    const ao = i => (body ? 0.8 + 0.2 * ss(0, 0.1, A[i * 3 + 1]) : 1);                 // 바닥/옆면 아래쪽은 살짝 어둡게 (접촉 음영)
    if (!body && d.mix > 0 && d.mix < 1) { this.streakColors(d); return; }      // 섞이는 중: 줄무늬(마블링) 색
    if (!body || b <= 0.001) { for (let i = 0; i < n; i++) { const a = ao(i); col[i * 3] = base[0] * a; col[i * 3 + 1] = base[1] * a; col[i * 3 + 2] = base[2] * a; } this.geo.attributes.color.needsUpdate = true; return; }
    // 구움색: 높이(윗면=진함) · 외곽선까지 거리(모서리/옆면=밝음) · 굽기 진행도로 팔레트를 연속 보간. 맛별 기본 색은 톤으로 유지한다.
    body.ensureRim(); const nrm = this.geo.attributes.normal, top = this.topo.top, tone = [0, 1, 2].map(k => clamp(base[k] / PLAIN_BASE[k], 0.35, 1.15));
    let yMax = 1e-3; for (let i = 0; i < n; i++) if (top[i] && A[i * 3 + 1] > yMax) yMax = A[i * 3 + 1];
    const s1 = ss(0.0, 0.62, b), s2 = ss(1.0, 1.5, b), tw = FLAVOR_TONE[d.flavor] ?? 0.6, c = _pc;
    for (let i = 0; i < n; i++) {
      const hy = A[i * 3 + 1] / yMax, ny = clamp(nrm.getY(i)), up = ny * ny * (3 - 2 * ny), v = top[i] ? clamp(0.06 + 0.94 * Math.pow(clamp((up - 0.2) / 0.8), 0.9) * (0.62 + 0.38 * hy)) : 0.04;     // 위를 향한 면=진한 갈색, 옆을 향한 면=밝은 빵색
      palette(clamp(v * (0.65 + 0.5 * s1)), c, d.flavor);                              // 굽기가 진행될수록 팔레트 위쪽(진한 색)까지 도달
      const a = ao(i);
      for (let k = 0; k < 3; k++) { let q = c[k]; q = base[k] + (q - base[k]) * s1; q += ((base[k] * 0.12 + [0.04, 0.03, 0.025][k]) - q) * s2; col[i * 3 + k] = q * a; }
    }
    this.relax(col, 3, 2, 0.6);                                          // 색 그라데이션을 이웃 정점과 섞어 줄무늬 없이 부드럽게
    this.geo.attributes.color.needsUpdate = true;
  }

  // 이웃 정점 평균으로 attribute 를 부드럽게 (윗면 정점끼리만)
  relax(arr, stride, iters, amt) {
    const { nStart, nList, top } = this.topo, n = this.topo.n, tmp = this._tmp && this._tmp.length >= arr.length ? this._tmp : (this._tmp = new Float32Array(arr.length));
    for (let it = 0; it < iters; it++) {
      tmp.set(arr);
      for (let i = 0; i < n; i++) { let cnt = 0; const s = [0, 0, 0]; for (let q = nStart[i]; q < nStart[i + 1]; q++) { const j = nList[q]; if (top[j] === top[i]) { for (let k = 0; k < stride; k++) s[k] += tmp[j * stride + k]; cnt++; } } if (cnt) for (let k = 0; k < stride; k++) arr[i * stride + k] = tmp[i * stride + k] + (s[k] / cnt - tmp[i * stride + k]) * amt; }
    }
  }

  // 섞이는 중인 덩어리: 밀가루(크림) / 계란·버터(노랑) / 맛 가루 색이 소용돌이 줄무늬로 보이고, 섞일수록 반죽 색 하나로 수렴한다
  streakColors(d) {
    const col = this.col, n = this.topo.n, U = TOPO.U, base = d.params.color, mix = d.mix, sw = this.swirl || 0;
    const amt = id => (d.ingredients[id] ? d.ingredients[id].amount : 0), yolkW = amt('egg') * 1.2 + amt('butter') * 0.8, flav = ['cocoa', 'matcha', 'berry'].find(k => amt(k) > 0), flavW = flav ? amt(flav) * 2.5 : 0;
    const wTot = amt('flour') + amt('milk') * 0.6 + 20 + yolkW + flavW + 1e-3, yMix = Math.min(1, (yolkW / wTot) * 2.4), fMix = Math.min(1, (flavW / wTot) * 2.4);
    const cream = [0.95, 0.92, 0.84], yolk = [0.95, 0.78, 0.34], fc = flav ? hexToRgbLocal(BY_ID[flav].color) : base, k = ss(0.3, 0.75, mix);     // k: 섞임에 따라 줄무늬 → 균일색
    for (let i = 0; i < n; i++) {
      const x = U[i * 3], z = U[i * 3 + 2], th = Math.atan2(z, x), r = Math.hypot(x, z);
      const t = 0.5 + 0.5 * Math.sin(3 * th + 6 * r + sw * 1.3), u = 0.5 + 0.5 * Math.sin(5 * th - 4 * r - sw * 0.9 + 1.7), a = Math.min(1, yMix * t), b2 = Math.min(1 - a, fMix * u);
      for (let q = 0; q < 3; q++) { const streak = cream[q] * (1 - a - b2) + yolk[q] * a + fc[q] * b2; col[i * 3 + q] = streak + (base[q] - streak) * k; }
    }
    this.geo.attributes.color.needsUpdate = true;
  }

  syncSolids(d) {
    if (this.solidMeshes.some((m, i) => m.userData.s !== d.solids[i])) { while (this.solidMeshes.length) this.solidGroup.remove(this.solidMeshes.pop()); }   // 목록이 교체/삭제되면 다시 만든다
    while (this.solidMeshes.length < d.solids.length) {
      const s = d.solids[this.solidMeshes.length], spec = BY_ID[s.type];
      let m = this.matMap[s.type]; if (!m) m = this.matMap[s.type] = new THREE.MeshLambertMaterial({ color: spec.color });
      const mesh = new THREE.Mesh(SOLID_GEO[s.type], m); mesh.castShadow = true;
      mesh.userData.s = s; mesh.rotation.set(s.rot[0], s.rot[1], s.rot[2]); this.solidGroup.add(mesh); this.solidMeshes.push(mesh);
    }
    while (this.solidMeshes.length > d.solids.length) this.solidGroup.remove(this.solidMeshes.pop());
    const now = performance.now() / 1000, e = 0, A = this.arr, { R, H } = this.dims;
    for (let i = 0; i < d.solids.length; i++) {
      const s = d.solids[i], mesh = this.solidMeshes[i], spec = BY_ID[s.type].solid, sz = spec.size;
      let k = 1, ky = 1, kx = 1;
      if (s.type === 'butter') { const m = clamp(s.melt || 0); k = 1 - m * m; ky = 1 - m; kx = 1 + 0.4 * m; mesh.visible = !d.body && m < 0.98; }     // 녹은 정도(MatField 가 주걱 접촉으로 계산)에 따라 납작해지며 사라진다     // 섞이면서 납작하게 퍼지며 녹아 사라진다(0.45 이후 형상 없음). 데이터(d.ingredients.butter)는 그대로
      if (d.body && s.bind) {                                       // 변형된 표면을 따라 이동
        const b = s.bind, w = b.w, a = b.a * 3, bb = b.b * 3, c = b.c * 3;
        const x = w[0] * A[a] + w[1] * A[bb] + w[2] * A[c], y = w[0] * A[a + 1] + w[1] * A[bb + 1] + w[2] * A[c + 1], z = w[0] * A[a + 2] + w[1] * A[bb + 2] + w[2] * A[c + 2];
        mesh.position.set(x, y * (1 - b.f) + sz[1] * 0.1, z);
      } else {                                                      // 섞기 중: 볼 바닥 → 반죽 안으로 모임
        const age = now - s.born, drop = 3.2 * Math.pow(Math.max(0, 1 - age / 0.55), 2);
        const hx = s.home[0] * R, hy = s.home[1] * H, hz = s.home[2] * R;
        const sa = 0, cs = Math.cos(sa), sn = Math.sin(sa), sx0 = s.scatter[0] * cs - s.scatter[1] * sn, sz0 = s.scatter[0] * sn + s.scatter[1] * cs, landY = Math.max(0.02, (this.pileFn ? this.pileFn(sx0, sz0) : 0)) + sz[1] * 0.5 * k;      // 쌓인 가루 표면 위에 안착 (공중에 뜨거나 관통하지 않음)
        mesh.position.set(lerp(sx0, hx, e), lerp(landY, hy, e) + drop * (1 - e), lerp(sz0, hz, e));
      }
      mesh.scale.set(sz[0] * k * kx, Math.max(0.001, sz[1] * k * ky), sz[2] * k * kx);
    }
  }
}
