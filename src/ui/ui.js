// DOM UI 컨트롤러: 상단(단계/안내), HUD 미터, 하단 패널·내비게이션, 인트로/결과 오버레이.
const $ = id => document.getElementById(id);

export class UI {
  constructor() {
    this.el = {
      app: $('app'), prev: $('btn-prev'), step: $('step'), dots: $('dots'), title: $('title'), hint: $('hint'), meters: $('meters'),
      toast: $('toast'), panel: $('panel'), reset: $('btn-reset'), next: $('btn-next'), toolSlot: $('tool-slot'),
      intro: $('intro'), start: $('btn-start'), result: $('result'),
    };
    this.cache = {}; this.toastTimer = 0;
  }
  setIf(key, el, prop, val) { if (this.cache[key] !== val) { this.cache[key] = val; el[prop] = val; } }
  buildDots(n) {
    this.el.dots.innerHTML = ''; for (let i = 0; i < n; i++) { const s = document.createElement('i'); this.el.dots.appendChild(s); }
  }
  setStep(index, total, name) {
    this.setIf('step', this.el.step, 'textContent', index > total ? name : `${index}/${total} ${name}`);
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
    this.el.reset.style.visibility = resetVisible ? 'visible' : 'hidden';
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
  toast(msg) {
    const t = this.el.toast; t.textContent = msg; t.classList.add('show');
    clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => t.classList.remove('show'), 1500);
  }
  // 굽기 완료 알림: 중앙 팝업 (약 1.8초, 한 번)
  popBake() {
    const el = document.getElementById('bake-pop'); if (!el) return; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(this.popTimer); this.popTimer = setTimeout(() => el.classList.remove('show'), 1900);
  }
  hideBakePop() { const el = document.getElementById('bake-pop'); if (el) el.classList.remove('show'); clearTimeout(this.popTimer); }
  showIntro(on) { this.el.intro.classList.toggle('hidden', !on); this.el.app.classList.toggle('in-intro', on); }
  showResult(on) { this.el.result.classList.toggle('hidden', !on); this.el.app.classList.toggle('in-result', on); }
}
