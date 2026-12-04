// 꾸미기: 구워진 빵 표면에 3D 펜(초콜릿 튜브)·토핑·스프링클·슈가파우더를 올린다.
// 모든 장식은 레이캐스트로 얻은 "빵 표면 위의 점"에만 생기므로 허공에 뜨지 않는다. 데이터는 d.decor 에 반죽 데이터와 함께 저장된다.
import * as THREE from 'three';
import { PENS, PEN_SIZES, PEN_COLORS, CREAM_COLORS, CREAM_R, dollopHeight, randomItem, rand, newDecorId, MAX_SPRINKLE, MAX_SUGAR } from '../render/decor.js';
import { BOARD_TOP } from '../render/world.js';
import { sfx } from '../audio/sfx.js';

const TOOLS = [
  { id: 'pen', kind: 'pen' }, { id: 'cream', kind: 'pen', pen: 'cream' }, { id: 'spatula', kind: 'pen', pen: 'spatula' },
  { id: 'candle', kind: 'item', label: '생일초', icon: '🕯️', gap: 0.3 },
  { id: 'strawberry', kind: 'item', label: '딸기', icon: '🍓', gap: 0.5 }, { id: 'chip', kind: 'item', label: '초코칩', icon: 'sw:#3B2316', gap: 0.26 },
  { id: 'blueberry', kind: 'item', label: '블루베리', icon: '🫐', gap: 0.24 },
  { id: 'sprinkle', kind: 'dust', label: '스프링클', icon: '🌈', n: 6 },
];
const byId = Object.fromEntries(TOOLS.map(t => [t.id, t]));
const dc = { penColor: 'choco', penSize: 'mid', creamColor: 'vanilla', startLen: 0, sel: 'pen', down: false, stroke: null, lastNdc: null, dust: null, lastItemP: null, lastP: null, undoBtn: null, capWarned: false, spat: null, spMoved: false, cream: null, still: 0, lastT: 0, speed: 0, k: 1, pend: null, hov: null };
const _p = new THREE.Vector3();
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const hitAt = (ctx, ndc) => ctx.engine.pick(ndc, [ctx.world.dough.mesh]);
// 판(케이크가 놓인 종이/판) 표면 인식: 가장 가까운 면을 고르므로 케이크에 가려진 판 영역에는 닿지 않고, 판 바깥(작업대)은 대상이 아니다. 판 가장자리 0.1 안쪽은 제외.
const PLATE_HALF = [2.25 - 0.1, 1.9 - 0.1];
const plateOK = (ctx, hit) => { const q = ctx.world.paper.worldToLocal(hit.point.clone()); return Math.abs(q.x) < PLATE_HALF[0] && Math.abs(q.y) < PLATE_HALF[1]; };
const surfOf = (ctx, hit) => (hit && hit.object === ctx.world.paper ? 'plate' : 'cake');
const penColor = t => PENS[t.pen || dc.penColor].color;
const penR = () => PEN_SIZES.find(s => s.id === dc.penSize).r;
const creamTone = () => CREAM_COLORS.find(c => c.id === dc.creamColor).color;
const ROWS = [['pen', 'cream', 'spatula', 'candle'], ['strawberry', 'chip', 'blueberry', 'sprinkle']];
// 선택한 도구의 옵션 줄(펜: 굵기·색, 생크림: 색). 다른 도구일 때도 자리는 남겨 화면이 흔들리지 않게
function drawOptions(el) {
  const chip = (attr, id, label, on, inner) => `<button type="button" class="opt${on ? ' sel' : ''}" data-${attr}="${id}" aria-label="${label}" aria-pressed="${on}" title="${label}">${inner}</button>`;
  const swatch = c => `<i class="sw" style="background:${c}"></i>`;
  el.style.visibility = dc.sel === 'pen' || dc.sel === 'cream' ? 'visible' : 'hidden';
  el.innerHTML = dc.sel === 'cream'
    ? `<div class="opt-group">${CREAM_COLORS.map(c => chip('creamcolor', c.id, c.name + ' 크림', c.id === dc.creamColor, swatch(c.color))).join('')}</div>`
    : `<div class="opt-group">${PEN_SIZES.map(s => chip('pensize', s.id, s.name, s.id === dc.penSize, `<i class="dot" style="width:${s.dot}px;height:${s.dot}px"></i>`)).join('')}</div><div class="opt-group">${PEN_COLORS.map(id => chip('pencolor', id, PENS[id].name, id === dc.penColor, swatch(PENS[id].color))).join('')}</div>`;
}
function footprintR(body) {
  const P = body.P, top = body.topo.top; let mx = 0, mz = 0, n = 0;
  for (let i = 0; i < body.topo.n; i++) if (top[i] && P[i * 3 + 1] > 0.03) { mx += P[i * 3]; mz += P[i * 3 + 2]; n++; }
  mx /= n || 1; mz /= n || 1; let r = 0.5;
  for (let i = 0; i < body.topo.n; i++) if (top[i] && P[i * 3 + 1] > 0.03) r = Math.max(r, Math.hypot(P[i * 3] - mx, P[i * 3 + 2] - mz));
  return r;
}
export const fitViewFor = (body, extra = 0.7) => Math.min(7, Math.max(3.4, footprintR(body) * 2.15 + extra));   // 빵이 화면을 크게 채우도록 여백을 작게

