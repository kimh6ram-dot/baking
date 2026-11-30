import { SHAPE_OUTLINES } from '../src/dough/shapes.js';
import * as C from '../src/dough/cutout.js';
for (const id of Object.keys(SHAPE_OUTLINES)) {
  const o = SHAPE_OUTLINES[id], poly = o.map(([x, y]) => [x * 1.0, -y * 1.0]);
  const r = C.buildCutout(poly, () => 0.3);
  const B = C.resample(poly, 0.06);
  console.log(id, 'pts', o.length, 'selfX', C.selfIntersects(poly, 0), 'area', C.polyArea(poly).toFixed(2), 'attempts', r.attempts, 'fallback', r.fallback, 'watertight', C.isWatertight(r.topo.index), 'n', r.vertexCount);
}
