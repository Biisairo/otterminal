import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSTANTS, load, fakeClock, plain, TERM_PANE } from './harness.mjs';

const OPEN = '\x1b[200~';
const CLOSE = '\x1b[201~';
const YES = { 'term.attach': { ok: true }, 'term.upload': { ok: true } };
const NO = { 'term.attach': { ok: false, why: 'upload_no_agent' }, 'term.upload': { ok: true } };

class FD {
  constructor() { this.parts = [] }
  append(k, v) { this.parts.push([k, v]) }
}

function pane({ actions = YES, fail = [], bracketed = true } = {}) {
  const posts = [];
  const ctx = load(['core/i18n.js', 'i18n/ko.js', ...CONSTANTS, 'core/timer-hub.js', 'ui/clipboard.js', 'ui/term-clipboard.js', ...TERM_PANE], {
    clock: fakeClock(),
    globals: {
      CWD_API: '/api/cwd',
      UPLOAD_API: '/api/upload',
      FormData: FD,
      apiErrText: (r) => 'why ' + r.status,
      apiGet: () => (actions ? Promise.resolve({ ok: true, data: { actions } }) : Promise.reject(new Error('down'))),
      apiPost: (_u, fd, opts) => {
        const name = fd.parts.find((x) => x[0] === 'file')[1].name;
        const rel = (fd.parts.find((x) => x[0] === 'relPath') || [])[1] || name;
        posts.push({ name, query: opts.query });
        if (fail.includes(name)) return Promise.resolve({ ok: false, status: 507 });
        return Promise.resolve({ ok: true, data: { name, size: 1, insert: '/tmp/b/' + rel.split('/')[0] } });
      },
    },
    expose: ['TerminalTool', 'OP'],
  });
  ctx.app = { resizeCheck: () => true, isMobile: false };
  const p = new ctx.TerminalTool('t1', 'tool');
  const typed = [];
  const pasted = [];
  const toasts = [];
  const whys = [];
  p._userInput = (s) => { typed.push(s) };
  p.term = { modes: { bracketedPasteMode: bracketed }, paste: (s) => { pasted.push(s) } };
  p._toast = (_t, kind) => { toasts.push(kind); return { update: (_text, k) => { toasts.push(k); if (k === 'err') whys.push(_text) } } };
  return { ctx, p, posts, typed, pasted, toasts, whys };
}

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)) };

function paste(p, { files = [], text = '' }) {
  let on = null;
  let capture = false;
  p.box = { addEventListener: (type, fn, c) => { if (type === 'paste') { on = fn; capture = c } } };
  p.xfer._wirePaste();
  assert.equal(capture, true, 'xterm 보다 먼저 본다');
  const seen = { stopped: false, prevented: false };
  on({
    clipboardData: { files, getData: (k) => (k === 'text/plain' ? text : '') },
    preventDefault: () => { seen.prevented = true },
    stopPropagation: () => { seen.stopped = true },
  });
  return seen;
}

test('V-TMA-6: 파일만 든 클립보드는 올리고 경로를 넣는다. Enter 는 없다', async () => {
  const { p, posts, typed, pasted } = pane();
  assert.deepEqual(paste(p, { files: [{ name: 'image.png' }] }), { stopped: true, prevented: true });
  await settle();
  assert.deepEqual(typed, [OPEN + '/tmp/b/image.png ' + CLOSE]);
  assert.deepEqual(pasted, []);
  assert.equal(posts[0].query.tool, 't1');
  assert.match(posts[0].query.attach, /^[a-z0-9]{1,32}$/);
  assert.ok(!/[\r\n]/.test(typed[0]));
});

test('V-TMA-6: 글이 있거나 파일이 없으면 xterm 에 맡긴다', async () => {
  for (const clip of [{ files: [{ name: 'a.png' }], text: '글' }, { text: '글' }, {}]) {
    const { p, posts, typed } = pane();
    assert.deepEqual(paste(p, clip), { stopped: false, prevented: false });
    await settle();
    assert.equal(posts.length + typed.length, 0);
  }
});

test('FR-UQF-23: 제어 문자가 든 글은 걸러서 붙인다', async () => {
  const { p, pasted } = pane();
  assert.deepEqual(paste(p, { text: 'a\x1b[201~\nb\x9b1~' }), { stopped: true, prevented: true });
  assert.deepEqual(pasted, ['a[201~\nb1~']);
});

