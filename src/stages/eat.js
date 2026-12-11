// 잘라서 먹기: 완성한 케이크의 복사본을 실제로 잘라 조각을 하나씩 먹는다. 원본 케이크 데이터는 바꾸지 않는다.
//  - 자르기: 한 손가락/왼쪽 버튼으로 선을 그으면 칼이 지나가며 그 선의 수직 평면으로 나뉜다 (두 손가락/우클릭 = 시점 회전)
//  - 먹기: 조각을 누를 때마다 누른 쪽을 한 입씩 베어 먹는다(이빨 자국). 남은 게 작아지면 마지막 한 입에 사라진다
import * as THREE from 'three';
import { BOARD_TOP } from '../render/world.js';
import { captureCake, buildPieceGroup, cutPiece, CRUMB } from '../eat/cakePieces.js';
import { bitePiece } from '../eat/bite.js';
import { transition } from '../state/creation.js';
import { sfx } from '../audio/sfx.js';

const MAX_PIECES = 8, CUT_TIME = 0.95, EAT_TIME = 1.0, GAP = 0.085, MAX_BITES = 5;
let E = null;      // 이번 먹기 세션
const ease = t => t * t * (3 - 2 * t), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

function makeKnife() {
  const g = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: '#E9EDF2', roughness: 0.26, metalness: 0.15, emissive: '#3a4048', emissiveIntensity: 0.3 }), wood = new THREE.MeshStandardMaterial({ color: '#4A2C1A', roughness: 0.6 });
  const s = new THREE.Shape(); s.moveTo(-0.85, 0.02); s.quadraticCurveTo(-0.62, -0.04, -0.4, -0.03); s.lineTo(0.62, 0); s.lineTo(0.62, 0.24); s.lineTo(-0.6, 0.2); s.quadraticCurveTo(-0.8, 0.15, -0.85, 0.02);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.016, bevelEnabled: false }); geo.translate(0, 0, -0.008);
  const blade = new THREE.Mesh(geo, steel), handle = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.07), wood); handle.position.set(0.87, 0.14, 0);
  g.add(blade, handle); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); g.visible = false; return g;      // 원점 = 칼날 가운데 아래, +x = 손잡이
}
function makeGuide() {
  const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: '#111111', transparent: true, opacity: 0.85, depthTest: false }), geo = new THREE.BoxGeometry(1, 0.006, 0.022);
  for (let i = 0; i < 40; i++) { const m = new THREE.Mesh(geo, mat); m.visible = false; m.renderOrder = 20; g.add(m); }
  return g;
}
function showGuide(a, b) {
  const g = E.guide, len = a ? a.distanceTo(b) : 0, step = 0.14, n = Math.min(g.children.length, Math.floor(len / step) + 1);
  const dir = len > 1e-4 ? b.clone().sub(a).normalize() : new THREE.Vector3(1, 0, 0);
  g.children.forEach((m, i) => {
    m.visible = len > 0.05 && i < n; if (!m.visible) return;
    const t = i * step, w = Math.min(0.085, len - t); m.position.copy(a).addScaledVector(dir, t + w / 2); m.scale.x = Math.max(0.01, w); m.rotation.y = Math.atan2(-dir.z, dir.x);
  });
}

function refresh(ctx, piece) {
  if (piece.group) { E.root.remove(piece.group); piece.group.traverse(o => { if (o.userData.owned) o.geometry.dispose(); }); }
  piece.group = buildPieceGroup(piece); piece.group.userData.piece = piece; E.root.add(piece.group);
  piece.box = new THREE.Box3();
  for (const p of piece.parts) if (p.role === 'solid') { const P = p.mesh.attrs.position.a, v = new THREE.Vector3(); for (let i = 0; i < P.length; i += 3) piece.box.expandByPoint(v.set(P[i], P[i + 1], P[i + 2])); }
}

