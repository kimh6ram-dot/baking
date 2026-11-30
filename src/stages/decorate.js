// 꾸미기: 구워진 빵 표면에 3D 펜(초콜릿 튜브)·토핑·스프링클·슈가파우더를 올린다.
// 모든 장식은 레이캐스트로 얻은 "빵 표면 위의 점"에만 생기므로 허공에 뜨지 않는다. 데이터는 d.decor 에 반죽 데이터와 함께 저장된다.
import * as THREE from 'three';
import { PENS, PEN_R, randomItem, rand, newDecorId, MAX_SPRINKLE, MAX_SUGAR } from '../render/decor.js';
import { BOARD_TOP } from '../render/world.js';

const TOOLS = [
  { id: 'choco', kind: 'pen', pen: 'choco' }, { id: 'white', kind: 'pen', pen: 'white' },
  { id: 'strawberryPen', kind: 'pen', pen: 'strawberryPen' }, { id: 'matchaPen', kind: 'pen', pen: 'matchaPen' },
  { id: 'strawberry', kind: 'item', label: '딸기', icon: '🍓', gap: 0.5 }, { id: 'chip', kind: 'item', label: '초코칩', icon: 'sw:#3B2316', gap: 0.26 },
  { id: 'almond', kind: 'item', label: '아몬드', icon: '🥜', gap: 0.26 },
  { id: 'sprinkle', kind: 'dust', label: '스프링클', icon: '🌈', n: 6 },
];
const byId = Object.fromEntries(TOOLS.map(t => [t.id, t]));
const dc = { startLen: 0, sel: 'choco', down: false, stroke: null, lastNdc: null, dust: null, lastItemP: null, lastP: null, undoBtn: null, capWarned: false };
const _p = new THREE.Vector3();

const hitAt = (ctx, ndc) => ctx.engine.pick(ndc, [ctx.world.dough.mesh]);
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
  const d = ctx.state.dough;
  if (dc.dust && dc.dust.items.length === 0) { const i = d.decor.indexOf(dc.dust); if (i >= 0) d.decor.splice(i, 1); }
  dc.stroke = null; dc.dust = null; dc.lastNdc = null; dc.lastItemP = null; dc.lastP = null; dc.down = false; ctx.world.decor.hideBag();
}

// ── 펜: 표면 접촉점을 일정 간격으로 수집 (빠르게 움직여도 NDC 를 촘촘히 보간해 끊기지 않게) ──
function penPoint(ctx, hit) {
  const layer = ctx.world.decor, d = ctx.state.dough, tool = byId[dc.sel];
  const bind = layer.bindHit(hit), sf = layer.surface(bind, _p), p = sf.p; layer.showBag(p, sf.n, penColor(tool));      // 짤주머니가 접촉점을 따라 움직임
  if (!dc.stroke) {
    const e = { id: newDecorId(), kind: 'stroke', color: penColor(tool), r: PEN_R, pts: [bind], ver: 0 };
    d.decor.push(e); dc.stroke = e; dc.lastP = p.clone(); return;
  }
  if (dc.lastP.distanceTo(p) < 0.03) return;
  dc.stroke.pts.push(bind); dc.stroke.ver++; dc.lastP.copy(p);
}
function penSegment(ctx, ndc) {
  const from = dc.lastNdc || ndc, dist = from.distanceTo(ndc), n = Math.max(1, Math.min(60, Math.ceil(dist / 0.01))), v = new THREE.Vector2();
  for (let s = 1; s <= n; s++) {
    v.lerpVectors(from, ndc, s / n);
    const hit = hitAt(ctx, v);
    if (hit) penPoint(ctx, hit); else { dc.stroke = null; ctx.world.decor.hideBag(); }        // 빵 밖으로 나가면 선을 끊고, 다시 들어오면 새 선
  }
  dc.lastNdc = ndc.clone();
}

