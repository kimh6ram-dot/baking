// 쿠키 커터 연출: 선택한 모양의 3D 금속 틀이 반죽 위에 떠 있다가, 터치하면 아래로 눌려 반죽에 찍히고,
// 틀 바깥의 반죽(scrap)이 밀려나며 사라진다. 틀은 외곽선(폴리곤)에서 ExtrudeGeometry 로 만든 얇은 벽(구멍 있는 도형)이다.
import * as THREE from 'three';
import { resample, polyCentroid } from '../dough/cutout.js';

const WALL = 0.06, HEIGHT = 0.5;

function buildCutterGeo(poly) {
  const [cx, cz] = polyCentroid(poly); let R = 0; for (const [x, z] of poly) R = Math.max(R, Math.hypot(x - cx, z - cz));
  const k = 1 + WALL / Math.max(R, 0.3);
  const inner = poly.map(([x, z]) => new THREE.Vector2(x - cx, -(z - cz)));              // 도형 평면 y = -z (회전 후 z 로 복원)
  const outer = poly.map(([x, z]) => new THREE.Vector2((x - cx) * k, -(z - cz) * k));
  const shape = new THREE.Shape(outer); shape.holes.push(new THREE.Path(inner));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: HEIGHT, bevelEnabled: false, steps: 1 });
  geo.rotateX(-Math.PI / 2);                                                             // 압출 방향(+z) → 위(+y)
  return { geo, cx, cz };
}

