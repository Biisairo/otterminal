import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSTANTS, load, fakeClock, TERM_PANE } from './harness.mjs';

class FakeChannel {
  constructor() { this.isReady = false; this.raw = new Map() }
  ready() { return this.isReady }
  send() { return this.isReady }
  sendBinary() { return this.isReady }
  on(t, fn) { if (!this.raw.has(t)) this.raw.set(t, []); this.raw.get(t).push(fn); return { stop() {} } }
  onBinary() { return { stop() {} } }
  hello() { this.isReady = true; for (const fn of this.raw.get('hello') || []) fn({ t: 'hello' }) }
}

function pane() {
  const clock = fakeClock();
  const ctx = load(['core/i18n.js', 'i18n/ko.js', ...CONSTANTS, 'core/timer-hub.js', 'ui/clipboard.js', 'ui/term-clipboard.js', ...TERM_PANE], {
    clock,
    globals: { location: { protocol: 'http:', host: 'h' } },
    expose: ['TerminalTool', 'TERM_MUX', 'TERM_OVERLAY_HIDE_MS'],
  });
  ctx.app = { isMobile: false, focus: { owner: { resizeCheck: () => true } } };
  const ch = new FakeChannel();
  ctx.TERM_MUX.attach(ch);
  const p = new ctx.TerminalTool('t1', 'tool');
  p.overlays = [];
  p._showOverlay = (title) => { p.overlays.push(title) };
  p._hideOverlay = () => {};
  return { ctx, p, clock, ch };
}

function scrolled(term) {
  const { p } = pane();
  const hooks = [];
  const host = { addEventListener: (type, fn, capture) => { hooks.push({ type, fn, capture }) } };
  p.sizer.guardScroll(host, term);
  assert.equal(hooks.length, 1);
  assert.equal(hooks[0].type, 'scroll');
  assert.equal(hooks[0].capture, true, 'xterm 의 처리기보다 먼저 돌지 않는다');
  let stopped = 0;
  hooks[0].fn({ stopImmediatePropagation: () => { stopped++ } });
  return stopped;
}

const withViewport = (viewport) => ({ _core: { viewport } });

test('TC-TBK-1: 행 높이가 0 인 동안 온 scroll 은 xterm 에 넘기지 않는다', () => {
  assert.equal(scrolled(withViewport({ _currentRowHeight: 0, _ignoreNextScrollEvent: false })), 1);
});

test('TC-TBK-2: xterm 이 스스로 옮긴 scroll 은 행 높이가 0 이어도 넘긴다', () => {
  assert.equal(scrolled(withViewport({ _currentRowHeight: 0, _ignoreNextScrollEvent: true })), 0);
});

test('TC-TBK-3: 행 높이를 알거나 뷰포트·이름이 없으면 그대로 넘긴다', () => {
  assert.equal(scrolled(withViewport({ _currentRowHeight: 19, _ignoreNextScrollEvent: false })), 0);
  assert.equal(scrolled(withViewport({})), 0);
  assert.equal(scrolled(withViewport(undefined)), 0);
  assert.equal(scrolled({}), 0);
});

test('TC-TBK-4: 첫 연결 전에 조용한 재연결이 끼어도 연결되면 보인다', async () => {
  const { ctx, p, clock, ch } = pane();
  p._reconnecting = true;
  p.el.style.opacity = '0';
  p.connect();
  assert.equal(p.reconnectNow({ quiet: true }), true);
  ch.hello();
  await clock.advance(ctx.TERM_OVERLAY_HIDE_MS);
  assert.equal(p.el.style.opacity, '1', '살아 있는 터미널이 투명한 채로 남았다');
  assert.equal(p._reconnecting, false);
});

test('TC-TBK-5: 보이는 터미널의 조용한 재연결은 오버레이를 띄우지 않는다', () => {
  const { p, ch } = pane();
  ch.hello();
  p.connect();
  assert.equal(p.reconnectNow({ quiet: true }), true);
  assert.deepEqual(p.overlays, []);
  assert.equal(p._reconnecting, false);
});
