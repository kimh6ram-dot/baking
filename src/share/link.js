// 공유 = 링크 복사(휴대폰 공유창은 띄우지 않는다). 전시한 케이크는 그 케이크가 열리는 링크, 아니면 게임 주소.
export const cakeLink = id => location.origin + location.pathname + (id ? '?cake=' + encodeURIComponent(id) : '');

export async function copyLink(url) {
  try { await navigator.clipboard.writeText(url); return true; } catch (_) { /* 클립보드 API 가 막힌 인앱 브라우저 등 */ }
  const t = document.createElement('textarea'); t.value = url; t.readOnly = true; t.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(t); t.select(); t.setSelectionRange(0, url.length);
  let ok = false; try { ok = document.execCommand('copy'); } catch (_) { /* 지원 안 함 */ }
  t.remove(); return ok;
}
