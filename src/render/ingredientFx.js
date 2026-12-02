// 재료 투입 3D 연출 (짧고 직관적, 약 2초). 재료마다 물리적 특성이 구분되게 표현한다.
//  - 밀가루/분말: 종이 봉투가 볼 위로 와서 기울어지고 → 작은 가루 입자가 떨어져 볼 바닥에 수북하게 쌓인다
//  - 계란: 계란이 볼 위로 와서 → 껍데기가 양쪽으로 갈라지고 → 노른자(둥근)와 흰자(반투명, 넓게 퍼짐)가 떨어진다. 껍데기는 제거
//  - 우유: 작은 우유팩이 기울어지고 → 작은 물방울 입자가 이어진 곡선으로 흘러 들어가 바닥을 따라 퍼진다
// 막대/원기둥 같은 "긴 줄기" 메시는 쓰지 않는다. 액체·가루는 전부 작은 입자이고, 연출이 끝나면 임시 오브젝트는 즉시 제거(dispose)된다.
import * as THREE from 'three';

const ease = t => t * t * (3 - 2 * t);
const easeOut = t => 1 - (1 - t) * (1 - t);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });

// ───────── 입자 (InstancedMesh): 가루 알갱이 / 우유 방울 ─────────
class Particles {
  constructor(parent, max = 480) {
    this.max = max; this.n = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.size = new Float32Array(max); this.ttl = new Float32Array(max); this.col = new Float32Array(max * 3); this.grav = new Float32Array(max); this.kind = new Uint8Array(max);
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), new THREE.MeshLambertMaterial({ color: 0xffffff }), max);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); this.mesh.frustumCulled = false; this.mesh.count = 0; parent.add(this.mesh);
    this.dummy = new THREE.Object3D(); this.c = new THREE.Color();
  }
  spawn(x, y, z, vx, vy, vz, size, color, grav = 9.8, ttl = 6) {
    if (this.n >= this.max) return; const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.size[i] = size; this.ttl[i] = ttl; this.grav[i] = grav; this.c.set(color); this.col[i * 3] = this.c.r; this.col[i * 3 + 1] = this.c.g; this.col[i * 3 + 2] = this.c.b;
  }
  kill(i) { const l = --this.n; if (i !== l) { for (const a of [this.pos, this.vel, this.col]) for (let k = 0; k < 3; k++) a[i * 3 + k] = a[l * 3 + k]; this.size[i] = this.size[l]; this.ttl[i] = this.ttl[l]; this.grav[i] = this.grav[l]; } }
  clear() { this.n = 0; this.mesh.count = 0; }
  update(dt, landY, onLand) {
    for (let i = this.n - 1; i >= 0; i--) {
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.ttl[i] -= dt;
      if (this.ttl[i] <= 0) { this.kill(i); continue; }
      const x = this.pos[i * 3], y = this.pos[i * 3 + 1], z = this.pos[i * 3 + 2];
      if (y <= landY(x, z)) { if (onLand) onLand(x, y, z, i); this.kill(i); }
    }
    const o = this.dummy, ic = this.mesh.instanceColor.array;
    for (let i = 0; i < this.n; i++) { o.position.set(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]); o.scale.setScalar(this.size[i]); o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix); ic[i * 3] = this.col[i * 3]; ic[i * 3 + 1] = this.col[i * 3 + 1]; ic[i * 3 + 2] = this.col[i * 3 + 2]; }
    this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
}

