// 케이크 전시장 화면: 목록(최신순/인기순) → 상세(좋아요·공유). 데이터는 api.js 만 사용한다.
// 사용자가 입력한 문자열(케이크 이름)은 항상 textContent / 속성으로만 넣는다(HTML 로 해석하지 않음).
import { galleryApi, SORTS } from './api.js';
import { GALLERY } from './config.js';
import { shelfArt } from './shelfArt.js';
import { shareText, copyLink } from '../share/link.js';

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function button(cls, text, onClick) { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; }
const dateText = t => (Number.isFinite(t) ? new Date(t).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }) : '');

const COLS_KEY = 'ccojik-gallery-cols';
// 보기 방식 아이콘: 가로 cols 개 × 세로 2개의 사각형
function gridIcon(cols, size) {
  const step = size + 2, w = cols * step - 2, h = step + size;
  let rects = ''; for (let y = 0; y < 2; y++) for (let x = 0; x < cols; x++) rects += `<rect x="${x * step}" y="${y * step}" width="${size}" height="${size}"/>`;
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}
// 페이지 번호 표시: 7칸 이하로 줄이고 나머지는 … 로 접는다(0부터 센 번호)
function pageList(cur, last) {
  if (last < 7) return Array.from({ length: last + 1 }, (_, i) => i);
  if (cur <= 3) return [0, 1, 2, 3, 4, '…', last];
  if (cur >= last - 3) return [0, '…', last - 4, last - 3, last - 2, last - 1, last];
  return [0, '…', cur - 1, cur, cur + 1, '…', last];
}
const savedCols = () => { try { return Number(localStorage.getItem(COLS_KEY)) === 5 ? 5 : 3; } catch (_) { return 3; } };

export class GalleryScreen {
  constructor(app, { toast, onClose, onMake }) {
    this.toast = toast; this.onClose = onClose; this.onMake = onMake;
    this.root = el('section', 'gallery hidden'); this.root.id = 'gallery'; app.appendChild(this.root);
    this.sort = 'new'; this.page = 0; this.total = null; this.items = []; this.liked = new Set(); this.pending = new Set(); this.token = 0; this.detail = null; this.state = 'idle';

    const head = el('header', 'gal-head');
    this.back = button('btn sub gal-back', '←', () => (this.detail ? this.closeDetail() : this.close())); this.back.id = 'gal-back'; this.back.setAttribute('aria-label', '뒤로');
    const title = el('div', 'gal-title'); title.append(el('h2', null, '케이크 전시장'), el('p', null, '모두가 만든 케이크를 구경해요'));
    head.append(this.back, title, el('span', 'gal-spacer'));

    this.tabs = el('div', 'gal-tabs');
    const sorts = el('div', 'gal-sorts');
    for (const [key, label] of [['new', '최신순'], ['popular', '인기순']]) { const b = button('btn sub', label, () => this.setSort(key)); b.dataset.sort = key; sorts.append(b); }
    this.colTabs = el('div', 'gal-cols');
    for (const [n, size] of [[3, 6], [5, 4]]) { const b = button('btn sub', null, () => this.setCols(n)); b.dataset.cols = n; b.innerHTML = gridIcon(n, size); b.title = `${n}열로 보기`; b.setAttribute('aria-label', b.title); this.colTabs.append(b); }
    this.tabs.append(sorts, this.colTabs);
    const mode = galleryApi.mode === 'remote' ? null : el('p', 'gal-mode', '시험 모드 · 이 화면에서만 보여요');

    this.scroll = el('div', 'gal-scroll'); this.scroll.tabIndex = 0; this.scroll.setAttribute('aria-label', '전시된 케이크 목록');      // 스크롤바를 숨겨도 키보드로 넘길 수 있게
    this.grid = el('div', 'gal-grid');
    this.status = el('div', 'gal-status');
    this.count = el('p', 'gal-count'); this.count.hidden = true;
    this.pager = el('nav', 'gal-pager'); this.pager.setAttribute('aria-label', '페이지 이동'); this.pager.hidden = true;
    const stall = this.stall = el('div', 'gal-stall'); stall.append(el('div', 'gal-awning'), this.grid, el('div', 'gal-base'));
    this.scroll.append(this.count, this.status, stall, this.pager);

    this.view = el('div', 'gal-detail hidden');
    this.root.append(head, this.tabs, ...(mode ? [mode] : []), this.scroll, this.view);
    window.addEventListener('resize', () => { if (this.opened) this.fillSlots(); });
  }