// 그은 선(a→b)에 걸친 조각만 자를 대상
function targets(a, b) {
  const dir = b.clone().sub(a).setY(0).normalize(), len = Math.hypot(b.x - a.x, b.z - a.z);
  return E.pieces.filter(pc => {
    let lo = 1e9, hi = -1e9, s0 = 1e9, s1 = -1e9;
    for (const x of [pc.box.min.x, pc.box.max.x]) for (const z of [pc.box.min.z, pc.box.max.z]) {
      const px = x + pc.offset.x - a.x, pz = z + pc.offset.z - a.z, u = px * dir.x + pz * dir.z, w = -px * dir.z + pz * dir.x;
      lo = Math.min(lo, u); hi = Math.max(hi, u); s0 = Math.min(s0, w); s1 = Math.max(s1, w);
    }
    return s0 < 0 && s1 > 0 && Math.min(hi, len) - Math.max(lo, 0) > 0.12;
  });
}

function startCut(ctx, a, b) {
  if (E.pieces.length >= MAX_PIECES) { ctx.ui.toast('이제 충분히 잘랐어요. 먹어볼까요?'); return; }
  const hit = targets(a, b);
  const dir = b.clone().sub(a).setY(0).normalize(), n = new THREE.Vector3(-dir.z, 0, dir.x);
  const results = hit.map(pc => ({ from: pc, to: cutPiece(pc, a, n, E.materials) })).filter(r => r.to);
  if (!results.length) { ctx.ui.toast('케이크를 가로질러 그어주세요'); return; }
  const box = new THREE.Box3(); for (const r of results) box.union(r.from.box.clone().translate(r.from.offset));
  const c = box.getCenter(new THREE.Vector3()), along = (c.x - a.x) * dir.x + (c.z - a.z) * dir.z, mid = new THREE.Vector3(a.x + dir.x * along, 0, a.z + dir.z * along);
  const size = box.getSize(new THREE.Vector3()), reach = Math.hypot(size.x, size.z) / 2;
  E.cut = { t: 0, results, dir, n, mid, reach, top: box.max.y, done: false };
  E.knife.visible = true; E.knife.rotation.set(0, Math.atan2(-dir.z, dir.x), 0);
  sfx.play('cut');
}

function applyCut(ctx) {
  const { results, n, mid } = E.cut;
  for (const { from, to } of results) {
    E.root.remove(from.group); from.group.traverse(o => { if (o.userData.owned) o.geometry.dispose(); });
    E.pieces.splice(E.pieces.indexOf(from), 1);
    for (const pc of to) {
      refresh(ctx, pc);
      const c = pc.box.getCenter(new THREE.Vector3()).add(pc.offset), s = (c.x - mid.x) * n.x + (c.z - mid.z) * n.z >= 0 ? 1 : -1;
      pc.target = pc.offset.clone().addScaledVector(n, s * GAP); E.pieces.push(pc);
    }
  }
  E.cuts++; sfx.play('separate');
}

function eatPiece(ctx, piece) {
  const c = piece.box.getCenter(new THREE.Vector3());
  E.eating.push({ piece, t: 0, center: c, from: c.clone().add(piece.offset) });
  E.pieces.splice(E.pieces.indexOf(piece), 1);
  sfx.play('fork');
}

// 부스러기: 베어 문 자리에서 튀어 떨어진다
function spillCrumbs(at, color) {
  const mat = new THREE.MeshLambertMaterial({ color });
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(E.crumbGeo, mat); m.position.copy(at); m.scale.setScalar(0.5 + Math.random()); E.root.add(m);
    E.crumbs.push({ m, t: 0, v: new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.6 + Math.random() * 1.2, (Math.random() - 0.5) * 1.4) });
  }
  E.crumbMats.push(mat);
}

// 조각을 한 입. hit = 누른 지점(장면 좌표)
function bite(ctx, piece, hit) {
  const cam = ctx.engine.camera.position, mid = piece.box.getCenter(new THREE.Vector3()).add(piece.offset), top = piece.box.max.y;
  const res = (piece.bites || 0) < MAX_BITES - 1 && bitePiece(piece, hit.x - piece.offset.x, hit.z - piece.offset.z, { x: cam.x - mid.x, z: cam.z - mid.z }, E.materials);
  if (!res) { spillCrumbs(mid.setY(top), CRUMB[ctx.state.dough.flavor] || CRUMB.plain); eatPiece(ctx, piece); return; }
  piece.bites = (piece.bites || 0) + 1;
  refresh(ctx, piece);
  spillCrumbs(new THREE.Vector3(res.x + piece.offset.x, top * 0.8, res.z + piece.offset.z), CRUMB[ctx.state.dough.flavor] || CRUMB.plain);
  sfx.play('eat');
}

