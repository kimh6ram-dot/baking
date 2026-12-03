// 메인 화면 대표 빵: 장식 없는 탱탱한 원형. 실제 게임과 같은 경로(반죽 높이장 → 3D 반죽 → 원형 틀 → 굽기)로 만든다.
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

// 메인 화면: 장식 없이 낮고 통통한 둥근 빵
export function buildShowcase(ctx) { buildShowcaseBody(ctx, { height: 0.22, radius: 1.25 }); ctx.state.dough.decor = []; }
