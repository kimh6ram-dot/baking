import * as THREE from 'three';

const dampK = 5;
const clampN = (x, a, b) => Math.min(b, Math.max(a, x));
// 카메라 뷰: look 지점, pitch(도), fitW(화면에 꼭 들어와야 할 월드 폭), sway(좌우 흔들림)
export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#E9E2D6');
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    this.view = { look: [0, 0.4, 0.2], pitch: 60, fitW: 5, sway: 0 };
    this.insets = { top: 0, bottom: 0 }; this.curInsets = { top: 0, bottom: 0 }; this.insetsFn = null;      // HUD 가 가리는 위/아래(px)
    this.curPos = new THREE.Vector3(0, 8, 5); this.curLook = new THREE.Vector3();
    this.frameFns = []; this.clock = new THREE.Clock(); this.time = 0;
    // 확대/축소 + 궤도(오빗) 회전: 카메라는 항상 반죽(look 지점)을 바라보므로 빵이 화면 밖으로 벗어나지 않는다
    this.zoom = 1; this.zoomT = 1; this.zoomEnabled = false; this.orbitAz = 0; this.orbitAzT = 0; this.orbitPitch = 0; this.orbitPitchT = 0;
    canvas.addEventListener('wheel', e => { if (!this.zoomEnabled) return; e.preventDefault(); this.zoomBy(Math.exp(-e.deltaY * 0.0012)); }, { passive: false });
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());   // 인앱 브라우저에서 컨텍스트 손실 시 복구 허용
    this.ray = new THREE.Raycaster();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement); window.addEventListener('resize', () => this.resize());
    this.resize(); this.snapCamera();
    r.setAnimationLoop(() => this.frame());
  }
  resize() {
    const p = this.canvas.parentElement, w = Math.max(1, p.clientWidth), h = Math.max(1, p.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.applyViewOffset();
  }
  // HUD 사이의 빈 공간 중앙에 장면 중심이 오도록 투영을 세로로 평행이동(캔버스는 전체 화면 그대로, 레이캐스트도 같은 투영을 사용)
  applyViewOffset() {
    const cam = this.camera, h = Math.max(1, this.canvas.clientHeight), w = Math.max(1, this.canvas.clientWidth), I = this.curInsets;
    const off = -(I.top - I.bottom) / 2; if (Math.abs(off) < 0.5) { if (cam.view && cam.view.enabled) cam.clearViewOffset(); else cam.updateProjectionMatrix(); return; }
    cam.setViewOffset(w, h, 0, off, w, h);
  }
  freeFrac() { const h = Math.max(1, this.canvas.clientHeight), I = this.curInsets; return clampN((h - I.top - I.bottom) / h, 0.35, 1); }
  zoomBy(r) { this.zoomT = clampN(this.zoomT * r, 0.7, 2.6); }
  orbitBy(dAz, dPitchDeg) { this.orbitAzT += dAz; this.orbitPitchT = clampN(this.orbitPitchT + dPitchDeg, -30, 28); }
  resetOrbit() {   // 초기 카메라 위치로 복귀 (회전은 가까운 방향으로)
    const TAU = Math.PI * 2; this.orbitAz = ((this.orbitAz % TAU) + TAU * 1.5) % TAU - Math.PI; this.orbitAzT = 0; this.orbitPitchT = 0; this.zoomT = 1;
  }
  setView(v, instant) { this.tw = null; this.view = { sway: 0, ...v }; if (instant) this.snapCamera(); }
  // 시점 전환: look 지점을 중심으로 방위각·고도·화면 폭을 짧게 보간(직선 이동이 아니라 둘레를 돌아간다). 확대/회전은 초기화
  glide(v, dur = 0.32) {
    const TAU = Math.PI * 2, a = { sway: 0, az: 0, ...this.view }, b = { sway: 0, az: 0, ...v };
    const from = { az: a.az + this.orbitAz, pitch: a.pitch + this.orbitPitch, fitW: a.fitW, look: [this.curLook.x, this.curLook.y, this.curLook.z] };
    const d = ((((b.az - from.az) % TAU) + TAU * 1.5) % TAU) - Math.PI; from.az = b.az - d;        // 가까운 방향으로 회전
    this.orbitAz = this.orbitAzT = this.orbitPitch = this.orbitPitchT = 0; this.zoomT = 1;
    this.tw = { from, to: b, t: 0, dur }; this.view = { ...b, ...from };
  }
  stepGlide(dt) {
    const w = this.tw; if (!w) return false; w.t = Math.min(1, w.t + dt / w.dur); const k = w.t * w.t * (3 - 2 * w.t), mix = (x, y) => x + (y - x) * k;
    this.view = { ...w.to, az: mix(w.from.az, w.to.az), pitch: mix(w.from.pitch, w.to.pitch), fitW: mix(w.from.fitW, w.to.fitW), look: w.from.look.map((x, i) => mix(x, w.to.look[i])) };
    if (w.t >= 1) this.tw = null; return true;
  }
  computeTarget(aspect = this.camera.aspect, capture = false) {
    const v = this.view, cam = this.camera;
    const vf = THREE.MathUtils.degToRad(cam.fov), hf = 2 * Math.atan(Math.tan(vf / 2) * aspect);
    const pitch = THREE.MathUtils.degToRad(clampN(v.pitch + this.orbitPitch, 18, 84));
    const wide = aspect > 1.15, fW = v.fitW, fitH = (v.fitH ?? v.fitW * Math.sin(pitch) + (wide ? 0.7 : 1.2)) / (capture ? 1 : this.freeFrac());      // 가로 화면: 세로 여유만 줄여 대상이 더 크게 (찌그러짐 없이 거리·aspect 로 대응)
    const dist = Math.max(fW / 2 / Math.tan(hf / 2), fitH / 2 / Math.tan(vf / 2)) * 1.08 / (capture ? 1.4 : this.zoom);
    const az = (v.az || 0) + v.sway * Math.sin(this.time * 0.45) + this.orbitAz;     // v.az: 단계별 기본 방위각(결과의 3/4 시점)
    const look = new THREE.Vector3(...v.look);
    const pos = look.clone().add(new THREE.Vector3(Math.sin(az) * Math.cos(pitch), Math.sin(pitch), Math.cos(az) * Math.cos(pitch)).multiplyScalar(dist));
    return { pos, look };
  }
  snapCamera() { const t = this.computeTarget(); this.curPos.copy(t.pos); this.curLook.copy(t.look); this.applyCam(); }
  applyCam() { this.camera.position.copy(this.curPos); this.camera.lookAt(this.curLook); }
  frame() {
    const dt = Math.min(0.05, this.clock.getDelta()); this.time += dt;
    const k = 1 - Math.exp(-dampK * dt), ko = 1 - Math.exp(-9 * dt);
    this.zoom += (this.zoomT - this.zoom) * ko; this.orbitAz += (this.orbitAzT - this.orbitAz) * ko; this.orbitPitch += (this.orbitPitchT - this.orbitPitch) * ko;
    if (this.insetsFn) { const n = this.insetsFn(), I = this.curInsets, a = 1 - Math.exp(-10 * dt); I.top += (n.top - I.top) * a; I.bottom += (n.bottom - I.bottom) * a; this.applyViewOffset(); }
    const gliding = this.stepGlide(dt), t = this.computeTarget(), kk = gliding ? 1 : k;
    this.curPos.lerp(t.pos, kk); this.curLook.lerp(t.look, kk); this.applyCam();
    for (const fn of this.frameFns) fn(dt, this.time);
    this.renderer.render(this.scene, this.camera);
  }
  // 저장 이미지용: 게임 UI와 무관하게 정사각 장면을 따로 렌더해 캔버스로 반환 (확대는 1배로 고정해 빵 전체가 보이게)
  renderSquare(size) {
    const r = this.renderer, cam = this.camera, prevPR = r.getPixelRatio(), prevSize = r.getSize(new THREE.Vector2()), prevAspect = cam.aspect;
    r.setPixelRatio(1); r.setSize(size, size, false); cam.aspect = 1; cam.clearViewOffset(); cam.updateProjectionMatrix();
    const t = this.computeTarget(1, true); cam.position.copy(t.pos); cam.lookAt(t.look);
    r.render(this.scene, cam);
    const c = document.createElement('canvas'); c.width = c.height = size; c.getContext('2d').drawImage(this.canvas, 0, 0);
    r.setPixelRatio(prevPR); r.setSize(prevSize.x, prevSize.y, false); cam.aspect = prevAspect; this.applyViewOffset(); this.applyCam();
    return c;
  }
  onFrame(fn) { this.frameFns.push(fn); }
  ndc(e) {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
  }
  groundAt(ndc, y = 0) {
    this.ray.setFromCamera(ndc, this.camera);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    if (Math.abs(d.y) < 1e-5) return null;
    const t = (y - o.y) / d.y; if (t < 0) return null;
    return new THREE.Vector3(o.x + d.x * t, y, o.z + d.z * t);
  }
  pick(ndc, objects) { this.ray.setFromCamera(ndc, this.camera); return this.ray.intersectObjects(objects, false)[0] || null; }
}