  get opened() { return !this.root.classList.contains('hidden'); }
  open(focusId) {
    this.root.classList.remove('hidden'); this.sort = 'new'; this.closeDetail(); this.dress(); this.setCols(savedCols());
    return this.load(0).then(() => { if (focusId) return this.openById(focusId); return null; });
  }
  close() { this.token++; this.closeDetail(); this.root.classList.add('hidden'); this.onClose && this.onClose(); }
  setSort(sort) { if (!SORTS[sort] || (sort === this.sort && this.state !== 'error')) return null; this.sort = sort; return this.load(0); }

  // 가로 칸 수(3 또는 5). 고른 값은 이 브라우저에 기억한다
  setCols(n) {
    const anchor = this.anchor();      // 열 수를 바꿔도 보고 있던 작품이 화면에 남도록
    this.stall.dataset.cols = n;
    for (const b of this.colTabs.children) { const on = Number(b.dataset.cols) === n; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    try { localStorage.setItem(COLS_KEY, n); } catch (_) { /* 저장소 없음 */ }
    this.fillSlots(); this.restoreAnchor(anchor);
  }
  anchor() {
    const sr = this.scroll.getBoundingClientRect(); if (this.scroll.scrollTop < 4) return null;
    for (const cd of this.grid.querySelectorAll('.gal-card')) { const r = cd.getBoundingClientRect(); if (r.bottom > sr.top + 4) return { id: cd.dataset.id, top: r.top - sr.top }; }
    return null;
  }
  restoreAnchor(a) {
    if (!a) return; const cd = [...this.grid.querySelectorAll('.gal-card')].find(x => x.dataset.id === a.id); if (!cd) return;
    this.scroll.scrollTop += cd.getBoundingClientRect().top - this.scroll.getBoundingClientRect().top - a.top;
  }
  // 매대 그림(처음 열 때 한 번)
  dress() {
    for (const [key, url] of Object.entries(shelfArt())) this.root.style.setProperty('--art-' + key, `url(${url})`);
  }
  // 마지막 줄의 남는 자리는 빈 받침대로 채우고, 페이지가 가득 차지 않았으면 빈 선반을 한 줄 덧붙인다
  fillSlots() {
    for (const s of this.grid.querySelectorAll('.gal-slot')) s.remove();
    const cols = getComputedStyle(this.grid).gridTemplateColumns.split(' ').length, n = this.items.length;
    const rows = Math.max(1, Math.ceil(n / cols) + (n && n < GALLERY.pageSize ? 1 : 0));
    for (let i = n; i < rows * cols; i++) {
      const slot = el('div', (i + Math.floor(i / cols)) % 2 ? 'gal-slot dome' : 'gal-slot'); slot.setAttribute('aria-hidden', 'true');
      slot.append(el('div', 'gal-niche'), el('div', 'gal-plank')); this.grid.append(slot);
    }
  }

  // page: 0부터 센 쪽 번호. 그 쪽에 필요한 작품만 서버에서 받고, 전체 개수는 같은 요청의 count 로 받는다
  async load(page) {
    const token = ++this.token; this.page = page; this.state = 'loading';
    for (const b of this.tabs.querySelectorAll('[data-sort]')) b.classList.toggle('on', b.dataset.sort === this.sort);
    this.items = []; this.grid.textContent = ''; this.scroll.scrollTop = 0;      // 쪽을 옮기면 진열대 맨 위(전체 개수 줄)부터 보여 준다
    this.showStatus('불러오는 중이에요…'); this.paintPager(); this.fillSlots();
    try {
      const { items, total } = await galleryApi.list(this.sort, page);
      if (token !== this.token) return null;
      this.total = total;
      const last = Math.max(0, Math.ceil(total / GALLERY.pageSize) - 1);
      if (page > last) return this.load(last);                  // 그 사이 작품이 줄어 마지막 쪽을 넘어섰다
      const fresh = items.filter((v, i) => items.findIndex(o => o.id === v.id) === i);
      this.items.push(...fresh); for (const item of fresh) this.grid.append(this.card(item));
      this.fillSlots(); this.paintPager(); this.state = 'ready';
      this.showStatus(this.items.length ? '' : '아직 전시된 케이크가 없어요');
      const mine = await galleryApi.myLikes(fresh.map(v => v.id)).catch(() => []);
      if (token !== this.token) return null;
      for (const id of mine) { this.liked.add(id); this.paintLikes(id); }
    } catch (e) {
      if (token !== this.token) return null;
      this.state = 'error';
      this.showStatus(e && e.message ? e.message : '불러오지 못했어요', e && e.kind === 'closed' ? null : () => this.load(page));
    }
  }
  // 전체 개수 줄과 쪽 이동 막대. 숨김 처리된 작품은 서버(RLS)가 이미 빼고 센다
  paintPager() {
    const total = this.total, size = GALLERY.pageSize;
    this.count.hidden = total == null; if (total != null) this.count.textContent = `총 ${total.toLocaleString('ko-KR')}개의 케이크`;
    const pages = total == null ? 0 : Math.ceil(total / size), cur = this.page;
    this.pager.hidden = pages < 2; this.pager.textContent = ''; if (pages < 2) return;
    const go = p => { if (p >= 0 && p < pages && p !== this.page) this.load(p); };
    const row = el('div', 'gal-pages');
    const step = (label, aria, p) => { const b = button('gal-pg', label, () => go(p)); b.setAttribute('aria-label', aria); b.disabled = p < 0 || p >= pages; return b; };
    row.append(step('〈', '이전 페이지', cur - 1));
    for (const p of pageList(cur, pages - 1)) {
      if (p === '…') { row.append(el('span', 'gal-pg-gap', '…')); continue; }
      const b = button('gal-pg', String(p + 1), () => go(p)); b.setAttribute('aria-label', `${p + 1}페이지`);
      if (p === cur) b.setAttribute('aria-current', 'page'); row.append(b);
    }
    row.append(step('〉', '다음 페이지', cur + 1));
    this.pager.append(row, el('p', 'gal-pageinfo', `${cur + 1} / ${pages} 페이지`));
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
    open.setAttribute('aria-label', item.name); open.append(niche, el('span', 'gal-plank'));
    const tag = el('div', 'gal-tag'), name = el('div', 'gal-name', item.name); name.addEventListener('click', () => this.openDetail(item));      // 이름표: 테두리는 tag 에서 한 번만, 제목·좋아요는 같은 폭
    tag.append(name, this.likeButton(item));
    card.append(open, tag);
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
    const row = el('div', 'gal-actions');
    row.append(button('btn sub', '공유하기', () => this.share(item)), this.likeButton(item), button('btn main', '나도 만들기', () => this.onMake && this.onMake()));
    const title = el('div', 'gal-name-row'); title.append(el('h3', null, item.name), el('span', 'gal-date', dateText(item.createdAt)));
    const niche = el('div', 'gal-niche'); niche.append(img);
    const box = el('div', 'gal-box'); box.append(niche, el('div', 'gal-plank'), title, row);
    this.view.append(box); this.view.classList.remove('hidden');
  }
  closeDetail() { this.detail = null; if (this.view) { this.view.classList.add('hidden'); this.view.textContent = ''; } }
  async share(item) { this.toast((await copyLink(shareText(item.name, item.id))) ? '링크를 복사했어요' : '링크를 복사하지 못했어요'); }
}
