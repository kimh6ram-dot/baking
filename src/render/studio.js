// 저장 전용 촬영 환경: 플레이 화면을 캡처하지 않고, 작업대·벽·소품을 뺀 밝은 스튜디오에서 케이크와 판만 따로 렌더한다.
//  - 케이크/장식 데이터와 메시는 그대로 사용(복제·추가 없음). 바꾼 것(조명·배경·판 크기·표시 여부)은 촬영 직후 모두 되돌린다.
//  - 판은 케이크와 판 위 장식을 모두 담는 크기로 맞춰 케이크가 크게 보이게 하고, 카메라 거리는 그 크기에 따라 자동으로 정한다.
import * as THREE from 'three';
import { BOARD_TOP } from './world.js';

const PLATE = { x: 0, z: 0.2, hx: 2.25, hz: 1.9 };      // 게임에서 쓰는 판(유산지)의 중심과 반폭
export const STUDIO_BG = '#FDFCF9';

// 케이크(빵+올린 장식) 범위와, 판 위 장식까지 포함한 범위
function measure(world) {
  const dm = world.dough, decor = world.decor, cake = new THREE.Box3(), all = new THREE.Box3(), v = new THREE.Vector3();
  dm.group.updateMatrixWorld(true);
  dm.mesh.geometry.computeBoundingBox(); cake.copy(dm.mesh.geometry.boundingBox).applyMatrix4(dm.mesh.matrixWorld); all.copy(cake);
  for (const rec of decor.map.values()) rec.obj.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); all.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
  const m = new THREE.Matrix4();
  for (const im of [decor.sprMesh, decor.sugMesh]) for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); v.setFromMatrixPosition(m).applyMatrix4(im.matrixWorld); all.expandByPoint(v); }
  return { cake, all };
}

function plateBounds({ cake, all }) {
  const lo = (c, a, base, h) => Math.max(base - h, Math.min(c - 0.32, a - 0.16)), hi = (c, a, base, h) => Math.min(base + h, Math.max(c + 0.32, a + 0.16));
  return { x0: lo(cake.min.x, all.min.x, PLATE.x, PLATE.hx), x1: hi(cake.max.x, all.max.x, PLATE.x, PLATE.hx), z0: lo(cake.min.z, all.min.z, PLATE.z, PLATE.hz), z1: hi(cake.max.z, all.max.z, PLATE.z, PLATE.hz) };
}

// 모든 점이 화면 안(여백 fill)에 꽉 차도록 카메라 거리와 중심을 맞춘다
function frameCamera(cam, points, az, pitch, fill) {
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(pitch), Math.sin(pitch), Math.cos(az) * Math.cos(pitch)), right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), up = new THREE.Vector3().crossVectors(dir, right);
  const tv = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2), th = tv * cam.aspect, look = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3()), q = new THREE.Vector3();
  let dist = 8;
  for (let it = 0; it < 6; it++) {
    dist = 0; for (const p of points) { q.subVectors(p, look); const f = q.dot(dir); dist = Math.max(dist, Math.abs(q.dot(right)) / (th * fill) + f, Math.abs(q.dot(up)) / (tv * fill) + f); }
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of points) { q.subVectors(p, look); const d = dist - q.dot(dir), x = q.dot(right) / (d * th), y = q.dot(up) / (d * tv); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    look.addScaledVector(right, (x0 + x1) / 2 * dist * th).addScaledVector(up, (y0 + y1) / 2 * dist * tv);      // 화면 중앙에 오도록
  }
  cam.position.copy(look).addScaledVector(dir, dist); cam.lookAt(look); cam.updateProjectionMatrix();
}

