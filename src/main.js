// 진입점: 엔진·월드·UI·상태를 묶고 단계 전환을 관리한다.
import './style.css';
import { bgm, bindSoundButton } from './audio/bgm.js';
import { Engine } from './render/engine.js';
import { World } from './render/world.js';
import { GameState } from './state/gameState.js';
import { recalc } from './state/dough.js';
import { defaultName } from './core/naming.js';
import { UI } from './ui/ui.js';
import { Guide } from './ui/guide.js';
import { sfx } from './audio/sfx.js';
import { bindPointer } from './input/pointer.js';
import { STAGES, CRAFT_COUNT, EAT_INDEX } from './stages/index.js';
import { ensureCreation, transition, isSealed } from './state/creation.js';
import { GalleryScreen } from './gallery/screen.js';
import { galleryApi } from './gallery/api.js';
import { GALLERY } from './gallery/config.js';
import { buildShowcaseBody } from './showcase.js';
import { buildResultFile, composeThumbnail, isInAppBrowser } from './share/saveImage.js';
import { shareText, copyLink } from './share/link.js';

class Game {
  constructor() {
    this.ui = new UI();
    this.state = new GameState(); recalc(this.state.dough);
    this.engine = new Engine(document.getElementById('gl'));
    this.world = new World(this.engine);
    this.result = null; this.guide = new Guide(this.engine); this.sfx = sfx;
    this.ctx = { state: this.state, engine: this.engine, world: this.world, ui: this.ui, game: this, onResult: r => this.showResult(r) };
    this.ui.buildDots(CRAFT_COUNT); this.engine.insetsFn = () => (this.stage.intro ? { top: 0, bottom: 0 } : this.ui.insets());
    this.gallery = new GalleryScreen(document.getElementById('app'), { toast: m => this.ui.toast(m), onMake: () => this.makeFromGallery() });
    this.bindUI();
    bindPointer(this.engine.canvas, () => {
      const stage = STAGES[this.state.stageIndex], st = stage.pointer || {};
      return { hover: e => st.hover && st.hover(this.ctx, e), down: e => st.down && st.down(this.ctx, e), move: e => st.move && st.move(this.ctx, e), up: e => st.up && st.up(this.ctx, e),
        cancel: e => (st.cancel ? st.cancel(this.ctx, e) : st.up && st.up(this.ctx, e)),
        pinch: (e, ratio) => { if (this.engine.zoomEnabled) this.engine.zoomBy(ratio); },      // 두 손가락 핀치 = 확대/축소
        orbit: stage.freeOrbit ? (e, dx, dy) => this.engine.orbitBy(-dx * 0.0095, dy * 0.3) : undefined,      // 두 손가락 이동 / 우클릭 드래그 = 시점 회전
        orbitStart: () => st.orbitStart && st.orbitStart(this.ctx) };
    });
    this.engine.onFrame((dt, t) => this.frame(dt, t));
    this.goTo(0, true);
    bgm.start();      // 메인 화면부터 배경음악 (자동 재생이 막힌 브라우저에서는 첫 조작 때 시작)
    const shared = new URLSearchParams(location.search).get('cake'); if (shared) this.openGallery(shared);      // 공유 받은 전시 링크
  }
  get stage() { return STAGES[this.state.stageIndex]; }

