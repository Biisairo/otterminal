import assert from 'node:assert/strict';
import { test } from 'node:test';

import { load } from './harness.mjs';

function setup() {
  const ctx = load(['ui/renderer-scroll.js'], { globals: { Renderer: class {} } });
  const calls = [];
  const buf = { type: 'normal', viewportY: 100, baseY: 100 };
  const p = { term: { buffer: { active: buf }, scrollLines: (n) => calls.push(n), scrollToBottom: () => calls.push('bottom') } };
  return { r: new ctx.Renderer(), p, buf, calls };
}

test('맨 아래에 있으면 한 줄 올렸다 내린다', () => {
  const { r, p, calls } = setup();
  r._nudgeScrollArea(p);
  assert.deepEqual(calls, [-1, 'bottom']);
});

test('FR-UQF-28: 그사이 위로 옮긴 화면을 맨 아래로 끌어내리지 않는다', () => {
  const { r, p, buf, calls } = setup();
  buf.viewportY = 40;
  r._nudgeScrollArea(p);
  assert.deepEqual(calls, []);
});

test('기록이 없거나 대체 화면이면 흔들지 않는다', () => {
  const { r, p, buf, calls } = setup();
  buf.viewportY = 0; buf.baseY = 0;
  r._nudgeScrollArea(p);
  buf.type = 'alternate'; buf.viewportY = 5; buf.baseY = 5;
  r._nudgeScrollArea(p);
  assert.deepEqual(calls, []);
});

test('FR-UQF-28: 잠든 동안 적은 자리로 깨어난 화면을 맨 아래로 보내지 않는다', () => {
  for (const [live, want] of [[false, []], [true, ['bottom']]]) {
    const { r, p, buf, calls } = setup();
    r._syncAfterRestore = () => {};
    p.el = { classList: { contains: () => true } };
    p._seqLive = live;
    buf.viewportY = 0; buf.baseY = 0;
    const rec = r._grabScroll(p);
    p._seqLive = true;
    buf.viewportY = 40; buf.baseY = 100;
    r._restoreScrollOf(rec);
    assert.deepEqual(calls, want);
  }
});
