// 전시장 매대 그림: 게임 플레이 화면과 같은 재질(Lambert)·질감(작업대 나무, 도마)·조명으로 한 번만 렌더해 CSS 배경으로 쓴다.
//  배경 = 게임의 나무 작업대 / 3D 렌더 = 선반, 기둥, 하부장, 차양, 케이크 받침대(+돔)
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { woodTexture, boardTexture } from '../render/textures.js';

const url = img => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); return c.toDataURL('image/png'); };
const lambert = (o = {}) => new THREE.MeshLambertMaterial(o);

function lights(scene) {                                   // world.js 의 주방 조명과 같은 색·세기
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.3); sun.position.set(-4.5, 10, 6);
  const fill = new THREE.DirectionalLight(0xffe3c2, 0.55); fill.position.set(6, 4, 3);
  scene.add(new THREE.HemisphereLight(0xfff3df, 0x8c5c32, 0.9), sun, fill);
}

function snap(renderer, scene, w, h, viewW, pitch, lookY) {
  const viewH = viewW * h / w, cam = new THREE.OrthographicCamera(-viewW / 2, viewW / 2, viewH / 2, -viewH / 2, 0.1, 50), a = THREE.MathUtils.degToRad(pitch);
  cam.position.set(0, lookY + Math.sin(a) * 10, Math.cos(a) * 10); cam.lookAt(0, lookY, 0);
  renderer.setSize(w, h, false); renderer.render(scene, cam);
  return renderer.domElement.toDataURL('image/png');
}

// 가로로 이어 붙여도 이음새가 없는 나무 띠: 보이는 폭(4)에 나무결 한 주기가 오도록 판을 6 으로 길게 만든다
function band(renderer, { h, d, r, map, color = 0xffffff, ry, w = 768, ph, view = 4, pitch = 22, lookY = 0 }) {
  const scene = new THREE.Scene(); lights(scene); const t = map(); t.repeat.set(1.5, ry);
  const m = new THREE.Mesh(new RoundedBoxGeometry(6, h, d, 5, Math.min(r, h / 2, d / 2) * 0.98), lambert({ map: t, color })); scene.add(m);
  return snap(renderer, scene, w, ph, view, pitch, lookY);
}

// 세로 기둥: 나무결이 세로로 흐르는 둥근 각재
function pillar(renderer) {
  const scene = new THREE.Scene(); lights(scene);
  const src = woodTexture().image, c = document.createElement('canvas'); c.width = 170; c.height = 512; const g = c.getContext('2d');
  g.translate(170, 0); g.rotate(Math.PI / 2); g.drawImage(src, 0, 0, 512, 170, 0, 0, 512, 170);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 8 / 4.8);
  scene.add(new THREE.Mesh(new RoundedBoxGeometry(0.6, 8, 0.6, 5, 0.2), lambert({ map: t })));
  return snap(renderer, scene, 64, 512, 0.6 * 1.0, 0, 0);
}

// 차양: 두께감 있는 둥근 천 두 폭(채도 낮춘 핑크·크림) + 나무 봉
function awning(renderer) {
  const scene = new THREE.Scene(); lights(scene);
  const shape = new THREE.Shape(); shape.moveTo(-0.43, 0.5); shape.lineTo(0.43, 0.5); shape.lineTo(0.43, 0); shape.absarc(0, 0, 0.43, 0, -Math.PI, true); shape.lineTo(-0.43, 0.5);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.08, bevelSegments: 4, curveSegments: 24 });
  [['#EDB0A6', -0.5], ['#FFF6E4', 0.5]].forEach(([color, x]) => { const m = new THREE.Mesh(geo, lambert({ color })); m.position.set(x, 0, 0); scene.add(m); });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 6, 20), lambert({ map: woodTexture() })); rod.rotation.z = Math.PI / 2; rod.position.set(0, 0.56, 0.1); scene.add(rod);
  return snap(renderer, scene, 256, 192, 2, 12, 0.02);
}

function shadowMap() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 10, 64, 64, 64);
  gr.addColorStop(0, 'rgba(60,28,6,.4)'); gr.addColorStop(0.7, 'rgba(60,28,6,.22)'); gr.addColorStop(1, 'rgba(60,28,6,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// 케이크 받침대: 둥근 원형 상판 + 짧은 다리(상아색). dome: 반투명 덮개
function stand(renderer, dome) {
  const scene = new THREE.Scene(); lights(scene);
  const v = p => p.map(([x, y]) => new THREE.Vector2(x, y));
  const ivory = lambert({ color: '#FFF8E8', side: THREE.DoubleSide });
  const shade = new THREE.Mesh(new THREE.CircleGeometry(1.05, 40), new THREE.MeshBasicMaterial({ map: shadowMap(), transparent: true, depthWrite: false }));
  shade.rotation.x = -Math.PI / 2; shade.position.y = 0.002; shade.renderOrder = -1; scene.add(shade);
  scene.add(new THREE.Mesh(new THREE.LatheGeometry(v([[0, 0], [0.58, 0], [0.64, 0.04], [0.58, 0.09], [0.22, 0.12], [0.16, 0.22], [0.16, 0.42], [0.3, 0.5], [1.1, 0.52], [1.18, 0.57], [1.12, 0.68], [0, 0.68]]), 40), ivory));
  if (dome) {
    const prof = v([[1.0, 0.68], [1.0, 1.25], [0.93, 1.62], [0.7, 1.9], [0.38, 2.05], [0, 2.1]]);
    scene.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 40), lambert({ color: '#E4F1EE', transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide })));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.04, 10, 48), ivory); ring.rotation.x = Math.PI / 2; ring.position.y = 0.7; scene.add(ring);
    const soft = prof.slice(0, 5).map(p => new THREE.Vector2(p.x * 1.005, p.y));
    scene.add(new THREE.Mesh(new THREE.LatheGeometry(soft, 8, -0.95, 0.22), new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.3, depthWrite: false })));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 14), lambert({ color: '#E3B65A' })); knob.position.y = 2.15; scene.add(knob);
  }
  return snap(renderer, scene, 512, 512, 3.0, 20, 1.3);                                 // 받침 바닥이 그림 아래쪽에 오도록
}

let art = null;
export function shelfArt() {
  if (art) return art;
  art = { wood: url(woodTexture().image) };                                              // 게임의 작업대 질감 그대로
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    Object.assign(art, {
      shelf: band(renderer, { h: 0.34, d: 0.62, r: 0.16, map: boardTexture, color: '#FFF1DA', ry: 0.34, ph: 144, pitch: 24, lookY: -0.14 }),   // 크림빛 밝은 나무
      plinth: band(renderer, { h: 0.9, d: 0.6, r: 0.18, map: woodTexture, ry: 0.4, ph: 192, pitch: 10, lookY: 0 }),
      pillar: pillar(renderer), awning: awning(renderer), stand: stand(renderer, false), dome: stand(renderer, true),
    });
  } catch (_) { /* WebGL 이 하나 더 안 열리면 CSS 기본색으로 */ }
  finally { if (renderer) { renderer.dispose(); renderer.forceContextLoss(); } }
  return art;
}
