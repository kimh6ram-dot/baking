// 모양 만들기: 기본 모양(2D 외곽선 좌표) 선택 또는 자유 외곽선 그리기 → 외곽선 안쪽만 남는 입체 반죽 생성
import * as THREE from 'three';
import { BOARD_TOP } from '../render/world.js';
import { sfx } from '../audio/sfx.js';
import { SHAPE_LIST, SHAPE_OUTLINES, outlinePath } from '../dough/shapes.js';
import { fitViewFor } from './decorate.js';
import { commitDoughBody } from '../sim/toBody.js';
import { buildCutout, resample, smoothPoly, selfIntersects, polyArea, polyCentroid } from '../dough/cutout.js';

const MIN_AREA = 0.35;          // 이보다 작으면 "너무 작음"
const CLOSE_DIST = 0.4;         // 시작점-끝점이 이 거리 이내면 닫힌 도형
const MIN_FOOT_Y = 0.06;        // 반죽 위로 인정하는 최소 높이
const CUTTER_SCALE = 0.82;      // 틀 크기 = 반죽에 들어가는 최대 크기의 82% (찍을 위치를 고를 여유)

const SIMPLE = ['round', 'heart', 'star', 'free'];   // 간소화: 기본 모양 4가지 (원형·하트·별·자유)
const st = { doneTimer: 0, aim: false, off: null, c: [0, 0], foot: null, pending: false, poly: null, id: null, free: false, drawing: false, raw: [], applied: false, guide: false };

const inside = (body, x, z) => body.heightAt(x, z) > MIN_FOOT_Y;
function allInside(body, poly, stride) {
  for (let i = 0; i < poly.length; i += stride) if (!inside(body, poly[i][0], poly[i][1])) return false;
  return true;
}
function footprint(body) {   // 반죽 윗면 영역의 중심/크기
  const P = body.P, top = body.topo.top; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < body.topo.n; i++) if (top[i] && P[i * 3 + 1] > 0.03) { x0 = Math.min(x0, P[i * 3]); x1 = Math.max(x1, P[i * 3]); z0 = Math.min(z0, P[i * 3 + 2]); z1 = Math.max(z1, P[i * 3 + 2]); }
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, r: Math.max(x1 - x0, z1 - z0) / 2 };
}
// 기본 모양: 반죽 안에 들어가는 가장 큰 크기로 맞춘다 (y 위쪽 = 화면 위쪽 = -z)
function fitBasic(body, outline) {
  const f = footprint(body), stride = Math.max(1, Math.floor(outline.length / 120));
  const make = s => outline.map(([x, y]) => [f.cx + s * x, f.cz - s * y]);
  let lo = 0.15, hi = f.r * 1.05;
  if (!allInside(body, make(lo), stride)) return make(lo);
  for (let i = 0; i < 13; i++) { const mid = (lo + hi) / 2; if (allInside(body, make(mid), stride)) lo = mid; else hi = mid; }
  return make(lo * 0.97);
}
// 누른 자리에 틀을 놓되, 틀이 반죽 밖으로 나가면 반죽 중심 쪽으로 필요한 만큼만 당긴다
function placeCutter(body, x, z) {
  const f = st.foot, at = (cx, cz) => st.off.map(([dx, dz]) => [cx + dx, cz + dz]), stride = Math.max(1, Math.floor(st.off.length / 120));
  let cx = x, cz = z, poly = at(cx, cz);
  for (let i = 0; i < 40 && !allInside(body, poly, stride); i++) { cx += (f.cx - cx) * 0.12; cz += (f.cz - cz) * 0.12; poly = at(cx, cz); }
  st.c = [cx, cz]; st.poly = poly;
}
// 자유 모양: 반죽 밖으로 나간 부분은 안쪽으로 이동·축소해서 맞춘다
function fitFree(body, poly) {
  const f = footprint(body), stride = Math.max(1, Math.floor(poly.length / 120));
  for (let it = 0; it < 40 && !allInside(body, poly, stride); it++) {
    const [gx, gz] = polyCentroid(poly), mx = (f.cx - gx) * 0.08, mz = (f.cz - gz) * 0.08;
    poly = poly.map(([x, z]) => [gx + mx + (x - gx) * 0.96, gz + mz + (z - gz) * 0.96]);
  }
  return poly;
}

