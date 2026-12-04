// 단계 목록. 0: 메인 화면, 1~6: 제작 단계(재료 넣기 → 맛 선택·섞기 → 반죽하기 → 모양 만들기 → 굽기 → 꾸미기), 7: 결과, 8: 잘라서 먹기(결과에서만 진입)
import { ingStage, mixStage } from './mix.js';
import { doughStage } from './dough.js';
import { shapeStage } from './shape.js';
import { bakeStage } from './bake.js';
import { decorateStage } from './decorate.js';
import { resultStage } from './result.js';
import { introStage } from './others.js';
import { eatStage } from './eat.js';

export const STAGES = [introStage, ingStage, mixStage, doughStage, shapeStage, bakeStage, decorateStage, resultStage, eatStage];
export const EAT_INDEX = STAGES.indexOf(eatStage);
export const CRAFT_COUNT = 6;
