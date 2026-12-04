// 저장/공유용 결과 이미지(1080×1920 PNG)와 전시장용 썸네일. 흰 바탕·검정 글씨의 담백한 템플릿.
// 3D 는 render/studio.js 의 저장 전용 촬영 환경에서 따로 렌더한다. 게임 HUD·버튼은 포함되지 않는다.
import { renderStudio, STUDIO_BG } from '../render/studio.js';

const FONT = "'Pretendard Variable','Pretendard','Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif";
export const IMG_W = 1080, IMG_H = 1920;
const PHOTO_Y = 290, PHOTO_H = 1320;
const TITLE = '나의 케이크', BRAND = 'CCOJIK PLAY', HANDLE = '@ccojik.dh';

export function isInAppBrowser() { return /Instagram|FBAN|FBAV|KAKAOTALK|; wv\)|Line\/|NAVER|DaumApps|Snapchat|musical_ly/i.test(navigator.userAgent || ''); }

// 캔버스에 그리기 전에 한글 글꼴 조각을 실제로 내려받아 둔다(동적 서브셋 글꼴)
async function loadFonts(text) {
  if (!document.fonts || !document.fonts.load) return;
  const wait = Promise.all([600, 700, 800].map(w => document.fonts.load(`${w} 48px 'Pretendard Variable'`, text))).catch(() => {});
  await Promise.race([wait, new Promise(res => setTimeout(res, 2500))]);
}
// 폭에 맞게 크기를 줄이고, 그래도 넘치면 말줄임
function fitLine(g, text, maxW, size, weight) {
  const font = s => `${weight} ${s}px ${FONT}`; for (g.font = font(size); size > 34 && g.measureText(text).width > maxW; g.font = font(size)) size -= 2;
  let t = text; while (g.measureText(t).width > maxW && t.length > 1) t = t.slice(0, -2) + '…'; return t;
}
function spaced(g, text, x, y, spacing) { g.save(); if ('letterSpacing' in g) { g.letterSpacing = spacing + 'px'; x += spacing / 2; } g.fillText(text, x, y); g.restore(); }

export function composeResultImage(engine, world, info) {
  const c = document.createElement('canvas'); c.width = IMG_W; c.height = IMG_H; const g = c.getContext('2d');
  g.fillStyle = STUDIO_BG; g.fillRect(0, 0, IMG_W, IMG_H);
  g.drawImage(renderStudio(engine, world, { width: IMG_W, height: PHOTO_H }), 0, PHOTO_Y);      // 테두리·그림자 없이 배경과 이어진다
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillStyle = '#777777'; g.font = `700 28px ${FONT}`; spaced(g, BRAND, IMG_W / 2, 164, 9);
  g.fillStyle = '#000000'; g.font = `800 62px ${FONT}`; g.fillText(TITLE, IMG_W / 2, 258);
  g.fillStyle = '#111111'; const name = fitLine(g, info.title, 900, 52, 700); g.fillText(name, IMG_W / 2, 1688);
  g.fillStyle = '#999999'; g.font = `600 28px ${FONT}`; g.fillText(HANDLE, IMG_W / 2, 1808);
  return c;
}
// 전시장 카드용: 글씨 없이 케이크만 크게 (저장 이미지와 별도 생성)
export function composeThumbnail(engine, world, size = 720) { return renderStudio(engine, world, { width: size, height: size, fill: 0.96 }); }

export const canvasToBlob = c => new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('toBlob'))), 'image/png'));

// 이미지 생성 → { blob, url, file }. 미리보기는 이 PNG 를 그대로 보여준다
export async function buildResultFile(engine, world, info) {
  await loadFonts(BRAND + TITLE + HANDLE + info.title);
  const canvas = composeResultImage(engine, world, info), blob = await canvasToBlob(canvas);
  return { blob, url: URL.createObjectURL(blob), file: new File([blob], 'ccojik-cake.png', { type: 'image/png' }) };
}
// 파일 공유 지원 여부 (Web Share Level 2)
export function canShareFile(file) { try { return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [file] })); } catch (_) { return false; } }
export async function shareFile(file, info) {
  try { await navigator.share({ files: [file], title: info.title, text: `${info.title} 🎂 #CCOJIKPLAY` }); return 'shared'; }
  catch (e) { return e && e.name === 'AbortError' ? 'cancel' : 'fail'; }
}