  bindUI() {
    const { ui } = this;
    ui.el.start.addEventListener('click', () => { bgm.start(); this.goTo(1); });
    this.bgm = bgm; bindSoundButton(document.getElementById('btn-sound'));
    document.addEventListener('click', e => { if (e.target.closest && e.target.closest('button, a.btn')) sfx.play('click'); }, true);      // 버튼 누름 (비활성 버튼은 click 이 오지 않는다)
    document.getElementById('btn-sound').addEventListener('click', () => { if (bgm.muted) sfx.stopAll(); });
    ui.el.next.addEventListener('click', () => { const s = this.stage; if (!s.canNext(this.ctx)) return; if (s.leaveDone) s.leaveDone(this.ctx); const i = this.state.stageIndex + 1; if (s.takeOut && s.takeOut(this.ctx, () => this.goTo(i))) return; this.goTo(i); });
    ui.el.prev.addEventListener('click', () => this.goTo(this.state.stageIndex - 1));
    ui.el.reset.addEventListener('click', () => this.resetStage());
    const $ = id => document.getElementById(id);
    $('btn-save').addEventListener('click', () => this.onSave());
    if (import.meta.env.DEV) import('./devExport.js').then(m => m.mountSaveButton(this));      // 개발자 전용 3D 데이터 저장 버튼(배포 빌드에는 들어가지 않는다)
    $('btn-share').addEventListener('click', () => this.onShare());
    $('btn-again').addEventListener('click', () => this.restart());
    $('btn-exhibit').addEventListener('click', () => this.askExhibit());
    $('btn-eat').addEventListener('click', () => this.askEat());
    $('btn-mine').addEventListener('click', () => this.openGallery(this.state.dough.galleryId));
    $('btn-gallery').addEventListener('click', () => { bgm.start(); this.openGallery(); });
    $('angle-yes').addEventListener('click', () => this.confirmAngle());
    $('angle-no').addEventListener('click', () => this.endAngle());
    $('confirm-no').addEventListener('click', () => this.closeConfirm());
    $('confirm-modal').addEventListener('click', e => { if (e.target.id === 'confirm-modal') this.closeConfirm(); });
    $('confirm-yes').addEventListener('click', () => { const run = this.confirmRun; this.closeConfirm(); if (run) run(); });
    $('res-name').addEventListener('input', e => { this.state.dough.name = e.target.value; });          // 케이크 이름 직접 입력
    $('img-close').addEventListener('click', () => this.closeImageModal());
    $('img-modal').addEventListener('click', e => { if (e.target.id === 'img-modal') this.closeImageModal(); });
    $('img-share').addEventListener('click', () => this.onShare());
    window.addEventListener('contextmenu', e => e.preventDefault());
  }

  // 단계 이동. 이전 단계로 돌아가면 이후 단계에서 만든 데이터는 초기화(일관성 유지), 이전 단계 데이터는 보존
  goTo(i, instant = false) {
    i = Math.max(0, Math.min(STAGES.length - 1, i));
    const cur = this.state.stageIndex, ctx = this.ctx;
    if (this.entered && STAGES[cur].exit) STAGES[cur].exit(ctx);
    sfx.stopAll(); this.closeConfirm();
    if (i < cur) for (let j = STAGES.length - 1; j > i; j--) STAGES[j].resetFields && STAGES[j].resetFields(ctx);   // 뒤에서부터 되돌려야 가장 이른 스냅샷이 마지막에 복원된다
    if ((i === 0 && this.entered) || (cur === 0 && i > 0 && this.entered)) { this.restartData(); }       // 메인 화면의 대표 케이크 데이터는 시작/다시 만들기 때 지운다
    this.ctx.forward = i > cur;
    this.state.setStage(i); this.entered = true;
    this.enterStage(instant);
  }
  enterStage(instant) {
    const s = this.stage, ctx = this.ctx, ui = this.ui;
    this.endAngle(); ui.showIntro(!!s.intro); ui.showResult(false); this.closeImageModal();
    if (!s.keepView) this.engine.resetOrbit();                       // 확대/회전은 꾸미기→결과에서만 유지
    this.engine.zoomEnabled = !!s.zoom; this.engine.setFree(s.freeOrbit);
    ui.setPanel(null); ui.setToolButton(null);
    ui.cache.meters = null;
    this.world.setLayout(s.layout);
    this.engine.setView(s.view, instant);
    this.world.rollingPin.visible = false; this.world.spatula.visible = false;
    if (!s.intro) ui.setStep(this.state.stageIndex, CRAFT_COUNT, s.name);
    s.enter && s.enter(ctx);
    ui.setNav({ nextLabel: s.nextLabel, nextEnabled: false, prevVisible: this.state.stageIndex > 1 && !isSealed(this.state.dough), resetVisible: !s.result && !s.noReset });
  }
  resetStage() {
    const s = this.stage; s.exit && s.exit(this.ctx);
    // 현재 단계 + 이후 단계 데이터 초기화
    for (let j = STAGES.length - 1; j >= this.state.stageIndex; j--) STAGES[j].resetFields && STAGES[j].resetFields(this.ctx);
    this.enterStage(false);
  }
  restartData() { this.guide.reset(); this.state.resetAll(); this.world.mixVisual.reset(); this.world.dough.group.rotation.y = 0; this.world.path.clear(); this.engine.resetOrbit(); }
  restart() { this.goTo(0); }
  // 전시장의 '나도 만들기': 전시장을 닫고 새 케이크를 1단계부터
  makeFromGallery() { this.gallery.close(); bgm.start(); if (this.state.stageIndex) this.restart(); this.goTo(1); }

