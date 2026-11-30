// 단계 목록. 순서 = 게임 진행 순서 (0: 메인 화면, 1~8: 제작 단계)
import { mixStage } from './mix.js';
import { shapeStage } from './shape.js';
import { fermentStage } from './ferment.js';
import { bakeStage } from './bake.js';
import { decorateStage } from './decorate.js';
import { resultStage } from './result.js';
import { introStage, kneadStage, rollStage } from './others.js';

export const STAGES = [introStage, mixStage, kneadStage, rollStage, shapeStage, fermentStage, bakeStage, decorateStage, resultStage];
export const CRAFT_COUNT = STAGES.length - 1;