function endGesture(ctx) {
  if (dc.pend && dc.spat) spatulaSegment(ctx, dc.pend);                                                  // 아직 반영 못 한 마지막 이동분
  dc.pend = null; dc.hov = null;
  const d = ctx.state.dough; dc.cream = null; dc.still = 0;
  if (dc.spat && dc.lastC) ctx.world.decor.icing.settle(dc.lastC);                          // 칼날에 실려 있던 크림 내려놓기
  dc.lastC = null; dc.creams = null;
  if (dc.spat) { if (!dc.spMoved) { const i = d.decor.indexOf(dc.spat); if (i >= 0) d.decor.splice(i, 1); } dc.spat = null; dc.spMoved = false; }       // 아무것도 안 한 펴 바르기는 되돌리기 기록에서 제외
  if (dc.dust && dc.dust.items.length === 0) { const i = d.decor.indexOf(dc.dust); if (i >= 0) d.decor.splice(i, 1); }
  dc.stroke = null; dc.dust = null; dc.lastNdc = null; dc.lastItemP = null; dc.lastP = null; dc.lastPlate = false; dc.down = false; ctx.world.decor.hideBag();
}

// ── 펜: 표면 접촉점을 일정 간격으로 수집 (빠르게 움직여도 NDC 를 촘촘히 보간해 끊기지 않게) ──
function penPoint(ctx, hit) {
  const layer = ctx.world.decor, d = ctx.state.dough, tool = byId[dc.sel];
  const info = layer.hitInfo(hit), sk = info.plate ? 'plate' : 'cake';
  if (dc.stroke && dc.strokeSurf !== sk) { dc.stroke = null; dc.lastP = null; }                         // 케이크 ↔ 판 이동: 선을 분리(높이 차로 공중에 이어지지 않게)
  const bind = info.bind || { local: { p: arr3(info.p), n: arr3(info.n) } }, sf = layer.surface(bind, _p), p = sf.p; layer.showBag(p, sf.n, penColor(tool), false, ctx.engine.camera);      // 짤주머니가 접촉점을 따라 움직임
  if (!dc.stroke) {
    const e = { id: newDecorId(), kind: 'stroke', color: penColor(tool), r: penR(), pts: [bind], ver: 0, ...(sk === 'plate' ? { surf: 'plate' } : {}) };
    d.decor.push(e); dc.stroke = e; dc.strokeSurf = sk; dc.lastP = p.clone(); return;
  }
  if (dc.lastP.distanceTo(p) < Math.max(0.01, dc.stroke.r * 0.6)) return;
  dc.stroke.pts.push(bind); dc.stroke.ver++; dc.lastP.copy(p); sfx.hold('pen');
}
function penSegment(ctx, ndc) {
  const from = dc.lastNdc || ndc, dist = from.distanceTo(ndc), n = Math.max(1, Math.min(60, Math.ceil(dist / 0.006))), v = new THREE.Vector2();
  for (let s = 1; s <= n; s++) {
    v.lerpVectors(from, ndc, s / n);
    const hit = pickAll(ctx, v);
    if (hit) penPoint(ctx, hit); else { dc.stroke = null; ctx.world.decor.hideBag(); }        // 빵 밖으로 나가면 선을 끊고, 다시 들어오면 새 선
  }
  dc.lastNdc = ndc.clone();
}