export const shapeStage = {
  id: 'shape', name: '모양 만들기',
  view: { look: [0, 0.1, 0.2], pitch: 62, fitW: 6.2 },
  layout: { bowl: false, mix: false },
  title: '원하는 모양을 만들어보세요',
  hint: () => st.pending ? '원하는 곳을 눌러 찍어요' : (st.free && !st.applied) ? '원하는 모양을 그려주세요' : (st.applied ? '마음에 들면 다음으로 가요' : '모양을 골라요'),
  meters: () => [],
  canNext: () => !st.pending && !(st.free && !st.applied), nextLabel: '굽기 →',
  resetFields: ctx => { const d = ctx.state.dough; if (d.body) d.body.restore('shape', d); d.shape = 'none'; d.shapeOutline = null; ctx.world.path.clear(); ctx.world.cutterFx.clear(); st.pending = false; },

  guide(ctx) {
    const d = ctx.state.dough; if (!d.body) return null;
    if (st.pending) return { type: 'place', x: st.c[0], y: BOARD_TOP + (st.topY || 0.3), z: st.c[1], r: 0.7 };
    return st.free && !st.applied && !st.drawing ? { type: 'circle', x: 0, y: BOARD_TOP + 0.3, z: 0.2, r: 0.8 } : null;
  },

  enter(ctx) {
    const d = ctx.state.dough;
    if (!d.body) { const fld = ctx.world.mixVisual.field; d.fieldAtShape = fld.snapshot(); commitDoughBody(fld, d); }          // 플레이어가 만든(비대칭일 수 있는) 반죽 그대로 3D 반죽으로 확정
    ctx.engine.setView({ look: [0, 0.1, 0.2], pitch: 62, fitW: Math.max(3.8, fitViewFor(d.body, 1.0)) });
    if (ctx.forward || !d.body.snaps.shape) d.body.snapshot('shape', d);     // 앞으로 진입할 때만 '원본 반죽' 스냅샷을 갱신 (되돌아온 경우 기존 스냅샷 유지)
    const cut = d.shape && d.shape !== 'none';
    Object.assign(st, { pending: false, free: d.shape === 'free', drawing: false, raw: [], applied: cut });
    ctx.ui.setPanel(el => {
      const row = document.createElement('div'); row.className = 'ing-grid shapes';
      for (const s of SHAPE_LIST.filter(x => SIMPLE.includes(x.id))) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'ing big'; b.dataset.shape = s.id;
        const icon = s.id === 'free'
          ? '<svg viewBox="0 0 30 30" width="32" height="32"><path d="M5,22 C8,8 14,6 18,12 S24,22 26,10" fill="none" stroke="#B85A18" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="1 4"/></svg>'
          : `<svg viewBox="0 0 30 30" width="32" height="32"><path d="${outlinePath(s.id)}" fill="#E0A862" stroke="#B85A18" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
        b.innerHTML = `${icon}<span class="nm">${s.name}</span>`;
        b.addEventListener('click', () => this.choose(ctx, s.id));
        row.appendChild(b);
      }
      el.appendChild(row);
    });
  },
  exit(ctx) { clearTimeout(st.doneTimer); ctx.world.path.clear(); ctx.world.cutterFx.clear(); st.pending = false; },
  done(ctx, delay) { clearTimeout(st.doneTimer); st.doneTimer = setTimeout(() => ctx.ui.celebrate('모양 완성!'), delay); },
  update(dt, ctx) {
    const cur = ctx.state.dough.shape;
    document.querySelectorAll('#panel [data-shape]').forEach(b => b.classList.toggle('has', b.dataset.shape === cur));
  },

  choose(ctx, id) {
    const d = ctx.state.dough, body = d.body;
    ctx.world.cutterFx.clear(); st.pending = false;
    body.restore('shape', d); ctx.world.path.clear();            // 항상 밀기가 끝난 원본 반죽에서 다시 시작
    st.applied = false; st.drawing = false; st.raw = [];
    d.shape = id; d.shapeOutline = null;
    if (id === 'free') { st.free = true; return; }
    st.free = false;
    // 기본 모양: 틀을 손에 든다(가운데에 떠 있음). 반죽 위 원하는 곳을 누르면 그 자리에 찍힌다
    const full = fitBasic(body, SHAPE_OUTLINES[id]), [gx, gz] = polyCentroid(full);
    st.off = full.map(([x, z]) => [(x - gx) * CUTTER_SCALE, (z - gz) * CUTTER_SCALE]); st.foot = footprint(body); st.aim = false;
    placeCutter(body, st.foot.cx, st.foot.cz);
    const poly = st.poly; st.id = id; st.pending = true;
    let maxY = 0; for (let i = 0; i < body.topo.n; i++) if (body.topo.top[i] && body.P[i * 3 + 1] > maxY) maxY = body.P[i * 3 + 1];
    st.topY = maxY; ctx.world.cutterFx.show(poly, BOARD_TOP + maxY + 1.0);
  },
  aimCutter(ctx, e) {                                                  // 포인터가 가리키는 반죽 위로 틀 이동
    const p = this.sample(ctx, e); if (!p) return null;
    placeCutter(ctx.state.dough.body, p.x, p.z); ctx.world.cutterFx.moveTo(st.c[0], st.c[1]); return p;
  },
  press(ctx) {                                                         // 틀 누르기 → 닿는 순간 반죽이 잘리고 바깥 반죽이 밀려나며 사라진다
    if (!st.pending) return;
    ctx.world.cutterFx.press(st.topY, () => { sfx.play('stamp'); ctx.world.cutterFx.spawnScrap(st.poly); st.pending = false; this.cut(ctx, st.poly, st.id); ctx.world.path.clear(); this.done(ctx, 1500); });      // 남는 반죽이 정리되는 장면을 본 뒤 알림
  },
  cut(ctx, poly, id) {
    const d = ctx.state.dough, body = d.body;
    const hs = (x, z) => { let t = 0, n = 0; for (const [dx, dz] of [[0, 0], [0.09, 0], [-0.09, 0], [0, 0.09], [0, -0.09]]) { const h = body.heightAt(x + dx, z + dz); if (h > 0) { t += h; n++; } } return n ? t / n : -1; };       // 이웃 평균: 플레이어가 만든 반죽의 작은 요철이 빵 윗면 톱니로 번지지 않게
    const { topo, P } = buildCutout(poly, hs);
    body.applyCut(d, topo, P);
    d.shape = id; d.shapeOutline = poly.map(p => [p[0], p[1]]); st.applied = true;
    const pts = resample(poly, 0.07).map(([x, z]) => new THREE.Vector3(x, BOARD_TOP + 0.05, z));
    ctx.world.path.set(pts, 0.03, 1.2);
  },

  // ── 자유 그리기 ──
  sample(ctx, e) {
    const ndc = ctx.engine.ndc(e), hit = ctx.engine.pick(ndc, [ctx.world.dough.mesh]);
    if (hit) return { x: hit.point.x, z: hit.point.z, w: hit.point };
    const g = ctx.engine.groundAt(ndc, BOARD_TOP + 0.2); return g ? { x: g.x, z: g.z, w: g } : null;
  },
  showPath(ctx) { ctx.world.path.set(st.raw.map(p => new THREE.Vector3(p.w.x, p.w.y + 0.03, p.w.z)), 0.035); },
  finish(ctx) {
    const raw = st.raw; st.drawing = false;
    const fail = msg => { ctx.world.path.clear(); st.raw = []; ctx.ui.toast(msg); };
    if (raw.length < 10) return fail('원하는 모양을 그려주세요');
    const a = raw[0], b = raw[raw.length - 1];
    if (Math.hypot(a.x - b.x, a.z - b.z) > CLOSE_DIST) return fail('시작점까지 이어서 그려주세요');
    let poly = smoothPoly(resample(raw.map(p => [p.x, p.z]), 0.06), 3, 0.5);
    if (selfIntersects(poly, 4)) return fail('선이 겹쳤어요, 다시 그려주세요');
    if (Math.abs(polyArea(poly)) < MIN_AREA) return fail('너무 작아요, 다시 그려주세요');
    const d = ctx.state.dough;
    poly = fitFree(d.body, poly);
    this.cut(ctx, poly, 'free'); sfx.play('stamp'); this.done(ctx, 450);
  },
  pointer: {
    hover(ctx, e) { if (st.pending && !st.free && e.pointerType !== 'touch') shapeStage.aimCutter(ctx, e); },
    down(ctx, e) {
      if (!st.free) { if (st.pending) { st.aim = true; shapeStage.aimCutter(ctx, e); } return; }
      if (st.applied) { const d = ctx.state.dough; d.body.restore('shape', d); st.applied = false; d.shape = 'free'; }   // 다시 그리기: 원본 반죽으로 복귀
      const p = shapeStage.sample(ctx, e); if (!p) return;
      st.drawing = true; st.raw = [p]; shapeStage.showPath(ctx);
    },
    move(ctx, e) {
      if (st.aim) { shapeStage.aimCutter(ctx, e); return; }
      if (!st.drawing) return;
      const p = shapeStage.sample(ctx, e), last = st.raw[st.raw.length - 1]; if (!p) return;
      if (Math.hypot(p.x - last.x, p.z - last.z) < 0.04) return;
      st.raw.push(p); shapeStage.showPath(ctx); sfx.hold('pen');
    },
    up(ctx, e) {
      if (st.aim) {                                                      // 손을 뗀 자리에 찍는다(반죽에서 멀리 벗어난 곳은 무효)
        st.aim = false; const p = e && e.clientX != null ? shapeStage.aimCutter(ctx, e) : null, f = st.foot;
        if (!p || Math.hypot(p.x - f.cx, p.z - f.cz) > f.r * 1.15) { ctx.ui.toast('반죽 위를 눌러주세요'); return; }
        shapeStage.press(ctx); return;
      }
      if (st.drawing) shapeStage.finish(ctx);
    },
    cancel(ctx) { st.aim = false; if (st.drawing) shapeStage.finish(ctx); },
  },
};
