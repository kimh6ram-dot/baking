// 볼 안의 재료 표현. (이전의 `stream` 원기둥 — scale.y 3.45 로 늘려 세운 "세로 막대" — 은 완전히 제거됨)
//  - 분말(밀가루/맛 가루): 수북한 가루 더미(반구 + 불규칙 표면). 가루가 떨어지는 연출은 IngredientFx 가 담당
//  - 계란: 둥근 노른자 + 반투명하게 넓게 퍼진 흰자
//  - 우유: 바닥을 따라 퍼진 불규칙한 액체 웅덩이 (얇고 반투명)
//  - 버터(고체)는 DoughMesh 가 실제 3D 큐브로 그리며, pileHeightAt() 으로 쌓인 재료 위에 안착한다
// 섞이는 동안: 슬롯이 주걱 방향으로 회전(관성 포함), 색이 반죽 색으로 수렴, 더미가 퍼지며 납작해지다 하나의 반죽(DoughMesh)으로 합쳐진다.
import * as THREE from 'three';
import { BY_ID, hexToRgb } from '../data/ingredients.js';
import { doughTexture } from './textures.js';
import { Batter, HANDOFF } from './batter.js';
const VIS = { flour: '#FBF4E2', milk: '#FFFDF7', sugar: '#FFFFFF' };       // 화면용 색: 회색빛 없이 깨끗한 아이보리/유백색

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export const PROF = r => Math.pow(Math.max(0, 1 - Math.pow(r, 1.5)), 1.6);          // 가루 더미 단면: 둥근 원뿔 (가장자리가 부드럽게 내려앉음)
const MOUND_GEO = (() => {                                                                    // 가루 더미: 반죽 같은 큰 주름 없이 매끈한 원뿔 + 가장자리만 불규칙
  const SEG = 40, RING = 16, pos = [], idx = [];
  for (let k = 0; k <= RING; k++) for (let s = 0; s <= SEG; s++) {
    const r = k / RING, th = s / SEG * Math.PI * 2, R = 1 + 0.1 * Math.sin(th * 3 + 0.5) + 0.06 * Math.sin(th * 5 + 2) + 0.03 * Math.sin(th * 9 + 1);
    pos.push(Math.cos(th) * r * R, PROF(r) * (1 + 0.015 * Math.sin(th * 7 + r * 9)), Math.sin(th) * r * R);
  }
  for (let k = 0; k < RING; k++) for (let s = 0; s < SEG; s++) { const a = k * (SEG + 1) + s, b = a + 1, c = a + SEG + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
})();
const BLOB_GEO = (() => {                       // 우유 액체 표면: 가장자리가 불규칙한 낮은 돔(높이 = scale.y), 매끈한 노멀
  const g = new THREE.SphereGeometry(1, 40, 8, 0, Math.PI * 2, 0, Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), k = 0.88 + 0.12 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 5 + 2); p.setX(i, x * k); p.setZ(i, z * k); p.setY(i, Math.pow(Math.max(0, p.getY(i)), 0.6)); }
  g.computeVertexNormals(); return g;
})();

