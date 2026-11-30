// 볼 안의 재료 표현: 분말은 떨어져 쌓이는 더미, 액체는 흘러 들어가 고이는 웅덩이.
// 섞임(d.mix)이 진행될수록 더미/웅덩이가 중앙으로 모이며 반죽(DoughMesh)으로 합쳐진다.
// 고체 재료(버터·칩·건포도·치즈)는 DoughMesh 가 실제 3D 오브젝트로 그린다.
import * as THREE from 'three';
import { BY_ID, hexToRgb } from '../data/ingredients.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const MOUND_GEO = (() => {
  const g = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 1 + (Math.random() - 0.5) * 0.12; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  g.computeVertexNormals(); return g;
})();
const PUDDLE_GEO = new THREE.CylinderGeometry(1, 1, 1, 36);
const PART_GEO = new THREE.BoxGeometry(1, 1, 1);

export class MixVisual {
  constructor() {
    this.group = new THREE.Group();
    this.mounds = {}; this.puddles = {}; this.disp = {}; this.particles = []; this.swirl = 0; this.swirlVel = 0;
    this.partMats = {};
    this.stream = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10), new THREE.MeshLambertMaterial({ color: '#fff', transparent: true, opacity: 0.85 }));
    this.stream.visible = false; this.group.add(this.stream); this.streamT = 0; this.streamPos = [0, 0];
  }
  reset() {
    for (const k in this.mounds) this.group.remove(this.mounds[k]);
    for (const k in this.puddles) this.group.remove(this.puddles[k]);
    for (const p of this.particles) this.group.remove(p.mesh);
    this.mounds = {}; this.puddles = {}; this.disp = {}; this.particles = []; this.swirl = 0; this.swirlVel = 0; this.stream.visible = false;
  }
  slot(order, sep) {
    if (order === 0) return [0, 0];
    const a = (order - 1) * 2.4 + this.swirl * sep, r = 0.5 * sep;
    return [Math.cos(a) * r, Math.sin(a) * r];
  }
  // 재료를 넣을 때 호출: 분말은 입자, 액체는 줄기, 고체는 DoughMesh 쪽에서 낙하
  spawnAdd(id, d) {
    const s = BY_ID[id], e = d.ingredients[id]; if (!e || s.hidden) return;
    const sep = 1 - ss(0.12, 0.85, d.mix), [sx, sz] = this.slot(e.order, sep);
    if (s.kind === 'powder') {
      let m = this.partMats[id]; if (!m) m = this.partMats[id] = new THREE.MeshLambertMaterial({ color: s.color });
      const n = id === 'yeast' ? 8 : 22;
      for (let i = 0; i < n; i++) {
        const mesh = new THREE.Mesh(PART_GEO, m), z = 0.04 + Math.random() * 0.05; mesh.scale.set(z, z, z);
        const x = sx + (Math.random() - 0.5) * 0.5, zz = sz + (Math.random() - 0.5) * 0.5;
        mesh.position.set(x, 3.2 + Math.random() * 1.6, zz); mesh.rotation.set(Math.random() * 6, Math.random() * 6, 0);
        this.group.add(mesh); this.particles.push({ mesh, vy: -2 - Math.random() * 2, rest: 0.25 + Math.random() * 0.15 });
      }
    } else if (s.kind === 'liquid') {
      this.stream.material.color.set(s.color); this.stream.material.opacity = id === 'water' ? 0.6 : 0.9;
      this.streamT = 0.5; this.streamPos = [sx, sz];
    }
  }
  update(d, dt, time, dough) {
    this.swirl += this.swirlVel * dt; this.swirlVel *= Math.exp(-2.2 * dt);        // 손을 떼어도 재료가 관성으로 잠시 더 돈다
    const g = ss(0.12, 0.85, d.mix), sep = 1 - g, vis = 1 - g, bl = Math.pow(ss(0, 0.9, d.mix), 0.8);   // bl: 섞일수록 재료 색이 반죽 색으로 수렴 (경계가 사라짐)
    const dc = d.params.color;
    for (const store of [this.mounds, this.puddles]) for (const id in store) if (!d.ingredients[id]) { this.group.remove(store[id]); delete store[id]; delete this.disp[id]; }   // 맛 변경으로 빠진 재료 정리
    for (const id in d.ingredients) {
      const s = BY_ID[id], e = d.ingredients[id]; if (s.hidden) continue;
      this.disp[id] = (this.disp[id] ?? 0) + (e.amount - (this.disp[id] ?? 0)) * (1 - Math.exp(-5 * dt));
      const a = this.disp[id];
      if (s.kind === 'solid') continue;
      const own = hexToRgb(s.color), col = new THREE.Color(own[0], own[1], own[2]).lerp(new THREE.Color(dc[0], dc[1], dc[2]), bl);
      const [x, z] = this.slot(e.order, sep);
      if (s.kind === 'powder') {
        let m = this.mounds[id];
        if (!m) { m = this.mounds[id] = new THREE.Mesh(MOUND_GEO, new THREE.MeshLambertMaterial({ color: s.color })); m.castShadow = true; m.receiveShadow = true; this.group.add(m); }
        const rm = Math.min(0.8, 0.12 + 0.5 * Math.sqrt(a / 150)), k = Math.max(0.001, vis);
        m.scale.set(rm * k * (1 + 0.6 * bl), rm * 0.5 * k * (1 - 0.5 * bl), rm * k * (1 + 0.6 * bl)); m.position.set(x, 0, z);   // 퍼지며 납작해져 하나의 덩어리로 m.material.color.copy(col); m.visible = vis > 0.02 && a > 0.5;
      } else {
        let m = this.puddles[id];
        if (!m) { m = this.puddles[id] = new THREE.Mesh(PUDDLE_GEO, new THREE.MeshLambertMaterial({ color: s.color, transparent: id === 'water', opacity: id === 'water' ? 0.6 : 1 })); m.receiveShadow = true; this.group.add(m); }
        const rl = Math.min(0.95, 0.22 + 0.7 * Math.sqrt(a / 150)), k = Math.max(0.001, vis);
        m.scale.set(rl * k * (1 + 0.4 * bl), 0.07 * (1 - 0.5 * bl), rl * k * (1 + 0.4 * bl)); m.position.set(x, 0.035 + 0.012 * e.order, z); m.material.color.copy(col); m.visible = vis > 0.02 && a > 0.5;
      }
    }
    // 낙하 입자
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]; p.vy -= 9 * dt; p.mesh.position.y += p.vy * dt;
      if (p.mesh.position.y <= p.rest) { this.group.remove(p.mesh); this.particles.splice(i, 1); }
    }
    // 액체 줄기
    if (this.streamT > 0) {
      this.streamT -= dt; this.stream.visible = true;
      const top = 3.6, bottom = 0.15, h = top - bottom;
      this.stream.scale.set(0.07, h, 0.07); this.stream.position.set(this.streamPos[0], bottom + h / 2, this.streamPos[1]);
    } else this.stream.visible = false;
  }
}
