// 기본 모양 = 2D 외곽선 좌표 데이터 (이미지 아님).
// 각 모양은 [x, y] 점 배열(y가 위쪽, 중심 0, 최대 반경 1)이며 로드 시 한 번 생성된다.
// 복잡한 모양(곰/고양이/토끼/구름/식빵)은 원·타원·둥근 상자 등의 거리장을 부드럽게 합친 뒤
// 마칭 스퀘어로 외곽선을 추출해 좌표로 만든다.

const sdCircle = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) - r;
const sdEllipse = (x, y, cx, cy, a, b, rot = 0) => {
  const c = Math.cos(rot), s = Math.sin(rot), dx = x - cx, dy = y - cy;
  return (Math.hypot((dx * c + dy * s) / a, (-dx * s + dy * c) / b) - 1) * Math.min(a, b);
};
const sdRoundBox = (x, y, cx, cy, hx, hy, r) => {
  const qx = Math.abs(x - cx) - hx + r, qy = Math.abs(y - cy) - hy + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
function sdPoly(x, y, p) {
  let d = (x - p[0][0]) ** 2 + (y - p[0][1]) ** 2, s = 1;
  for (let i = 0, j = p.length - 1; i < p.length; j = i, i++) {
    const ex = p[j][0] - p[i][0], ey = p[j][1] - p[i][1], wx = x - p[i][0], wy = y - p[i][1];
    const t = Math.min(1, Math.max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
    const bx = wx - ex * t, by = wy - ey * t; d = Math.min(d, bx * bx + by * by);
    const c1 = y >= p[i][1], c2 = y < p[j][1], c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

// 마칭 스퀘어: f(x,y)<0 인 영역의 가장 긴 외곽 루프를 점 배열로 반환
export function contour(f, lo = -1.8, hi = 1.8, N = 180) {
  const step = (hi - lo) / N, W = N + 1, V = new Float32Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) V[j * W + i] = f(lo + i * step, lo + j * step);
  const pts = new Map(), adj = new Map();
  const H = (i, j) => (j * W + i) * 2, Vv = (i, j) => (j * W + i) * 2 + 1;
  const pointOn = (key, ia, ja, ib, jb) => {
    if (pts.has(key)) return;
    const va = V[ja * W + ia], vb = V[jb * W + ib], t = va / (va - vb);
    pts.set(key, [lo + (ia + (ib - ia) * t) * step, lo + (ja + (jb - ja) * t) * step]);
  };
  const link = (a, b) => { (adj.get(a) || adj.set(a, []).get(a)).push(b); (adj.get(b) || adj.set(b, []).get(b)).push(a); };
  const CASES = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[0, 2]], 10: [[0, 1], [2, 3]], 11: [[1, 2]], 12: [[1, 3]], 13: [[0, 1]], 14: [[3, 0]] };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = V[j * W + i] < 0, b = V[j * W + i + 1] < 0, c = V[(j + 1) * W + i + 1] < 0, d = V[(j + 1) * W + i] < 0;
    const code = (a ? 1 : 0) | (b ? 2 : 0) | (c ? 4 : 0) | (d ? 8 : 0), segs = CASES[code]; if (!segs) continue;
    const edge = e => {   // 0 아래, 1 오른쪽, 2 위, 3 왼쪽
      if (e === 0) { const k = H(i, j); pointOn(k, i, j, i + 1, j); return k; }
      if (e === 1) { const k = Vv(i + 1, j); pointOn(k, i + 1, j, i + 1, j + 1); return k; }
      if (e === 2) { const k = H(i, j + 1); pointOn(k, i, j + 1, i + 1, j + 1); return k; }
      const k = Vv(i, j); pointOn(k, i, j, i, j + 1); return k;
    };
    for (const [e1, e2] of segs) link(edge(e1), edge(e2));
  }
  const seen = new Set(); let best = [];
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const loop = []; let prev = -1, cur = start;
    while (cur !== undefined && !seen.has(cur)) {
      seen.add(cur); loop.push(pts.get(cur));
      const nb = adj.get(cur); let nxt; for (const k of nb) if (k !== prev && !seen.has(k)) { nxt = k; break; }
      prev = cur; cur = nxt;
    }
    if (loop.length > best.length) best = loop;
  }
  return best;
}