// → 새 캔버스(width×height). az: 방위각(rad), pitch: 내려다보는 각(도), fill: 화면에서 작품이 차지하는 비율, scale: 초과 샘플링
export function renderStudio(engine, world, { width, height, az = 0.25, pitch = 40, fill = 0.98, scale = 2 } = {}) {
  const r = engine.renderer, scene = engine.scene, undo = [];
  const set = (obj, key, value) => { const old = obj[key]; undo.push(() => { obj[key] = old; }); obj[key] = value; };
  const copy = (obj, value) => { const old = obj.clone(); undo.push(() => obj.copy(old)); obj.copy(value); };
  const { paper, board, dough, decor, contact, hemi, sun, fill: fillLight, ovenLight } = world;

  // 장면: 판 + 빵 + 접촉 그림자 + 조명만 남긴다
  const keep = new Set([paper, board, dough.group, contact, hemi, sun, fillLight]);
  for (const o of scene.children) set(o, 'visible', keep.has(o));
  set(paper, 'visible', true); set(board, 'visible', true);
  for (const b of [decor.bag, decor.cbag, decor.sbag]) set(b.g, 'visible', false);      // 짤주머니·스패츌러 같은 도구는 찍지 않는다

  // 판: 작품을 모두 담는 크기
  const size = measure(world), B = plateBounds(size), cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2, w = B.x1 - B.x0, d = B.z1 - B.z0;
  copy(paper.position, new THREE.Vector3(cx, paper.position.y, cz)); copy(paper.scale, new THREE.Vector3(w / 4.5, d / 3.8, 1)); set(paper.rotation, 'z', 0);
  copy(board.position, new THREE.Vector3(cx, board.position.y, cz)); copy(board.scale, new THREE.Vector3((w + 0.2) / 5.0, 1, (d + 0.2) / 4.2));
  const woodMap = board.material.map; if (woodMap !== world.boardMap) { board.material.map = world.boardMap; board.material.needsUpdate = true; undo.push(() => { board.material.map = woodMap; board.material.needsUpdate = true; }); }

  // 배경과 바닥 그림자
  set(scene, 'background', new THREE.Color(STUDIO_BG));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.13 })); floor.rotation.x = -Math.PI / 2; floor.position.y = 0.001; floor.receiveShadow = true; scene.add(floor);
  undo.push(() => { scene.remove(floor); floor.geometry.dispose(); floor.material.dispose(); });

  // 조명: 부드러운 중성광 (생크림이 누렇게 뜨지 않고, 그림자는 옅게)
  const light = (l, color, intensity) => { copy(l.color, new THREE.Color(color)); set(l, 'intensity', intensity); };
  light(hemi, '#FFFFFF', 1.75); copy(hemi.groundColor, new THREE.Color('#C9C4BC')); light(sun, '#FFFDF9', 1.55); light(fillLight, '#F4F7FF', 0.75); set(ovenLight, 'intensity', 0);
  set(sun.shadow, 'intensity', 0.5); set(sun.shadow, 'radius', 4); set(contact.material, 'opacity', 0.6);

  const cam = new THREE.PerspectiveCamera(28, width / height, 0.1, 100), points = [];
  const boxPoints = (x0, x1, y0, y1, z0, z1) => { for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) points.push(new THREE.Vector3(x, y, z)); };
  boxPoints(B.x0 - 0.1, B.x1 + 0.1, 0, BOARD_TOP, B.z0 - 0.1, B.z1 + 0.1);
  boxPoints(size.all.min.x, size.all.max.x, BOARD_TOP, size.all.max.y, size.all.min.z, size.all.max.z);
  frameCamera(cam, points, az, THREE.MathUtils.degToRad(pitch), fill);

  const prevRatio = r.getPixelRatio(), prevSize = r.getSize(new THREE.Vector2()), out = document.createElement('canvas'); out.width = width; out.height = height;
  try {
    r.setPixelRatio(1); r.setSize(Math.round(width * scale), Math.round(height * scale), false); r.render(scene, cam);
    const g = out.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(engine.canvas, 0, 0, width, height);
  } finally {
    for (let i = undo.length - 1; i >= 0; i--) undo[i]();
    r.setPixelRatio(prevRatio); r.setSize(prevSize.x, prevSize.y, false); engine.applyViewOffset(); engine.applyCam(); r.render(scene, engine.camera);
  }
  return out;
}
