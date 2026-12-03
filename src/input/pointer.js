// 터치/마우스 통합 입력 (Pointer Events). 캔버스에서 시작한 드래그만 처리한다.
// 손가락 1개 = 조작(꾸미기 등), 2개 = 확대/축소와 시점 회전(orbit 핸들러가 있는 단계). PC 는 우클릭 드래그가 회전.
// 두 번째 손가락이 닿은 뒤에는 모든 손가락을 뗄 때까지 조작이 다시 시작되지 않는다.
const ACCIDENT_MS = 300;      // 이보다 빨리 두 번째 손가락이 닿으면 첫 손가락 입력은 회전하려던 것으로 보고 흔적을 지운다

export function bindPointer(canvas, getHandlers) {
  let activeId = null, lastEvt = null, downAt = 0, pair = null, rot = null;      // pair: 두 손가락 중심/거리, rot: 우클릭 회전
  const pts = new Map();
  const H = () => getHandlers() || {};
  const wrap = (type, e, a, b) => { const h = H(); if (h[type]) h[type](e, a, b); };
  const two = () => { const [a, b] = [...pts.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
  const capture = id => { try { canvas.setPointerCapture(id); } catch (_) { /* 인앱 브라우저 */ } };
  // 진행 중인 1손가락 조작을 끝낸다. 회전 가능한 단계: 방금 시작한 입력만 취소하고, 한참 그린 것은 남긴다
  const stopActive = e => {
    if (activeId === null) return; activeId = null;
    const h = H(); wrap(h.orbit && performance.now() - downAt >= ACCIDENT_MS ? 'up' : 'cancel', lastEvt || e);
  };
  const startRotate = e => { rot = { id: e.pointerId, x: e.clientX, y: e.clientY }; capture(e.pointerId); wrap('orbitStart', e); };

  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (e.pointerType === 'touch' && e.isPrimary) { pts.clear(); pair = null; activeId = null; }      // 첫 손가락: 놓친 pointerup 이 남긴 상태 정리
    if (H().orbit && e.pointerType === 'mouse' && e.button !== 0) { if (e.button === 2 && activeId === null) startRotate(e); return; }      // 왼쪽 버튼만 꾸미기
    if (rot) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); capture(e.pointerId);
    if (pts.size >= 2) { stopActive(e); pair = two(); wrap('orbitStart', e); return; }
    if (activeId !== null) return;
    activeId = e.pointerId; lastEvt = e; downAt = performance.now(); wrap('down', e);
  });
  canvas.addEventListener('pointermove', e => {
    if (rot && e.pointerId === rot.id) {
      e.preventDefault(); if (!(e.buttons & 2)) { rot = null; return; }
      wrap('orbit', e, e.clientX - rot.x, e.clientY - rot.y); rot.x = e.clientX; rot.y = e.clientY; return;
    }
    if (H().orbit && e.pointerType === 'mouse' && e.pointerId === activeId && (e.buttons & 2)) { e.preventDefault(); stopActive(e); startRotate(e); return; }      // 그리던 중 우클릭
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size >= 2) {
      e.preventDefault(); const p = two();
      if (pair) { wrap('orbit', e, p.x - pair.x, p.y - pair.y); wrap('pinch', e, p.d / pair.d); }
      pair = p; return;
    }
    if (e.pointerId === activeId) { e.preventDefault(); lastEvt = e; wrap('move', e); }
    else if (activeId === null && e.pointerType === 'mouse') wrap('hover', e);        // 버튼을 누르지 않은 마우스 이동
  });
  const end = e => {
    if (rot && e.pointerId === rot.id) rot = null;
    if (pts.delete(e.pointerId)) pair = pts.size >= 2 ? two() : null;
    if (e.pointerId === activeId) { activeId = null; wrap('up', e); }
  };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end); canvas.addEventListener('lostpointercapture', end);
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  // iOS Safari·인앱 브라우저: 두 손가락이 페이지 확대/스크롤로 넘어가지 않게
  for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 || e.target === canvas) e.preventDefault(); }, { passive: false });
}