// ── 생크림: 눌러서 도폴, 길게 눌러 쌓기, 드래그로 줄 짜기. 빵 표면 또는 이미 짠 크림 위에 짠다 ──
const pickAll = (ctx, ndc) => { const h = ctx.engine.pick(ndc, [ctx.world.dough.mesh, ctx.world.paper, ...ctx.world.decor.creamMeshes(dc.cream ? dc.cream.id : -1)]); return h && h.object === ctx.world.paper && !plateOK(ctx, h) ? null : h; };      // 지금 짜고 있는 크림 자신은 제외(자기 위로 타고 올라가지 않게)
function creamPoint(ctx, ndc) {
  const hit = pickAll(ctx, ndc); if (!hit) return null; const layer = ctx.world.decor, info = layer.hitInfo(hit);
  if (info.onCream) {                                              // 크림 위: 깍지 골의 면 법선 대신 아래 표면 법선을 주로 따라 급회전·뒤집힘 방지
    const s = layer.icing.surf, c = s.closest(info.p.x, info.p.y, info.p.z, 0.15), n = s.normalAt(c.tri, c.b, [0, 0, 0]), under = new THREE.Vector3(...n);
    info.onTube = hit.object !== layer.icing.mesh; info.n = info.onTube ? under.lerp(info.n, 0.3).normalize() : under;
  }
  if (info.n.y < -0.2) return null; return info;       // info.plate: 판 위
}
const arr3 = v => [+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)];
// 짤주머니 끝 = 크림이 실제로 나오는 위치. 오래 눌러 쌓일수록(도폴 높이) 끝도 같이 올라간다.
function creamBagShow(ctx, e) {
  const info = dc.lastInfo; if (!info) return; let lift = 0; if (e) { const q = e.pts[e.pts.length - 1]; lift = e.pts.length < 3 ? dollopHeight(q.k) : CREAM_R * q.k * 1.5; }
  ctx.world.decor.showBag(info.p, info.n, creamTone(), true, ctx.engine.camera, lift);
}
function creamAdd(ctx, info) {
  const layer = ctx.world.decor, e = dc.cream; dc.lastInfo = info; creamBagShow(ctx, e);
  if (e && !!e.surf !== !!info.plate) { dc.cream = null; return creamAdd(ctx, info); }             // 케이크 ↔ 판: 크림 줄을 분리
  if (!e) { const ne = { id: newDecorId(), kind: 'cream', color: creamTone(), pts: [{ p: arr3(info.p), n: arr3(info.n), k: 1, ...(info.onTube ? { on: 1 } : {}) }], ver: 0, ...(info.plate ? { surf: 'plate' } : {}) }; ctx.state.dough.decor.push(ne); dc.cream = ne; dc.lastP = info.p.clone(); dc.k = 1; sfx.hold('cream'); return; }
  if (dc.lastP.distanceTo(info.p) < 0.04) return;
  const kT = Math.min(1.5, Math.max(0.7, 1.65 - 0.3 * dc.speed)); dc.k += (kT - dc.k) * 0.45;           // 빠르게 움직이면 얇게, 천천히 움직이면 두껍게
  e.pts.push({ p: arr3(info.p), n: arr3(info.n), k: +dc.k.toFixed(3), ...(info.onTube ? { on: 1 } : {}) }); e.ver++; dc.lastP.copy(info.p); sfx.hold('cream', Math.min(1.15, 0.6 + dc.speed * 0.3));      // 빠르게 짤수록 조금 크게
}
function creamSegment(ctx, ndc) {
  const from = dc.lastNdc || ndc, n = Math.max(1, Math.min(60, Math.ceil(from.distanceTo(ndc) / 0.008))), v = new THREE.Vector2(), now = performance.now(), dtE = Math.max(0.008, (now - dc.lastT) / 1000); let moved = 0, prev = dc.lastP ? dc.lastP.clone() : null;
  for (let s = 1; s <= n; s++) {
    v.lerpVectors(from, ndc, s / n); const info = creamPoint(ctx, v);
    if (!info) { dc.cream = null; ctx.world.decor.hideBag(); prev = null; continue; }                  // 빵 밖으로 나가면 끊기고, 다시 들어오면 새로 시작
    if (prev) moved += prev.distanceTo(info.p); prev = info.p.clone(); creamAdd(ctx, info);
  }
  dc.speed += (moved / dtE - dc.speed) * 0.5; dc.lastT = now; dc.lastNdc = ndc.clone(); if (moved > 0.004) dc.still = 0;
}

