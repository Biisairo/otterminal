import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSTANTS, TERM_PANE, fakeClock, load, plain } from './harness.mjs';

const tick = () => new Promise((r) => setImmediate(r));

function fakeTerm(rows) {
  const buf = {
    type: 'normal', cursorY: 0, viewportY: 0,
    get baseY() { return Math.max(0, rows.length - 1) },
    get length() { return rows.length },
    getLine(i) { const r = rows[i]; return r && { isWrapped: !!r.w, translateToString: () => r.s } },
  };
  const change = [];
  const term = {
    cols: 80, rows: 2, options: { theme: {} }, decos: [], osc: new Map(),
    buffer: { active: buf, onBufferChange(f) { change.push(f); return { dispose() { change.splice(change.indexOf(f), 1) } } } },
    parser: { registerOscHandler: (id, f) => { term.osc.set(id, f) } },
    write(_d, cb) { if (cb) cb() },
    registerMarker(off) {
      const fns = [];
      return {
        line: buf.baseY + buf.cursorY + off, isDisposed: false,
        onDispose(f) { fns.push(f) },
        dispose() { if (this.isDisposed) return; this.isDisposed = true; for (const f of fns) f() },
      };
    },
    registerDecoration(o) {
      const d = { marker: o.marker, onRender() {}, dispose() { this.gone = true } };
      term.decos.push(d);
      return d;
    },
    scrollToLine(y) { buf.viewportY = Math.min(y, buf.baseY) },
    scrollToBottom() { buf.viewportY = buf.baseY },
    focus() {}, reset() {}, dispose() {},
    switchTo(type) { buf.type = type; for (const f of [...change]) f() },
  };
  buf.viewportY = buf.baseY;
  return term;
}

function setup(rows = [{ s: '$ ' }]) {
  const clock = fakeClock();
  const loads = [];
  const asks = [];
  const answers = [];
  const ctx = load(['core/i18n.js', 'i18n/ko.js', 'i18n/cmdmark.ko.js', ...CONSTANTS, 'core/settings-schema.js', 'core/settings-state.js',
    'core/timer-hub.js', 'ui/clipboard.js', 'ui/term-clipboard.js', ...TERM_PANE, 'core/constants-cmdmark.js', 'ui/cmdmark.js'], {
    clock,
    globals: {
      location: { protocol: 'http:', host: 'h' },
      apiGet: (url, o) => { asks.push([url, plain(o.query)]); return Promise.resolve(answers.shift() || { ok: false }) },
      Toast: { show() {} },
    },
    expose: ['TerminalTool', 'CmdMarks', 'Screens', 'cmdMarkParse', 'cmdMarkTime', 'cmdMarkTip', 'CMDMARK_ASK_MS'],
  });
  ctx.app = { isMobile: false, focus: { owner: { resizeCheck: () => true } }, renderer: { life: { unmount() {} } } };
  ctx.Screens.load = (n) => { loads.push(n); return Promise.resolve() };
  const p = new ctx.TerminalTool('t1', 'tool');
  p.term = fakeTerm(rows);
  const settle = async () => { await tick(); await clock.advance(ctx.CMDMARK_ASK_MS); await tick() };
  return { ctx, p, loads, asks, answers, settle, clock };
}

const mark = (id, state, o = {}) => ({ id, aid: '7', n: id + 1, depth: 0, state, code: 0, start: null, out: null, end: null, began: 0, ended: 1200, ...o });
const answer = (...marks) => ({ ok: true, data: { supported: true, marks } });

test('프롬프트만 온 터미널은 묶음을 싣지 않고, 명령이 시작되면 싣는다 (FR-CMK-29)', async () => {
  const { p, loads } = setup();
  p._onMark('A;aid=7');
  p._onMark('D;aid=7');
  assert.deepEqual(loads, []);
  p._onMark('C;aid=7;n=1');
  assert.deepEqual(loads, ['cmdmark']);
});

test('신호를 읽는다', () => {
  const { ctx } = setup();
  assert.deepEqual(plain(ctx.cmdMarkParse('C;aid=7;n=3')), { kind: 'C', aid: '7', n: 3, ran: false });
  assert.deepEqual(plain(ctx.cmdMarkParse('D;130;aid=7')), { kind: 'D', aid: '7', n: null, ran: true });
  assert.deepEqual(plain(ctx.cmdMarkParse('D')), { kind: 'D', aid: null, n: null, ran: false });
});

test('실시간 표식은 (aid, n) 으로 짝짓고 프롬프트 줄에 선다 (FR-CMK-28)', async () => {
  const rows = [{ s: '$ a' }];
  const { p, asks, answers, settle } = setup(rows);
  p._onMark('A;aid=7');
  p._onMark('C;aid=7;n=2');
  rows.push({ s: 'out' }, { s: '$ ' });
  p._onMark('D;1;aid=7');
  answers.push(answer(mark(0, 'done'), mark(1, 'failed', { code: 1 })));
  await settle();
  const items = [...p.marks.items];
  assert.equal(asks.length, 1, '모아서 한 번만 묻는다');
  assert.deepEqual(items.map((i) => [i.at.line, i.mark.id, i.mark.state]), [[0, 1, 'failed']]);
  assert.equal(p.term.decos.length, 1);
});