let _pm = null; const powderMap = () => {                               // 아주 고운 가루 알갱이(반죽 주름 아님)
  if (_pm) return _pm; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2400; i++) { const q = 215 + Math.random() * 40 | 0; g.fillStyle = `rgb(${q},${q},${q})`; g.fillRect(Math.random() * 128, Math.random() * 128, 1.5, 1.5); }
  _pm = new THREE.CanvasTexture(c); _pm.colorSpace = THREE.SRGBColorSpace; _pm.wrapS = _pm.wrapT = THREE.RepeatWrapping; _pm.repeat.set(3, 3); return _pm;
};
export class MixVisual {
  constructor() {
    this.group = new THREE.Group();
    this.mounds = {}; this.puddles = {}; this.disp = {}; this.manual = {}; this.swirl = 0; this.swirlVel = 0; this.milkOff = new THREE.Vector2();
    this.egg = null; this.eggPending = false;
    this.batter = new Batter(this.group);                             // 섞이는 동안의 재료 필드(주걱으로 밀리고 섞임)
  }
  reset() {
    for (const store of [this.mounds, this.puddles]) for (const k in store) { this.group.remove(store[k]); store[k].material.dispose(); }
    if (this.egg) this.removeEgg(); this.batter.reset();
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
    let h = this.batter.heightAt(x, z);
    for (const id in this.mounds) {
      const m = this.mounds[id]; if (!m.visible || m.scale.x < 0.03) continue;
      const dx = x - m.position.x, dz = z - m.position.z, r = Math.hypot(dx, dz) / m.scale.x;
      if (r < 1) h = Math.max(h, m.scale.y * PROF(r));
    }
    return h;
  }
  // 우유 웅덩이 표면 높이 (줄기/물결이 닿는 높이)
  puddleHeightAt(x, z) {
    const m = this.puddles.milk; if (!m || !m.visible) return 0;
    const r = Math.hypot(x - m.position.x, z - m.position.z) / Math.max(m.scale.x, 1e-3); return r < 1 ? m.position.y + m.scale.y * Math.sqrt(1 - r * r) : 0;
  }
  // 주걱 접촉 판정/높이: 섞이기 전에는 쌓인 재료 모양, 섞이는 중에는 재료 필드
  contactAt(x, z) { if (this.batter.active) return this.batter.contactAt(x, z); return this.pileHeightAt(x, z) > 0.02 || this.puddleHeightAt(x, z) > 0.005 || (this.egg ? Math.hypot(x - this.egg.white.position.x, z - this.egg.white.position.z) < this.egg.white.scale.x : false); }
  ensureBatter(d, dough) { const b = this.batter; if (!b.active && d.mix < HANDOFF) { b.init(d, this, dough); this.hideLoose(); } }
  hideLoose() { for (const k in this.mounds) this.mounds[k].visible = false; for (const k in this.puddles) this.puddles[k].visible = false; if (this.egg) this.egg.yolk.visible = this.egg.white.visible = false; }
  // 버터가 녹으며 필드에 스며든다 (solids: DoughMesh.solidMeshes)
  melt(d, solids, dt) {
    const b = this.batter; if (!b.active) return; const k = ss(0.15, 0.6, d.mix); if (k <= 0) return;
    d.solids.forEach((s, i) => { if (s.type !== 'butter' || !solids[i]) return; const p = solids[i].position; b.inject(p.x, p.z, 0.3, [0.98, 0.85, 0.36], 0.08 * k * Math.min(2, dt * 60), 0.0); });
  }
  update(d, dt, time, tgt) {
    const cc = new THREE.Color(d.params.color[0], d.params.color[1], d.params.color[2]).getRGB({}, THREE.SRGBColorSpace), dc0 = [cc.r, cc.g, cc.b]; const bt = this.batter;
    if (!bt.active && d.mix > 0 && d.mix < HANDOFF && d.params.total > 0) this.ensureBatter(d, dc0);
    if (bt.active) { if (d.mix >= HANDOFF || d.body) { bt.mesh.visible = false; } else { bt.mesh.visible = true; bt.update(d, dt, tgt || { R: 0.6, H: 0.15 }, dc0); bt.flush(); } }
    this.swirl += this.swirlVel * dt; this.swirlVel *= Math.exp(-2.2 * dt);                     // 손을 떼어도 재료가 관성으로 잠시 더 돈다
    const g = ss(0.12, 0.85, d.mix), sep = 1 - g, vis = 1 - g, bl = Math.pow(ss(0, 0.9, d.mix), 0.8);   // bl: 섞일수록 재료 색이 반죽 색으로 수렴 (경계가 사라짐)
    const dc = d.params.color, dough = new THREE.Color(dc[0], dc[1], dc[2]);
    for (const store of [this.mounds, this.puddles]) for (const id in store) if (!d.ingredients[id]) { this.group.remove(store[id]); store[id].material.dispose(); delete store[id]; delete this.disp[id]; delete this.manual[id]; }   // 맛 변경으로 빠진 재료 정리
    if (this.egg && !d.ingredients.egg) this.removeEgg();
    if (bt.active) { this.hideLoose(); if (d.mix <= 0) { bt.reset(); } else return; }
    for (const id in d.ingredients) {
      const s = BY_ID[id], e = d.ingredients[id];
      if (id === 'egg') { this.updateEgg(d, e, sep, vis, bl, dough); continue; }
      if (s.hidden || s.kind === 'solid') continue;
      if (!this.manual[id]) this.disp[id] = (this.disp[id] ?? 0) + (e.amount - (this.disp[id] ?? 0)) * (1 - Math.exp(-5 * dt));
      const a = this.disp[id] ?? 0, own = hexToRgb(VIS[id] || s.color), col = new THREE.Color(own[0], own[1], own[2]).lerp(dough, bl), [x, z] = this.slot(e.order, sep), k = Math.max(0.001, vis);
      if (s.kind === 'powder') {
        let m = this.mounds[id];
        if (!m) { m = this.mounds[id] = new THREE.Mesh(MOUND_GEO, new THREE.MeshLambertMaterial({ color: VIS[id] || s.color, map: powderMap() })); m.castShadow = true; m.receiveShadow = true; this.group.add(m); }
        const rm = Math.min(0.8, 0.12 + 0.5 * Math.sqrt(a / 150)), tall = id === 'flour' ? 0.62 : 0.45;        // 밀가루는 수북하게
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
