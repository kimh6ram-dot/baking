// 메인 화면 대표 케이크: 실제 게임과 같은 경로(반죽 높이장 → 3D 반죽 → 원형 틀 → 굽기)로 만들고, 실제 꾸미기 기능(펴 바른 크림·짠 크림·토핑·생일초)으로 꾸민다.
import * as THREE from 'three';
import { newDecorId } from './render/decor.js';
import { commitDoughBody } from './sim/toBody.js';
import { setRecipe } from './state/dough.js';
import { SHAPE_OUTLINES } from './dough/shapes.js';
import { buildCutout } from './dough/cutout.js';
import { fermentPotential } from './core/ferment.js';
import { bakeState } from './core/bake.js';

// 반죽 높이장에 둥글게 뭉친 반죽을 만들고 → 3D 반죽 → 원형 틀로 찍어 → 알맞게 구운 상태까지
export function buildShowcaseBody(ctx, { flavor = 'plain', bake = 0.74, height = 0.3, radius = 0.86, shape = 'round', outline = null, rise = 1 } = {}) {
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
  d.fermentPotential = fermentPotential(d) * rise; body.rimTopo = null; body.ensureRim(); body.measure();
  d.bake = bake; d.ferment = 1; const s = bakeState(d.bake);
  d.baked = { bake: d.bake, state: s.key, label: s.label, rise: d.ferment * d.fermentPotential, color: d.params.color.slice() };
  return body;
}

// 메인 화면 대표 케이크 = "실제 꾸미기 도구로 직접 꾸민 결과"를 기록한 프리셋(src/showcaseData.js).
//   tools/record_showcase.cjs 가 실제 마우스 입력으로 생크림 짜기·드래그, 초코펜, 딸기, 생일초를 플레이해 d.decor 를 기록한다.
//   여기서는 같은 본체(성형값 SHOWCASE_BODY)를 만들고, 같은 바탕 크림(frostShowcase)을 바른 뒤 기록된 장식을 그대로 불러온다.
import { SHOWCASE } from './showcaseData.js';
import { restoreMainCake } from './mainCake.js';

export const SHOWCASE_BODY = { height: 0.75, radius: 1.3, rise: 0.05 };      // 윗면은 평평하고 옆면은 수직에 가까운 원형 케이크 (대표 케이크 전용 성형값)

// 윗면과 옆면 전체에 매끈한 흰 크림(아이싱)을 바른다. 반환: 되돌리기용 icing 장식 항목
export function frostShowcase(ctx) {
  const w = ctx.world, ic = w.decor.icing, dm = w.dough; dm.update(ctx.state.dough, 0, 0); ic.setBase(dm); ic.reset();
  const entry = { id: newDecorId(), kind: 'icing', before: ic.snapshot(), ver: 0, kBefore: {} };
  ic.coat((x, y, z, cake) => cake, new THREE.Color('#FFFDF6'), 0.05); return entry;
}

export function buildShowcase(ctx) {
  if (restoreMainCake(ctx)) return;                    // assets/main_cake.json 이 있으면 그 케이크를 그대로 쓴다
  buildShowcaseBody(ctx, SHOWCASE_BODY);
  const d = ctx.state.dough; d.decor = [frostShowcase(ctx)];
  let max = 0; for (const e of SHOWCASE.decor) max = Math.max(max, e.id); while (newDecorId() < max);          // 기록된 id 와 겹치지 않게
  for (const e of SHOWCASE.decor) d.decor.push(JSON.parse(JSON.stringify(e)));
}
