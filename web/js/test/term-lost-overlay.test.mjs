import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSTANTS, fakeClock, load, TERM_PANE } from './harness.mjs';

/**
 * UX_AUDIT_2026-12-13 AU-01 — 연결이 끊긴 터미널 덮개는 지난 시간을 세고, 지금 다시 연결하는 단추를 둔다.
 */
function termPane() {
  const mk = (tag) => {
    const el = {
      tagName: String(tag).toUpperCase(), className: '', textContent: '', src: '', alt: '', dataset: {}, style: {},
      attrs: {}, kids: [],
      classList: { add() {}, remove() {}, contains: () => false, toggle() {} },
      setAttribute(k, v) { el.attrs[k] = String(v) },
      getAttribute: (k) => (k in el.attrs ? el.attrs[k] : null),
      appendChild(c) { el.kids.push(c); return c },
      replaceChildren(...cs) { el.kids = cs },
      querySelector(s) {
        const cls = s.replace(/^\./, '');
        const walk = (n) => { for (const c of n.kids || []) { if (c.className === cls) return c; const h = walk(c); if (h) return h } return null };
        return walk(el);
      },
      addEventListener() {}, removeEventListener() {}, remove() {},
    };
    return el;
  };
  const document = {
    hidden: false, addEventListener() {}, removeEventListener() {},
    createElement: mk, body: { classList: { contains: () => false } },
  };
  const UIKit = {
    button: ({ label, cls, onClick }) => { const b = mk('button'); b.textContent = label; b.className = cls || ''; b.click = () => onClick({ stopPropagation() {} }); return b },
  };
  const clock = fakeClock();
  const ctx = load(['core/i18n.js', 'i18n/ko.js', ...CONSTANTS, 'core/timer-hub.js', 'ui/clipboard.js', 'ui/term-clipboard.js', ...TERM_PANE], {
    clock, globals: { document, UIKit },
    expose: ['TerminalTool', 'TERM_MUX', 'TERM_LOST_TICK_MS', 't'],
  });
  ctx.app = { isMobile: false, focus: { owner: { resizeCheck: () => true } } };
  const kicks = [];
  ctx.TERM_MUX.chan = { kick: () => kicks.push(1), ready: () => false, send: () => false, sendBinary: () => false };
  const p = new ctx.TerminalTool('t1', 'tool');
  const ov = mk('div');
  const own = p.el.querySelector;
  p.el.querySelector = (s) => (s === '.tp-overlay' ? ov : own.call(p.el, s));
  p._scheduleReconnect = () => {};
  return { ctx, p, ov, clock, kicks };
}

const subOf = (ov) => ov.querySelector('.tp-ov-sub').textContent;
const btnOf = (ov) => ov.querySelector('tp-ov-acts').kids[0];

test('AU-01: 끊긴 덮개에 지금 다시 연결 단추가 있다', () => {
  const { ctx, p, ov } = termPane();
  p._wsLost('close');
  const b = btnOf(ov);
  assert.equal(b.textContent, ctx.t('term.reconnect_now'));
  assert.equal(subOf(ov), ctx.t('term.reconnecting'));
});

test('AU-01: 덮개는 끊긴 뒤 지난 초를 세고, 단추를 다시 만들지 않는다', async () => {
  const { ctx, p, ov, clock } = termPane();
  p._wsLost('close');
  const b = btnOf(ov);
  await clock.advance(ctx.TERM_LOST_TICK_MS * 3);
  assert.equal(subOf(ov), ctx.t('term.reconnecting_for', { s: 3 }));
  assert.equal(btnOf(ov), b, '세는 동안 단추를 다시 만들었다');
});

test('AU-01: 단추를 누르면 채널을 곧바로 다시 잇고 덮개는 붙으면 걷힌다', () => {
  const { p, ov, kicks } = termPane();
  p._wsLost('close');
  btnOf(ov).click();
  assert.equal(kicks.length, 1, '채널을 다시 잇지 않았다');
  assert.equal(p._reconnecting, true, '붙어도 덮개가 걷히지 않는다');
});

test('AU-01: 다시 붙으면 세기를 멈추고, 다음 끊김은 0초부터 센다', async () => {
  const { ctx, p, ov, clock } = termPane();
  p._wsLost('close');
  await clock.advance(ctx.TERM_LOST_TICK_MS * 2);
  p._onWsReady();
  await clock.advance(ctx.TERM_LOST_TICK_MS * 5);
  assert.equal(subOf(ov), ctx.t('term.reconnecting_for', { s: 2 }), '붙은 뒤에도 셌다');
  p._wsLost('close');
  assert.equal(subOf(ov), ctx.t('term.reconnecting'));
});
