// 첫 조작 안내: 3D 장면의 조작 위치 위에 잠깐 뜨는 작은 그림. 패널이 아니라 장면에 얹히며 입력을 막지 않는다.
// 처음 조작하기 전이나 한동안 입력이 없을 때만 보이고, 조작하는 순간 사라진다.
//   stage.guide(ctx) → { type, x, y, z, r } | null   (x,y,z: 월드 위치, r: 월드 반경)
const FIRST = 0.7, IDLE = 7;      // 처음: 0.7초 뒤, 한 번 해본 동작: 7초 동안 입력이 없을 때

const dot = (cls = '') => `<circle class="g-dot ${cls}" cx="50" cy="50" r="9"/>`;
const ART = {
  drop: `<circle class="g-ring" cx="50" cy="50" r="30"/><g class="g-tap">${dot()}</g>`,
  circle: `<circle class="g-path" cx="50" cy="50" r="32"/><path class="g-head" d="M82 50 l-8 -3 l8 14 l8 -14 z"/><g class="g-orbit"><g transform="translate(32 0)">${dot()}</g></g>`,
  pressdrag: `<path class="g-path" d="M40 50 H86"/><path class="g-head" d="M92 50 l-12 -8 v16 z"/><g class="g-drag" style="--dx:-10px">${dot()}</g>`,
  updown: `<path class="g-path" d="M50 20 V80"/><path class="g-head" d="M50 8 l-8 12 h16 z M50 92 l-8 -12 h16 z"/><g class="g-updown">${dot()}</g>`,
  place: `<circle class="g-ring" cx="50" cy="50" r="30"/><circle class="g-ring g-late" cx="50" cy="50" r="30"/><g class="g-tap">${dot()}</g>`,
};

export class Guide {
  constructor(engine) {
    this.engine = engine; this.acted = new Set(); this.key = ''; this.idle = 0; this.held = 0;
    const el = this.el = document.createElement('div'); el.id = 'guide'; el.setAttribute('aria-hidden', 'true'); document.getElementById('app').appendChild(el);
    const touch = () => { if (this.key) this.acted.add(this.key); this.idle = 0; this.hide(); };
    window.addEventListener('pointerdown', () => { this.held++; touch(); }, true);
    for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, () => { this.held = Math.max(0, this.held - 1); this.idle = 0; }, true);
  }
  hide() { this.el.classList.remove('show'); }
  reset() { this.acted.clear(); this.key = ''; this.idle = 0; this.hide(); }
  update(dt, stage, ctx) {
    const g = stage.guide ? stage.guide(ctx) : null, key = g ? `${stage.id}:${g.type}` : '';
    if (key !== this.key) { this.key = key; this.idle = 0; this.hide(); if (g) this.el.innerHTML = `<svg viewBox="0 0 100 100">${ART[g.type]}</svg>`; }
    if (!g) return;
    if (this.held) { this.idle = 0; return; }
    this.idle += dt;
    if (this.idle < (this.acted.has(key) ? IDLE : FIRST)) return;
    const cam = this.engine.camera, rect = this.engine.canvas.getBoundingClientRect();
    const px = (x, y, z) => { const v = cam.position.clone().set(x, y, z).project(cam); return [rect.left + (v.x + 1) / 2 * rect.width, rect.top + (1 - v.y) / 2 * rect.height]; };
    const [cx, cy] = px(g.x, g.y, g.z), [ex] = px(g.x + g.r, g.y, g.z), size = Math.max(88, Math.min(260, Math.abs(ex - cx) * 2 / 0.7));
    this.el.style.cssText = `left:${cx}px;top:${cy}px;width:${size}px;height:${size}px`; this.el.classList.add('show');
  }
}
