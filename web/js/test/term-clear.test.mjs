import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSTANTS, load, fakeClock, TERM_PANE } from './harness.mjs';

function setup(answer) {
  const posts = [], toasts = [];
  const ctx = load(['core/i18n.js', 'i18n/ko.js', 'i18n/uiact.ko.js', ...CONSTANTS, 'core/constants-api.js', 'core/timer-hub.js', 'ui/clipboard.js', 'ui/term-clipboard.js', ...TERM_PANE, 'ui/term-menu.js'], {
    clock: fakeClock(),
    globals: {
      apiPost: async (path, body) => { posts.push([path, body]); return answer },
      Toast: { show: (text, kind) => toasts.push([text, kind]) },
    },
    expose: ['TerminalTool'],
  });
  const p = new ctx.TerminalTool('t1', 'tool');
  let focused = 0;
  p.term = { focus() { focused++ } };
  return { p, posts, toasts, focused: () => focused };
}

test('FR-UQF-37: 지우기는 데몬에 맡기고 터미널로 돌아온다', async () => {
  const { p, posts, toasts, focused } = setup({ ok: true, status: 200 });
  await p.clearScreen();
  assert.deepEqual(JSON.parse(JSON.stringify(posts)), [['/api/tools/clear', { id: 't1' }]]);
  assert.equal(toasts.length, 0);
  assert.equal(focused(), 1);
});

test('FR-UQF-37: 못 지우면 까닭을 알린다', async () => {
  const busy = setup({ ok: false, status: 409 });
  await busy.p.clearScreen();
  assert.match(busy.toasts[0][0], /전체 화면 프로그램/);
  assert.equal(busy.toasts[0][1], 'err');
  const old = setup({ ok: false, status: 502 });
  await old.p.clearScreen();
  assert.match(old.toasts[0][0], /데몬을 다시 시작/);
});

test('FR-UQF-37: 끝난 터미널에는 보내지 않는다', async () => {
  const { p, posts } = setup({ ok: true, status: 200 });
  p._exited = true;
  await p.clearScreen();
  assert.equal(posts.length, 0);
});
