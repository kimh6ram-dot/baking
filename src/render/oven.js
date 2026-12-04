// 레트로 3D 오븐 내부: 단면(컷어웨이) 형태의 금속 오븐 + 금속 트레이 + 발열체 + 열기 파티클.
// 카메라가 위에서 내려다보므로 천장/앞면은 생략하고, 옆벽·뒷벽·바닥·레일·발열 코일로 오븐 안이라는 걸 보여준다.
import * as THREE from 'three';
import { steelTexture, grillTexture, softDotTexture } from './textures.js';

export const OVEN_BOARD_TOP = 0.12;          // world.js 의 BOARD_TOP 과 동일 (순환 import 방지용 복제)
const W = 3.0, ZB = -2.7, ZF = 2.9, H = 3.0, T = 0.3;

const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });

export class Oven {
  constructor() {
    const g = this.group = new THREE.Group(); g.visible = false;
    const steel = steelTexture(), grill = grillTexture();
    const wallMat = lam('#A9ABB2', { map: steel, emissive: '#3A1305', emissiveIntensity: 0.7 });
    const chrome = lam('#D6D8DE', { emissive: '#2A0F04', emissiveIntensity: 0.5 });
    const add = (geo, mat, x, y, z, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.receiveShadow = true; m.castShadow = shadow; g.add(m); return m; };
    const zc = (ZB + ZF) / 2, zl = ZF - ZB;

    // 바닥 / 옆벽 / 뒷벽
    add(new THREE.BoxGeometry(2 * W, 0.04, zl), lam('#3F3F46', { emissive: '#2A0E04', emissiveIntensity: 0.6 }), 0, 0.02, zc, false);
    add(new THREE.BoxGeometry(T, H, zl), wallMat, -(W + T / 2), H / 2, zc); add(new THREE.BoxGeometry(T, H, zl), wallMat, W + T / 2, H / 2, zc);
    add(new THREE.BoxGeometry(2 * W + 2 * T, H, T), lam('#8E9096', { map: grill, emissive: '#3A1305', emissiveIntensity: 0.8 }), 0, H / 2, ZB - T / 2);
    // 가장자리 크롬 트림 (위에서 보이는 오븐 외곽)
    add(new THREE.BoxGeometry(T + 0.1, 0.1, zl + 0.1), chrome, -(W + T / 2), H, zc, false); add(new THREE.BoxGeometry(T + 0.1, 0.1, zl + 0.1), chrome, W + T / 2, H, zc, false);
    add(new THREE.BoxGeometry(2 * W + 2 * T, 0.1, T + 0.1), chrome, 0, H, ZB - T / 2, false);
    // 트레이를 받치는 레일
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.5, 0.09, zl - 0.4), lam('#7C7E86'), s * (W - 0.25), OVEN_BOARD_TOP - 0.05, zc);

    // 발열 코일 (옆벽 2줄씩 + 뒷벽 3줄): 굽기 진행에 따라 점점 달아오른다
    this.rodMat = new THREE.MeshBasicMaterial({ color: '#C4501A' });
    const rod = (len, x, y, z, axis) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 10), this.rodMat); m.position.set(x, y, z); if (axis === 'z') m.rotation.x = Math.PI / 2; else m.rotation.z = Math.PI / 2; g.add(m); };
    for (const s of [-1, 1]) for (const y of [0.9, 1.7]) rod(zl - 0.8, s * (W - 0.12), y, zc, 'z');
    for (const y of [0.8, 1.4, 2.0]) rod(2 * W - 0.5, 0, y, ZB + 0.1, 'x');

    // 금속 트레이 (바닥판 + 둘러친 테두리). 윗면 높이 = OVEN_BOARD_TOP + 0.1 (반죽이 놓이는 높이)
    const tg = this.trayGroup = new THREE.Group(); g.add(tg); this.slide = 0;      // 넣고 꺼낼 때 앞뒤(z)로 움직인다
    const addTray = (geo, mat, x, y, z) => { const m = add(geo, mat, x, y, z); tg.add(m); return m; };
    const trayMat = lam('#A4A7AE', { map: steel }), rimMat = lam('#BFC2C9', { emissive: '#2A0F04', emissiveIntensity: 0.4 });
    const tz = 0.2, TW = 5.4, TD = 4.2;
    addTray(new THREE.BoxGeometry(TW, 0.1, TD), trayMat, 0, OVEN_BOARD_TOP + 0.05, tz);
    addTray(new THREE.BoxGeometry(TW, 0.2, 0.1), rimMat, 0, OVEN_BOARD_TOP + 0.15, tz - TD / 2 + 0.05); addTray(new THREE.BoxGeometry(TW, 0.2, 0.1), rimMat, 0, OVEN_BOARD_TOP + 0.15, tz + TD / 2 - 0.05);
    addTray(new THREE.BoxGeometry(0.1, 0.2, TD), rimMat, -TW / 2 + 0.05, OVEN_BOARD_TOP + 0.15, tz); addTray(new THREE.BoxGeometry(0.1, 0.2, TD), rimMat, TW / 2 - 0.05, OVEN_BOARD_TOP + 0.15, tz);

    // 앞문: 아래쪽 경첩, 유리창이 달린 틀. 여닫는 순간에만 보이고, 닫힌 뒤에는 투명해져 안이 보인다
    const door = this.door = new THREE.Group(); door.position.set(0, 0.04, ZF); door.visible = false; g.add(door);
    const DW = 2 * W, DH = 2.3, B = 0.42;
    const frameMat = lam('#C9CBD2', { map: steel, emissive: '#2A0F04', emissiveIntensity: 0.4, transparent: true }), glassMat = new THREE.MeshBasicMaterial({ color: '#FFD9A8', transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }), knobMat = lam('#3F3F46', { transparent: true });
    const part = (w, h, d, mat, x, y, z = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.renderOrder = 9; door.add(m); };
    part(DW, B, 0.14, frameMat, 0, B / 2); part(DW, B, 0.14, frameMat, 0, DH - B / 2); part(B, DH - 2 * B, 0.14, frameMat, -DW / 2 + B / 2, DH / 2); part(B, DH - 2 * B, 0.14, frameMat, DW / 2 - B / 2, DH / 2);
    part(DW - 2 * B, DH - 2 * B, 0.02, glassMat, 0, DH / 2); part(DW * 0.5, 0.12, 0.12, knobMat, 0, DH - B / 2, 0.17);
    this.doorMats = [[frameMat, 1], [glassMat, 0.2], [knobMat, 1]];

    // 열기 파티클: 트레이 위로 아른아른 올라가는 따뜻한 빛 알갱이
    const N = 18; this.N = N; this.pos = new Float32Array(N * 3); this.life = new Float32Array(N); this.spd = new Float32Array(N); this.ph = new Float32Array(N);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.heatMat = new THREE.PointsMaterial({ map: softDotTexture(), color: '#FF9A4A', size: 0.34, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending });
    this.heat = new THREE.Points(geo, this.heatMat); this.heat.frustumCulled = false; this.heat.renderOrder = 8; g.add(this.heat);
    for (let i = 0; i < N; i++) this.respawn(i, Math.random());
  }
  setSlide(z) { this.slide = z; this.trayGroup.position.z = z; }
  // open: 0 닫힘 ~ 1 활짝(앞으로 눕힘), alpha: 문이 보이는 정도
  setDoor(open, alpha) { this.door.visible = alpha > 0.01; this.door.rotation.x = open * Math.PI / 2; for (const [m, o] of this.doorMats) m.opacity = o * alpha; }
  respawn(i, life = 0) {
    this.pos[i * 3] = (Math.random() * 2 - 1) * 2.6; this.pos[i * 3 + 1] = 0.3 + Math.random() * 0.4; this.pos[i * 3 + 2] = 0.2 + (Math.random() * 2 - 1) * 2.0;
    this.life[i] = life; this.spd[i] = 0.35 + Math.random() * 0.5; this.ph[i] = Math.random() * 6.28;
  }
  // heat: 0~1 (굽기 진행에 따른 달아오름)
  update(dt, time, heat, active) {
    const flick = 1;                 // 깜빡임 없음 (과한 불꽃 효과 축소)
    this.rodMat.color.setRGB(0.5 + 0.32 * heat * flick, 0.2 + 0.22 * heat * flick, 0.09 + 0.05 * heat);
    for (let i = 0; i < this.N; i++) {
      this.life[i] += dt * 0.4;
      if (this.life[i] >= 1) this.respawn(i);
      this.pos[i * 3 + 1] += dt * this.spd[i] * (0.6 + heat);
      this.pos[i * 3] += Math.sin(time * 1.7 + this.ph[i]) * dt * 0.12;
    }
    this.heat.geometry.attributes.position.needsUpdate = true;
    const target = active ? 0.04 + 0.07 * heat : 0;
    this.heatMat.opacity += (target - this.heatMat.opacity) * Math.min(1, dt * 3);
  }
}