function setTool(ctx, tool) {
  E.tool = tool; E.drag = null; showGuide(null);
  document.querySelectorAll('#panel [data-eat]').forEach(b => b.classList.toggle('sel', b.dataset.eat === tool));
}

function drawPanel(ctx) {
  const button = (label, cls, onClick, data) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = label; if (data) b.dataset.eat = data; b.addEventListener('click', onClick); return b; };
  ctx.ui.setPanel(el => {
    const box = document.createElement('div'); box.className = 'eat-panel';
    if (E.finished) {
      box.append(button('다시 만들기', 'btn main', () => ctx.game.restart()), button('케이크 전시장 구경하기', 'btn sub', () => ctx.game.openGallery()));
    } else {
      const tools = document.createElement('div'); tools.className = 'eat-tools';
      tools.append(button('🔪 자르기', 'btn sub', () => setTool(ctx, 'cut'), 'cut'), button('🍴 먹기', 'btn sub', () => setTool(ctx, 'eat'), 'eat'));
      box.append(tools, button('다시 만들기', 'btn sub', () => ctx.game.restart()));
    }
    el.appendChild(box);
  });
  if (!E.finished) setTool(ctx, E.tool);
}

export const eatStage = {
  id: 'eat', name: '잘라서 먹기', freeOrbit: true, zoom: true, noReset: true, eat: true,
  title: () => (E && E.finished ? '잘 먹었습니다!' : E && E.tool === 'eat' ? '조각을 눌러 한 입씩 드세요' : '케이크를 잘라주세요.'),
  view: { look: [0, 0.4, 0.2], pitch: 52, fitW: 4.2 },
  layout: { bowl: false, mix: false, paper: true },
  hint: () => (E && E.finished ? '맛있게 즐겼어요' : E && E.tool === 'eat' ? '두 손가락 · 우클릭으로 돌려볼 수 있어요' : '칼로 원하는 방향을 그어보세요.'),
  meters: () => [], canNext: () => false, nextLabel: '',
  resetFields() {},
  enter(ctx) {
    const world = ctx.world, d = ctx.state.dough;
    world.dough.group.rotation.y = 0; world.decor.setLit(false); world.decor.hideBag(); world.update(0, 0, d);
    const captured = captureCake(world, d);
    const root = new THREE.Group(); ctx.engine.scene.add(root); root.add(captured.plate);
    E = { root, materials: captured.materials, pieces: [captured.cake], eating: [], crumbs: [], crumbMats: [], crumbGeo: new THREE.TetrahedronGeometry(0.03), tool: 'cut', drag: null, cut: null, cuts: 0, finished: false, knife: makeKnife(), guide: makeGuide() };
    root.add(E.knife, E.guide); refresh(ctx, captured.cake); captured.cake.target = captured.cake.offset.clone();
    world.dough.group.visible = false; world.noContact = true;
    E.cutY = captured.cake.box.min.y + (captured.cake.box.max.y - captured.cake.box.min.y) * 0.7;
    const size = captured.cake.box.getSize(new THREE.Vector3()), c = captured.cake.box.getCenter(new THREE.Vector3());
    ctx.engine.setView({ look: [c.x, BOARD_TOP + 0.25, c.z], pitch: 52, fitW: Math.max(3.4, Math.max(size.x, size.z) * 1.55) });
    document.getElementById('app').classList.add('in-eat');
    drawPanel(ctx);
  },
  exit(ctx) {
    document.getElementById('app').classList.remove('in-eat');
    ctx.world.dough.group.visible = true; ctx.world.noContact = false;
    if (!E) return;
    ctx.engine.scene.remove(E.root);
    E.root.traverse(o => { if (o.userData.owned) o.geometry.dispose(); });
    for (const m of [E.materials.cap, E.materials.edge, ...E.crumbMats]) { if (m.map) m.map.dispose(); m.dispose(); }
    E.crumbGeo.dispose();
    E = null; ctx.ui.setPanel(null);
  },
  update(dt, ctx) {
    if (!E) return;
    const k = 1 - Math.exp(-12 * dt);
    for (const pc of E.pieces) if (pc.target) { pc.offset.lerp(pc.target, k); pc.group.position.copy(pc.offset); }
    if (E.cut) {
      const C = E.cut; C.t += dt / CUT_TIME; const t = clamp(C.t);
      const slide = (0.5 - ease(clamp((t - 0.12) / 0.62))) * C.reach * 1.2;                 // 손잡이 쪽에서 당기며
      const up = C.top + 0.45, down = BOARD_TOP + 0.01, y = t < 0.55 ? up + (down - up) * ease(clamp(t / 0.55)) : down + (up - down) * ease(clamp((t - 0.68) / 0.32));
      E.knife.position.set(C.mid.x + C.dir.x * slide, y, C.mid.z + C.dir.z * slide);
      if (!C.done && t >= 0.55) { C.done = true; applyCut(ctx); }
      if (C.t >= 1) { E.cut = null; E.knife.visible = false; }
    }
    for (const bite of E.eating) {
      bite.t += dt / EAT_TIME; const t = clamp(bite.t), lift = ease(clamp(t / 0.45)), gone = ease(clamp((t - 0.55) / 0.45)), s = 1 - gone;
      const cam = ctx.engine.camera.position, p = bite.from.clone();
      p.x += (cam.x - p.x) * 0.22 * lift; p.z += (cam.z - p.z) * 0.22 * lift; p.y += 0.85 * lift + 0.15 * gone;
      bite.piece.group.scale.setScalar(Math.max(0.001, s)); bite.piece.group.position.copy(p).addScaledVector(bite.center, -s);
      if (!bite.bitten && t >= 0.55) { bite.bitten = true; sfx.play('eat'); }
      if (bite.t >= 1) { E.root.remove(bite.piece.group); bite.piece.group.traverse(o => { if (o.userData.owned) o.geometry.dispose(); }); }
    }
    E.eating = E.eating.filter(b => b.t < 1);
    for (const c of E.crumbs) { c.t += dt; c.v.y -= 6 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += 8 * dt; c.m.position.y = Math.max(BOARD_TOP + 0.02, c.m.position.y); if (c.m.position.y <= BOARD_TOP + 0.02) c.v.set(0, 0, 0); if (c.t > 0.9) E.root.remove(c.m); }
    E.crumbs = E.crumbs.filter(c => c.t <= 0.9);
    if (!E.finished && !E.pieces.length && !E.eating.length) {
      E.finished = true; transition(ctx.state.dough, 'consumed'); drawPanel(ctx); ctx.ui.celebrate('잘 먹었습니다!', 'finish');
    }
  },
  pointer: {
    down(ctx, e) {
      if (!E || E.finished || E.cut) return;
      const ndc = ctx.engine.ndc(e);
      if (E.tool === 'eat') {
        if (E.pieces.length < 2 && E.cuts === 0) { ctx.ui.toast('먼저 케이크를 잘라주세요'); return; }
        E.root.updateMatrixWorld(true); ctx.engine.ray.setFromCamera(ndc, ctx.engine.camera);
        const first = ctx.engine.ray.intersectObjects(E.pieces.map(p => p.group), true)[0]; if (!first) return;
        let o = first.object; while (o && !o.userData.piece) o = o.parent;
        if (o) bite(ctx, o.userData.piece, first.point);
        return;
      }
      const p = ctx.engine.groundAt(ndc, E.cutY); if (p) E.drag = { a: p, b: p.clone() };
    },
    move(ctx, e) {
      if (!E || !E.drag) return; const p = ctx.engine.groundAt(ctx.engine.ndc(e), E.cutY); if (p) { E.drag.b.copy(p); showGuide(E.drag.a, E.drag.b); }
    },
    up(ctx) {
      if (!E || !E.drag) return; const { a, b } = E.drag; E.drag = null; showGuide(null);
      if (a.distanceTo(b) >= 0.4) startCut(ctx, a, b); else if (a.distanceTo(b) > 0.04) ctx.ui.toast('조금 더 길게 그어주세요');
    },
    cancel() { if (E) { E.drag = null; showGuide(null); } },
    orbitStart() { if (E) { E.drag = null; showGuide(null); } },
  },
  // QA 용
  debug: () => (E ? { pieces: E.pieces.length, eating: E.eating.length, cuts: E.cuts, finished: E.finished, cutting: !!E.cut, list: E.pieces, root: E.root, cutY: E.cutY } : null),
};
