// 케이크 기본 이름: 맛 + '케이크'. 플레이어가 이름을 짓지 않았을 때 저장 이미지·전시에만 쓴다.
import { FLAVORS } from '../state/dough.js';

export function defaultName(d) { return `${FLAVORS[d.flavor || 'plain'].name} 케이크`; }
