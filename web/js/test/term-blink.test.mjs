import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSTANTS, load, fakeClock, TERM_PANE } from './harness.mjs';

/**
 * PERF 5.4 (FR-ACT-4): 커서는 입력·포커스 뒤 `TERM_BLINK_IDLE_MS` 동안 깜빡이고, 그 뒤 멈춘다(보이는 채로).
 * xterm 의 깜빡임(600 ms)은 그동안 초당 약 1.4 프레임과 Chrome CPU 약 0.8%p 를 쓴다(perf/M5_BASELINE).
 */
function setup() {
  const clock = fakeClock();
  const ctx = load(['core/i18n.js', 'i18n/ko.js', ...CONSTANTS, 'core/timer-hub.js', 'ui/clipboard.js', 'ui/term-clipboard.js', ...TERM_PANE], {
    clock,
    globals: { CWD_API: '/api/cwd', UPLOAD_API: '/api/upload' },
    expose: ['TerminalTool', 'TERM_BLINK_IDLE_MS'],
  });
  ctx.app = { resizeCheck: () => true, isMobile: false };
  const p = new ctx.TerminalTool('t1', 'tool');
  p.term = { options: { cursorBlink: true } };
  return { clock, ctx, p };
}

test('입력이 없으면 TERM_BLINK_IDLE_MS 뒤 깜빡임을 멈춘다', async () => {
  const { clock, ctx, p } = setup();
  p.blink.wake();
  await clock.advance(ctx.TERM_BLINK_IDLE_MS - 1);
  assert.equal(p.term.options.cursorBlink, true);
  await clock.advance(2);
  assert.equal(p.term.options.cursorBlink, false);
});

test('입력하면 다시 깜빡이고, 마지막 입력부터 다시 센다', async () => {
  const { clock, ctx, p } = setup();
  p.blink.wake();
  await clock.advance(ctx.TERM_BLINK_IDLE_MS + 1);
  assert.equal(p.term.options.cursorBlink, false);
  p.blink.wake();
  assert.equal(p.term.options.cursorBlink, true);
  await clock.advance(ctx.TERM_BLINK_IDLE_MS / 2);
  p.blink.wake();
  await clock.advance(ctx.TERM_BLINK_IDLE_MS / 2 + 1);
  assert.equal(p.term.options.cursorBlink, true, '마지막 입력에서 세지 않았다');
  await clock.advance(ctx.TERM_BLINK_IDLE_MS / 2);
  assert.equal(p.term.options.cursorBlink, false);
});

test('사용자 입력이 깜빡임을 깨운다', async () => {
  const { clock, ctx, p } = setup();
  p._sendText = () => {};
  p.term.scrollToBottom = () => {};
  p.blink.wake();
  await clock.advance(ctx.TERM_BLINK_IDLE_MS + 1);
  p._userInput('a');
  assert.equal(p.term.options.cursorBlink, true);
});

test('같은 값이면 옵션을 다시 쓰지 않는다 — xterm 이 깜빡임 상태를 새로 세운다', async () => {
  const { p } = setup();
  let writes = 0;
  let v = true;
  p.term = { options: {} };
  Object.defineProperty(p.term.options, 'cursorBlink', { get: () => v, set: (x) => { writes++; v = x } });
  p.blink.wake();
  p.blink.wake();
  assert.equal(writes, 0);
});

test('터미널이 없으면 아무것도 하지 않는다', async () => {
  const { clock, ctx, p } = setup();
  p.term = null;
  p.blink.wake();
  await clock.advance(ctx.TERM_BLINK_IDLE_MS + 1);
});