test('다음 물음은 끝나지 않은 가장 오래된 표식부터다 (FR-CMK-34)', async () => {
  const { p, asks, answers, settle } = setup();
  p._onMark('C;aid=7;n=1');
  answers.push(answer(mark(0, 'running')));
  await settle();
  p._onMark('D;0;aid=7');
  answers.push(answer(mark(0, 'done')));
  await settle();
  p._onMark('C;aid=7;n=2');
  answers.push(answer(mark(1, 'running')));
  await settle();
  assert.deepEqual(asks.map((a) => a[1].from), [0, 0, 1]);
});

test('순번이 없는 신호는 실시간으로 표시하지 않는다 (D-CMK-15)', async () => {
  const { p, answers, settle } = setup();
  p._onMark('C');
  answers.push(answer(mark(0, 'running', { aid: null, n: null })));
  await settle();
  assert.equal([...p.marks.items].length, 0);
});

test('스냅숏의 표식은 줄 번호로 자리를 찾고 감긴 행은 세지 않는다 (FR-CMK-28)', async () => {
  const { p, loads, answers, settle } = setup([{ s: 'L10' }, { s: 'w', w: true }, { s: 'L11' }, { s: 'L12' }]);
  answers.push(answer(mark(0, 'done', { start: { line: 3, col: 0 } }), mark(1, 'failed', { start: { line: 11, col: 0 } }), mark(2, 'done', { start: { line: 12, col: 0 } })));
  p.history.base(10, true);
  assert.deepEqual(loads, ['cmdmark']);
  await settle();
  assert.deepEqual([...p.marks.items].map((i) => [i.mark.id, i.at.line]), [[1, 2], [2, 3]]);
});

test('감긴 행에서 시작한 프롬프트는 칸으로 행을 찾는다', async () => {
  const { p, answers, settle } = setup([{ s: 'L0' }, { s: 'c%' }, { s: '$ x', w: true }, { s: 'L2' }]);
  answers.push(answer(mark(0, 'done', { start: { line: 1, col: 80 } })));
  p.history.base(0, true);
  await settle();
  assert.deepEqual([...p.marks.items].map((i) => i.at.line), [2]);
});

test('프롬프트 신호를 보지 못한 명령은 출력에서 거슬러 자리를 찾는다', async () => {
  const rows = [{ s: 'old' }, { s: '$ long' }, { s: 'cmd', w: true }, { s: 'more' }, { s: '' }];
  const { p, answers, settle } = setup(rows);
  p._onMark('C;aid=7;n=1');
  rows.push({ s: 'out' }, { s: '$ ' });
  answers.push(answer(mark(0, 'done', { start: { line: 501, col: 0 }, out: { line: 503, col: 0 } })));
  await settle();
  assert.deepEqual([...p.marks.items].map((i) => [i.at.line, i.mark.id]), [[1, 0]]);
});

test('시작 줄이 없는 표식은 표시하지 않는다 (FR-CMK-25)', async () => {
  const { p, answers, settle } = setup();
  p._onMark('C;aid=7;n=1');
  answers.push(answer(mark(0, 'done', { start: null, out: { line: 3, col: 0 } })));
  await settle();
  assert.equal([...p.marks.items].length, 0);
});

test('표식이 없는 스냅숏은 묶음을 싣지 않는다 (FR-CMK-29)', () => {
  const { p, loads } = setup();
  p.history.base(10, false);
  assert.deepEqual(loads, []);
});

test('새 스냅숏은 앞의 표식을 버리고 다시 세운다', async () => {
  const { p, answers, settle } = setup([{ s: 'L0' }, { s: 'L1' }]);
  p._onMark('A;aid=7');
  p._onMark('C;aid=7;n=1');
  answers.push(answer(mark(0, 'done')));
  await settle();
  const old = p.term.decos[0];
  answers.push(answer(mark(0, 'done', { start: { line: 0, col: 0 } })));
  p.history.base(0, true);
  await settle();
  assert.ok(old.gone);
  assert.deepEqual([...p.marks.items].map((i) => i.at.line), [0]);
});

test('대체 화면의 스냅숏은 주 화면으로 돌아온 뒤에 자리를 잡는다', async () => {
  const { p, answers, settle } = setup([{ s: 'L5' }, { s: 'L6' }]);
  p.term.buffer.active.type = 'alternate';
  p._firstLine = 5;
  answers.push(answer(mark(0, 'running', { start: { line: 6, col: 0 } })));
  p.history.base(5, true);
  await settle();
  assert.equal([...p.marks.items].length, 0);
  p.term.switchTo('normal');
  assert.deepEqual([...p.marks.items].map((i) => i.at.line), [1]);
});