// ───────── 소품 모델 (단순한 레트로 로우폴리) ─────────
function buildBag({ body = '#D9C59B', label = '#F4F0E6', stripe = '#B9573A', scale = 1 } = {}) {
  const g = new THREE.Group(), kraft = lam(body);
  const main = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.25, 0.42), kraft); const fold = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 0.2), lam(new THREE.Color(body).multiplyScalar(0.9)));
  fold.position.y = 0.69; const lab = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, 0.02), lam(label)); lab.position.set(0, 0.05, 0.215);
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.09, 0.022), lam(stripe)); band.position.set(0, 0.2, 0.216);
  g.add(main, fold, lab, band); g.scale.setScalar(scale); g.userData.mouth = new THREE.Vector3(-0.36, 0.7, 0).multiplyScalar(scale);
  return g;
}
function buildCarton() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.42), lam('#F6F8FA')), band = new THREE.Mesh(new THREE.BoxGeometry(0.505, 0.2, 0.425), lam('#6FA8DC'));
  band.position.y = -0.1;
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.42, 3, 1), lam('#E9EEF3')); roof.rotation.z = Math.PI / 2; roof.rotation.y = 0; roof.scale.set(0.5, 1, 1); roof.position.y = 0.4; roof.rotation.x = Math.PI / 2;
  const spout = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.1), lam('#6FA8DC')); spout.position.set(0.16, 0.56, 0);
  g.add(body, band, roof, spout); g.userData.mouth = new THREE.Vector3(0.2, 0.58, 0);
  return g;
}
function eggHalf(flip) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), lam('#E9D6B8', { side: THREE.DoubleSide })); m.scale.set(0.27, flip * 0.36, 0.27); return m; }

const PLANE_H = 2.6, OVER_R = 1.5, REST = { x: 1.3, z: 2.1 }, BUTTER = [0.34, 0.2, 0.26];
function buildEggProp() { const g = new THREE.Group(); g.add(eggHalf(1), eggHalf(-1)); g.scale.setScalar(1.15); return g; }
function buildButterProp() { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(...BUTTER), lam('#F7DC6F')); g.add(m); g.scale.setScalar(1); return g; }

