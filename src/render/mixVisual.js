// 볼 안의 재료 표현. (이전의 `stream` 원기둥 — scale.y 3.45 로 늘려 세운 "세로 막대" — 은 완전히 제거됨)
//  - 분말(밀가루/맛 가루): 수북한 가루 더미(반구 + 불규칙 표면). 가루가 떨어지는 연출은 IngredientFx 가 담당
//  - 계란: 둥근 노른자 + 반투명하게 넓게 퍼진 흰자
//  - 우유: 바닥을 따라 퍼진 불규칙한 액체 웅덩이 (얇고 반투명)
//  - 버터(고체)는 DoughMesh 가 실제 3D 큐브로 그리며, pileHeightAt() 으로 쌓인 재료 위에 안착한다
// 섞이는 동안: 슬롯이 주걱 방향으로 회전(관성 포함), 색이 반죽 색으로 수렴, 더미가 퍼지며 납작해지다 하나의 반죽(DoughMesh)으로 합쳐진다.
import * as THREE from 'three';
import { BY_ID, hexToRgb } from '../data/ingredients.js';
import { doughTexture } from './textures.js';
const VIS = { flour: '#FBF4E2', milk: '#FFFDF7', sugar: '#FFFFFF' };       // 화면용 색: 회색빛 없이 깨끗한 아이보리/유백색

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const MOUND_GEO = (() => {
  const g = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), k = 1 + 0.07 * Math.sin(x * 5.3 + z * 3.1) + 0.05 * Math.sin(z * 7.7 - x * 2.3); p.setX(i, x * k); p.setZ(i, z * k); p.setY(i, p.getY(i) * (1 + 0.08 * Math.sin(x * 9 + z * 6))); }
  g.computeVertexNormals(); return g;
})();
const BLOB_GEO = (() => {                       // 우유 액체 표면: 가장자리가 불규칙한 낮은 돔(높이 = scale.y), 매끈한 노멀
  const g = new THREE.SphereGeometry(1, 40, 8, 0, Math.PI * 2, 0, Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), k = 0.88 + 0.12 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 5 + 2); p.setX(i, x * k); p.setZ(i, z * k); p.setY(i, Math.pow(Math.max(0, p.getY(i)), 0.6)); }
  g.computeVertexNormals(); return g;
})();

