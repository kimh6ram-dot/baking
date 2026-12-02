// 플레이어가 만든 반죽(MatField 높이장) → 이후 단계(모양/굽기/꾸미기)가 쓰는 닫힌 3D 반죽(DoughBody) 로 변환.
//  외곽선은 높이장의 등고선 그대로(비대칭·길쭉함 유지), 두께는 높이장을 샘플링한다. 원형으로 되돌리지 않는다.
import { contour } from '../dough/shapes.js';
import { buildCutout, resample, smoothPoly, polyArea, polyCentroid, selfIntersects } from '../dough/cutout.js';
import { DoughBody } from '../render/doughBody.js';
import { E } from './matfield.js';

export function commitDoughBody(field, d) {
  field.finalize(); const H0 = field.heightFn(), H = field.smoothed(H0, 2);
  let poly = null;
  for (const iso of [0.05, 0.035, 0.1]) {
    const loop = contour((x, z) => iso - field.sampleH(H, x, z), -E, E, 160); if (!loop || loop.length < 12) continue;
    let p = smoothPoly(resample(loop, 0.06), 6, 0.5); if (Math.abs(polyArea(p)) < 0.35 || selfIntersects(p, 4)) continue; poly = p; break;
  }
  if (!poly) { const r = 0.8; poly = Array.from({ length: 72 }, (_, i) => [Math.cos(i / 72 * 6.2832) * r, Math.sin(i / 72 * 6.2832) * r]); }
  const { topo, P } = buildCutout(poly, (x, z) => Math.max(0.1, field.sampleH(H0, x, z)), { plateau: true });
  const body = new DoughBody(P, topo); d.body = body; field.lastPoly = poly; return body;
}