// ── 토핑: 표면 법선에 맞춰 세움. 옆면(거의 수직)·허공에는 놓지 않는다 ──
function placeItem(ctx, ndc, tool, spacing) {
  const hit = hitAt(ctx, ndc); if (!hit) return false;
  const layer = ctx.world.decor, d = ctx.state.dough, bind = layer.bindHit(hit), s = layer.surface(bind, _p);
  if (s.n.y < 0.3) return false;
  if (spacing && dc.lastItemP && dc.lastItemP.distanceTo(s.p) < spacing) return false;
  dc.lastItemP = s.p.clone();
  d.decor.push({ id: newDecorId(), kind: 'item', type: tool.id, bind, ...randomItem(tool.id), ver: 0 });
  if (tool.id === 'chip') {                                        // 초코칩은 한 번에 작은 무리로 (자연스러운 분포)
    for (const [ox, oy] of [[0.03, 0.014], [-0.022, 0.03]]) {
      const h2 = hitAt(ctx, new THREE.Vector2(ndc.x + ox, ndc.y + oy)); if (!h2) continue;
      const b2 = layer.bindHit(h2), s2 = layer.surface(b2); if (s2.n.y < 0.3) continue;
      d.decor.push({ id: newDecorId(), kind: 'item', type: 'chip', bind: b2, ...randomItem('chip'), ver: 0 });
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
    const hit = hitAt(ctx, v); if (!hit) continue;
    e.items.push({ bind: layer.bindHit(hit), yaw: rand(0, 6.283), ci: Math.floor(Math.random() * 6), scale: rand(0.7, 1.3) });
  }
  e.ver++;
}
function dustStroke(ctx, ndc, tool) {
  const from = dc.lastNdc || ndc, n = Math.max(1, Math.min(8, Math.ceil(from.distanceTo(ndc) / 0.03))), v = new THREE.Vector2();
  for (let s = 1; s <= n; s++) { v.lerpVectors(from, ndc, s / n); dustAt(ctx, v, tool, Math.ceil(tool.n / 2)); }
  dc.lastNdc = ndc.clone();
}

export const decorateStage = {
  id: 'decorate', name: '꾸미기', zoom: true, title: '마음대로 꾸며보세요.',
  view: { look: [0, 0.2, 0.2], pitch: 60, fitW: 6.2 },
  layout: { bowl: false, mix: false, paper: true },
  hint: () => { const t = byId[dc.sel]; return t.kind === 'pen' ? '빵 위에 그림을 그려요' : t.kind === 'item' ? '빵을 눌러서 올려요' : '문질러서 뿌려요'; },
  meters: () => [],
  noReset: true,                                                      // 되돌리기/초기화가 있으므로 '다시하기' 버튼은 숨김
  canNext: () => true, nextLabel: '완성 →',
  resetFields: ctx => { ctx.state.dough.decor = []; },

  enter(ctx) {
    const d = ctx.state.dough; dc.sel = dc.sel || 'choco'; endGesture(ctx); dc.capWarned = false;
    ctx.world.dough.group.rotation.y = 0;
    ctx.engine.setView({ look: [0, 0.2, 0.2], pitch: 60, fitW: fitViewFor(d.body) });
    ctx.ui.setPanel(el => {
      const mkRow = tools => {
        const row = document.createElement('div'); row.className = 'ing-grid deco';
        for (const t of tools) {
          const b = document.createElement('button'); b.type = 'button'; b.className = 'ing'; b.dataset.tool = t.id; b.title = t.kind === 'pen' ? PENS[t.pen].name : t.label;
          const icon = t.kind === 'pen' ? `<i class="sw" style="background:${penColor(t)}"></i>` : t.icon.startsWith('sw:') ? `<i class="sw chip" style="background:${t.icon.slice(3)}"></i>` : `<span class="ic">${t.icon}</span>`;
          b.innerHTML = `${icon}<span class="nm">${t.kind === 'pen' ? PENS[t.pen].name.replace(' 펜', '') + '펜' : t.label}</span>`;
          b.addEventListener('click', () => { dc.sel = t.id; }); row.appendChild(b);
        }
        return row;
      };
      el.append(mkRow(TOOLS.filter(t => t.kind === 'pen')), mkRow(TOOLS.filter(t => t.kind !== 'pen')));
    });
    ctx.ui.setToolButtons([
      { id: 'dc-undo', label: '↶', title: '되돌리기', onClick: () => { endGesture(ctx); ctx.state.dough.decor.pop(); } },
      { id: 'dc-clear', label: '🗑', title: '모두 지우기', onClick: () => { endGesture(ctx); ctx.state.dough.decor = []; } },
    ]);
  },
  exit(ctx) { endGesture(ctx); },
  update(dt, ctx) {
    document.querySelectorAll('#panel [data-tool]').forEach(b => b.classList.toggle('has', b.dataset.tool === dc.sel));
    const u = document.getElementById('dc-undo'), c = document.getElementById('dc-clear'), empty = ctx.state.dough.decor.length === 0;
    if (u) u.disabled = empty; if (c) c.disabled = empty;
  },

  pointer: {
    down(ctx, e) {
      const t = byId[dc.sel], ndc = ctx.engine.ndc(e); dc.startLen = ctx.state.dough.decor.length; dc.down = true; dc.lastNdc = ndc.clone(); dc.stroke = null; dc.lastItemP = null;
      if (t.kind === 'pen') { const hit = hitAt(ctx, ndc); if (hit) penPoint(ctx, hit); }
      else if (t.kind === 'item') { placeItem(ctx, ndc, t, 0); }
      else { dc.dust = { id: newDecorId(), kind: 'dust', type: t.id, items: [], ver: 0 }; ctx.state.dough.decor.push(dc.dust); dustAt(ctx, ndc, t, t.n * 2); }
    },
    move(ctx, e) {
      if (!dc.down) return; const t = byId[dc.sel];
      const evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || []; const list = evs.length ? evs : [e];
      for (const ev of list) {
        const ndc = ctx.engine.ndc(ev);
        if (t.kind === 'pen') penSegment(ctx, ndc);
        else if (t.kind === 'item') placeItem(ctx, ndc, t, t.gap);
        else dustStroke(ctx, ndc, t);
      }
    },
    up(ctx) { endGesture(ctx); },
    cancel(ctx) { const d = ctx.state.dough; d.decor.length = Math.min(d.decor.length, dc.startLen); endGesture(ctx); },   // 멀티터치(핀치) 시작 시 이번 제스처로 생긴 장식 제거
  },
};
void BOARD_TOP;
