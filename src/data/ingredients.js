// 재료 데이터. 분말(powder) / 액체(liquid) / 고체(solid) 3종류.
// unit: 한 번 누를 때 들어가는 양, max: 재료별 상한, tint: 반죽 색에 미치는 영향 가중치, wet: 수분 기여도
// hidden: UI에 노출하지 않고 내부에서 자동으로 처리하는 재료 (설탕·이스트·물)
export const MAX_TOTAL = 600; // 볼에 담을 수 있는 총량 (g/ml)

export const INGREDIENTS = [
  { id: 'flour',  name: '강력분',   icon: '🌾', kind: 'powder', unit: 50, max: 300, color: '#F4EBD8', tint: 1.0, wet: 0,    unitLabel: 'g' },
  { id: 'milk',   name: '우유',     icon: '🥛', kind: 'liquid', unit: 50, max: 250, color: '#F6F0E6', tint: 0.6, wet: 1.0,  unitLabel: 'ml' },
  { id: 'water',  hidden: true, name: '물',       icon: '💧', kind: 'liquid', unit: 50, max: 250, color: '#BFDDEA', tint: 0.05, wet: 1.0, unitLabel: 'ml' },
  { id: 'egg',    name: '계란',     icon: '🥚', kind: 'liquid', unit: 50, max: 150, color: '#F0C040', tint: 1.2, wet: 0.75, unitLabel: 'g' },
  { id: 'sugar',  hidden: true, name: '설탕',     icon: '🧂', kind: 'powder', unit: 20, max: 100, color: '#FFFDF5', tint: 0.5, wet: 0,    unitLabel: 'g' },
  { id: 'butter', name: '버터',     icon: '🧈', kind: 'solid',  unit: 25, max: 100, color: '#FBDA5C', tint: 0.8, wet: 0.1,  unitLabel: 'g', solid: { count: 1, size: [0.44, 0.26, 0.34], melt: 0.65 } },
  { id: 'yeast',  hidden: true, name: '이스트',   icon: '🟤', kind: 'powder', unit: 3,  max: 12,  color: '#C9A66B', tint: 2.0, wet: 0,    unitLabel: 'g' },
  { id: 'cocoa',  name: '코코아',   icon: '🍫', kind: 'powder', unit: 15, max: 90,  color: '#5A3220', tint: 16, wet: 0,   unitLabel: 'g' },
  { id: 'berry',  name: '딸기',     icon: '🍓', kind: 'powder', unit: 20, max: 60,  color: '#E8688A', tint: 15,  wet: 0,    unitLabel: 'g' },
  { id: 'matcha', name: '말차',     icon: '🍵', kind: 'powder', unit: 10, max: 60,  color: '#7BA05B', tint: 28, wet: 0,   unitLabel: 'g' },
  { id: 'choco',  name: '초콜릿 칩', icon: '🟫', kind: 'solid',  unit: 15, max: 60,  color: '#3B2316', tint: 0,   wet: 0,    unitLabel: 'g', solid: { count: 8, size: [0.11, 0.09, 0.11], melt: 0 } },
  { id: 'raisin', name: '건포도',   icon: '🍇', kind: 'solid',  unit: 15, max: 60,  color: '#5B2E3F', tint: 0,   wet: 0,    unitLabel: 'g', solid: { count: 6, size: [0.13, 0.09, 0.1], melt: 0 } },
  { id: 'cheese', name: '치즈',     icon: '🧀', kind: 'solid',  unit: 20, max: 80,  color: '#F5B83D', tint: 0.2, wet: 0.05, unitLabel: 'g', solid: { count: 2, size: [0.2, 0.16, 0.2], melt: 0.15 } },
];
export const BY_ID = Object.fromEntries(INGREDIENTS.map(i => [i.id, i]));

export function hexToRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