test('옛 데몬이면 다시 묻지 않는다 (FR-CMK-24)', async () => {
  const { p, asks, answers, settle } = setup();
  answers.push({ ok: true, data: { supported: false, marks: [] } });
  p._onMark('C;aid=7;n=1');
  await settle();
  p._onMark('C;aid=7;n=2');
  await settle();
  assert.equal(asks.length, 1);
});

test('줄이 지워지면 표식도 사라진다 (FR-CMK-22)', async () => {
  const { p, answers, settle } = setup();
  p._onMark('A;aid=7');
  p._onMark('C;aid=7;n=1');
  answers.push(answer(mark(0, 'done')));
  await settle();
  [...p.marks.items][0].at.dispose();
  assert.equal([...p.marks.items].length, 0);
});

test('이동은 맨 아래에서 거슬러 오르고, 다음이 없으면 맨 아래로 간다 (FR-CMK-35)', async () => {
  const rows = Array.from({ length: 30 }, (_, i) => ({ s: 'L' + i }));
  const { p, answers, settle } = setup(rows);
  answers.push(answer(...[2, 10, 20].map((line, i) => mark(i, 'done', { start: { line, col: 0 } }))));
  p.history.base(0, true);
  await settle();
  const at = () => p.term.buffer.active.viewportY;
  const seen = [];
  for (const d of [-1, -1, -1, -1, 1, 1, 1]) { p.marks.move(d); seen.push(at()) }
  assert.deepEqual(seen, [20, 10, 2, 2, 10, 20, 29]);
});

test('화면이 움직이지 않아도 이동은 다음 표식으로 간다 (FR-CMK-35)', async () => {
  const { p, answers, settle } = setup([{ s: 'a' }, { s: 'b' }, { s: 'c' }]);
  Object.defineProperty(p.term.buffer.active, 'baseY', { value: 0 });
  p.term.buffer.active.viewportY = 0;
  answers.push(answer(mark(0, 'done', { start: { line: 0, col: 0 } }), mark(1, 'done', { start: { line: 1, col: 0 } })));
  p.history.base(0, true);
  await settle();
  p.history._close = undefined;
  p.marks.move(-1);
  assert.equal(p.marks.cur.mark.id, 1);
  p.marks.move(-1);
  assert.equal(p.marks.cur.mark.id, 0);
});

test('툴팁은 상태 · 종료 코드 · 걸린 시간을 말한다 (FR-CMK-31)', () => {
  const { ctx } = setup();
  assert.equal(ctx.cmdMarkTip(mark(0, 'failed', { code: 2, began: 1000, ended: 2500 })), '실패 · 종료 코드 2 · 1.5초');
  assert.equal(ctx.cmdMarkTip(mark(0, 'done', { began: 0, ended: 42 })), '성공 · 종료 코드 0 · 42ms');
  assert.equal(ctx.cmdMarkTip(mark(0, 'running', { code: null, ended: null })), '실행 중');
  assert.equal(ctx.cmdMarkTip(mark(0, 'unknown', { code: null, began: 0, ended: 125000 })), '결과를 알 수 없음 · 2분 5초');
});

test('FR-UQF-42: 시작 줄이 기록에서 밀려난 명령은 버퍼 맨 윗줄에 선다. 지운 기록의 것은 서지 않는다', async () => {
  for (const wipe of [false, true]) {
    const { ctx, p, answers, settle, clock } = setup([{ s: '$ a' }, { s: '1' }, { s: '2' }, { s: '$ ' }]);
    p._onMark('C;aid=7;n=1');
    answers.push(answer(mark(0, 'done', { start: { line: 0, col: 0 }, out: { line: 3, col: 0 } })));
    await settle();
    [...p.marks.items][0].at.dispose();
    if (wipe) p.marks.wiped();
    await clock.advance(ctx.CMDMARK_ASK_MS);
    assert.deepEqual([...p.marks.items].map((i) => [i.at.line, i.mark.id]), wipe ? [] : [[0, 0]]);
  }
});

test('FR-UQF-43: 다시 그린 프롬프트의 명령은 데몬이 답한 시작 줄로 옮긴다', async () => {
  const rows = [{ s: '$ ' }];
  const { p, answers, settle } = setup(rows);
  p._onMark('A;aid=7');
  rows.push({ s: '[1] done' }, { s: '$ echo after' }, { s: '' });
  p._onMark('C;aid=7;n=1');
  answers.push(answer(mark(0, 'done', { start: { line: 2, col: 0 }, out: { line: 3, col: 0 } })));
  await settle();
  assert.deepEqual([...p.marks.items].map((i) => [i.at.line, i.mark.id]), [[2, 0]]);
});
