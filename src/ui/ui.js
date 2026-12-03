// DOM UI 컨트롤러: 상단(단계/안내), HUD 미터, 하단 패널·내비게이션, 인트로/결과 오버레이.
const $ = id => document.getElementById(id);

export class UI {
  constructor() {
    this.el = {
      app: $('app'), prev: $('btn-prev'), dots: $('dots'), title: $('title'), hint: $('hint'), meters: $('meters'),
      toast: $('toast'), panel: $('panel'), top: $('top'), bottom: $('bottom'), resultBox: $('result'), reset: $('btn-reset'), next: $('btn-next'), toolSlot: $('tool-slot'),
      intro: $('intro'), start: $('btn-start'), result: $('result'),
    };
    this.cache = {}; this.toastTimer = 0;
  }
  // HUD 가 가리는 위/아래 높이(px): 카메라가 조작 대상을 HUD 사이 빈 공간 중앙에 두도록 엔진이 사용한다
  insets() {
    const H = window.innerHeight, vis = el => el && el.offsetParent !== null; let top = 0, bottom = 0;
    if (vis(this.el.top)) { const c = document.getElementById('hud-mid'); top = Math.max(c.getBoundingClientRect().bottom, 0) + 12; }
    if (vis(this.el.bottom)) { const r = ['panel', 'nav-left', 'nav-right'].map(id => document.getElementById(id)).filter(e => e && e.offsetParent !== null && e.children.length).map(e => e.getBoundingClientRect().top); if (r.length) bottom = H - Math.min(...r) + 12; }
    if (vis(this.el.resultBox)) bottom = Math.max(bottom, H - this.el.resultBox.getBoundingClientRect().top + 6);
    return { top, bottom };
  }
  introInsets() { const H = window.innerHeight, t = document.querySelector('#intro .title-block'), b = document.getElementById('btn-start'); return { top: t ? t.getBoundingClientRect().bottom + 6 : 0, bottom: b ? H - b.getBoundingClientRect().top + 6 : 0 }; }
  setIf(key, el, prop, val) { if (this.cache[key] !== val) { this.cache[key] = val; el[prop] = val; } }
  buildDots(n) {
    this.el.dots.innerHTML = ''; for (let i = 0; i < n; i++) { const s = document.createElement('i'); this.el.dots.appendChild(s); }
  }
  // 진행 표시: 안내 박스 아래의 작은 점. 단계명·번호는 화면에 쓰지 않는다(완성 화면에서는 숨김)
  setStep(index, total, name) {
    this.el.dots.hidden = index > total; this.el.dots.setAttribute('aria-label', `전체 ${total}단계 중 ${Math.min(index, total)}단계 ${name}`);
    [...this.el.dots.children].forEach((d, i) => { d.className = i + 1 < index ? 'done' : (i + 1 === index ? 'cur' : ''); });
  }
  setHint(title, sub) { this.setIf('title', this.el.title, 'textContent', title); this.setIf('hint', this.el.hint, 'textContent', sub); }   // 메인 문구 + 한 줄 보조 설명
  setMeters(list) {
    const key = JSON.stringify(list); if (this.cache.meters === key) return; this.cache.meters = key;
    this.el.meters.innerHTML = list.map(m => `<div class="meter"><div class="m-top"><span>${m.label}</span><b>${m.text}</b></div>${m.value == null ? '' : `<div class="bar"><i style="width:${Math.round(m.value * 100)}%"></i></div>`}</div>`).join('');
    this.el.meters.style.display = list.length ? '' : 'none';
  }
  setPanel(fn) { this.el.panel.innerHTML = ''; this.cache.panelKey = null; if (fn) fn(this.el.panel); this.el.panel.style.display = fn ? '' : 'none'; }
  setNav({ nextLabel, nextEnabled, prevVisible, resetVisible }) {
    this.setIf('nl', this.el.next, 'textContent', nextLabel);
    this.el.next.disabled = !nextEnabled;
    this.el.prev.style.visibility = prevVisible ? 'visible' : 'hidden';
    this.el.reset.style.display = resetVisible ? '' : 'none';      // 숨긴 버튼이 자리를 차지해 좁은 화면에서 다음 버튼이 밀려나지 않게
  }
  setToolButton(label, active, onClick) {
    const s = this.el.toolSlot; s.innerHTML = '';
    if (!label) return;
    const b = document.createElement('button'); b.className = 'btn tool' + (active ? ' on' : ''); b.textContent = label; b.type = 'button';
    b.addEventListener('click', onClick); s.appendChild(b); this.toolBtn = b;
  }
  // 내비 줄에 아이콘 버튼 여러 개 (꾸미기: 되돌리기/초기화)
  setToolButtons(list) {
    const s = this.el.toolSlot; s.innerHTML = '';
    for (const it of list) {
      const b = document.createElement('button'); b.className = 'btn tool icon'; b.type = 'button'; b.id = it.id; b.textContent = it.label; b.title = it.title || ''; b.setAttribute('aria-label', it.title || it.label);
      b.addEventListener('click', it.onClick); s.appendChild(b);
    }
  }
  // 시점 전환 버튼 묶음(우측 상단 아래). list 가 없으면 숨긴다
  setViews(list, onPick) {
    const s = document.getElementById('views'); s.innerHTML = ''; s.hidden = !list; if (!list) return;
    for (const v of list) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'btn tool view'; b.dataset.view = v.id; b.textContent = v.label; b.setAttribute('aria-label', v.title);
      b.addEventListener('click', () => { this.markView(v.id); onPick(v.id); }); s.appendChild(b);
    }
  }
  markView(id) { document.querySelectorAll('#views [data-view]').forEach(b => { const on = b.dataset.view === id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
  toast(msg) {
    const t = this.el.toast; t.textContent = msg; t.classList.add('show');
    clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => t.classList.remove('show'), 1500);
  }
  // 굽기 완료 알림: 중앙 팝업 (약 1.8초, 한 번)
  popBake() { this.popCenter('노릇하게 구워졌어요!'); }
  popCenter(text) {
    const el = document.getElementById('bake-pop'); if (!el) return; el.textContent = text; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(this.popTimer); this.popTimer = setTimeout(() => el.classList.remove('show'), 1900);
  }
  hideBakePop() { const el = document.getElementById('bake-pop'); if (el) el.classList.remove('show'); clearTimeout(this.popTimer); }
  showIntro(on) { this.el.intro.classList.toggle('hidden', !on); this.el.app.classList.toggle('in-intro', on); }
  showResult(on) { this.el.result.classList.toggle('hidden', !on); this.el.app.classList.toggle('in-result', on); }
}