// 틀 바깥만 남기는 scrap 머티리얼: 폴리곤 안쪽 픽셀은 discard (로컬 xz 좌표 기준 even-odd 판정)
function scrapMaterial(srcMat, poly) {
  const pts = resample(poly, Math.max(0.05, poly.length ? perimeter(poly) / 120 : 0.1)).slice(0, 128);
  const m = new THREE.MeshLambertMaterial({ map: srcMat.map, color: 0xffffff, vertexColors: true });
  const uPoly = { value: pts.map(p => new THREE.Vector2(p[0], p[1])) }, uN = { value: pts.length };
  while (uPoly.value.length < 128) uPoly.value.push(new THREE.Vector2());
  m.onBeforeCompile = sh => {
    sh.uniforms.uPoly = uPoly; sh.uniforms.uN = uN;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;\nuniform vec2 uPoly[128];\nuniform int uN;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
bool insideCut = false;
for (int i = 0; i < 128; i++) { if (i >= uN) break; int j = (i == 0) ? uN - 1 : i - 1; vec2 a = uPoly[i], b = uPoly[j];
  if (((a.y > vP.y) != (b.y > vP.y)) && (vP.x < (b.x - a.x) * (vP.y - a.y) / (b.y - a.y) + a.x)) insideCut = !insideCut; }
if (insideCut) discard;`);
  };
  return m;
}
function perimeter(p) { let L = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; L += Math.hypot(q[0] - p[i][0], q[1] - p[i][1]); } return L; }

export class CutterFx {
  constructor(world) { this.world = world; this.cutter = null; this.scrap = null; this.time = 0; }
  get pending() { return !!this.cutter && !this.cutter.done; }          // 틀이 떠 있거나 눌리는 중 (아직 반죽을 못 찍음)
  get hovering() { return !!this.cutter && this.cutter.phase === 'hover'; }
  show(poly, hoverY) {
    this.clearCutter();
    const { geo, cx, cz } = buildCutterGeo(poly);
    const mat = new THREE.MeshStandardMaterial({ color: '#E6EAF0', metalness: 0.12, roughness: 0.28, emissive: '#3a4048', emissiveIntensity: 0.35, transparent: true, opacity: 1 });
    const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.position.set(cx, hoverY + 0.7, cz);
    this.world.engine.scene.add(mesh);
    this.cutter = { mesh, poly, hoverY, baseY: this.world.constructor.BOARD_TOP ?? 0.12, phase: 'drop', t: 0, done: false, onContact: null, topY: 0.4 };
  }
  moveTo(x, z) { const c = this.cutter; if (!c || (c.phase !== 'drop' && c.phase !== 'hover')) return; c.mesh.position.x = x; c.mesh.position.z = z; }
  press(topY, onContact) { const c = this.cutter; if (!c || (c.phase !== 'hover' && c.phase !== 'drop')) return false; c.phase = 'press'; c.t = 0; c.onContact = onContact; c.topY = topY; return true; }
  // 틀 바깥 반죽: 현재 반죽 메시를 복제하고 틀 안쪽은 투명 처리 → 밀려나며 납작하게 사라진다
  spawnScrap(poly) {
    this.clearScrap(); const dm = this.world.dough;
    const geo = dm.geo.clone(), mesh = new THREE.Mesh(geo, scrapMaterial(dm.mat, poly)); mesh.frustumCulled = false; mesh.castShadow = true;
    dm.group.add(mesh); const [cx, cz] = polyCentroid(poly); this.scrap = { mesh, t: -0.3, cx, cz };      // 틀을 누르고 있는 동안(t<0)은 그대로 있다
  }
  clearCutter() { const c = this.cutter; if (!c) return; this.world.engine.scene.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.material.dispose(); this.cutter = null; }
  clearScrap() { const s = this.scrap; if (!s) return; s.mesh.parent && s.mesh.parent.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose(); this.scrap = null; }
  clear() { this.clearCutter(); this.clearScrap(); }
  update(dt, boardTop) {
    this.time += dt; const c = this.cutter;
    if (c) {
      const m = c.mesh, ease = x => x * x;
      if (c.phase === 'drop') { c.t = Math.min(1, c.t + dt / 0.35); const e = 1 - (1 - c.t) * (1 - c.t); m.position.y = c.hoverY + 0.7 * (1 - e); if (c.t >= 1) c.phase = 'hover'; }
      else if (c.phase === 'hover') m.position.y = c.hoverY + 0.04 * Math.sin(this.time * 3);
      else if (c.phase === 'press') {                       // 표면에 닿은 뒤 도마까지 눌러 내려간다
        c.t = Math.min(1, c.t + dt / 0.38); m.position.y = c.hoverY + (boardTop - c.hoverY) * ease(c.t);
        if (c.t >= 1) { c.phase = 'hold'; c.t = 0; c.done = true; if (c.onContact) c.onContact(); }     // 다 눌린 순간 반죽이 외곽선대로 나뉜다
      } else if (c.phase === 'hold') {                      // 잠깐 꾹 눌렀다가 (살짝 비틀며)
        c.t = Math.min(1, c.t + dt / 0.26); m.position.y = boardTop - 0.015 * Math.sin(c.t * Math.PI); m.rotation.y = 0.035 * Math.sin(c.t * Math.PI * 2);
        if (c.t >= 1) { c.phase = 'lift'; c.t = 0; m.rotation.y = 0; }
      } else if (c.phase === 'lift') {
        c.t = Math.min(1, c.t + dt / 0.45); const e = c.t * c.t * (3 - 2 * c.t); m.position.y = boardTop + 1.1 * e; m.material.opacity = 1 - Math.max(0, e - 0.4) / 0.6;      // 들어 올리며 남은 모양이 드러난다
        if (c.t >= 1) this.clearCutter();
      }
    }
    const s = this.scrap;
    if (s) {
      s.t = Math.min(1, s.t + dt / 1.0); const u = Math.max(0, s.t), e = 1 - Math.pow(1 - u, 2), gap = Math.min(1, u * 4);
      // 틀을 들어 올린 뒤: 먼저 외곽선을 따라 살짝 벌어지고, 남는 반죽만 바깥으로 밀려나며 납작해져 사라진다
      const k = 1 + 0.03 * gap + 0.16 * e * e; s.mesh.scale.set(k, Math.max(0.02, 1 - e * e), k); s.mesh.position.set(s.cx * (1 - k), 0, s.cz * (1 - k));
      if (s.t >= 1) this.clearScrap();
    }
  }
}
