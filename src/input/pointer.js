// 터치/마우스 통합 입력 (Pointer Events). 캔버스에서 시작한 드래그만 처리한다.
// 손가락 2개가 닿으면 진행 중인 1손가락 드래그를 끝내고 핀치(확대/축소)로 전환한다.
export function bindPointer(canvas, getHandlers) {
  let activeId = null, lastEvt = null, pinchD = 0;
  const pts = new Map();
  const wrap = (type, e, arg) => { const h = getHandlers(); if (!h || !h[type]) return; h[type](e, arg); };
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', e => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* 인앱 브라우저 */ }
    e.preventDefault();
    if (pts.size >= 2) {                       // 멀티터치 → 핀치 시작
      if (activeId !== null) { activeId = null; wrap('cancel', lastEvt || e); }   // 첫 손가락 동작은 취소 (핀치 시작 시 점이 찍히지 않게)
      pinchD = dist(); return;
    }
    if (activeId !== null) return;
    activeId = e.pointerId; lastEvt = e; wrap('down', e);
  });
  canvas.addEventListener('pointermove', e => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size >= 2) { e.preventDefault(); const d = dist(); if (pinchD > 0) wrap('pinch', e, d / pinchD); pinchD = d; return; }
    if (e.pointerId === activeId) { e.preventDefault(); lastEvt = e; wrap('move', e); }
    else if (activeId === null && e.pointerType === 'mouse') wrap('hover', e);        // 버튼을 누르지 않은 마우스 이동
  });
  const end = e => {
    pts.delete(e.pointerId); if (pts.size < 2) pinchD = 0;
    if (e.pointerId === activeId) { activeId = null; wrap('up', e); }
  };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('contextmenu', e => e.preventDefault());
}
