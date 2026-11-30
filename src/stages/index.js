// 단계 목록. 0: 메인 화면, 1~5: 제작 단계(재료 섞기 → 반죽하기 → 모양 만들기 → 굽기 → 꾸미기), 6: 결과
import { mixStage } from './mix.js';
import { doughStage } from './dough.js';
import { shapeStage } from './shape.js';
import { bakeStage } from './bake.js';
import { decorateStage } from './decorate.js';
import { resultStage } from './result.js';
import { introStage } from './others.js';

export const STAGES = [introStage, mixStage, doughStage, shapeStage, bakeStage, decorateStage, resultStage];
export const CRAFT_COUNT = 5;
