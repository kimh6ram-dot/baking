// 저장/공유용 결과 이미지: 게임 UI와 분리된 1080×1920 전용 레이아웃(PNG).
// 3D 장면은 engine.renderSquare 로 따로 렌더(확대 1배 고정)해 텍스트와 합성한다. 버튼·브라우저 UI는 포함되지 않는다.
const FONT = "'Pretendard','Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif";
export const IMG_W = 1080, IMG_H = 1920;

export function isInAppBrowser() { return /Instagram|FBAN|FBAV|KAKAOTALK|; wv\)|Line\/|NAVER|DaumApps|Snapchat|musical_ly/i.test(navigator.userAgent || ''); }

function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function fitText(g, text, maxW, size, weight = 800) { while (size > 36) { g.font = `${weight} ${size}px ${FONT}`; if (g.measureText(text).width <= maxW) break; size -= 4; } return size; }
function wrap(g, text, maxW) {
  const words = text.split(' '), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}

export function composeResultImage(engine, info) {
  const c = document.createElement('canvas'); c.width = IMG_W; c.height = IMG_H; const g = c.getContext('2d');
  // 따뜻한 배경
  const bg = g.createLinearGradient(0, 0, 0, IMG_H); bg.addColorStop(0, '#FFEBC8'); bg.addColorStop(0.55, '#FBD3A2'); bg.addColorStop(1, '#F2A878');
  g.fillStyle = bg; g.fillRect(0, 0, IMG_W, IMG_H);
  for (const [x, y, r, a] of [[160, 260, 420, 0.35], [940, 1080, 520, 0.22], [220, 1720, 380, 0.25]]) { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, `rgba(255,250,235,${a})`); rg.addColorStop(1, 'rgba(255,250,235,0)'); g.fillStyle = rg; g.fillRect(0, 0, IMG_W, IMG_H); }
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  // 브랜드 (작게)
  g.fillStyle = '#9A5A2A'; g.font = `800 34px ${FONT}`; g.save(); if ('letterSpacing' in g) g.letterSpacing = '8px'; g.fillText('CCOJIK PLAY', IMG_W / 2, 118); g.restore();
  // 3D 렌더 (중앙, 둥근 사진 프레임)
  const S = 960, X = (IMG_W - S) / 2, Y = 190, photo = engine.renderSquare(1080);
  g.save(); g.shadowColor = 'rgba(90,40,10,0.35)'; g.shadowBlur = 50; g.shadowOffsetY = 24; roundRect(g, X, Y, S, S, 64); g.fillStyle = '#FFF8EC'; g.fill(); g.restore();
  g.save(); roundRect(g, X + 14, Y + 14, S - 28, S - 28, 52); g.clip(); g.drawImage(photo, X + 14, Y + 14, S - 28, S - 28); g.restore();
  // 이름 / 점수 / 코멘트
  g.fillStyle = '#4A2F18'; const ns = fitText(g, info.title, 940, 92); g.font = `800 ${ns}px ${FONT}`; g.fillText(info.title, IMG_W / 2, 1405);
  g.fillStyle = '#C2561B'; g.font = `900 210px ${FONT}`; const sw = g.measureText(String(info.score)).width; g.font = `800 70px ${FONT}`; const uw = g.measureText('점').width;
  const total = sw + 14 + uw, sx = IMG_W / 2 - total / 2;
  g.textAlign = 'left'; g.font = `900 210px ${FONT}`; g.fillText(String(info.score), sx, 1620); g.font = `800 70px ${FONT}`; g.fillText('점', sx + sw + 14, 1620);
  g.textAlign = 'center'; g.fillStyle = '#4A2F18'; g.font = `800 44px ${FONT}`; g.fillText(`${info.grade} 등급  ·  ${info.bakeLabel}`, IMG_W / 2, 1696);
  g.fillStyle = '#7A4F2B'; g.font = `600 36px ${FONT}`; wrap(g, info.comment, 880).slice(0, 3).forEach((l, i) => g.fillText(l, IMG_W / 2, 1762 + i * 50));
  g.fillStyle = 'rgba(120,70,30,0.7)'; g.font = `700 28px ${FONT}`; g.fillText('@ccojik.dh', IMG_W / 2, 1886);
  return c;
}

export const canvasToBlob = c => new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('toBlob'))), 'image/png'));

// 이미지 생성 → { blob, url, file }
export async function buildResultFile(engine, info) {
  const canvas = composeResultImage(engine, info), blob = await canvasToBlob(canvas);
  return { blob, url: URL.createObjectURL(blob), file: new File([blob], 'ccojik-bread.png', { type: 'image/png' }) };
}
// 파일 공유 지원 여부 (Web Share Level 2)
export function canShareFile(file) { try { return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [file] })); } catch (_) { return false; } }
export async function shareFile(file, info) {
  try { await navigator.share({ files: [file], title: info.title, text: `${info.title} · ${info.score}점 🍞 #CCOJIKPLAY` }); return 'shared'; }
  catch (e) { return e && e.name === 'AbortError' ? 'cancel' : 'fail'; }
}
