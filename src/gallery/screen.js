// 케이크 전시장 화면: 목록(최신순/인기순) → 상세(좋아요·공유). 데이터는 api.js 만 사용한다.
// 사용자가 입력한 문자열(케이크 이름)은 항상 textContent / 속성으로만 넣는다(HTML 로 해석하지 않음).
import { galleryApi, SORTS } from './api.js';
import { shelfArt } from './shelfArt.js';
import { FLAVORS } from '../state/dough.js';

const SHAPE_NAMES = { round: '원형', bread: '식빵', heart: '하트', star: '별', bear: '곰돌이', cat: '고양이', rabbit: '토끼', cloud: '구름', free: '자유 모양' };

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function button(cls, text, onClick) { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; }
const flavorName = f => (FLAVORS[f] ? FLAVORS[f].name : '');
const dateText = t => (Number.isFinite(t) ? new Date(t).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }) : '');

export class GalleryScreen {
  constructor(app, { toast, onClose }) {
    this.toast = toast; this.onClose = onClose;
    this.root = el('section', 'gallery hidden'); this.root.id = 'gallery'; app.appendChild(this.root);
    this.sort = 'new'; this.page = 0; this.items = []; this.liked = new Set(); this.pending = new Set(); this.token = 0; this.detail = null; this.state = 'idle';

    const head = el('header', 'gal-head');
    this.back = button('btn sub gal-back', '←', () => (this.detail ? this.closeDetail() : this.close())); this.back.id = 'gal-back'; this.back.setAttribute('aria-label', '뒤로');
    const title = el('div', 'gal-title'); title.append(el('h2', null, '케이크 전시장'), el('p', null, '모두가 만든 케이크를 구경해요'));
    head.append(this.back, title, el('span', 'gal-spacer'));

    this.tabs = el('div', 'gal-tabs');
    for (const [key, label] of [['new', '최신순'], ['popular', '인기순']]) { const b = button('btn sub', label, () => this.setSort(key)); b.dataset.sort = key; this.tabs.append(b); }
    const mode = galleryApi.mode === 'remote' ? null : el('p', 'gal-mode', '시험 모드 · 이 화면에서만 보여요');

    this.scroll = el('div', 'gal-scroll');
    this.grid = el('div', 'gal-grid');
    this.status = el('div', 'gal-status');
    this.more = button('btn sub gal-more', '더 보기', () => this.load(this.page + 1));
    const stall = el('div', 'gal-stall'); stall.append(el('div', 'gal-awning'), this.grid, el('div', 'gal-base'));
    this.scroll.append(this.status, stall, this.more);

    this.view = el('div', 'gal-detail hidden');
    this.root.append(head, this.tabs, ...(mode ? [mode] : []), this.scroll, this.view);
    window.addEventListener('resize', () => { if (this.opened) this.fillSlots(); });
  }

  get opened() { return !this.root.classList.contains('hidden'); }
  open(focusId) {
    this.root.classList.remove('hidden'); this.sort = 'new'; this.closeDetail(); this.dress();
    return this.load(0).then(() => { if (focusId) return this.openById(focusId); return null; });
  }
  close() { this.token++; this.closeDetail(); this.root.classList.add('hidden'); this.onClose && this.onClose(); }
  setSort(sort) { if (!SORTS[sort] || (sort === this.sort && this.state !== 'error')) return null; this.sort = sort; return this.load(0); }

  // 매대 그림(처음 열 때 한 번)
  dress() {
    for (const [key, url] of Object.entries(shelfArt())) this.root.style.setProperty('--art-' + key, `url(${url})`);
  }
  // 마지막 줄의 남는 자리와 최소 3단을 빈 받침대로 채워 매대 모양을 유지한다
  fillSlots() {
    for (const s of this.grid.querySelectorAll('.gal-slot')) s.remove();
    const cols = getComputedStyle(this.grid).gridTemplateColumns.split(' ').length, n = this.items.length;
    for (let i = n; i < Math.max(3, Math.ceil(n / cols)) * cols; i++) {
      const slot = el('div', (i + Math.floor(i / cols)) % 2 ? 'gal-slot dome' : 'gal-slot'); slot.setAttribute('aria-hidden', 'true');
      slot.append(el('div', 'gal-niche'), el('div', 'gal-plank')); this.grid.append(slot);
    }
  }

