// 진입점: 엔진·월드·UI·상태를 묶고 단계 전환을 관리한다.
import './style.css';
import { Engine } from './render/engine.js';
import { World } from './render/world.js';
import { GameState } from './state/gameState.js';
import { recalc } from './state/dough.js';
import { defaultName } from './core/naming.js';
import { UI } from './ui/ui.js';
import { bindPointer } from './input/pointer.js';
import { STAGES, CRAFT_COUNT } from './stages/index.js';
import { buildShowcaseBody } from './showcase.js';
import { buildResultFile, canShareFile, shareFile, isInAppBrowser } from './share/saveImage.js';

class Game {
  constructor() {
    this.ui = new UI();
    this.state = new GameState(); recalc(this.state.dough);
    this.engine = new Engine(document.getElementById('gl'));
    this.world = new World(this.engine);
    this.result = null;
    this.ctx = { state: this.state, engine: this.engine, world: this.world, ui: this.ui, game: this, onResult: r => this.showResult(r) };
    this.ui.buildDots(CRAFT_COUNT); this.engine.insetsFn = () => (this.stage.intro ? this.ui.introInsets() : this.ui.insets());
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
  }
  get stage() { return STAGES[this.state.stageIndex]; }

  bindUI() {
    const { ui } = this;
    ui.el.start.addEventListener('click', () => this.goTo(1));
    ui.el.next.addEventListener('click', () => { if (this.stage.canNext(this.ctx)) this.goTo(this.state.stageIndex + 1); });
    ui.el.prev.addEventListener('click', () => this.goTo(this.state.stageIndex - 1));
    ui.el.reset.addEventListener('click', () => this.resetStage());
    const $ = id => document.getElementById(id);
    $('btn-save').addEventListener('click', () => this.onSave());
    $('btn-share').addEventListener('click', () => this.onShare());
    $('btn-again').addEventListener('click', () => this.restart());
    $('res-name').addEventListener('input', e => { this.state.dough.name = e.target.value; });          // 케이크 이름 직접 입력
    $('img-close').addEventListener('click', () => this.closeImageModal());
    $('img-modal').addEventListener('click', e => { if (e.target.id === 'img-modal') this.closeImageModal(); });
    $('img-share').addEventListener('click', async () => { if (this.imgFile && (await shareFile(this.imgFile.file, { title: this.getName() })) === 'shared') this.closeImageModal(); });
    window.addEventListener('contextmenu', e => e.preventDefault());
  }

  // 단계 이동. 이전 단계로 돌아가면 이후 단계에서 만든 데이터는 초기화(일관성 유지), 이전 단계 데이터는 보존
  goTo(i, instant = false) {
    i = Math.max(0, Math.min(STAGES.length - 1, i));
    const cur = this.state.stageIndex, ctx = this.ctx;
    if (this.entered && STAGES[cur].exit) STAGES[cur].exit(ctx);
    if (i < cur) for (let j = STAGES.length - 1; j > i; j--) STAGES[j].resetFields && STAGES[j].resetFields(ctx);   // 뒤에서부터 되돌려야 가장 이른 스냅샷이 마지막에 복원된다
    if ((i === 0 && this.entered) || (cur === 0 && i > 0 && this.entered)) { this.restartData(); }       // 메인 화면의 대표 케이크 데이터는 시작/다시 만들기 때 지운다
    this.ctx.forward = i > cur;
    this.state.setStage(i); this.entered = true;
    this.enterStage(instant);
  }
  enterStage(instant) {
    const s = this.stage, ctx = this.ctx, ui = this.ui;
    ui.showIntro(!!s.intro); ui.showResult(false); this.closeImageModal();
    if (!s.keepView) this.engine.resetOrbit();                       // 확대/회전은 꾸미기→결과에서만 유지
    this.engine.zoomEnabled = !!s.zoom; this.engine.setFree(s.freeOrbit);
    ui.setPanel(null); ui.setToolButton(null);
    ui.cache.meters = null;
    this.world.setLayout(s.layout);
    this.engine.setView(s.view, instant);
    this.world.rollingPin.visible = false; this.world.spatula.visible = false;
    if (!s.intro) ui.setStep(this.state.stageIndex, CRAFT_COUNT, s.name);
    s.enter && s.enter(ctx);
    ui.setNav({ nextLabel: s.nextLabel, nextEnabled: false, prevVisible: this.state.stageIndex > 1, resetVisible: !s.result && !s.noReset });
  }
  resetStage() {
    const s = this.stage; s.exit && s.exit(this.ctx);
    // 현재 단계 + 이후 단계 데이터 초기화
    for (let j = STAGES.length - 1; j >= this.state.stageIndex; j--) STAGES[j].resetFields && STAGES[j].resetFields(this.ctx);
    this.enterStage(false);
  }
  restartData() { this.state.resetAll(); this.world.mixVisual.reset(); this.world.dough.group.rotation.y = 0; this.world.path.clear(); this.engine.resetOrbit(); }
  restart() { this.goTo(0); }

  showResult(r) {
    this.result = r; document.getElementById('res-name').value = this.state.dough.name || ''; this.ui.showResult(true);      // 기본 이름은 미리 채우지 않는다(플레이스홀더만)
  }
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
    const f = await this.makeImage(); if (!f) return;
    if (canShareFile(f.file)) { const r = await shareFile(f.file, { title: this.getName() }); if (r === 'shared' || r === 'cancel') { URL.revokeObjectURL(f.url); return; } }
    this.openImageModal(f);                                           // 파일 공유 미지원 → 저장 화면으로 대체
  }
  // 저장 미리보기: 다운로드 링크 + (인앱 브라우저/iOS 대비) 이미지 길게 눌러 저장
  openImageModal(f) {
    const $ = id => document.getElementById(id); this.closeImageModal(); this.imgFile = f;
    $('img-prev').src = f.url; $('img-dl').href = f.url;
    $('img-share').hidden = !canShareFile(f.file);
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
    if (!s.intro) {
      ui.setHint(typeof s.title === 'function' ? s.title(ctx) : (s.title || ''), s.hint(ctx)); ui.setMeters(s.meters(ctx));
      ui.setNav({ nextLabel: s.nextLabel, nextEnabled: !!s.canNext(ctx), prevVisible: this.state.stageIndex > 1, resetVisible: !s.result && !s.noReset });
    }
  }
}

window.__game = new Game();   // QA/디버그용
window.__showcase = { buildShowcaseBody };
