// 3D 주방 월드: 나무 작업대, 벽, 도마, 유리 믹싱 볼, 반죽, 도구.
import * as THREE from 'three';
import { woodTexture, tileTexture, boardTexture, parchmentTexture } from './textures.js';
import { DoughMesh } from './doughMesh.js';
import { MixVisual } from './mixVisual.js';
import { createSpatula, createRollingPin } from './tools.js';
import { PathDots } from './pathDots.js';
import { Oven } from './oven.js';
import { DecorLayer } from './decor.js';
import { CutterFx } from './cutter.js';
import { IngredientFx } from './ingredientFx.js';

export const BOARD_TOP = 0.12;
export const BOWL_FLOOR = BOARD_TOP + 0.12;   // 볼 내부 바닥 월드 y
export const BOWL_INNER_R = 1.62;             // 믹싱 가능 반경

const clampHeat = b => Math.min(1, (b || 0) / 1.0);
const mat = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });

export class World {
  constructor(engine) {
    this.engine = engine; const scene = engine.scene;
    // 조명: 따뜻한 반구광 + 방향광(그림자)
    this.hemi = new THREE.HemisphereLight(0xfff7ee, 0xcbc0b2, 1.05); scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xfff6ea, 1.2);
    sun.position.set(4, 10, 6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 }); sun.shadow.bias = -0.0008;
    scene.add(sun);
    this.ovenLight = new THREE.PointLight(0xff9a4a, 0, 20); this.ovenLight.position.set(0, 2.2, 0.5); scene.add(this.ovenLight);

    // 작업대 + 뒷벽
    const table = new THREE.Mesh(new THREE.PlaneGeometry(44, 40), new THREE.MeshLambertMaterial({ map: woodTexture() }));
    table.rotation.x = -Math.PI / 2; table.receiveShadow = true; scene.add(table);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(44, 12), new THREE.MeshLambertMaterial({ map: tileTexture(), side: THREE.DoubleSide }));
    wall.position.set(0, 6, -9); scene.add(wall);
    this.addProps(scene);

    // 도마 (+ 굽기용 트레이)
    const bt = boardTexture();
    this.board = new THREE.Mesh(new THREE.BoxGeometry(5.0, BOARD_TOP, 4.2), new THREE.MeshLambertMaterial({ map: bt }));
    this.board.position.set(0, BOARD_TOP / 2, 0.2); this.board.receiveShadow = true; this.board.castShadow = true; scene.add(this.board);
    this.oven = new Oven(); this.tray = this.oven.group; scene.add(this.oven.group);   // tray.visible = 오븐(트레이 포함) 표시
    this.paper = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 3.8), new THREE.MeshLambertMaterial({ map: parchmentTexture() }));
    this.paper.rotation.x = -Math.PI / 2; this.paper.rotation.z = 0.03; this.paper.position.set(0, BOARD_TOP + 0.003, 0.2); this.paper.receiveShadow = true; this.paper.visible = false; scene.add(this.paper);
    this.bg = new THREE.Color('#E9E2D6'); this.bgTarget = new THREE.Color('#E9E2D6');

    // 유리 믹싱 볼
    this.bowl = this.makeBowl(); this.bowl.position.y = BOWL_FLOOR; scene.add(this.bowl);
    this.bowlX = 0; this.bowlOn = true;

    // 반죽 & 섞기 비주얼
    this.dough = new DoughMesh(); scene.add(this.dough.group);
    this.decor = new DecorLayer(this.dough);                         // 꾸미기(펜/토핑/가루)는 반죽의 자식 → 함께 이동·회전
    this.mixVisual = new MixVisual(); this.mixVisual.group.position.y = BOWL_FLOOR; scene.add(this.mixVisual.group);
    this.mixMode = true; this.doughY = BOWL_FLOOR + 0.01;
    this.fx = new IngredientFx(this, BOWL_FLOOR);                    // 재료 투입 3D 연출(가루/계란/우유)
    this.dough.pileFn = (x, z) => this.mixVisual.pileHeightAt(x, z);   // 버터 등이 쌓인 재료 위에 안착하도록
    this.leanT = new THREE.Vector2();                                // 주걱 기울기 목표(이동 방향 반대로 손잡이가 처짐)

    // 도구
    this.spatula = createSpatula(); this.rollingPin = createRollingPin(); scene.add(this.spatula, this.rollingPin);
    this.toolTarget = new THREE.Vector3(); this.toolYaw = 0; this.toolYawTarget = 0;
    this.ovenOn = false;
    this.path = new PathDots(scene);
    this.cutterFx = new CutterFx(this);                              // 쿠키 커터 연출
    this.contact = this.makeContactShadow(scene);                    // 빵 아래 부드러운 접촉 그림자
  }
  makeContactShadow(scene) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 8, 64, 64, 64);
    gr.addColorStop(0, 'rgba(40,25,10,0.4)'); gr.addColorStop(0.6, 'rgba(40,25,10,0.16)'); gr.addColorStop(1, 'rgba(40,25,10,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    m.rotation.x = -Math.PI / 2; m.renderOrder = 1; m.visible = false; scene.add(m); return m;
  }
  updateContactShadow(d) {
    const b = d.body, c = this.contact; if (!b || this.mixMode) { c.visible = false; return; }
    const P = b.P, top = b.topo.top; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0, n = b.topo.n; i < n; i++) if (top[i]) { const x = P[i * 3], z = P[i * 3 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const ty = this.tray.visible ? BOARD_TOP + 0.1 : BOARD_TOP;
    c.visible = true; c.position.set((x0 + x1) / 2, ty + 0.004, (z0 + z1) / 2); c.scale.set((x1 - x0) * 1.16 + 0.3, (z1 - z0) * 1.16 + 0.3, 1);
  }
  addProps(scene) {
    // 배경 소품: 작고 낮은 채도로 멀리 → 작업대보다 반죽이 먼저 눈에 들어오게
    const canister = (x, z, h, c) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, h, 20), mat(c)); m.position.set(x, h / 2, z); m.castShadow = true; scene.add(m);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.53, 0.53, 0.1, 20), mat('#B5A58F')); lid.position.set(x, h + 0.05, z); scene.add(lid); };
    canister(-4.6, -4.6, 1.15, '#DDD4C5'); canister(-3.5, -5.2, 0.85, '#D2C8B7'); canister(4.6, -4.8, 1.0, '#D9D0C0');
    const towel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.07, 0.8), mat('#C7A397')); towel.position.set(3.9, 0.035, -2.3); towel.rotation.y = 0.4; scene.add(towel);
  }
  makeBowl() {
    // 실제 유리 볼에 가까운 느낌: 바깥벽 + 안쪽벽을 하나의 프로파일(FrontSide)로 → 이중 렌더로 생기던 겹침선 제거. 매트한 연한 청록 + 두꺼운 테두리/바닥
    const pts = [[0, -0.14], [0.95, -0.14], [1.35, 0.04], [1.75, 0.55], [2.05, 1.25], [2.12, 1.6], [2.04, 1.62], [1.97, 1.3], [1.68, 0.74], [1.32, 0.26], [0.92, 0.06], [0, 0.02]].map(p => new THREE.Vector2(p[0], p[1]));
    const glass = new THREE.Mesh(new THREE.LatheGeometry(pts, 56), new THREE.MeshLambertMaterial({ color: '#D3E3E1', transparent: true, opacity: 0.2, side: THREE.FrontSide, depthWrite: false }));
    glass.renderOrder = 5;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.08, 0.06, 8, 56), new THREE.MeshLambertMaterial({ color: '#E4EFED', transparent: true, opacity: 0.5, depthWrite: false }));
    rim.rotation.x = Math.PI / 2; rim.position.y = 1.61; rim.renderOrder = 5;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 1.0, 0.16, 40), new THREE.MeshLambertMaterial({ color: '#C9DCD9', transparent: true, opacity: 0.32, depthWrite: false })); base.position.y = -0.06; base.renderOrder = 5;
    const g = new THREE.Group(); g.add(glass, rim, base); return g;
  }
  // 단계별 월드 배치
  setLayout({ bowl, mix, tray, paper }) { this.bowlOn = bowl; this.mixMode = mix; this.tray.visible = !!tray; this.board.visible = !tray; this.paper.visible = !!paper && !tray; }
  setOven(on) { this.ovenOn = on; }
  update(dt, time, d) {
    const k = 1 - Math.exp(-6 * dt);
    this.bowlX += ((this.bowlOn ? 0 : -9) - this.bowlX) * k; this.bowl.position.x = this.bowlX; this.bowl.visible = this.bowlX > -8.5;
    const ty = this.mixMode ? BOWL_FLOOR + 0.01 : (this.tray.visible ? BOARD_TOP + 0.1 : BOARD_TOP);
    this.doughY += (ty - this.doughY) * k; this.dough.group.position.y = this.doughY;
    this.dough.swirl = this.mixVisual.swirl; this.fx.update(dt);
    this.dough.update(d, dt, time); this.decor.sync(d.decor); this.decor.update(dt); this.path.update(dt); this.cutterFx.update(dt, BOARD_TOP); this.updateContactShadow(d);
    this.mixVisual.group.visible = this.mixMode; this.mixVisual.update(d, dt, time);
    // 믹싱 중엔 도마를 크게: 투명한 볼 너머로 도마의 뒤쪽 모서리(수평선)가 비치지 않게
    const bx = this.mixMode ? 3.2 : 1, bz = this.mixMode ? 3.5 : 1; this.board.scale.x += (bx - this.board.scale.x) * k; this.board.scale.z += (bz - this.board.scale.z) * k;
    if (this.spatula.visible) { const s = this.spatula, k2 = 1 - Math.exp(-10 * dt); s.rotation.x += (this.leanT.x - s.rotation.x) * k2; s.rotation.z += (this.leanT.y - s.rotation.z) * k2; }
    this.ovenLight.intensity += ((this.tray.visible ? (this.ovenOn ? 3.2 : 0.9) : 0) - this.ovenLight.intensity) * k;       // 오븐 밖에서는 주황 점광 없음
    // 오븐 안에서는 주방 조명을 낮추고 따뜻한 주황빛 위주로, 배경도 어둡게
    const inOven = this.tray.visible;
    this.hemi.intensity += ((inOven ? 0.45 : 1.05) - this.hemi.intensity) * k; this.sun.intensity += ((inOven ? 0.35 : 1.25) - this.sun.intensity) * k;
    this.bgTarget.set(inOven ? '#2A140A' : '#E9E2D6'); this.bg.lerp(this.bgTarget, k); this.engine.scene.background.copy(this.bg);
    this.oven.update(dt, time, clampHeat(d.bake), this.ovenOn);
    // 도구가 목표 위치로 부드럽게 이동
    for (const t of [this.spatula, this.rollingPin]) if (t.visible) { t.position.lerp(this.toolTarget, 1 - Math.exp(-18 * dt)); }
    this.toolYaw += (this.toolYawTarget - this.toolYaw) * (1 - Math.exp(-10 * dt)); this.rollingPin.rotation.y = this.toolYaw;
  }
}