  async load(page) {
    const token = ++this.token; this.page = page; this.state = 'loading';
    for (const b of this.tabs.children) b.classList.toggle('on', b.dataset.sort === this.sort);
    if (!page) { this.items = []; this.grid.textContent = ''; this.scroll.scrollTop = 0; }
    this.more.hidden = true; this.showStatus('불러오는 중이에요…'); this.fillSlots();
    try {
      const { items, more } = await galleryApi.list(this.sort, page);
      if (token !== this.token) return;
      const fresh = items.filter(v => !this.items.some(o => o.id === v.id));
      this.items.push(...fresh); for (const item of fresh) this.grid.append(this.card(item));
      this.fillSlots();
      this.more.hidden = !more; this.state = 'ready';
      this.showStatus(this.items.length ? '' : '아직 전시된 케이크가 없어요');
      const mine = await galleryApi.myLikes(fresh.map(v => v.id)).catch(() => []);
      if (token !== this.token) return;
      for (const id of mine) { this.liked.add(id); this.paintLikes(id); }
    } catch (e) {
      if (token !== this.token) return;
      this.state = 'error';
      this.showStatus(e && e.message ? e.message : '불러오지 못했어요', e && e.kind === 'closed' ? null : () => this.load(page));
    }
  }
  showStatus(text, retry) {
    this.status.textContent = ''; this.status.hidden = !text; if (!text) return;
    this.status.append(el('p', null, text));
    if (retry) this.status.append(button('btn sub', '다시 시도', retry));
  }

  likeButton(item) {
    const b = button('gal-like', '', e => { e.stopPropagation(); this.toggleLike(item); });
    b.dataset.like = item.id; this.fillLike(b, item); return b;
  }
  fillLike(b, item) {
    const on = this.liked.has(item.id);
    b.textContent = `${on ? '♥' : '♡'} ${item.likes}`; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', `좋아요 ${item.likes}개`);
  }
  paintLikes(id) {
    const item = this.find(id); if (!item) return;
    for (const b of this.root.querySelectorAll(`[data-like="${CSS.escape(id)}"]`)) this.fillLike(b, item);
  }
  find(id) { return this.items.find(v => v.id === id) || (this.detail && this.detail.id === id ? this.detail : null); }

  card(item) {
    const card = el('article', 'gal-card'); card.dataset.id = item.id;
    const open = button('gal-open', null, () => this.openDetail(item));
    const img = el('img'); img.src = item.image; img.alt = item.name; img.loading = 'lazy'; img.decoding = 'async';
    const niche = el('span', 'gal-niche'); niche.append(img);
    open.append(niche, el('span', 'gal-plank'), el('span', 'gal-name', item.name));
    card.append(open, this.likeButton(item));
    return card;
  }

  async toggleLike(item) {
    if (this.pending.has(item.id)) return;                     // 연타 중복 방지
    this.pending.add(item.id);
    const on = !this.liked.has(item.id);
    try {
      const r = await galleryApi.setLike(item.id, on);
      r.liked ? this.liked.add(item.id) : this.liked.delete(item.id);
      for (const v of [this.items.find(o => o.id === item.id), this.detail, item]) if (v && v.id === item.id) v.likes = r.likes;
      this.paintLikes(item.id);
    } catch (e) { this.toast(e && e.message ? e.message : '좋아요를 저장하지 못했어요'); }
    finally { this.pending.delete(item.id); }
  }

  async openById(id) {
    let item = this.items.find(v => v.id === id);
    if (!item) item = await galleryApi.get(id).catch(() => null);
    if (item && this.opened) this.openDetail(item);
  }
  openDetail(item) {
    this.detail = item; this.view.textContent = '';
    const img = el('img', 'gal-photo'); img.src = item.image; img.alt = item.name;
    const meta = el('p', 'gal-meta', [flavorName(item.flavor), SHAPE_NAMES[item.shape], dateText(item.createdAt)].filter(Boolean).join(' · '));
    const row = el('div', 'gal-actions');
    row.append(this.likeButton(item), button('btn sub', '공유하기', () => this.share(item)), button('btn main', '닫기', () => this.closeDetail()));
    const niche = el('div', 'gal-niche'); niche.append(img);
    const box = el('div', 'gal-box'); box.append(niche, el('div', 'gal-plank'), el('h3', null, item.name), meta, row);
    this.view.append(box); this.view.classList.remove('hidden');
  }
  closeDetail() { this.detail = null; if (this.view) { this.view.classList.add('hidden'); this.view.textContent = ''; } }
  async share(item) {
    const url = location.origin + location.pathname + '?cake=' + encodeURIComponent(item.id);
    try {
      if (navigator.share) { await navigator.share({ title: item.name, text: `${item.name} 🎂 #CCOJIKPLAY`, url }); return; }
      await navigator.clipboard.writeText(url); this.toast('링크를 복사했어요');
    } catch (e) { if (!e || e.name !== 'AbortError') this.toast('공유하지 못했어요'); }
  }
}
