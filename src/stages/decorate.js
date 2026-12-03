// 꾸미기: 구워진 빵 표면에 3D 펜(초콜릿 튜브)·토핑·스프링클·슈가파우더를 올린다.
// 모든 장식은 레이캐스트로 얻은 "빵 표면 위의 점"에만 생기므로 허공에 뜨지 않는다. 데이터는 d.decor 에 반죽 데이터와 함께 저장된다.
import * as THREE from 'three';
import { PENS, PEN_R, CREAM_R, randomItem, rand, newDecorId, MAX_SPRINKLE, MAX_SUGAR } from '../render/decor.js';
import { BOARD_TOP } from '../render/world.js';

const TOOLS = [
  { id: 'choco', kind: 'pen', pen: 'choco' }, { id: 'strawberryPen', kind: 'pen', pen: 'strawberryPen' },
  { id: 'cream', kind: 'pen', pen: 'cream' }, { id: 'spatula', kind: 'pen', pen: 'spatula' },
  { id: 'strawberry', kind: 'item', label: '딸기', icon: '🍓', gap: 0.5 }, { id: 'chip', kind: 'item', label: '초코칩', icon: 'sw:#3B2316', gap: 0.26 },
  { id: 'blueberry', kind: 'item', label: '블루베리', icon: '🫐', gap: 0.24 },
  { id: 'sprinkle', kind: 'dust', label: '스프링클', icon: '🌈', n: 6 },
];
const byId = Object.fromEntries(TOOLS.map(t => [t.id, t]));
const dc = { startLen: 0, sel: 'choco', down: false, stroke: null, lastNdc: null, dust: null, lastItemP: null, lastP: null, undoBtn: null, capWarned: false, spat: null, spMoved: false, cream: null, still: 0, lastT: 0, speed: 0, k: 1, pend: null, hov: null };
const _p = new THREE.Vector3();
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const hitAt = (ctx, ndc) => ctx.engine.pick(ndc, [ctx.world.dough.mesh]);
// 판(케이크가 놓인 종이/판) 표면 인식: 가장 가까운 면을 고르므로 케이크에 가려진 판 영역에는 닿지 않고, 판 바깥(작업대)은 대상이 아니다. 판 가장자리 0.1 안쪽은 제외.
const PLATE_HALF = [2.25 - 0.1, 1.9 - 0.1];
const plateOK = (ctx, hit) => { const q = ctx.world.paper.worldToLocal(hit.point.clone()); return Math.abs(q.x) < PLATE_HALF[0] && Math.abs(q.y) < PLATE_HALF[1]; };
const surfOf = (ctx, hit) => (hit && hit.object === ctx.world.paper ? 'plate' : 'cake');
const penColor = t => PENS[t.pen].color;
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
  if (dc.spat && dc.lastC) ctx.world.decor.icing.settle(dc.lastC.x, dc.lastC.z, dc.creams);                          // 칼날에 실려 있던 크림 내려놓기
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
    const e = { id: newDecorId(), kind: 'stroke', color: penColor(tool), r: PEN_R, pts: [bind], ver: 0, ...(sk === 'plate' ? { surf: 'plate' } : {}) };
    d.decor.push(e); dc.stroke = e; dc.strokeSurf = sk; dc.lastP = p.clone(); return;
  }
  if (dc.lastP.distanceTo(p) < 0.03) return;
  dc.stroke.pts.push(bind); dc.stroke.ver++; dc.lastP.copy(p);
}
function penSegment(ctx, ndc) {
  const from = dc.lastNdc || ndc, dist = from.distanceTo(ndc), n = Math.max(1, Math.min(60, Math.ceil(dist / 0.01))), v = new THREE.Vector2();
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
  const hit = pickAll(ctx, ndc); if (!hit) return null; const info = ctx.world.decor.hitInfo(hit); if (!info.onCream && info.n.y < 0.2) return null; return info;       // info.plate: 판 위
}
const arr3 = v => [+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)];
// 짤주머니 끝 = 크림이 실제로 나오는 위치. 오래 눌러 쌓일수록(도폴 높이) 끝도 같이 올라간다.
function creamBagShow(ctx, e) {
  const info = dc.lastInfo; if (!info) return; let lift = 0; if (e) { const q = e.pts[e.pts.length - 1]; lift = e.pts.length < 3 ? CREAM_R * (0.4 + (1.5 + 3.2 * (q.k - 1)) * 0.85) : CREAM_R * q.k * 0.9; }
  ctx.world.decor.showBag(info.p, info.n, '#fff', true, ctx.engine.camera, lift);
}
function creamAdd(ctx, info) {
  const layer = ctx.world.decor, e = dc.cream; dc.lastInfo = info; creamBagShow(ctx, e);
  if (e && !!e.surf !== !!info.plate) { dc.cream = null; return creamAdd(ctx, info); }             // 케이크 ↔ 판: 크림 줄을 분리
  if (!e) { const ne = { id: newDecorId(), kind: 'cream', pts: [{ p: arr3(info.p), n: arr3(info.n), k: 1 }], ver: 0, ...(info.plate ? { surf: 'plate' } : {}) }; ctx.state.dough.decor.push(ne); dc.cream = ne; dc.lastP = info.p.clone(); dc.k = 1; return; }
  if (dc.lastP.distanceTo(info.p) < 0.04) return;
  const kT = Math.min(1.5, Math.max(0.7, 1.65 - 0.3 * dc.speed)); dc.k += (kT - dc.k) * 0.45;           // 빠르게 움직이면 얇게, 천천히 움직이면 두껍게
  e.pts.push({ p: arr3(info.p), n: arr3(info.n), k: +dc.k.toFixed(3) }); e.ver++; dc.lastP.copy(info.p);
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
function spatulaStart(ctx, ndc) {
  const layer = ctx.world.decor, d = ctx.state.dough; layer.icing.setBase(ctx.world.dough); layer.sync(d.decor);
  const entry = { id: newDecorId(), kind: 'icing', before: layer.icing.snapshot(), ver: 0, flatBefore: {} }; d.decor.push(entry); dc.spat = entry; dc.spMoved = false; dc.lastP = null; dc.lastC = null; dc.lastNdc = ndc.clone();
  dc.creams = layer.creamStates(d.decor);
  spatulaSegment(ctx, ndc, true);
}
const spatTargets = ctx => [ctx.world.dough.mesh, ctx.world.paper, ...ctx.world.decor.creamMeshes()];
// 도구 배치(변형 없음): 케이크 → 판 순서로 접촉점을 찾는다. 반환: { info, plate } 또는 null
function spatulaPlace(ctx, ndc) {
  const layer = ctx.world.decor; let hit = hitAt(ctx, ndc), plate = false;                 // 위치는 빵 표면 기준(쌓인 크림 더미에 맞으면 시차로 xz 가 흔들리므로 제외)
  if (!hit) { const ph = ctx.engine.pick(ndc, [ctx.world.paper]); if (ph && plateOK(ctx, ph)) { hit = ph; plate = true; } }      // 케이크에 닿지 않으면 판(케이크에 가려진 곳은 위에서 케이크가 잡힌다)
  if (!hit) { layer.hideBag(); return null; }
  const info = layer.hitInfo(hit), axis = layer.placeSpatula(info.p, info.n, ctx.engine.camera, spatTargets(ctx));
  return { info, plate, axis };
}
// 판 위의 크림: 칼날이 지나가는 자리의 크림이 진행 방향으로 밀려가며 납작해진다(별도 두께 높이장 없이 크림 줄기 자체를 이동·평탄화).
function plateSmear(ctx, info, dx, dz) {
  const d = ctx.state.dough; let any = false;
  for (const e of d.decor) {
    if (e.kind !== 'cream' || e.surf !== 'plate' || e.absorbedBy) continue; let best = 9; for (const q of e.pts) best = Math.min(best, Math.hypot(q.p[0] - info.p.x, q.p[2] - info.p.z)); if (best > 0.3) continue;
    if (dc.spat && !dc.spat.smear) dc.spat.smear = {}; if (dc.spat && !dc.spat.smear[e.id]) dc.spat.smear[e.id] = JSON.parse(JSON.stringify(e.pts));
    const w = 1 - best / 0.3, f = w * w * (3 - 2 * w);
    for (const q of e.pts) { q.p[0] = +(q.p[0] + dx * f * 0.9).toFixed(4); q.p[2] = +(q.p[2] + dz * f * 0.9).toFixed(4); q.k = +Math.max(0.55, q.k * (1 - 0.18 * f)).toFixed(3); }
    e.ver++; any = true;
  }
  return any;
}
function spatulaSegment(ctx, ndc, first = false) {
  const layer = ctx.world.decor, from = first ? ndc : (dc.lastNdc || ndc), n = Math.max(1, Math.min(60, Math.ceil(from.distanceTo(ndc) / 0.015))), v = new THREE.Vector2();
  let moved = false;
  for (let s = 1; s <= n; s++) {
    v.lerpVectors(from, ndc, s / n); const hit = hitAt(ctx, v);
    if (!hit) {
      const ph = ctx.engine.pick(v, [ctx.world.paper]);
      if (ph && plateOK(ctx, ph)) {
        const pi = layer.hitInfo(ph);
        if (dc.lastP && dc.lastPlate) { const dx = pi.p.x - dc.lastP.x, dz = pi.p.z - dc.lastP.z; if (Math.hypot(dx, dz) >= 0.03) { if (plateSmear(ctx, pi, dx, dz)) dc.spMoved = true; dc.lastP.copy(pi.p); } } else dc.lastP = pi.p.clone();
        dc.lastPlate = true; continue;
      }
      dc.lastP = null; dc.lastPlate = false; continue;
    }
    if (dc.lastPlate) { dc.lastP = null; dc.lastPlate = false; }
    const info = layer.hitInfo(hit);
    if (!dc.lastP) { dc.lastP = info.p.clone(); continue; }
    const dx = info.p.x - dc.lastP.x, dz = info.p.z - dc.lastP.z, dist = Math.hypot(dx, dz);
    if (dist < 0.03) continue;                                                        // 이동량이 쌓였을 때만 변형(클릭·미세한 떨림은 변형하지 않음)
    const axis = layer.spatulaAxis(info.n, ctx.engine.camera);
    if (layer.icing.stroke(info.p.x, info.p.z, dx / dist, dz / dist, axis.x, axis.z, dc.creams)) { dc.spMoved = true; moved = true; }
    layer.icing.streak(dc.lastP, info.p); dc.lastP.copy(info.p); dc.lastC = info.p.clone();
  }
  if (moved) {
    for (const cr of dc.creams) if (cr.touched) { if (!(cr.e.id in dc.spat.flatBefore)) dc.spat.flatBefore[cr.e.id] = cr.e.flat || null; cr.e.flat = cr.flat; }
    layer.icing.flush(); layer.applyPress(ctx.state.dough.decor);                       // 눌린 모양을 바로 반영한 뒤 그 위에 도구를 올린다
  }
  dc.lastNdc = ndc.clone(); spatulaPlace(ctx, ndc);
}
// ── 토핑: 표면 법선에 맞춰 세움. 옆면(거의 수직)·허공에는 놓지 않는다 ──
function placeItem(ctx, ndc, tool, spacing) {
  const hit = pickAll(ctx, ndc); if (!hit) return false;
  const layer = ctx.world.decor, d = ctx.state.dough, info = layer.hitInfo(hit);
  if (info.n.y < (info.onCream ? 0.1 : 0.3)) return false;
  if (spacing && dc.lastItemP && dc.lastItemP.distanceTo(info.p) < spacing) return false;
  dc.lastItemP = info.p.clone();
  const base = info.bind ? { bind: info.bind } : { local: { p: arr3(info.p), n: arr3(info.n) } };
  const it = { id: newDecorId(), kind: 'item', type: tool.id, ...base, ...randomItem(tool.id), ver: 0, ...(info.plate ? { surf: 'plate' } : {}) };
  if (tool.id === 'strawberry') {                                  // 딸기 방향 확정: 외곽선(하트·별·자유 모양 포함)에서 가장 가까운 쪽이 바깥, 가장자리일수록 눕고 중앙은 직립. 이후 불변
    const ei = layer.icing.edgeInfo(info.p.x, info.p.z), f = 1 - sstep(0.22, 0.8, ei.dist);
    if (info.plate) { const l = Math.hypot(info.p.x - layer.icing.cen[0], info.p.z - layer.icing.cen[1]) || 1; it.out = [+((info.p.x - layer.icing.cen[0]) / l).toFixed(4), +((info.p.z - layer.icing.cen[1]) / l).toFixed(4)]; it.tilt = 0.3; }       // 판 위: 케이크 중심에서 바깥쪽을 향해 일정하게
    else { it.out = [+ei.ox.toFixed(4), +ei.oz.toFixed(4)]; it.tilt = +Math.min(1.1, 0.1 + 1.0 * f).toFixed(3); }
  }
  d.decor.push(it);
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
function dustAt(ctx, ndc, tool, count) {
  const d = ctx.state.dough, layer = ctx.world.decor, cnt = layer.counts(), asp = ctx.engine.camera.aspect, e = dc.dust;
  const cap = tool.id === 'sprinkle' ? MAX_SPRINKLE : MAX_SUGAR, have = tool.id === 'sprinkle' ? cnt.sprinkle : cnt.sugar;
  if (have + e.items.length >= cap) { if (!dc.capWarned) { dc.capWarned = true; ctx.ui.toast('더 뿌릴 수 없어요'); } return; }
  const v = new THREE.Vector2(), R = 0.055;
  for (let k = 0; k < count; k++) {
    const a = rand(0, 6.283), r = Math.sqrt(Math.random()) * R; v.set(ndc.x + Math.cos(a) * r / Math.max(0.6, asp), ndc.y + Math.sin(a) * r);
    const hit = ctx.engine.pick(v, [ctx.world.dough.mesh, ctx.world.paper]); if (!hit) continue;
    if (hit.object === ctx.world.paper) { if (!plateOK(ctx, hit)) continue; const pi = layer.hitInfo(hit); e.items.push({ bind: { local: { p: arr3(pi.p), n: arr3(pi.n) } }, surf: 'plate', yaw: rand(0, 6.283), ci: Math.floor(Math.random() * 6), scale: rand(0.7, 1.3) }); continue; }
    e.items.push({ bind: layer.bindHit(hit), yaw: rand(0, 6.283), ci: Math.floor(Math.random() * 6), scale: rand(0.7, 1.3) });
  }
  e.ver++;
}
function dustStroke(ctx, ndc, tool) {
  const from = dc.lastNdc || ndc, n = Math.max(1, Math.min(8, Math.ceil(from.distanceTo(ndc) / 0.03))), v = new THREE.Vector2();
  for (let s = 1; s <= n; s++) { v.lerpVectors(from, ndc, s / n); dustAt(ctx, v, tool, Math.ceil(tool.n / 2)); }
  dc.lastNdc = ndc.clone();
}

// ── 시점 전환(꾸미기 전용 프리셋): 케이크 중심을 기준으로 정면 / 윗면 / 뒤쪽 ──
const VIEWS = [{ id: 'front', label: '앞쪽', title: '앞쪽에서 보기' }, { id: 'top', label: '위쪽', title: '위쪽에서 보기' }, { id: 'back', label: '뒤쪽', title: '뒤쪽에서 보기' }];
function viewFor(ctx, id) {
  const wide = ctx.engine.camera.aspect > 1.15, fitW = Math.max(4.1, fitViewFor(ctx.state.dough.body)) * (wide ? 0.84 : 1);      // 케이크 주변 판도 충분히 보이게(케이크가 너무 작아지지 않는 선)
  if (id === 'top') return { look: [0, 0.2, 0.2], pitch: 82, az: 0, fitW: Math.max(fitW, wide ? 4.2 : 4.6) };                    // 거의 탑뷰: 윗면·판 글씨용
  if (id === 'back') return { look: [0, 0.2, 0.1], pitch: 55, az: Math.PI, fitW: wide ? fitW : Math.max(fitW, 4.6) };          // 케이크 뒷면과 판 뒤쪽
  return { look: [0, 0.2, 0.2], pitch: 60, az: 0, fitW };
}
function pickView(ctx, id) { endGesture(ctx); ctx.world.decor.hideBag(); dc.view = id; ctx.engine.glide(viewFor(ctx, id)); }

export const decorateStage = {
  id: 'decorate', name: '꾸미기', zoom: true, title: '마음대로 꾸며보세요',
  view: { look: [0, 0.2, 0.2], pitch: 60, fitW: 6.2 },
  layout: { bowl: false, mix: false, paper: true },
  hint: () => { const t = byId[dc.sel]; return t.id === 'spatula' ? '크림 위를 문질러 펴 발라요' : t.id === 'cream' ? '누르면 짜지고, 길게 누르면 쌓여요' : t.kind === 'pen' ? '케이크나 판 위에 그림을 그려요' : t.kind === 'item' ? '케이크나 판을 눌러서 올려요' : '문질러서 뿌려요'; },
  meters: () => [],
  noReset: true,                                                      // 되돌리기/초기화가 있으므로 '다시하기' 버튼은 숨김
  canNext: () => true, nextLabel: '완성 →',
  resetFields: ctx => { ctx.state.dough.decor = []; },

  enter(ctx) {
    const d = ctx.state.dough; dc.sel = dc.sel || 'choco'; endGesture(ctx); dc.capWarned = false;
    ctx.world.dough.group.rotation.y = 0; ctx.world.decor.icing.baseKey = null; ctx.world.decor.icing.setBase(ctx.world.dough);       // 빵 윗면 높이맵 (펴 바른 크림이 빵 곡면에 밀착)
    ctx.world.decor.plate = ctx.world.paper;                                                                          // 판 표면도 꾸미기 대상
    dc.view = 'front'; ctx.engine.setView(viewFor(ctx, 'front'));
    ctx.ui.setViews(VIEWS, id => pickView(ctx, id)); ctx.ui.markView('front');
    ctx.ui.setPanel(el => {
      const mkRow = tools => {
        const row = document.createElement('div'); row.className = 'ing-grid deco';
        for (const t of tools) {
          const b = document.createElement('button'); b.type = 'button'; b.className = 'ing'; b.dataset.tool = t.id; b.title = t.kind === 'pen' ? PENS[t.pen].name : t.label;
          const icon = t.kind === 'pen' ? `<i class="sw" style="background:${penColor(t)}"></i>` : t.icon.startsWith('sw:') ? `<i class="sw chip" style="background:${t.icon.slice(3)}"></i>` : `<span class="ic">${t.icon}</span>`;
          b.innerHTML = `${icon}<span class="nm">${t.kind === 'pen' ? (t.pen === 'cream' ? '생크림' : t.pen === 'spatula' ? '스패츌러' : PENS[t.pen].name.replace(' 펜', '') + '펜') : t.label}</span>`;
          b.addEventListener('click', () => { dc.sel = t.id; ctx.world.decor.hideBag(); }); row.appendChild(b);      // 도구 선택은 장착만
        }
        return row;
      };
      el.append(mkRow(TOOLS.filter(t => t.kind === 'pen')), mkRow(TOOLS.filter(t => t.kind !== 'pen')));
    });
    ctx.ui.setToolButtons([
      { id: 'dc-undo', label: '↶', title: '되돌리기', onClick: () => { endGesture(ctx); const dd = ctx.state.dough, e = dd.decor.pop(); if (e && e.kind === 'icing') ctx.world.decor.undoIcing(e, dd.decor); } },
      { id: 'dc-clear', label: '🗑', title: '모두 지우기', onClick: () => { endGesture(ctx); ctx.state.dough.decor = []; } },
    ]);
  },
  exit(ctx) { endGesture(ctx); ctx.world.wall.visible = true; },
  update(dt, ctx) {
    // 스패츌러는 마우스 이벤트 수와 상관없이 화면 한 장에 한 번만 계산한다(렉 방지)
    if (dc.pend) { const q = dc.pend; dc.pend = null; if (dc.spat) spatulaSegment(ctx, q); }
    else if (dc.hov) { const q = dc.hov; dc.hov = null; if (!dc.down && dc.sel === 'spatula') spatulaPlace(ctx, q); }
    ctx.world.wall.visible = ctx.engine.camera.position.z > -8;          // 뒤쪽 시점에서 뒷벽이 카메라를 가리지 않게
    document.querySelectorAll('#panel [data-tool]').forEach(b => b.classList.toggle('has', b.dataset.tool === dc.sel));
    const u = document.getElementById('dc-undo'), c = document.getElementById('dc-clear'), empty = ctx.state.dough.decor.length === 0;
    if (u) u.disabled = empty; if (c) c.disabled = empty;
    if (dc.down && dc.cream) {                                             // 누른 채 멈춰 있으면 같은 자리에 크림이 위로 쌓인다
      dc.still += dt; if (dc.still > 0.08) { const pts = dc.cream.pts, q = pts[pts.length - 1]; if (q.k < 2.5) { q.k = +Math.min(2.5, q.k + dt * 0.95).toFixed(3); dc.cream.ver++; } creamBagShow(ctx, dc.cream); }
    }
  },

  pointer: {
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
    cancel(ctx) { dc.pend = null; const d = ctx.state.dough; while (d.decor.length > dc.startLen) { const e = d.decor.pop(); if (e.kind === 'icing') ctx.world.decor.undoIcing(e, d.decor); } endGesture(ctx); },   // 멀티터치(핀치) 시작 시 이번 제스처로 생긴 장식 제거
  },
};
void BOARD_TOP;