test('V-TMA-6: 에이전트가 없거나 답을 받지 못하면 붙여넣기는 xterm 의 것이다', async () => {
  for (const actions of [NO, null]) {
    const { p, posts, typed, pasted } = pane({ actions });
    paste(p, { files: [{ name: 'image.png' }] });
    await settle();
    assert.deepEqual(pasted, ['']);
    assert.equal(posts.length + typed.length, 0);
  }
});

test('V-TMA-6: 셸 탭에 놓으면 지금처럼 올리기만 한다', async () => {
  const { p, posts, typed } = pane({ actions: NO });
  p.xfer._uploadFiles([{ name: 'a.txt' }]);
  await settle();
  assert.deepEqual(plain(posts.map((x) => x.query)), [{ tool: 't1' }]);
  assert.deepEqual(typed, []);
});

test('V-TMA-6: 여러 파일은 한 묶음으로 올리고 한 번에 넣는다', async () => {
  const { p, posts, typed } = pane();
  p.xfer._uploadFiles([{ name: 'a.png' }, { name: 'b.png' }]);
  await settle();
  assert.equal(posts.length, 2);
  assert.equal(posts[0].query.attach, posts[1].query.attach);
  assert.deepEqual(typed, [OPEN + '/tmp/b/a.png /tmp/b/b.png ' + CLOSE]);
});

test('V-TMA-6: 놓은 폴더는 경로 하나만 넣는다', async () => {
  const { p, typed } = pane();
  p.xfer._uploadFiles([
    { file: { name: 'a.txt' }, relPath: 'top/a.txt' },
    { file: { name: 'b.txt' }, relPath: 'top/sub/b.txt' },
  ]);
  await settle();
  assert.deepEqual(typed, [OPEN + '/tmp/b/top ' + CLOSE]);
});

test('V-TMA-6: 올리지 못한 파일은 빼고, 모두 실패하면 넣지 않는다', async () => {
  const some = pane({ fail: ['a.png'] });
  some.p.xfer._uploadFiles([{ name: 'a.png' }, { name: 'b.png' }]);
  await settle();
  assert.deepEqual(some.typed, [OPEN + '/tmp/b/b.png ' + CLOSE]);
  assert.deepEqual(some.toasts.filter(Boolean), ['err', 'ok']);
  const none = pane({ fail: ['a.png'] });
  none.p.xfer._uploadFiles([{ name: 'a.png' }]);
  await settle();
  assert.deepEqual(none.typed, []);
  assert.match(none.whys[0], /a\.png.* — why 507$/, 'FR-UQF-29');
});

test('V-TMA-6: bracketed paste 는 올리기를 시작한 때의 모드를 따른다', async () => {
  const off = pane({ bracketed: false });
  off.p.xfer._uploadFiles([{ name: 'a.png' }]);
  await settle();
  assert.deepEqual(off.typed, ['/tmp/b/a.png ']);
  const slept = pane();
  slept.p.xfer._uploadFiles([{ name: 'a.png' }]);
  slept.p.term.modes.bracketedPasteMode = false;
  await settle();
  assert.deepEqual(slept.typed, [OPEN + '/tmp/b/a.png ' + CLOSE]);
});

test('V-TMA-6: 끊긴 탭이면 보류함에 담기고 저절로 나가지 않는다', async () => {
  const { ctx, p } = pane();
  delete p._userInput;
  p.term.hasSelection = () => false;
  p.term.scrollToBottom = () => {};
  p._sock.everOpen = true;
  p._sock.live = false;
  const sent = [];
  p._send = (m) => { sent.push(m) };
  p.xfer._uploadFiles([{ name: 'a.png' }]);
  await settle();
  assert.equal(sent.length, 0);
  assert.equal(p._sock.held.length, 1);
  assert.equal(p._sock.held[0][0], ctx.OP.INPUT);
  assert.equal(new TextDecoder().decode(p._sock.held[0].subarray(1)), OPEN + '/tmp/b/a.png ' + CLOSE);
});

test('V-TMA-6: 올리는 동안 닫힌 탭에는 넣지 않는다', async () => {
  const { p, typed } = pane();
  p.xfer._uploadFiles([{ name: 'a.png' }]);
  p._destroyed = true;
  p.term = null;
  await settle();
  assert.deepEqual(typed, []);
});