// ── 스패츌러: 헤드가 실제로 지나간 곳만 누르고 밀어 편다(짜 놓은 크림은 닿은 부분만 변형, 부피 보존). 선택·클릭·이동만으로는 아무것도 바뀌지 않는다 ──
//  접촉점은 항상 "케이크·판 표면" 위의 점이다. 윗면·모서리·옆면·판 모두 같은 3D 방식으로 계산한다
function spatulaStart(ctx, ndc) {
  const layer = ctx.world.decor, d = ctx.state.dough; layer.icing.setBase(ctx.world.dough, ctx.world.paper); layer.sync(d.decor);
  const entry = { id: newDecorId(), kind: 'icing', before: layer.icing.snapshot(), ver: 0, kBefore: {} }; d.decor.push(entry); dc.spat = entry; dc.spMoved = false; dc.lastP = null; dc.lastC = null; dc.lastNdc = ndc.clone();
  dc.creams = layer.creamStates(d.decor);
  spatulaSegment(ctx, ndc, true);
}
// 화면 한 점 → 표면 접촉점. 케이크가 잡히면 그 점, 아니면 보이는 크림 아래의 표면점, 그 밖에는 판
function contactAt(ctx, ndc) {
  const layer = ctx.world.decor; let hit = hitAt(ctx, ndc);
  if (!hit) {
    const ph = ctx.engine.pick(ndc, [ctx.world.paper]), plate = ph && plateOK(ctx, ph) ? ph : null, ch = ctx.engine.pick(ndc, layer.creamMeshes());
    if (ch && (!plate || ch.distance < plate.distance - 0.04)) {
      const s = layer.icing.surf, q = ctx.world.dough.group.worldToLocal(ch.point.clone()), c = s.closest(q.x, q.y, q.z, 0.15);
      return { p: new THREE.Vector3(c.x, c.y, c.z), n: new THREE.Vector3(...s.normalAt(c.tri, c.b, [0, 0, 0])) };
    }
    hit = plate;
  }
  if (!hit) return null; const info = layer.hitInfo(hit); return { p: info.p, n: info.n };
}
const spatTargets = ctx => [ctx.world.dough.mesh, ctx.world.paper, ...ctx.world.decor.creamMeshes()];
// 도구 배치(변형 없음)
function spatulaPlace(ctx, ndc) {
  const layer = ctx.world.decor, c = contactAt(ctx, ndc);
  if (!c) { layer.hideBag(); return null; }
  layer.placeSpatula(c.p, c.n, ctx.engine.camera, spatTargets(ctx)); return c;
}
function spatulaSegment(ctx, ndc, first = false) {
  const layer = ctx.world.decor, ic = layer.icing, from = first ? ndc : (dc.lastNdc || ndc), n = Math.max(1, Math.min(60, Math.ceil(from.distanceTo(ndc) / 0.015))), v = new THREE.Vector2();
  let moved = false, rubbed = 0;
  for (let s = 1; s <= n; s++) {
    v.lerpVectors(from, ndc, s / n); const c = contactAt(ctx, v);
    if (!c) { dc.lastP = null; continue; }
    if (!dc.lastP) { dc.lastP = c.p.clone(); continue; }
    const dir = c.p.clone().sub(dc.lastP), dist = dir.length();
    if (dist < 0.03) continue;                                                        // 이동량이 쌓였을 때만 변형(클릭·미세한 떨림은 변형하지 않음)
    if (dist > 0.5) { dc.lastP.copy(c.p); continue; }                                  // 가려진 곳을 건너뛴 경우(케이크 ↔ 판)
    dir.addScaledVector(c.n, -dir.dot(c.n)); if (dir.lengthSq() < 1e-6) { dc.lastP.copy(c.p); continue; } dir.normalize();
    const axis = layer.spatulaAxis(c.n, ctx.engine.camera), a = ic.press(dc.creams, c.p, c.n, axis, dist), b = ic.stroke(c.p, c.n, dir, axis, dist);
    if (a || b) { dc.spMoved = true; moved = true; rubbed += dist; }
    dc.lastP.copy(c.p); dc.lastC = c.p.clone();
  }
  if (moved) {
    sfx.play('spread', Math.min(1.15, 0.5 + rubbed * 3));
    for (const cr of dc.creams) if (cr.touched) { if (!(cr.e.id in dc.spat.kBefore)) dc.spat.kBefore[cr.e.id] = cr.e.k ? cr.e.k.slice() : null; cr.e.k = cr.k; }
    ic.dirty = true; ic.flush(); layer.applyPress(ctx.state.dough.decor);                       // 눌린 모양을 바로 반영한 뒤 그 위에 도구를 올린다
  }
  dc.lastNdc = ndc.clone(); spatulaPlace(ctx, ndc);
}
// ── 토핑: 표면 법선에 맞춰 세움. 옆면(거의 수직)·허공에는 놓지 않는다 ──
// 딸기끼리 겹쳐 찌그러져 보이지 않게: 너무 가까우면 옆으로 밀어 놓을 자리를 찾는다. 자리가 없으면 null
const BERRY_GAP = 0.31;
function spreadBerry(ctx, info) {
  const layer = ctx.world.decor, group = ctx.world.dough.group;
  for (let k = 0; k < 5; k++) {
    let near = null, nd = BERRY_GAP - 0.01;
    for (const e of ctx.state.dough.decor) { if (e.type !== 'strawberry') continue; const rec = layer.map.get(e.id); if (!rec) continue; const q = rec.obj.position, dist = Math.hypot(info.p.x - q.x, info.p.z - q.z); if (dist < nd && Math.abs(info.p.y - q.y) < 0.6) { nd = dist; near = q; } }
    if (!near) return info;
    let ux = info.p.x - near.x, uz = info.p.z - near.z, l = Math.hypot(ux, uz); if (l < 1e-3) { ux = 0; uz = 1; l = 1; }
    group.updateMatrixWorld(true); const ray = ctx.engine.ray;
    ray.set(group.localToWorld(new THREE.Vector3(near.x + ux / l * BERRY_GAP, info.p.y + 1.5, near.z + uz / l * BERRY_GAP)), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObjects([ctx.world.dough.mesh, ctx.world.paper, ...layer.creamMeshes()], false)[0];
    if (!hit || (hit.object === ctx.world.paper && !plateOK(ctx, hit))) return null; info = layer.hitInfo(hit);
  }
  return null;
}
function placeItem(ctx, ndc, tool, spacing) {
  const hit = pickAll(ctx, ndc); if (!hit) return false;
  const layer = ctx.world.decor, d = ctx.state.dough; let info = layer.hitInfo(hit);
  if (info.n.y < (info.onCream ? 0.1 : 0.3)) return false;
  if (spacing && dc.lastItemP && dc.lastItemP.distanceTo(info.p) < spacing) return false;
  dc.lastItemP = info.p.clone();
  if (tool.id === 'strawberry') { info = spreadBerry(ctx, info); if (!info) return false; if (info.n.y < (info.onCream ? 0.1 : 0.3)) return false; }
  const base = info.bind ? { bind: info.bind } : { local: { p: arr3(info.p), n: arr3(info.n) } };
  const it = { id: newDecorId(), kind: 'item', type: tool.id, ...base, ...randomItem(tool.id), ver: 0, ...(info.plate ? { surf: 'plate' } : {}) };
  if (tool.id === 'strawberry') {                                  // 딸기 방향 확정: 외곽선(하트·별·자유 모양 포함)에서 가장 가까운 쪽이 바깥, 가장자리일수록 더 기운다. 중앙은 끝이 화면 앞을 향해 비스듬히 서서 옆모습이 보인다. 이후 불변
    const ei = layer.icing.edgeInfo(info.p.x, info.p.z), f = 1 - sstep(0.22, 0.8, ei.dist);
    if (info.plate) { const l = Math.hypot(info.p.x - layer.icing.cen[0], info.p.z - layer.icing.cen[1]) || 1; it.out = [+((info.p.x - layer.icing.cen[0]) / l).toFixed(4), +((info.p.z - layer.icing.cen[1]) / l).toFixed(4)]; it.tilt = 0.9; }       // 판 위: 케이크 중심에서 바깥쪽을 향해 일정하게
    else {
      const az = ctx.engine.camera.position, fx = az.x, fz = az.z, fl = Math.hypot(fx, fz) || 1, k = sstep(0.04, 0.3, f);      // 중앙(k=0)은 지금 보는 쪽, 가장자리(k=1)는 바깥쪽
      let ox = ei.ox * k + fx / fl * (1 - k), oz = ei.oz * k + fz / fl * (1 - k), ol = Math.hypot(ox, oz); if (ol < 0.2) { ox = ei.ox; oz = ei.oz; ol = 1; }
      it.out = [+(ox / ol).toFixed(4), +(oz / ol).toFixed(4)]; it.tilt = +(0.65 + 0.3 * f).toFixed(3);
    }
  }
  d.decor.push(it); sfx.play('pop');
  if (tool.id === 'chip') {                                        // 초코칩은 한 번에 작은 무리로 (자연스러운 분포)
    for (const [ox, oy] of [[0.03, 0.014], [-0.022, 0.03]]) {
      const h2 = pickAll(ctx, new THREE.Vector2(ndc.x + ox, ndc.y + oy)); if (!h2) continue;
      const i2 = layer.hitInfo(h2); if (i2.n.y < (i2.onCream ? 0.1 : 0.3)) continue;
      d.decor.push({ id: newDecorId(), kind: 'item', type: 'chip', ...(i2.bind ? { bind: i2.bind } : { local: { p: arr3(i2.p), n: arr3(i2.n) } }), ...randomItem('chip'), ver: 0, ...(i2.plate ? { surf: 'plate' } : {}) });
    }
  }
  return true;
}

// ── 스프링클/슈가: 터치·드래그 주변 화면 반경의 점들을 레이캐스트해서 표면에 닿은 곳에만 뿌림 ──
// 크림 위의 한 점 바로 아래에 있는 케이크/판 표면
function underCream(ctx, point) {
  const ray = ctx.engine.ray; ray.set(_p.set(point.x, point.y + 0.5, point.z), new THREE.Vector3(0, -1, 0));
  return ray.intersectObjects([ctx.world.dough.mesh, ctx.world.paper], false)[0] || null;
}
function dustAt(ctx, ndc, tool, count) {
  const d = ctx.state.dough, layer = ctx.world.decor, cnt = layer.counts(), asp = ctx.engine.camera.aspect, e = dc.dust;
  const cap = tool.id === 'sprinkle' ? MAX_SPRINKLE : MAX_SUGAR, have = tool.id === 'sprinkle' ? cnt.sprinkle : cnt.sugar;
  if (have + e.items.length >= cap) { if (!dc.capWarned) { dc.capWarned = true; ctx.ui.toast('더 뿌릴 수 없어요'); } return; }
  const v = new THREE.Vector2(), R = 0.055;
  for (let k = 0; k < count; k++) {
    const a = rand(0, 6.283), r = Math.sqrt(Math.random()) * R; v.set(ndc.x + Math.cos(a) * r / Math.max(0.6, asp), ndc.y + Math.sin(a) * r);
    let hit = ctx.engine.pick(v, [ctx.world.dough.mesh, ctx.world.paper, ...layer.creamMeshes()]); if (!hit) continue;
    if (hit.object !== ctx.world.paper && hit.object !== ctx.world.dough.mesh) { hit = underCream(ctx, hit.point); if (!hit) continue; }      // 손가락이 크림 위: 그 아래 표면에 기록(표시는 크림 위)
    if (hit.object === ctx.world.paper) { if (!plateOK(ctx, hit)) continue; const pi = layer.hitInfo(hit); e.items.push({ bind: { local: { p: arr3(pi.p), n: arr3(pi.n) } }, surf: 'plate', yaw: rand(0, 6.283), ci: Math.floor(Math.random() * 6), scale: rand(0.7, 1.3) }); continue; }
    e.items.push({ bind: layer.bindHit(hit), yaw: rand(0, 6.283), ci: Math.floor(Math.random() * 6), scale: rand(0.7, 1.3) });
  }
  e.ver++; sfx.play('sprinkle');
}
function dustStroke(ctx, ndc, tool) {
  const from = dc.lastNdc || ndc, n = Math.max(1, Math.min(8, Math.ceil(from.distanceTo(ndc) / 0.03))), v = new THREE.Vector2();
  for (let s = 1; s <= n; s++) { v.lerpVectors(from, ndc, s / n); dustAt(ctx, v, tool, Math.ceil(tool.n / 2)); }
  dc.lastNdc = ndc.clone();
}

// ── 시점: 케이크와 판의 중심을 기준으로 두 손가락/우클릭으로 자유 회전 ──
const COARSE = window.matchMedia('(pointer: coarse)').matches;      // 터치 기기 안내 문구 구분
function startView(ctx) {
  const wide = ctx.engine.camera.aspect > 1.15, fitW = Math.max(4.1, fitViewFor(ctx.state.dough.body)) * (wide ? 0.84 : 1);      // 케이크 주변 판도 충분히 보이게(케이크가 너무 작아지지 않는 선)
  return { look: [0, 0.2, 0.2], pitch: 60, az: 0, fitW };
}

export const decorateStage = {
  id: 'decorate', name: '꾸미기', zoom: true, freeOrbit: true, title: '마음대로 꾸며보세요',
  view: { look: [0, 0.2, 0.2], pitch: 60, fitW: 6.2 },
  layout: { bowl: false, mix: false, paper: true },
  hint: () => (COARSE ? '두 손가락으로 화면을 돌려보세요' : '우클릭 드래그로 화면을 돌려보세요'),
  meters: () => [],
  noReset: true,                                                      // 되돌리기/초기화가 있으므로 '다시하기' 버튼은 숨김
  canNext: () => true, nextLabel: '완성 →',
  resetFields: ctx => { ctx.state.dough.decor = []; },

  enter(ctx) {
    const d = ctx.state.dough; dc.sel = dc.sel || 'pen'; endGesture(ctx); dc.capWarned = false;
    ctx.world.dough.group.rotation.y = 0; ctx.world.decor.icing.setBase(ctx.world.dough, ctx.world.paper);       // 크림이 올라가는 표면(케이크 전체 + 판)
    ctx.world.decor.plate = ctx.world.paper;                                                                          // 판 표면도 꾸미기 대상
    ctx.engine.setView(startView(ctx));
    ctx.ui.setPanel(el => {
      const opts = document.createElement('div'); opts.id = 'deco-opts'; drawOptions(opts);
      opts.addEventListener('click', ev => { const b = ev.target.closest('.opt'); if (!b) return; const d = b.dataset; if (d.pensize) dc.penSize = d.pensize; if (d.pencolor) dc.penColor = d.pencolor; if (d.creamcolor) dc.creamColor = d.creamcolor; drawOptions(opts); });
      const mkRow = tools => {
        const row = document.createElement('div'); row.className = 'ing-grid deco';
        for (const t of tools) {
          const b = document.createElement('button'); b.type = 'button'; b.className = 'ing'; const name = t.id === 'pen' ? '펜' : t.id === 'cream' ? '생크림' : t.id === 'spatula' ? '스패츌러' : t.label; b.dataset.tool = t.id; b.title = name;
          const icon = t.kind === 'pen' ? `<i class="sw" style="background:${penColor(t)}"></i>` : t.icon.startsWith('sw:') ? `<i class="sw chip" style="background:${t.icon.slice(3)}"></i>` : `<span class="ic">${t.icon}</span>`;
          b.innerHTML = `${icon}<span class="nm">${name}</span>`;
          b.addEventListener('click', () => { dc.sel = t.id; ctx.world.decor.hideBag(); drawOptions(opts); }); row.appendChild(b);      // 도구 선택은 장착만
        }
        return row;
      };
      el.append(opts, ...ROWS.map(ids => mkRow(ids.map(id => byId[id]))));
    });
    ctx.ui.setToolButtons([
      { id: 'dc-undo', label: '↶', title: '되돌리기', onClick: () => { endGesture(ctx); const dd = ctx.state.dough, e = dd.decor.pop(); if (e && e.kind === 'icing') ctx.world.decor.undoIcing(e, dd.decor); } },
      { id: 'dc-clear', label: '🗑', title: '모두 지우기', onClick: () => { endGesture(ctx); ctx.state.dough.decor = []; } },
    ]);
  },
  exit(ctx) { endGesture(ctx); ctx.world.wall.visible = true; ctx.engine.setFree(false); ctx.engine.resetOrbit(); },      // 결과 화면은 기존 3/4 시점에서 시작
  update(dt, ctx) {
    // 스패츌러는 마우스 이벤트 수와 상관없이 화면 한 장에 한 번만 계산한다(렉 방지)
    if (dc.pend) { const q = dc.pend; dc.pend = null; if (dc.spat) spatulaSegment(ctx, q); }
    else if (dc.hov) { const q = dc.hov; dc.hov = null; if (!dc.down && dc.sel === 'spatula') spatulaPlace(ctx, q); }
    ctx.world.wall.visible = false;                                     // 360도 회전: 뒷벽이 카메라를 가리거나 갑자기 나타나지 않게
    document.querySelectorAll('#panel [data-tool]').forEach(b => b.classList.toggle('has', b.dataset.tool === dc.sel));
    for (const [id, c] of [['pen', PENS[dc.penColor].color], ['cream', creamTone()]]) { const sw = document.querySelector(`#panel [data-tool="${id}"] .sw`); if (sw) sw.style.background = c; }      // 도구 아이콘에 지금 색 표시
    const u = document.getElementById('dc-undo'), c = document.getElementById('dc-clear'), empty = ctx.state.dough.decor.length === 0;
    if (u) u.disabled = empty; if (c) c.disabled = empty;
    if (dc.down && dc.cream) {                                             // 누른 채 멈춰 있으면 같은 자리에 크림이 위로 쌓인다
      dc.still += dt; if (dc.still > 0.08) { const pts = dc.cream.pts, q = pts[pts.length - 1]; if (q.k < 2.5) { q.k = +Math.min(2.5, q.k + dt * 0.95).toFixed(3); dc.cream.ver++; sfx.hold('cream', 0.7); } creamBagShow(ctx, dc.cream); }
    }
  },

  pointer: {
    orbitStart(ctx) { dc.hov = null; ctx.world.decor.hideBag(); },      // 회전하는 동안 도구는 치운다
    hover(ctx, e) { if (dc.sel === 'spatula') dc.hov = ctx.engine.ndc(e); },        // 누르지 않고 움직이면 도구만 따라간다
    down(ctx, e) {
      const t = byId[dc.sel], ndc = ctx.engine.ndc(e); dc.startLen = ctx.state.dough.decor.length; dc.down = true; dc.lastNdc = ndc.clone(); dc.stroke = null; dc.lastItemP = null;
      if (t.id === 'cream') { dc.lastT = performance.now(); dc.speed = 0; dc.still = 0; const info = creamPoint(ctx, ndc); if (info) creamAdd(ctx, info); }
      else if (t.id === 'spatula') spatulaStart(ctx, ndc);
      else if (t.kind === 'pen') { const hit = pickAll(ctx, ndc); if (hit) penPoint(ctx, hit); }
      else if (t.kind === 'item') { placeItem(ctx, ndc, t, 0); }
      else { dc.dust = { id: newDecorId(), kind: 'dust', type: t.id, items: [], ver: 0 }; ctx.state.dough.decor.push(dc.dust); dustAt(ctx, ndc, t, t.n * 2); }
    },
    move(ctx, e) {
      if (!dc.down) return; const t = byId[dc.sel];
      const evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || []; const list = evs.length ? evs : [e];
      if (t.id === 'spatula') { dc.pend = ctx.engine.ndc(list[list.length - 1]); return; }                  // 최신 위치만 기억하고 계산은 update 에서
      for (const ev of list) {
        const ndc = ctx.engine.ndc(ev);
        if (t.id === 'cream') creamSegment(ctx, ndc);
        else if (t.kind === 'pen') penSegment(ctx, ndc);
        else if (t.kind === 'item') placeItem(ctx, ndc, t, t.gap);
        else dustStroke(ctx, ndc, t);
      }
    },
    up(ctx, e) { endGesture(ctx); if (dc.sel === 'spatula' && e && e.pointerType === 'mouse') spatulaPlace(ctx, ctx.engine.ndc(e)); },
    cancel(ctx) { if (!dc.down) return; dc.pend = null; const d = ctx.state.dough; while (d.decor.length > dc.startLen) { const e = d.decor.pop(); if (e.kind === 'icing') ctx.world.decor.undoIcing(e, d.decor); } endGesture(ctx); },   // 멀티터치(핀치) 시작 시 이번 제스처로 생긴 장식 제거
  },
};
void BOARD_TOP;
