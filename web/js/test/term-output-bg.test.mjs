import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSTANTS, load, fakeClock, TERM_PANE } from './harness.mjs';

/**
 * PERF 5.2 (FR-ACT-2): 포커스가 아닌 보이는 터미널의 출력은 공용 타이머 하나로 `TERM_BG_FLUSH_MS` 마다 한꺼번에 쓴다.
 * 포커스 칸·숨은 페이지·보이지 않는 칸·포커스를 모를 때는 지금처럼 다음 매크로태스크에 쓴다.
 * 칸마다 타이머를 따로 걸면 위상이 갈려 그리기가 칸 수만큼 늘어난다 — 그래서 한 타이머다.
 */
function setup() {
  const clock = fakeClock();
  const ctx = load(['core/i18n.js', 'i18n/ko.js', ...CONSTANTS, 'core/timer-hub.js', 'ui/clipboard.js', 'ui/term-clipboard.js', ...TERM_PANE], {
    clock,
    globals: { CWD_API: '/api/cwd', UPLOAD_API: '/api/upload' },
    expose: ['TerminalTool', 'TERM_BG_FLUSH_MS', 'TERM_BG_FLUSH_MANY_MS', 'TERM_BG_MANY_PANES'],
  });
  let focused = null;
  const tools = new Map();
  ctx.app = { resizeCheck: () => true, isMobile: false, tools, tool: { search: { focusedTerminal: () => focused } } };
  const mk = (id, vis = true) => {
    const p = new ctx.TerminalTool(id, 'tool');
    p.el = { classList: { contains: (c) => (c === 'vis' && vis) || c === 'tp' } };
    tools.set(id, p);
    const at = [];
    const flush = p.output._doFlush.bind(p.output);
    p.output._doFlush = () => { at.push(ctx.Date.now() - t0); flush() };
    p.flushedAt = at;
    return p;
  };
  const t0 = ctx.Date.now();
  return { clock, ctx, mk, focus: (p) => { focused = p } };
}
const out = (p, s) => p.output._handleOutput(new TextEncoder().encode(s));

test('포커스 칸은 다음 매크로태스크에 쓴다', async () => {
  const { clock, mk, focus } = setup();
  const a = mk('a');
  focus(a);
  out(a, 'x');
  await clock.advance(10);
  assert.equal(a.flushedAt.length, 1);
});

test('포커스가 아닌 보이는 칸은 TERM_BG_FLUSH_MS 뒤에 한 번 쓴다', async () => {
  const { clock, ctx, mk, focus } = setup();
  const a = mk('a'), b = mk('b');
  focus(a);
  out(b, 'x');
  await clock.advance(10);
  assert.equal(b.flushedAt.length, 0, '바로 썼다');
  out(b, 'y');
  await clock.advance(ctx.TERM_BG_FLUSH_MS);
  assert.equal(b.flushedAt.length, 1);
  assert.equal(b._buf.length, 1, '두 청크가 한 번에 쓰인다');
  assert.equal(new TextDecoder().decode(b._buf[0]), 'xy');
});

test('포커스가 아닌 칸들은 같은 시각에 함께 쓴다', async () => {
  const { clock, ctx, mk, focus } = setup();
  const a = mk('a'), b = mk('b'), c = mk('c');
  focus(a);
  out(b, 'x');
  await clock.advance(30);
  out(c, 'y');
  await clock.advance(ctx.TERM_BG_FLUSH_MS);
  assert.equal(b.flushedAt.length, 1);
  assert.deepEqual(c.flushedAt, b.flushedAt, '타이머가 칸마다 따로 돈다');
});

test('페이지가 숨었거나, 칸이 보이지 않거나, 포커스를 모르면 바로 쓴다', async () => {
  const { clock, ctx, mk, focus } = setup();
  const a = mk('a'), hiddenPane = mk('h', false), b = mk('b');
  focus(a);
  out(hiddenPane, 'x');
  ctx.document.hidden = true;
  out(b, 'y');
  await clock.advance(10);
  assert.equal(hiddenPane.flushedAt.length, 1, '보이지 않는 칸');
  assert.equal(b.flushedAt.length, 1, '숨은 페이지');
  ctx.document.hidden = false;
  ctx.app.tool = undefined;
  out(b, 'z');
  await clock.advance(10);
  assert.equal(b.flushedAt.length, 2, '포커스를 모를 때');
});

test('기다리던 칸이 포커스를 얻고 출력이 오면 바로 쓰고, 두 번 쓰지 않는다', async () => {
  const { clock, ctx, mk, focus } = setup();
  const a = mk('a'), b = mk('b');
  focus(a);
  out(b, 'x');
  await clock.advance(10);
  focus(b);
  out(b, 'y');
  await clock.advance(10);
  assert.equal(b.flushedAt.length, 1);
  assert.equal(new TextDecoder().decode(b._buf[0]), 'xy');
  await clock.advance(ctx.TERM_BG_FLUSH_MS);
  assert.equal(b.flushedAt.length, 1, '공용 타이머가 또 썼다');
});

test('터미널을 닫으면 기다리던 출력이 공용 타이머에 남지 않는다', async () => {
  const { clock, ctx, mk, focus } = setup();
  const a = mk('a'), b = mk('b');
  focus(a);
  out(b, 'x');
  b.output.cancelBg();
  await clock.advance(ctx.TERM_BG_FLUSH_MS);
  assert.equal(b.flushedAt.length, 0);
});

/**
 * PERF M7 F1 (D-80): 보이는 터미널이 `TERM_BG_MANY_PANES` 개 이상이면 모아 쓰는 간격이 `TERM_BG_FLUSH_MANY_MS` 다.
 * 그보다 적으면 `TERM_BG_FLUSH_MS` 그대로다.
 */
test('보이는 터미널이 많으면 포커스가 아닌 칸은 더 긴 간격으로 쓴다', async () => {
  const { clock, ctx, mk, focus } = setup();
  const ps = Array.from({ length: ctx.TERM_BG_MANY_PANES }, (_, i) => mk('p' + i));
  focus(ps[0]);
  out(ps[1], 'x');
  await clock.advance(ctx.TERM_BG_FLUSH_MS);
  assert.equal(ps[1].flushedAt.length, 0, '짧은 간격에 썼다');
  await clock.advance(ctx.TERM_BG_FLUSH_MANY_MS - ctx.TERM_BG_FLUSH_MS);
  assert.equal(ps[1].flushedAt.length, 1);
});

test('보이는 터미널이 기준보다 하나 적으면 간격은 그대로다', async () => {
  const { clock, ctx, mk, focus } = setup();
  const ps = Array.from({ length: ctx.TERM_BG_MANY_PANES - 1 }, (_, i) => mk('p' + i));
  mk('hidden', false);
  focus(ps[0]);
  out(ps[1], 'x');
  await clock.advance(ctx.TERM_BG_FLUSH_MS);
  assert.equal(ps[1].flushedAt.length, 1, '숨은 칸까지 세었다');
});
