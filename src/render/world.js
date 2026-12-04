// 3D 주방 월드: 나무 작업대, 벽, 도마, 유리 믹싱 볼, 반죽, 도구.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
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
    // 조명: 환경광은 낮추고(명암 대비 확보) 좌측 전면 상단 주광원 + 반대편 약한 보조광. 모두 중립적인 따뜻한 색.
    // (r170 물리 단위: 램버트 확산 = 알베도 × 조도/π → 주광 2.5 ≈ 0.8, 환경광 1.0 ≈ 0.32)
    this.hemi = new THREE.HemisphereLight(0xfff3df, 0x8c5c32, 0.9); scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xfff0d6, 2.3);
    sun.position.set(-4.5, 10, 6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    scene.add(sun);
    this.fill = new THREE.DirectionalLight(0xffe3c2, 0.55); this.fill.position.set(6, 4, 3); scene.add(this.fill);
    this.ovenLight = new THREE.PointLight(0xff9a4a, 0, 20); this.ovenLight.position.set(0, 2.2, 0.5); scene.add(this.ovenLight);

    // 작업대 + 뒷벽
    const table = new THREE.Mesh(new THREE.PlaneGeometry(44, 40), new THREE.MeshLambertMaterial({ map: woodTexture() }));
    table.rotation.x = -Math.PI / 2; table.receiveShadow = true; scene.add(table);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(44, 12), new THREE.MeshLambertMaterial({ map: tileTexture(), side: THREE.DoubleSide }));
    wall.position.set(0, 6, -9); scene.add(wall); this.wall = wall;
    this.addProps(scene); this.makeIntroScene();

    // 도마 (+ 굽기용 트레이)
    const bt = boardTexture();
    this.boardMap = bt; this.boardWood = woodTexture(); this.boardWood.repeat.set(1.9, 1.7);                 // 믹싱 중엔 도마를 키워 작업대 나무와 같은 질감으로
    this.board = new THREE.Mesh(new THREE.BoxGeometry(5.0, BOARD_TOP, 4.2), new THREE.MeshLambertMaterial({ map: bt }));
    this.board.material.map = this.boardWood; this.board.position.set(0, BOARD_TOP / 2, 0.2); this.board.receiveShadow = true; this.board.castShadow = true; scene.add(this.board);
    this.oven = new Oven(); this.tray = this.oven.group; scene.add(this.oven.group);   // tray.visible = 오븐(트레이 포함) 표시
    this.paper = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 3.8), new THREE.MeshLambertMaterial({ map: parchmentTexture() }));
    this.paper.rotation.x = -Math.PI / 2; this.paper.rotation.z = 0.03; this.paper.position.set(0, BOARD_TOP + 0.003, 0.2); this.paper.receiveShadow = true; this.paper.visible = false; this.paper.userData.top = 0.003; scene.add(this.paper);      // top: 케이크 바닥 기준 종이 높이
    this.bg = new THREE.Color('#C98F57'); this.bgTarget = new THREE.Color('#C98F57');

    // 유리 믹싱 볼
    this.bowl = this.makeBowl(); this.bowl.position.y = BOWL_FLOOR; scene.add(this.bowl);
    this.bowlX = -9; this.bowlOn = false;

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
    gr.addColorStop(0, 'rgba(35,20,8,0.62)'); gr.addColorStop(0.5, 'rgba(35,20,8,0.42)'); gr.addColorStop(0.78, 'rgba(35,20,8,0.14)'); gr.addColorStop(1, 'rgba(35,20,8,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    m.rotation.x = -Math.PI / 2; m.renderOrder = 1; m.visible = false; scene.add(m); return m;
  }
  updateContactShadow(d) {
    const b = d.body, c = this.contact; if (this.noContact) { c.visible = false; return; }                // 잘라 먹기: 원본 케이크를 숨긴 동안
    if (!b && !this.mixMode && this.mixVisual.field.stats.area > 0.2) { const q = this.mixVisual.field.bnd; c.visible = true; c.material.opacity = 0.55; c.position.set((q.x0 + q.x1) / 2, BOARD_TOP + 0.004, (q.z0 + q.z1) / 2); c.scale.set((q.x1 - q.x0) * 1.06 + 0.14, (q.z1 - q.z0) * 1.06 + 0.14, 1); return; }       // 반죽하기: 번지는 연기처럼 보이지 않게 작고 옅게       // 반죽하기: 높이장 범위 기준
    if (!b || this.mixMode) { c.visible = false; return; } c.material.opacity = 1;
    const P = b.P, top = b.topo.top; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0, n = b.topo.n; i < n; i++) if (top[i]) { const x = P[i * 3], z = P[i * 3 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const ty = this.tray.visible ? BOARD_TOP + 0.1 : BOARD_TOP;
    c.visible = true; c.position.set((x0 + x1) / 2, ty + 0.004, (z0 + z1) / 2); c.scale.set((x1 - x0) * 1.22 + 0.3, (z1 - z0) * 1.22 + 0.3, 1);
  }
  addProps(scene0) {
    const scene = this.props = new THREE.Group(); scene0.add(scene);
    // 배경 소품: 작고 낮은 채도로 멀리 → 작업대보다 반죽이 먼저 눈에 들어오게
    const canister = (x, z, h, c) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, h, 20), mat(c)); m.position.set(x, h / 2, z); m.castShadow = true; scene.add(m);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.53, 0.53, 0.1, 20), mat('#9A7B58')); lid.position.set(x, h + 0.05, z); scene.add(lid); };
    canister(-4.6, -4.6, 1.15, '#E9DCC4'); canister(-3.5, -5.2, 0.85, '#DDB98A'); canister(4.6, -4.8, 1.0, '#E4D3B4');
    const towel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.07, 0.8), mat('#C9705F')); towel.position.set(3.9, 0.035, -2.3); towel.rotation.y = 0.4; scene.add(towel);
  }
  makeBowl() {
    // 유리 볼: 단일 프로파일(FrontSide). 균일한 회색 반투명 대신 "가운데는 거의 투명, 가장자리는 프레넬로 진해지고, 광원 방향엔 선명한 반사광".
    // 알파에 프레넬·스페큘러를 더해(onBeforeCompile) 내부 재료가 뿌옇지 않게 선명하게 보이고 두께감이 생긴다.
    const pts = [[0, -0.14], [0.95, -0.14], [1.35, 0.04], [1.75, 0.55], [2.05, 1.25], [2.12, 1.6], [2.04, 1.62], [1.97, 1.3], [1.68, 0.74], [1.32, 0.26], [0.92, 0.06], [0, 0.02]].map(p => new THREE.Vector2(p[0], p[1]));
    const glass = (color, opacity, shin, edge, spec = 0xffffff) => {
      const m = new THREE.MeshPhongMaterial({ color, transparent: true, opacity, specular: spec, shininess: shin, side: THREE.FrontSide, depthWrite: false });
      m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
        float fres = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.2);
        float sp = max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b));
        diffuseColor.a = clamp(diffuseColor.a + fres * ${edge.toFixed(2)} + sp * 0.6, 0.0, 0.7);
        #include <opaque_fragment>`); };
      return m;
    };
    const wall = new THREE.Mesh(new THREE.LatheGeometry(pts, 64), glass('#8CC9C0', 0.07, 60, 0.42, 0x000000)); wall.renderOrder = 5;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.08, 0.055, 10, 64), glass('#E6F7F4', 0.55, 90, 0.2)); rim.rotation.x = Math.PI / 2; rim.position.y = 1.61; rim.renderOrder = 5;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 1.0, 0.16, 40), glass('#7DBDB4', 0.2, 90, 0.5)); base.position.y = -0.06; base.renderOrder = 5;
    // 볼 아래 접촉 그림자 (작업대/도마에 맺히는 부드러운 그림자)
    const c = document.createElement('canvas'); c.width = c.height = 128; const cg = c.getContext('2d'), gr = cg.createRadialGradient(64, 64, 30, 64, 64, 64);
    gr.addColorStop(0, 'rgba(50,24,6,0.16)'); gr.addColorStop(0.72, 'rgba(50,24,6,0.2)'); gr.addColorStop(1, 'rgba(50,24,6,0)'); cg.fillStyle = gr; cg.fillRect(0, 0, 128, 128);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 4.9), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = -BOWL_FLOOR + BOARD_TOP + 0.006; sh.renderOrder = 1;
    // 창문 같은 얇은 반사 줄무늬(좌측 크게, 우측 가늘게): 면적 큰 하이라이트 얼룩 대신 유리 곡면의 선명한 반사광
    const outer = pts.slice(2, 7).map(p => new THREE.Vector2(p.x * 1.004, p.y));
    const streak = (phi, len, op) => { const s = new THREE.Mesh(new THREE.LatheGeometry(outer, 6, phi, len), new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: op, depthWrite: false })); s.renderOrder = 6; return s; };
    const g = new THREE.Group(); g.add(sh, wall, rim, base, streak(-0.95, 0.12, 0.38), streak(-0.7, 0.035, 0.26), streak(0.7, 0.05, 0.24)); return g;
  }
  // 단계별 월드 배치
  // 메인 화면 전용 장면: 볼 안에 갓 구운 통통한 빵과 베이킹 재료(계란·버터) — 무엇을 만드는 게임인지 한눈에
  makeIntroScene() {
    const g = new THREE.Group(), prof = [[0, 0.66], [0.26, 0.64], [0.5, 0.55], [0.68, 0.38], [0.76, 0.18], [0.72, 0.04], [0.5, 0], [0, 0]].map(p => new THREE.Vector2(p[0], p[1]));
    const geo = new THREE.LatheGeometry(prof, 36), pos = geo.attributes.position, col = new Float32Array(pos.count * 3), top = new THREE.Color('#7A3A0C'), side = new THREE.Color('#A8651A'), bot = new THREE.Color('#D9A860');
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i), r = Math.hypot(pos.getX(i), pos.getZ(i)), c = y > 0.3 ? top.clone().lerp(side, Math.min(1, (0.66 - y) / 0.3 * 0.9 + r * 0.2)) : side.clone().lerp(bot, 1 - y / 0.3); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const bun = (x, z, s, ry) => { const m = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x3a2a18, shininess: 24 })); m.position.set(x, 0.02, z); m.scale.set(s, s, s); m.rotation.y = ry; m.castShadow = true; g.add(m); };
    bun(-0.1, 0.15, 1.45, 0.3); bun(1.05, -0.7, 0.95, 1.2);
    const egg = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshPhongMaterial({ color: '#F1DDBC', specular: 0x555555, shininess: 40 })); egg.scale.set(0.2, 0.27, 0.2); egg.position.set(-1.0, 0.27, -0.75); egg.rotation.z = 0.35; egg.castShadow = true; g.add(egg);
    const egg2 = egg.clone(); egg2.position.set(-0.75, 0.2, -1.0); egg2.rotation.z = -0.9; egg2.scale.set(0.2, 0.27, 0.2); g.add(egg2);
    const butter = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.28, 0.38, 3, 0.05), new THREE.MeshLambertMaterial({ color: '#FBDA5C' })); butter.position.set(-0.85, 0.16, 0.9); butter.rotation.y = 0.5; butter.castShadow = true; g.add(butter);
    g.visible = false; g.position.y = BOWL_FLOOR + 0.1; this.introGroup = g; this.engine.scene.add(g);
  }
  setLayout({ bowl, mix, tray, paper, intro }) { if (this.introGroup) this.introGroup.visible = !!intro;
    const bm = mix ? this.boardWood : this.boardMap; if (this.board.material.map !== bm) { this.board.material.map = bm; this.board.material.needsUpdate = true; } this.bowlOn = bowl; this.mixMode = mix; this.mixVisual.field.mode = mix ? 'bowl' : 'board'; if (this.props) this.props.visible = !paper;     // 완성 화면에서는 배경 소품 숨김(빵에 집중)
     this.tray.visible = !!tray; this.board.visible = !tray; this.paper.visible = !!paper && !tray; }
  setOven(on) { this.ovenOn = on; }
  update(dt, time, d) {
    const k = 1 - Math.exp(-6 * dt);
    this.bowlX += ((this.bowlOn ? 0 : -9) - this.bowlX) * k; this.bowl.position.x = this.bowlX; this.bowl.visible = this.bowlX > -8.5;
    const ty = this.mixMode ? BOWL_FLOOR + 0.01 : (this.tray.visible ? BOARD_TOP + 0.1 : BOARD_TOP);
    this.doughY += (ty - this.doughY) * k; this.dough.group.position.y = this.doughY;
    this.dough.group.position.z = this.oven.slide;      // 오븐에 넣고 꺼낼 때 트레이와 함께 움직인다
    this.dough.swirl = this.mixVisual.swirl; this.fx.update(dt);
    this.dough.update(d, dt, time); this.decor.sync(d.decor); this.decor.update(dt); this.path.update(dt); this.cutterFx.update(dt, BOARD_TOP); this.updateContactShadow(d); if (d.body && this.contact.visible) this.contact.position.z += this.oven.slide;
    this.mixVisual.group.position.y = this.doughY; this.mixVisual.group.visible = !d.body; this.mixVisual.update(d, dt, time);     // 재료/반죽 높이장은 보울(믹싱)·도마(반죽하기) 위에서 같은 데이터를 그린다
    // 믹싱 중엔 도마를 크게: 투명한 볼 너머로 도마의 뒤쪽 모서리(수평선)가 비치지 않게
    const bx = this.mixMode ? 3.2 : 1, bz = this.mixMode ? 3.5 : 1; this.board.scale.x += (bx - this.board.scale.x) * k; this.board.scale.z += (bz - this.board.scale.z) * k;
    if (this.spatula.visible) { const s = this.spatula, k2 = 1 - Math.exp(-10 * dt); s.rotation.x += (this.leanT.x - s.rotation.x) * k2; s.rotation.z += (this.leanT.y - s.rotation.z) * k2; }
    this.ovenLight.intensity += ((this.tray.visible ? (this.ovenOn ? 3.2 : 0.9) : 0) - this.ovenLight.intensity) * k;       // 오븐 밖에서는 주황 점광 없음
    // 오븐 안에서는 주방 조명을 낮추고 따뜻한 주황빛 위주로, 배경도 어둡게
    const inOven = this.tray.visible;
    this.hemi.intensity += ((inOven ? 0.7 : 0.9) - this.hemi.intensity) * k; this.sun.intensity += ((inOven ? 2.1 : 2.3) - this.sun.intensity) * k; this.fill.intensity += ((inOven ? 0.9 : 0.55) - this.fill.intensity) * k;       // 오븐: 방향성 주광+보조광으로 입체감, 밝은 환경광 대신
    this.bgTarget.set(inOven ? '#2A140A' : '#C98F57'); this.bg.lerp(this.bgTarget, k); this.engine.scene.background.copy(this.bg);
    this.oven.update(dt, time, clampHeat(d.bake), this.ovenOn);
    // 도구가 목표 위치로 부드럽게 이동
    for (const t of [this.spatula, this.rollingPin]) if (t.visible) { t.position.lerp(this.toolTarget, 1 - Math.exp(-18 * dt)); }
    this.toolYaw += (this.toolYawTarget - this.toolYaw) * (1 - Math.exp(-10 * dt)); this.rollingPin.rotation.y = this.toolYaw;
  }
}