let _pm = null; const powderMap = () => _pm || (_pm = doughTexture());   // 미세한 가루 알갱이 질감
export class MixVisual {
  constructor() {
    this.group = new THREE.Group();
    this.mounds = {}; this.puddles = {}; this.disp = {}; this.manual = {}; this.swirl = 0; this.swirlVel = 0; this.milkOff = new THREE.Vector2();
    this.egg = null; this.eggPending = false;
  }
  reset() {
    for (const store of [this.mounds, this.puddles]) for (const k in store) { this.group.remove(store[k]); store[k].material.dispose(); }
    if (this.egg) this.removeEgg();
    this.mounds = {}; this.puddles = {}; this.disp = {}; this.manual = {}; this.swirl = 0; this.swirlVel = 0; this.eggPending = false; this.milkOff.set(0, 0);
  }
  removeEgg() { for (const m of [this.egg.yolk, this.egg.white]) { this.group.remove(m); m.geometry.dispose(); m.material.dispose(); } this.egg = null; }
  slot(order, sep) {
    if (order === 0) return [0, 0];
    const a = (order - 1) * 2.4 + this.swirl * sep, r = 0.5 * sep;
    return [Math.cos(a) * r, Math.sin(a) * r];
  }
  // 연출이 쌓이는 양을 직접 제어 (0 → 목표). 끝나면 releaseManual
  setManual(id, v) { this.disp[id] = v; this.manual[id] = true; }
  releaseManual(id) { delete this.manual[id]; }
  // 계란 연출이 끝나면 임시 메시를 볼의 계란 오브젝트로 넘겨받는다
  adoptEgg(yolk, white, fromGroup) {
    if (this.egg) this.removeEgg();
    fromGroup.remove(yolk); fromGroup.remove(white); this.group.add(yolk, white);
    yolk.position.y -= this.group.position.y; white.position.y -= this.group.position.y;            // 월드 → 볼 로컬
    this.egg = { yolk, white }; this.eggPending = false;
  }
  // 로컬 좌표 (x,z) 에서 쌓인 가루 표면 높이 (버터·낙하물 안착용)
  pileHeightAt(x, z) {
    let h = 0;
    for (const id in this.mounds) {
      const m = this.mounds[id]; if (!m.visible || m.scale.x < 0.03) continue;
      const dx = x - m.position.x, dz = z - m.position.z, r = Math.hypot(dx, dz) / m.scale.x;
      if (r < 1) h = Math.max(h, m.scale.y * Math.sqrt(1 - r * r));
    }
    return h;
  }
  // 우유 웅덩이 표면 높이 (줄기/물결이 닿는 높이)
  puddleHeightAt(x, z) {
    const m = this.puddles.milk; if (!m || !m.visible) return 0;
    const r = Math.hypot(x - m.position.x, z - m.position.z) / Math.max(m.scale.x, 1e-3); return r < 1 ? m.position.y + m.scale.y * Math.sqrt(1 - r * r) : 0;
  }
  update(d, dt, time) {
    this.swirl += this.swirlVel * dt; this.swirlVel *= Math.exp(-2.2 * dt);                     // 손을 떼어도 재료가 관성으로 잠시 더 돈다
    const g = ss(0.12, 0.85, d.mix), sep = 1 - g, vis = 1 - g, bl = Math.pow(ss(0, 0.9, d.mix), 0.8);   // bl: 섞일수록 재료 색이 반죽 색으로 수렴 (경계가 사라짐)
    const dc = d.params.color, dough = new THREE.Color(dc[0], dc[1], dc[2]);
    for (const store of [this.mounds, this.puddles]) for (const id in store) if (!d.ingredients[id]) { this.group.remove(store[id]); store[id].material.dispose(); delete store[id]; delete this.disp[id]; delete this.manual[id]; }   // 맛 변경으로 빠진 재료 정리
    if (this.egg && !d.ingredients.egg) this.removeEgg();
    for (const id in d.ingredients) {
      const s = BY_ID[id], e = d.ingredients[id];
      if (id === 'egg') { this.updateEgg(d, e, sep, vis, bl, dough); continue; }
      if (s.hidden || s.kind === 'solid') continue;
      if (!this.manual[id]) this.disp[id] = (this.disp[id] ?? 0) + (e.amount - (this.disp[id] ?? 0)) * (1 - Math.exp(-5 * dt));
      const a = this.disp[id] ?? 0, own = hexToRgb(VIS[id] || s.color), col = new THREE.Color(own[0], own[1], own[2]).lerp(dough, bl), [x, z] = this.slot(e.order, sep), k = Math.max(0.001, vis);
      if (s.kind === 'powder') {
        let m = this.mounds[id];
        if (!m) { m = this.mounds[id] = new THREE.Mesh(MOUND_GEO, new THREE.MeshLambertMaterial({ color: VIS[id] || s.color, map: powderMap() })); m.castShadow = true; m.receiveShadow = true; this.group.add(m); }
        const rm = Math.min(0.8, 0.12 + 0.5 * Math.sqrt(a / 150)), tall = id === 'flour' ? 0.72 : 0.55;        // 밀가루는 수북하게
        m.scale.set(rm * k * (1 + 0.6 * bl), rm * tall * k * (1 - 0.5 * bl), rm * k * (1 + 0.6 * bl)); m.position.set(x, 0, z); m.material.color.copy(col); m.visible = vis > 0.02 && a > 0.5;
      } else {                                                       // 액체(우유): 바닥을 따라 불규칙하게 퍼지는 얇은 웅덩이
        let m = this.puddles[id];
        if (!m) { m = this.puddles[id] = new THREE.Mesh(BLOB_GEO, new THREE.MeshPhongMaterial({ color: VIS[id] || s.color, specular: 0x8a8a84, shininess: 70 })); m.receiveShadow = true; m.position.set(x * 0.6, 0, z * 0.6); this.group.add(m); }
        const rl = Math.min(1.05, 0.1 + 0.95 * Math.sqrt(a / 50)), hy = 0.02 + 0.08 * Math.sqrt(a / 50);      // 넣을수록 면적·높이가 점진적으로 커진다
        const tx = x * 0.6 + this.milkOff.x * 0.3 * vis, tz = z * 0.6 + this.milkOff.y * 0.3 * vis, q = 1 - Math.exp(-4 * dt);   // 쏟는 위치 쪽으로 번진다
        m.position.x += (tx - m.position.x) * q; m.position.z += (tz - m.position.z) * q; m.position.y = 0.004 + 0.003 * e.order;
        m.scale.set(rl * k * (1 + 0.4 * bl), hy * k, rl * k * (1 + 0.4 * bl)); m.material.color.copy(col); m.visible = vis > 0.02 && a > 0.5;
      }
    }
  }
  updateEgg(d, e, sep, vis, bl, dough) {
    if (!this.egg) {
      if (this.eggPending) return;
      const yolk = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: '#F7A307', roughness: 0.28, emissive: '#6B2E00', emissiveIntensity: 0.25 })), white = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), new THREE.MeshLambertMaterial({ color: '#F8F5EC', transparent: true, opacity: 0.62, depthWrite: false }));
      white.renderOrder = 6; this.group.add(yolk, white); this.egg = { yolk, white };
    }
    const { yolk, white } = this.egg, [x, z] = this.slot(e.order, sep), py = this.pileHeightAt(x, z), k = Math.max(0.001, vis);
    yolk.position.set(x, py + 0.1 * k, z); yolk.scale.set(0.19 * k * (1 + 0.5 * bl), 0.16 * k * (1 - 0.5 * bl), 0.19 * k * (1 + 0.5 * bl));
    white.position.set(x, py + 0.03, z); const w = 0.52 * k * (1 + 0.5 * bl); white.scale.set(w, 0.035 * k, w);
    yolk.material.color.set('#F7A307').lerp(dough, bl); white.material.color.set('#F8F5EC').lerp(dough, bl); yolk.visible = white.visible = vis > 0.02;
  }
}
