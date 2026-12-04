// 메인 화면 대표 케이크: 실제 게임과 같은 경로(반죽 높이장 → 3D 반죽 → 원형 틀 → 굽기)로 만들고, 실제 꾸미기 기능(펴 바른 크림·짠 크림·토핑·생일초)으로 꾸민다.
import * as THREE from 'three';
import { randomItem, newDecorId, CREAM_COLORS } from './render/decor.js';
import { commitDoughBody } from './sim/toBody.js';
import { setRecipe } from './state/dough.js';
import { SHAPE_OUTLINES } from './dough/shapes.js';
import { buildCutout } from './dough/cutout.js';
import { fermentPotential } from './core/ferment.js';
import { bakeState } from './core/bake.js';

// 반죽 높이장에 둥글게 뭉친 반죽을 만들고 → 3D 반죽 → 원형 틀로 찍어 → 알맞게 구운 상태까지
export function buildShowcaseBody(ctx, { flavor = 'plain', bake = 0.74, height = 0.3, radius = 0.86, shape = 'round', outline = null } = {}) {
  const d = ctx.state.dough, f = ctx.world.mixVisual.field;
  setRecipe(d, flavor); d.mixed = true; d.mix = 1; d.knead = 1;
  f.reset(); f.mode = 'board';
  { const R = radius + 0.14, H = height, N = 80, PX = 3.24 / N; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const r = Math.hypot((i + 0.5) * PX - 1.62, (j + 0.5) * PX - 1.62) / R, t = Math.min(1, Math.max(0, (1 - r) / 0.12)); f.Dg[j * N + i] = H * t * t * (3 - 2 * t); } f.dirty = true; }       // 둥글고 두툼한 반죽(밀대·손반죽을 마친 상태)
  const body = commitDoughBody(f, d);
  // 모양 틀 (shape.js cut 과 같은 방식). outline: 자유 모양 확인용 좌표
  const poly = (outline || SHAPE_OUTLINES[shape]).map(([x, y]) => [radius * x, -radius * y]);
  const hs = (x, z) => { let t = 0, n = 0; for (const [dx, dz] of [[0, 0], [0.09, 0], [-0.09, 0], [0, 0.09], [0, -0.09]]) { const h = body.heightAt(x + dx, z + dz); if (h > 0) { t += h; n++; } } return n ? t / n : -1; };
  const { topo, P } = buildCutout(poly, hs); body.applyCut(d, topo, P); d.shape = shape; d.shapeOutline = poly;
  // 굽기 (bake.js enter/exit 과 같은 값)
  d.fermentPotential = fermentPotential(d); body.rimTopo = null; body.ensureRim(); body.measure();
  d.bake = bake; d.ferment = 1; const s = bakeState(d.bake);
  d.baked = { bake: d.bake, state: s.key, label: s.label, rise: d.ferment * d.fermentPotential, color: d.params.color.slice() };
  return body;
}

// 메인 화면: 딸기 크림을 펴 바르고, 가장자리에 크림을 짜고, 딸기·블루베리·생일초를 올린 둥근 케이크
export function buildShowcase(ctx) {
  buildShowcaseBody(ctx, { height: 0.22, radius: 1.25 });
  const d = ctx.state.dough, w = ctx.world, layer = w.decor, ic = layer.icing, dm = w.dough; d.decor = [];
  dm.update(d, 0, 0); ic.setBase(dm); ic.reset(); const [cx, cz] = ic.cen;
  const entry = { id: newDecorId(), kind: 'icing', before: ic.snapshot(), ver: 0, kBefore: {} };
  // 1) 윗면에만 딸기 크림 (옆면으로 흘리지 않고, 가장자리는 살짝 물결치게)
  ic.coat((x, y, z) => Math.hypot(x - cx, z - cz) <= 0.9 + 0.035 * Math.sin(Math.atan2(z - cz, x - cx) * 9), new THREE.Color(CREAM_COLORS[1].color), 0.05); d.decor.push(entry);
  // 2) 크림·토핑을 올릴 표면 위의 점 (펴 바른 크림이 있으면 그 위)
  dm.group.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), from = new THREE.Vector3();
  const spot = (r, a) => {
    ray.set(dm.group.localToWorld(from.set(cx + Math.cos(a) * r, 4, cz + Math.sin(a) * r)), down);
    const hit = ray.intersectObjects([dm.mesh, ic.mesh], false)[0]; if (!hit) return null;
    const q = dm.group.worldToLocal(hit.point.clone()); return { p: [q.x, q.y, q.z], n: [0, 1, 0] };
  };
  const ring = (r, n, a0, fn) => { for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2, s = spot(r, a); if (s) fn(s, a, i); } };
  const item = (type, s, extra = {}) => d.decor.push({ id: newDecorId(), kind: 'item', type, local: s, ...randomItem(type), ...extra, ver: 0 });
  ring(0.82, 14, 0, s => d.decor.push({ id: newDecorId(), kind: 'cream', color: CREAM_COLORS[0].color, pts: [{ ...s, k: 1.15 }], ver: 0 }));
  ring(0.55, 5, Math.PI / 2, (s, a) => item('strawberry', s, { out: [Math.cos(a), Math.sin(a)], tilt: 0.95 }));
  ring(0.57, 5, Math.PI / 2 + Math.PI / 5, s => item('blueberry', s));
  [[0.19, 4.71], [0.19, 2.62], [0.19, 0.52]].forEach(([r, a], i) => { const s = spot(r, a); if (s) item('candle', s, { ci: i, scale: 1.45 }); });
  const dust = { id: newDecorId(), kind: 'dust', type: 'sprinkle', items: [], ver: 0 };
  for (let i = 0; i < 90; i++) { const s = spot(0.08 + 0.64 * Math.sqrt((i * 0.618) % 1), i * 2.39996); if (s) dust.items.push({ bind: { local: s }, yaw: (i * 1.7) % 6.283, ci: i % 8, scale: 1 }); }
  d.decor.push(dust);
}
