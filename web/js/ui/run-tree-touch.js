const RUN_PINCH_FINGERS = 2;

function runPinchPoint(touches, rect) {
  const [a, b] = touches;
  return {
    x: (a.clientX + b.clientX) / 2 - rect.left,
    y: (a.clientY + b.clientY) / 2 - rect.top,
    d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
  };
}

Object.assign(RunsPanel.prototype, {
  _runTreeTouch(root, wrap) {
    let from = null;
    const at = e => runPinchPoint(e.touches, wrap.getBoundingClientRect());
    wrap.addEventListener('touchstart', e => {
      from = null;
      if (e.touches.length !== RUN_PINCH_FINGERS || !root._treeCam) return;
      if (e.cancelable) e.preventDefault();
      from = { p: at(e), cam: root._treeCam.cam };
    }, { passive: false });
    wrap.addEventListener('touchmove', e => {
      if (!from || e.touches.length !== RUN_PINCH_FINGERS) return;
      if (e.cancelable) e.preventDefault();
      this._runTreeMove(root, runCamPinch(from.cam, from.p, at(e), root._treeCam.range));
    }, { passive: false });
    const end = () => { from = null };
    wrap.addEventListener('touchend', end);
    wrap.addEventListener('touchcancel', end);
  },
});
