// 중앙 게임 상태. 단계 인덱스 + 반죽 데이터를 한 곳에서 관리한다.
import { createDough, recalc } from './dough.js';

export class GameState {
  constructor() { this.stageIndex = 0; this.dough = createDough(); this.listeners = new Set(); }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.listeners.forEach(fn => fn(this)); }
  setStage(i) { this.stageIndex = i; this.emit(); }
  resetAll() { this.dough = createDough(); recalc(this.dough); this.stageIndex = 0; this.emit(); }
}