  showResult(r) {
    this.result = r; ensureCreation(this.state.dough); document.getElementById('res-name').value = this.state.dough.name || '';      // 기본 이름은 미리 채우지 않는다(플레이스홀더만)
    this.drawResult(); this.ui.showResult(true);
  }
  // 완성 케이크 상태에 맞춘 결과 화면: 선택 전 / 전시 중 / 전시 완료
  drawResult(error = '') {
    const $ = id => document.getElementById(id), fate = this.state.dough.fate, done = fate === 'exhibited', pending = fate === 'exhibition_pending';
    $('res-done').hidden = !done; $('btn-mine').hidden = !done; $('res-name').hidden = done; $('res-fate').hidden = done;
    $('res-name').disabled = pending; $('btn-exhibit').disabled = pending; $('btn-eat').disabled = pending; $('btn-again').disabled = pending;
    $('btn-exhibit').textContent = pending ? '전시하는 중…' : error ? '다시 전시하기' : '전시하기';
    $('res-error').textContent = error; $('res-error').hidden = !error;
  }
  confirm(title, text, yes, run) {
    const $ = id => document.getElementById(id);
    $('confirm-title').textContent = title; $('confirm-text').textContent = text; $('confirm-yes').textContent = yes; this.confirmRun = run;
    $('confirm-modal').classList.remove('hidden');
  }
  closeConfirm() { this.confirmRun = null; const m = document.getElementById('confirm-modal'); if (m) m.classList.add('hidden'); }
  askExhibit() { if (this.state.dough.fate === 'completed') this.confirm('케이크를 전시할까요?', '전시한 케이크는 잘라서 먹을 수 없어요.', '전시하기', () => this.startAngle()); }
  // 전시 각도 선택: 지금 보던 시점 그대로 시작해, 돌려 보며 전시장에 올라갈 이미지를 미리 확인한다
  startAngle() {
    if (this.state.dough.fate !== 'completed' || !this.stage.result) return;
    this.angleMode = true; this.anglePrev = null; this.engine.fullPitch = true;
    document.getElementById('angle').classList.remove('hidden'); this.ui.el.app.classList.add('in-angle');
  }
  endAngle() {
    if (!this.angleMode) return; this.angleMode = false; this.engine.fullPitch = false;
    document.getElementById('angle').classList.add('hidden'); this.ui.el.app.classList.remove('in-angle');
  }
  updateAnglePreview(now) {
    const a = this.engine.viewAngle(), p = this.anglePrev;
    if (p && Math.abs(p.az - a.az) < 1e-3 && Math.abs(p.pitch - a.pitch) < 0.05 || (p && now - p.t < 90)) return;
    this.anglePrev = { ...a, t: now };
    const c = document.getElementById('angle-prev'), g = c.getContext('2d');
    g.drawImage(composeThumbnail(this.engine, this.world, c.width, a), 0, 0);
  }
  confirmAngle() { const view = this.engine.viewAngle(); this.endAngle(); this.exhibit(view); }
  askEat() { if (this.state.dough.fate === 'completed') this.confirm('케이크를 잘라 먹을까요?', '잘라 먹는 케이크는 전시할 수 없어요.', '잘라서 먹기', () => this.eat()); }
  eat() { if (transition(this.state.dough, 'eating')) this.goTo(EAT_INDEX); }
  // 전시: 상태를 먼저 '등록 중'으로 바꿔 중복 요청·먹기를 막고, 서버가 성공을 돌려준 뒤에만 '전시됨'
  async exhibit(view) {
    const d = this.state.dough; if (!transition(d, 'exhibition_pending')) return;
    this.drawResult(); let error = '';
    try {
      const image = await this.makeThumbnail(view);
      const { id } = await galleryApi.submit({ creationId: d.creationId, name: this.getName(), flavor: d.flavor || 'plain', shape: d.shape || 'round', ...image });
      d.galleryId = id; transition(d, 'exhibited');
    } catch (e) {
      console.error(e); transition(d, 'completed'); error = (e && e.kind && e.message) || '전시하지 못했어요. 다시 시도해 주세요';
    }
    if (d !== this.state.dough || !this.stage.result) return;
    this.drawResult(error); if (!error) this.ui.celebrate('전시장에 전시했어요!', 'success');
  }
  // 전시용 정사각 이미지(글씨 없음). WebP 를 못 만드는 브라우저는 JPEG, 500KB 를 넘으면 품질을 낮춘다
  async makeThumbnail(view) {
    await new Promise(r => requestAnimationFrame(() => r()));
    const canvas = composeThumbnail(this.engine, this.world, GALLERY.imageSize, view);
    const encode = (type, q) => new Promise(r => canvas.toBlob(r, type, q));
    let type = 'image/webp', blob = null;
    for (const q of [0.9, 0.8, 0.65, 0.5]) {
      blob = await encode(type, q);
      if (!blob || blob.type !== type) { type = 'image/jpeg'; blob = await encode(type, q); }
      if (blob && blob.size <= 480 * 1024) break;
    }
    if (!blob) throw new Error('thumbnail');
    const url = await new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(blob); });
    return { imageBase64: url.slice(url.indexOf(',') + 1), imageType: type };
  }
  openGallery(focusId) { sfx.stopAll(); this.gallery.open(focusId); }
  getName() { const v = document.getElementById('res-name').value.trim(); return v || defaultName(this.state.dough); }      // 비워 두면 저장·공유에만 맛 이름

  // ── 이미지 저장 / 공유 ──
  async makeImage() {
    if (this.imgBusy || !this.result) return null; this.imgBusy = true; this.ui.toast('이미지를 만드는 중이에요…');
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => r())); return await buildResultFile(this.engine, this.world, { title: this.getName() }); }
    catch (e) { console.error(e); this.ui.toast('이미지를 만들지 못했어요'); return null; }
    finally { this.imgBusy = false; }
  }
  async onSave() { const f = await this.makeImage(); if (f) this.openImageModal(f); }
  async onShare() {
    const d = this.state.dough;      // 전시하지 않은 케이크는 열어 볼 수 있는 주소가 없다 → 먼저 전시하도록 안내(전시 후 공유하면 그 케이크가 열린다)
    if (!d.galleryId && d.fate === 'completed' && this.stage.result) { this.closeImageModal(); this.confirm('먼저 전시해야 공유할 수 있어요', '전시장에 올리면 친구도 내 케이크를 볼 수 있어요. 전시한 케이크는 잘라서 먹을 수 없어요.', '전시하기', () => this.startAngle()); return; }
    this.ui.toast((await copyLink(shareText(this.getName(), this.state.dough.galleryId))) ? '링크를 복사했어요' : '링크를 복사하지 못했어요'); }
  // 저장 미리보기: 다운로드 링크 + (인앱 브라우저/iOS 대비) 이미지 길게 눌러 저장
  openImageModal(f) {
    const $ = id => document.getElementById(id); this.closeImageModal(); this.imgFile = f;
    $('img-prev').src = f.url; $('img-dl').href = f.url;
    $('img-hint').textContent = isInAppBrowser() ? '이미지를 길게 눌러 저장하세요, 저장이 안 되면 오른쪽 위 ⋯ 메뉴에서 “기본 브라우저로 열기”를 눌러주세요' : '“이미지 저장”을 누르거나, 이미지를 길게 눌러 저장하세요';
    $('img-modal').classList.remove('hidden');
  }
  closeImageModal() {
    const modal = document.getElementById('img-modal'); if (!modal) return; modal.classList.add('hidden');
    if (this.imgFile) { URL.revokeObjectURL(this.imgFile.url); this.imgFile = null; document.getElementById('img-prev').removeAttribute('src'); }
  }

  frame(dt, t) {
    const s = this.stage, ctx = this.ctx, ui = this.ui, d = this.state.dough;
    s.update && s.update(dt, ctx);
    this.world.update(dt, t, d);
    this.guide.update(dt, s, ctx);
    if (this.angleMode) this.updateAnglePreview(performance.now());
    if (!s.intro) {
      ui.setHint(typeof s.title === 'function' ? s.title(ctx) : (s.title || ''), s.hint(ctx)); ui.setMeters(s.meters(ctx));
      ui.setNav({ nextLabel: s.nextLabel, nextEnabled: !!s.canNext(ctx), prevVisible: this.state.stageIndex > 1 && !isSealed(d), resetVisible: !s.result && !s.noReset });
    }
  }
}

window.__game = new Game();   // QA/디버그용
window.__showcase = { buildShowcaseBody };