export class IngredientFx {
  constructor(world, floorY) {
    this.world = world; this.floor = floorY; this.group = new THREE.Group(); world.engine.scene.add(this.group);
    this.anims = []; this.held = null; this.parts = new Particles(this.group);
  }
  get busy() { return this.anims.length > 0; }
  pile(x, z) { return this.floor + this.world.mixVisual.pileHeightAt(x, z); }     // 월드 y: 쌓인 재료 표면
  play(kind, opts, onDone) {
    const a = ({ powder: this.powder, egg: this.egg })[kind].call(this, opts || {});
    a.onDone = onDone; a.t = 0; this.anims.push(a); return a;
  }
  // 진행 중인 연출을 즉시 마무리(임시 오브젝트 제거, 수동 표시값 해제)
  cancelAll() { this.unequip(); for (const a of this.anims) { a.finish && a.finish(); } this.anims.length = 0; this.parts.clear(); }
  update(dt) {
    const dtc = Math.min(dt, 0.05);
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i]; a.t += dtc;
      if (a.update(a.t, dtc)) { a.finish && a.finish(); this.anims.splice(i, 1); if (a.onDone) a.onDone(); }
    }
    this.updateHeld(dtc);
    this.parts.update(dtc, (x, z) => this.pile(x, z) + 0.01);
  }
  dispose(obj) { this.group.remove(obj); obj.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose && o.material.dispose(); } }); }

  // ── 밀가루 / 분말(맛) ──
  powder({ key, color = '#F5F0E4', bag = {}, scale = 1, amount = 150 }) {
    const f = this, mv = this.world.mixVisual, b = buildBag({ ...bag, scale }); this.group.add(b);
    const start = new THREE.Vector3(3.6, this.floor + 3.5, 0.5), over = new THREE.Vector3(1.05, this.floor + 3.0, 0.15), TH = 1.9;
    const T1 = 0.45, T2 = 1.0, T3 = 0.45; let acc = 0; const rng = Math.random;
    b.position.copy(start); mv.setManual(key, 0);
    return {
      update(t, dt) {
        let tilt = 0, pour = 0;
        if (t < T1) { const e = ease(t / T1); b.position.lerpVectors(start, over, e); tilt = TH * e; }
        else if (t < T1 + T2) { b.position.copy(over); b.position.y += Math.sin(t * 9) * 0.01; tilt = TH; pour = (t - T1) / T2; }
        else { const e = ease(clamp((t - T1 - T2) / T3)); b.position.lerpVectors(over, start, e); tilt = TH * (1 - e); }
        b.rotation.z = tilt;
        if (pour > 0) {                                                  // 봉투 입구에서 가루 입자가 쏟아진다
          acc += 120 * dt; b.updateMatrixWorld(true); const m = b.localToWorld(b.userData.mouth.clone().multiplyScalar(1 / (scale || 1)).multiplyScalar(1));
          while (acc >= 1) { acc -= 1; f.parts.spawn(m.x + (rng() - 0.5) * 0.18, m.y, m.z + (rng() - 0.5) * 0.18, -0.55 - rng() * 0.5, -0.3, (rng() - 0.5) * 0.5, 0.022 + rng() * 0.018, color); }
          mv.setManual(key, amount * ease(pour));                         // 쌓이는 양이 쏟아지는 만큼 늘어난다
        }
        return t >= T1 + T2 + T3;
      },
      finish() { mv.setManual(key, amount); mv.releaseManual(key); f.dispose(b); },
    };
  }

  // ── 계란 ──
  egg({ x = 0.5, z = 0, from = null }) {
    const f = this, mv = this.world.mixVisual, g = new THREE.Group(); this.group.add(g);
    const top = eggHalf(1), bot = eggHalf(-1); g.add(top, bot);
    const start = from ? from.clone() : new THREE.Vector3(3.2, this.floor + 3.1, 0.6), over = new THREE.Vector3(x + 0.1, this.floor + 2.35, z + 0.15);
    const T1 = from ? 0.3 : 0.5, T2 = 0.4, T3 = 0.32; let split = false, yolk = null, white = null, vy = 0, landed = false, spread = 0, landT = 0;
    const yolkMat = new THREE.MeshStandardMaterial({ color: '#F2A91A', roughness: 0.35 }), whiteMat = new THREE.MeshLambertMaterial({ color: '#F8F5EC', transparent: true, opacity: 0.62, depthWrite: false });
    g.position.copy(start); mv.eggPending = true;                      // 연출 중에는 볼의 계란 오브젝트를 만들지 않는다(떨어진 뒤 넘겨받음)
    return {
      update(t, dt) {
        if (t < T1) { const e = ease(t / T1); g.position.lerpVectors(start, over, e); g.position.y += Math.sin(e * Math.PI) * 0.25; g.rotation.z = 0.5 * (1 - e); }
        else if (t < T1 + T2) { const k = (t - T1) / T2; g.position.copy(over); g.rotation.z = Math.sin(k * 30) * 0.18 * (1 - k * 0.3); g.position.y -= Math.sin(k * Math.PI * 3) * 0.04; }   // 톡톡 깨는 흔들림
        else {
          const k = clamp((t - T1 - T2) / T3);
          if (!split) {                                                  // 갈라지는 순간: 노른자와 흰자가 달걀 속에서 나와 떨어진다
            split = true; g.rotation.z = 0;
            yolk = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), yolkMat); yolk.scale.set(0.19, 0.16, 0.19); yolk.position.copy(over); yolk.position.y -= 0.12;
            white = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), whiteMat); white.scale.set(0.27, 0.2, 0.27); white.position.copy(over); white.position.y -= 0.1; white.renderOrder = 6;
            f.group.add(yolk, white); mv.eggPending = true;
          }
          const e = easeOut(k); top.position.set(0.2 * e, 0.12 * e, 0); top.rotation.z = -0.95 * e; bot.position.set(-0.2 * e, -0.02 * e, 0); bot.rotation.z = 0.95 * e;     // 껍데기가 양쪽으로 갈라짐
          if (t > T1 + T2 + T3) { const s = clamp(1 - (t - T1 - T2 - T3) / 0.3); g.scale.setScalar(Math.max(0.001, s)); }                                                   // 껍데기는 사라진다
        }
        if (yolk && !landed) {                                          // 낙하 → 쌓인 재료/바닥에 닿으면 노른자는 둥글게, 흰자는 넓게 퍼진다
          vy -= 9.8 * dt; yolk.position.y += vy * dt; white.position.y += vy * dt * 0.97;
          const ly = f.pile(yolk.position.x, yolk.position.z);
          if (yolk.position.y <= ly + 0.1) { landed = true; yolk.position.y = ly + 0.1; white.position.y = ly + 0.03; }
        }
        if (landed) {
          landT += dt; spread = clamp(landT / 0.6);
          const sq = 1 + 0.25 * Math.sin(clamp(landT / 0.3) * Math.PI) * (1 - spread);
          yolk.scale.set(0.19 * sq, 0.16 / sq, 0.19 * sq); const w = lerp(0.27, 0.52, easeOut(spread)); white.scale.set(w, lerp(0.2, 0.035, easeOut(spread)), w);
          if (landT > 0.7) { mv.adoptEgg(yolk, white, f.group); yolk = white = null; return true; }
        }
        return false;
      },
      finish() { f.group.remove(g); g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); if (yolk) { mv.adoptEgg(yolk, white, f.group); yolk = white = null; } mv.eggPending = false; },
    };
  }

  // ───────── 직접 들고 조작하는 재료 ─────────
  // 재료 버튼 = "장착". 장착한 재료는 포인터(마우스/손가락)를 따라다니고, 볼 위에서 누르면(가루·우유는 누르고 있는 동안) 투입된다.
  get planeY() { return this.floor + PLANE_H; }
  get heldKind() { return this.held ? this.held.kind : null; }
  get heldOver() { const h = this.held; return !!h && h.aimed && Math.hypot(h.tgt.x, h.tgt.z) < OVER_R; }
  // o: { key, amount, rate(양/초), pps(입자/초), color, size:[min,var], grav, ttl, progress, yaw, onStart, onProgress, onDone, onUse, onLand, slot }
  equip(kind, o = {}) {
    this.unequip();
    const obj = kind === 'flour' ? buildBag({ body: '#D9C59B', stripe: '#B9573A' }) : kind === 'milk' ? buildCarton() : kind === 'egg' ? buildEggProp() : buildButterProp();
    if (kind === 'butter') obj.rotation.y = o.yaw || 0;
    const rest = new THREE.Vector3(REST.x, this.planeY, REST.z);
    const h = this.held = { kind, o, obj, tgt: rest.clone(), pos: rest.clone(), aimed: false, pressed: false, tilt: 0, prog: o.progress || 0, acc: 0, speed: 0, TH: kind === 'flour' ? 1.9 : -1.75, started: false, time: 0, mouth: obj.userData.mouth ? obj.userData.mouth.clone() : null };
    this.group.add(obj); this.placeHeld(h); return h;
  }
  unequip() { const h = this.held; if (!h) return; this.held = null; this.dispose(h.obj); }
  aim(x, z) { const h = this.held; if (!h) return; h.tgt.x = clamp(x, -3.4, 3.4); h.tgt.z = clamp(z, -3.4, 3.4); h.aimed = true; }
  press(on) { const h = this.held; if (h) h.pressed = !!on; }
  placeHeld(h) {
    const o = h.obj; o.rotation.z = h.tilt; o.position.set(h.pos.x, this.planeY + Math.sin(h.time * 3) * 0.02, h.pos.z); o.updateMatrixWorld(true);
    if (h.mouth) { const m = o.localToWorld(h.mouth.clone()); o.position.x += h.pos.x - m.x; o.position.z += h.pos.z - m.z; o.updateMatrixWorld(true); }     // 쏟아지는 입구가 포인터 위치에 오도록
  }
  updateHeld(dt) {
    const h = this.held; if (!h) return; h.time += dt;
    const k = 1 - Math.exp(-16 * dt), dx = h.tgt.x - h.pos.x, dz = h.tgt.z - h.pos.z;
    h.pos.x += dx * k; h.pos.z += dz * k; h.speed += (Math.hypot(dx, dz) * k / Math.max(dt, 1e-3) - h.speed) * (1 - Math.exp(-10 * dt));
    const over = this.heldOver, pour = h.kind === 'flour' || h.kind === 'milk', o = h.o, mv = this.world.mixVisual;
    const want = pour && h.pressed && over && h.prog < 1;
    h.tilt += (h.TH * (want ? 1 : over && pour ? 0.1 : 0) - h.tilt) * (1 - Math.exp(-9 * dt));
    this.placeHeld(h);
    if (!pour) { h.obj.rotation.z = Math.sin(h.time * 5) * (over ? 0.06 : 0.02); return; }
    if (want && Math.abs(h.tilt) > Math.abs(h.TH) * 0.72) {
      if (!h.started) { h.started = true; o.onStart && o.onStart(); }
      h.prog = Math.min(1, h.prog + dt * o.rate / o.amount);
      mv.setManual(o.key, o.amount * h.prog);                                    // 쏟아진 만큼 볼에 쌓인다 (정해진 양 이상은 불가)
      h.acc += o.pps * dt; const m = h.obj.localToWorld(h.mouth.clone()), spread = 0.05 + Math.min(0.4, h.speed * 0.09), rng = Math.random;
      while (h.acc >= 1) {
        h.acc -= 1; const px = m.x + (rng() - 0.5) * spread * 2, pz = m.z + (rng() - 0.5) * spread * 2;
        h.kind === 'flour' ? this.parts.spawn(px, m.y, pz, -px * 0.7 + (rng() - 0.5) * (0.3 + spread * 3), -0.2, -pz * 0.7 + (rng() - 0.5) * (0.3 + spread * 3), o.size[0] + rng() * o.size[1], o.color, 9.8, 4)
          : this.parts.spawn(px, m.y, pz, -px * 0.7 + (rng() - 0.5) * 0.1, 0, -pz * 0.7 + (rng() - 0.5) * 0.1, o.size[0] + rng() * o.size[1], o.color, 9.8, 3);
      }
      o.onProgress && o.onProgress(h.prog);
      if (h.prog >= 1) { mv.setManual(o.key, o.amount); mv.releaseManual(o.key); this.leave(h); o.onDone && o.onDone(); }
    }
  }
  // 정해진 양을 다 넣으면 소품이 올라가며 사라진다
  leave(h) {
    this.held = null; const obj = h.obj, from = obj.position.clone(), f = this;
    this.anims.push({ t: 0, update(t) { const e = ease(clamp(t / 0.5)); obj.position.set(from.x + 1.6 * e, from.y + 1.2 * e, from.z); obj.rotation.z = h.tilt * (1 - e); obj.scale.setScalar(Math.max(0.001, 1 - e)); return t >= 0.5; }, finish() { f.dispose(obj); } });
  }
  // 계란/버터: 볼 위에서 눌렀을 때 호출. 볼 밖이면 false (아무 일도 일어나지 않는다)
  useHeld() {
    const h = this.held; if (!h || (h.kind !== 'egg' && h.kind !== 'butter') || !this.heldOver) return false;
    const o = h.o, from = h.obj.position.clone(); this.unequip();
    if (h.kind === 'egg') { o.onUse && o.onUse(from); return true; }
    const obj = buildButterProp(); obj.rotation.y = o.yaw || 0; obj.position.copy(from); this.group.add(obj);       // 버터: 슬롯 위치로 모이며 떨어져 쌓인 재료 위에 안착
    const [sx, sz] = o.slot(), half = BUTTER[1] * 0.5; let vy = 0, f = this;
    this.anims.push({ t: 0, update(t, dt) {
      vy -= 11 * dt; obj.position.y += vy * dt; const q = 1 - Math.exp(-9 * dt); obj.position.x += (sx - obj.position.x) * q; obj.position.z += (sz - obj.position.z) * q;
      const ly = f.pile(sx, sz) + half + 0.02;
      if (obj.position.y <= ly) { o.onLand && o.onLand(sx, sz); return true; }
      return t > 3;
    }, finish() { f.dispose(obj); } });
    return true;
  }
}