// 모서리 둥글리기 (Chaikin)
function chaikin(p, it) {
  for (let k = 0; k < it; k++) {
    const q = [];
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
    p = q;
  }
  return p;
}
// 중심 0, 최대 반경 1로 정규화
function normalize(p) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; let r = 0;
  for (const [x, y] of p) r = Math.max(r, Math.hypot(x - cx, y - cy));
  return p.map(([x, y]) => [(x - cx) / r, (y - cy) / r]);
}

const FIELDS = {
  bread: (x, y) => smin(sdRoundBox(x, y, 0, -0.22, 0.86, 0.58, 0.2), smin(sdCircle(x, y, -0.44, 0.45, 0.5), sdCircle(x, y, 0.44, 0.45, 0.5), 0.2), 0.22),
  bear: (x, y) => smin(sdCircle(x, y, 0, -0.1, 0.8), smin(sdCircle(x, y, -0.62, 0.62, 0.32), sdCircle(x, y, 0.62, 0.62, 0.32), 0.05), 0.14),
  cat: (x, y) => smin(sdEllipse(x, y, 0, -0.2, 0.92, 0.68),
    smin(sdPoly(x, y, [[-0.92, 0.05], [-0.72, 1.02], [-0.3, 0.5]]) - 0.04, sdPoly(x, y, [[0.92, 0.05], [0.72, 1.02], [0.3, 0.5]]) - 0.04, 0.05), 0.1),
  rabbit: (x, y) => smin(sdEllipse(x, y, 0, -0.45, 0.64, 0.54),
    smin(sdEllipse(x, y, -0.27, 0.5, 0.2, 0.62, 0.12), sdEllipse(x, y, 0.27, 0.5, 0.2, 0.62, -0.12), 0.05), 0.14),
  cloud: (x, y) => smin(sdRoundBox(x, y, 0, -0.3, 0.9, 0.2, 0.2),
    smin(smin(sdCircle(x, y, -0.58, -0.1, 0.4), sdCircle(x, y, -0.2, 0.2, 0.46), 0.1), smin(sdCircle(x, y, 0.28, 0.1, 0.52), sdCircle(x, y, 0.64, -0.12, 0.36), 0.1), 0.1), 0.12),
};

function make() {
  const out = {};
  out.round = normalize(Array.from({ length: 96 }, (_, i) => [Math.cos(i / 96 * Math.PI * 2), Math.sin(i / 96 * Math.PI * 2)]));
  // 하트 (매개변수 곡선)
  out.heart = normalize(chaikin(Array.from({ length: 90 }, (_, i) => { const t = i / 90 * Math.PI * 2; return [16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)]; }), 3));
  // 별 (5각, 끝을 둥글림)
  const star = []; for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.52 : 1; star.push([Math.cos(a) * r, Math.sin(a) * r]); }
  out.star = normalize(chaikin(star, 3));
  for (const k in FIELDS) out[k] = normalize(contour(FIELDS[k]));
  return out;
}
export const SHAPE_OUTLINES = make();

export const SHAPE_LIST = [
  { id: 'round', name: '원형' }, { id: 'bread', name: '식빵' }, { id: 'heart', name: '하트' }, { id: 'star', name: '별' },
  { id: 'bear', name: '곰' }, { id: 'cat', name: '고양이' }, { id: 'rabbit', name: '토끼' }, { id: 'cloud', name: '구름' },
  { id: 'free', name: '자유 모양' },
];

// 버튼 아이콘용 SVG path
export function outlinePath(id, size = 30) {
  const o = SHAPE_OUTLINES[id]; if (!o) return '';
  return 'M' + o.map(([x, y]) => `${(size / 2 + x * size * 0.46).toFixed(1)},${(size / 2 - y * size * 0.46).toFixed(1)}`).join('L') + 'Z';
}
