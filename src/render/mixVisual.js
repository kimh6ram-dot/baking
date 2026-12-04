// 보울/도마 위 재료·반죽의 화면 표현. 실제 상태는 MatField(위치 기반 2.5D 높이장)가 가지고 있고, 여기서는 갱신·렌더만 이어준다.
// (이전의 슬롯 고정 가루 더미·우유 웅덩이·계란 오브젝트는 투입 위치와 무관하게 중앙에 생겼기 때문에 제거됨)
import * as THREE from 'three';
import { MatField } from '../sim/matfield.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export class MixVisual {
  constructor() {
    this.group = new THREE.Group(); this.field = new MatField(this.group); this.swirl = 0; this.swirlVel = 0; this.statT = 0;
  }
  reset() { this.field.reset(); this.field.mode = 'bowl'; this.swirl = 0; this.swirlVel = 0; }
  pileHeightAt(x, z) { return this.field.heightAt(x, z); }               // 쌓인 재료 표면 높이 (낙하물·주걱·버터 안착용)
  puddleHeightAt() { return 0; }                                        // 액체도 같은 높이장에 포함
  contactAt(x, z) { return this.field.coverAt(x, z, 0.4, 0.03); }       // 주걱 머리가 재료에 걸치는가
  update(d, dt, time) {
    const f = this.field; if (d.body) return;
    f.update(d, dt); this.statT -= dt;
    if (this.statT <= 0) { this.statT = 0.15; f.computeStats(d.params.color); }
    const cc = new THREE.Color(d.params.color[0], d.params.color[1], d.params.color[2]).getRGB({}, THREE.SRGBColorSpace);
    f.lump = d.mixed ? 0.012 * (1 - clamp(d.knead || 0)) : 0;                       // 덜 치댄 반죽은 표면이 울퉁불퉁
    f.mesh.material.bumpScale = f.mode === 'board' ? 0.8 - 0.6 * clamp(d.knead || 0) : 0.8;      // 치댈수록 결이 고와진다
    f.render([cc.r, cc.g, cc.b], d.mixed ? 1 : ss(0.25, 0.95, d.mix));
  }
}
