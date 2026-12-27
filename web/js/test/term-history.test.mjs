import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readFileSync } from 'node:fs';
import vm from 'node:vm';

import { CONSTANTS, load, fakeClock, TERM_PANE } from './harness.mjs';

const VIEW = 'ui/term-history-view.js';

/**
 * PERF M2 §2.7 위로 스크롤 받기 (FR-TRM-5, D-20) — `TermHistory`.
 *
 * 재는 것: ① 스냅숏 `SEQ` 의 첫 기록 줄 번호로 버퍼 맨 윗줄 번호를 세고, 맨 위에서 더 올리면 그 줄까지 `term.history`
 * 로 묻는다 ② 답의 마지막 줄이 맨 윗줄과 같으면 그 줄을 빼고 기록 보기를 연다 ③ 기록 보기 맨 위에 닿으면 다음 구간을
 * 묻고 위에 붙인다 — 저장소 맨 위(`top`)에 닿으면 더 묻지 않는다 ④ 글자가 어긋나거나 번호를 모르면 한 번 다시 깨워
 * 스냅숏으로 번호를 세운 뒤 다시 묻는다 ⑤ Esc 는 닫고 삼키고, 다른 키는 닫고 터미널로 보낸다 ⑥ 묻는 동안 입력은 간다.
 */
class FakeChannel {
  constructor() { this.isReady = false; this.sent = []; this.bin = []; this.raw = new Map(); this.binFns = [] }
  ready() { return this.isReady }
  send(v) { if (!this.isReady) return false; this.sent.push(v); return true }
  sendBinary(b) { if (!this.isReady) return false; this.bin.push(b); return true }
  on(t, fn) { if (!this.raw.has(t)) this.raw.set(t, []); this.raw.get(t).push(fn); return { stop() {} } }
  onBinary(fn) { this.binFns.push(fn); return { stop() {} } }
  fire(t, m = {}) { for (const fn of this.raw.get(t) || []) fn(Object.assign({ t }, m)) }
  hello() { this.isReady = true; this.fire('hello') }
}

/** 행 `rows`(글자·감쌈)를 든 실시간 xterm 흉내. 표지는 버퍼 행에 붙는다. */
function fakeTerm(rows) {
  const buf = {
    type: 'normal', cursorY: 0, viewportY: 0,
    get baseY() { return Math.max(0, rows.length - 2) },
    get length() { return rows.length },
    getLine(i) { const r = rows[i]; return r && { isWrapped: !!r.w, translateToString: () => r.s } },
  };
  return {
    cols: 80, rows: 2, buffer: { active: buf }, options: { theme: {} }, scrolled: 0,
    write(_d, cb) { if (cb) cb() },
    registerMarker(off) { return { line: buf.baseY + buf.cursorY + off, onDispose() {}, dispose() {} } },
    scrollToBottom() { this.scrolled++ }, focus() {}, reset() {}, dispose() {}, hasSelection: () => false,
    scrollToLine(y) { this.line = y },
  };
}

function fakeView() {
  const b = { length: 0, viewportY: 0, baseY: 0, cursorY: 0 };
  return {
    buffer: { active: b }, writes: [], sel: '', cols: 80,
    hasSelection() { return !!this.sel }, getSelection() { return this.sel },
    scrollPages(d) { this.paged = (this.paged || 0) + d },
    registerMarker(off) { return { line: b.baseY + off, dispose() {} } },
    registerDecoration(o) { this.deco = o; return { onRender() {}, dispose() {} } },
    onScroll(f) { this.sf = f },
    reset() {},
    write(d, cb) { this.writes.push(d); const ls = d.split('\r\n'); b.length = ls.length; b.getLine = (i) => ({ isWrapped: false, translateToString: () => ls[i] }); if (cb) cb() },
    scrollToLine(y) { this.line = y }, scrollToBottom() {},
    dispose() { this.disposed = true },
  };
}

function pane(rows, parts = TERM_PANE) {
  const ctx = load(['core/i18n.js', 'i18n/ko.js', 'i18n/uiact.ko.js', ...CONSTANTS, 'core/settings-schema.js', 'core/settings-state.js', 'core/timer-hub.js', 'ui/clipboard.js', 'ui/term-clipboard.js', ...parts], {
    clock: fakeClock(),
    globals: { location: { protocol: 'http:', host: 'h' } },
    expose: ['TerminalTool', 'Screens', 'OP', 'TERM_MUX', 'SEQ_FLAG_FULL', 'SEQ_FLAG_SNAP', 'TERM_HISTORY_CHUNK'],
  });
  ctx.app = { isMobile: false, focus: { owner: { resizeCheck: () => true } }, renderer: { life: { unmount() {} } } };
  ctx.Screens._ready.add('uiact');
  const ch = new FakeChannel();
  ctx.TERM_MUX.attach(ch);
  const p = new ctx.TerminalTool('t1', 'tool');
  p._showOverlay = () => {}; p._hideOverlay = () => {};
  p.term = fakeTerm(rows);
  const views = [];
  p.history._makeView = () => { const v = fakeView(); views.push(v); return v };
  ch.hello();
  p.wake();
  return { ctx, p, ch, views };
}

function unloaded(rows) {
  const o = pane(rows, TERM_PANE.filter((f) => f !== VIEW));
  const src = readFileSync(new URL('../' + VIEW, import.meta.url), 'utf8');
  const loads = [];
  o.ctx.Screens._ready.delete('uiact');
  o.ctx.Screens.load = (name) => new Promise((res, rej) => { loads.push({ name, res, rej }) });
  const tick = () => new Promise((r) => { setImmediate(r) });
  const land = () => {
    new vm.Script(src).runInContext(o.ctx);
    o.p.history._makeView = () => { const v = fakeView(); o.views.push(v); return v };
    for (const l of loads) l.res();
    return tick();
  };
  const fail = () => { for (const l of loads.splice(0)) l.rej(new Error('offline')); return tick() };
  return { ...o, loads, land, fail };
}

function snapSeq(ctx, firstLine) {
  const d = new Uint8Array(1 + 9 + 8);
  d[0] = ctx.OP.SEQ;
  const dv = new DataView(d.buffer);
  d[9] = ctx.SEQ_FLAG_FULL | ctx.SEQ_FLAG_SNAP;
  dv.setUint32(10, Math.floor(firstLine / 4294967296), false);
  dv.setUint32(14, firstLine >>> 0, false);
  return d;
}

const asks = (ch) => ch.sent.filter((m) => m.t === 'term.history');
const answer = (ch, p, m) => ch.fire('term.history', Object.assign({ sid: p._sock.sid }, m));
const rows = (...ss) => ss.map((s) => (typeof s === 'string' ? { s } : s));

test('맨 위에서 더 올리면 맨 윗줄까지 묻고, 맞으면 그 줄을 빼고 기록 보기를 연다', () => {
  const { ctx, p, ch, views } = pane(rows('L100', 'L101', 'L102', '$ '));
  p._onOp(snapSeq(ctx, 100));
  p.history.onUp();
  assert.deepEqual(asks(ch).map((m) => [m.before, m.count]), [[101, ctx.TERM_HISTORY_CHUNK + 1]]);
  answer(ch, p, { from: 98, top: 0, lines: ['L98', 'L99', '\x1b[1mL100\x1b[0m'] });
  assert.equal(views.length, 1);
  assert.ok(views[0].writes[0].endsWith('L98\r\nL99'));
  assert.equal(p.history.isOpen, true);
});

test('감싼 행은 한 줄로 센다 — 표지 위 논리 줄 수만큼 뺀다', () => {
  const { ctx, p, ch } = pane(rows('aaaa', { s: 'bb', w: true }, 'c', 'd', '$ '));
  p._onOp(snapSeq(ctx, 7));
  p.history.track();
  assert.equal(p.history.topNo(), 7);
  p.history.onUp();
  assert.equal(asks(ch)[0].before, 8);
});

test('기록 보기 맨 위에 닿으면 다음 구간을 묻고 위에 붙인다 — 저장소 맨 위에서는 멈춘다', () => {
  const { ctx, p, ch, views } = pane(rows('L50', '$ '));
  p._onOp(snapSeq(ctx, 50));
  p.history.onUp();
  answer(ch, p, { from: 40, top: 30, lines: ['L40', 'L41', 'L42', 'L43', 'L44', 'L45', 'L46', 'L47', 'L48', 'L49', 'L50'] });
  const v = views[0];
  v.sf(0);
  assert.deepEqual([asks(ch)[1].before, asks(ch)[1].count], [40, ctx.TERM_HISTORY_CHUNK]);
  v.sf(0);
  assert.equal(asks(ch).length, 2, '답을 기다리는 동안 두 번 물었다');
  answer(ch, p, { from: 30, top: 30, lines: ['L30', 'L31', 'L32', 'L33', 'L34', 'L35', 'L36', 'L37', 'L38', 'L39'] });
  assert.ok(v.writes[1].startsWith('\x1b[?25lL30\r\n'));
  assert.equal(v.line, 10, '보던 자리를 지키지 않았다');
  v.sf(0);
  assert.equal(asks(ch).length, 2, '저장소 맨 위인데 또 물었다');
});

test('글자가 어긋나면 한 번 다시 깨워 스냅숏으로 번호를 세운 뒤 다시 묻는다', () => {
  const { ctx, p, ch, views } = pane(rows('L100', '$ '));
  p._onOp(snapSeq(ctx, 100));
  p.history.onUp();
  const opens = () => ch.sent.filter((m) => m.t === 'term.open').length;
  const n = opens();
  answer(ch, p, { from: 90, top: 0, lines: ['x', 'L99'] });
  assert.equal(views.length, 0);
  assert.ok(ch.sent.some((m) => m.t === 'term.close'), '다시 깨우지 않았다');
  assert.equal(opens(), n + 1);
  p._onOp(snapSeq(ctx, 95));
  assert.equal(asks(ch).length, 2);
  assert.equal(asks(ch)[1].before, 96);
  answer(ch, p, { from: 90, top: 0, lines: ['y', 'z'] });
  assert.equal(views.length, 1, '두 번째도 어긋나면 받은 것을 쓴다');
});

test('번호를 모르면(스냅숏 전) 다시 깨운 뒤 묻는다', () => {
  const { ctx, p, ch } = pane(rows('L5', '$ '));
  p.history.onUp();
  assert.equal(asks(ch).length, 0);
  assert.ok(ch.sent.some((m) => m.t === 'term.close'));
  p._onOp(snapSeq(ctx, 5));
  assert.deepEqual(asks(ch).map((m) => m.before), [6]);
});

test('Esc 는 닫고 삼킨다. 다른 키는 닫고 터미널로 보낸다. 수식 키는 닫지 않는다', () => {
  const { ctx, p, ch, views } = pane(rows('L9', '$ '));
  const openView = () => { p._onOp(snapSeq(ctx, 9)); p.history.onUp(); answer(ch, p, { from: 8, top: 0, lines: ['L8', 'L9'] }) };
  openView();
  assert.equal(p.history.onKey({ type: 'keydown', key: 'Shift' }), false);
  assert.equal(p.history.isOpen, true);
  assert.equal(p.history.onKey({ type: 'keydown', key: 'Escape' }), true);
  assert.equal(p.history.isOpen, false);
  assert.equal(views[0].disposed, true);
  openView();
  assert.equal(p.history.onKey({ type: 'keydown', key: 'a' }), false);
  assert.equal(p.history.isOpen, false);
});

test('답을 기다리는 동안에도 입력은 서버로 간다', () => {
  const { ctx, p, ch } = pane(rows('L9', '$ '));
  p._onOp(snapSeq(ctx, 9));
  p.history.onUp();
  const n = ch.bin.length;
  p._send(new Uint8Array([ctx.OP.INPUT, 0x61]));
  assert.equal(ch.bin.length, n + 1);
});

test('답을 기다리는 동안 입력하면 답이 와도 열지 않는다', () => {
  const { ctx, p, ch, views } = pane(rows('L9', '$ '));
  p._onOp(snapSeq(ctx, 9));
  p.history.onUp();
  assert.equal(p.history.onKey({ type: 'keydown', key: 'e' }), false);
  answer(ch, p, { from: 8, top: 0, lines: ['L8', 'L9'] });
  assert.equal(views.length, 0);
});

test('번호를 크게 셌으면 받은 줄에서 맨 윗줄을 찾아 그 앞까지만 쓴다 — 다시 깨우지 않는다', () => {
  const { ctx, p, ch, views } = pane(rows('L100', '$ '));
  p._onOp(snapSeq(ctx, 103));
  p.history.onUp();
  answer(ch, p, { from: 98, top: 0, lines: ['L98', 'L99', 'L100', 'L101', 'L102', 'L103'] });
  assert.equal(views.length, 1);
  assert.ok(views[0].writes[0].endsWith('L98\r\nL99'));
  assert.ok(!ch.sent.some((m) => m.t === 'term.close'));
});

test('openHistoryAt(줄 번호): 그 줄이 가운데쯤 오게, 실시간 맨 윗줄 앞까지만 묻는다', () => {
  const { ctx, p, ch, views } = pane(rows('L100', '$ '));
  p._onOp(snapSeq(ctx, 100));
  p.openHistoryAt(40);
  assert.deepEqual([asks(ch)[0].before, asks(ch)[0].count], [42, ctx.TERM_HISTORY_CHUNK]);
  answer(ch, p, { from: 0, top: 0, lines: ['a', 'b'] });
  assert.equal(views.length, 1);
  p.history.close();
  p.openHistoryAt(99);
  assert.equal(asks(ch)[1].before, 100);
});

function opened(ctx, p, ch) {
  p._onOp(snapSeq(ctx, 50));
  p.history.onUp();
  answer(ch, p, { from: 40, top: 30, lines: ['L40', 'L41', 'L50'] });
}

test('FR-UQF-19: 맨 위의 Shift+PageUp 은 다음 구간을 묻고, 그 아래에서는 굴린다', () => {
  const { ctx, p, ch, views } = pane(rows('L50', '$ '));
  opened(ctx, p, ch);
  const up = { type: 'keydown', key: 'PageUp', shiftKey: true };
  assert.equal(p.history.onKey(up), true);
  assert.equal(asks(ch)[1].before, 40);
  answer(ch, p, { from: 30, top: 30, lines: ['L30'] });
  views[0].buffer.active.viewportY = 1;
  p.history.onKey(up);
  assert.equal(views[0].paged, -1);
  views[0].buffer.active.viewportY = 0;
  p.history.onKey(up);
  assert.equal(asks(ch).length, 2, '저장소 맨 위인데 또 물었다');
});

test('FR-UQF-20: 선택이 있으면 복사 키는 닫지 않고, 없으면 닫는다', () => {
  const { ctx, p, ch, views } = pane(rows('L50', '$ '));
  const copied = [];
  ctx.ClipboardWriter.copyWithToast = (s) => { copied.push(s) };
  opened(ctx, p, ch);
  views[0].sel = 'L40\nL41\n\n';
  for (const m of [{ metaKey: true, ctrlKey: false }, { ctrlKey: true, metaKey: false }]) {
    assert.equal(p.history.onKey({ type: 'keydown', key: 'c', ...m }), true);
  }
  assert.deepEqual(copied, ['L40\nL41', 'L40\nL41']);
  assert.equal(p.history.isOpen, true);
  views[0].sel = '';
  assert.equal(p.history.onKey({ type: 'keydown', key: 'c', ctrlKey: true, metaKey: false }), false);
  assert.equal(p.history.isOpen, false);
});

test('FR-UQF-34: 찾은 줄에 강조를 단다', () => {
  const { ctx, p, ch, views } = pane(rows('L100', '$ '));
  p._onOp(snapSeq(ctx, 100));
  p.openHistoryAt(41);
  answer(ch, p, { from: 40, top: 0, lines: ['a', 'b', 'c'] });
  assert.equal(views[0].deco.marker.line, 1);
});

test('FR-UQF-28: 잠들 때 보던 줄 번호를 적고 다음 스냅숏에서 그 줄로 간다', () => {
  const rs = rows('L10', 'L11', 'L12', 'L13', '$ ');
  const { ctx, p } = pane(rs);
  p._onOp(snapSeq(ctx, 10));
  p.term.buffer.active.viewportY = 1;
  p.sleep();
  rs.splice(0, 1);
  rs.push({ s: 'L14' });
  p.wake();
  p._onOp(snapSeq(ctx, 11));
  assert.equal(p.term.line, 0);
  p.term.line = undefined;
  p.term.buffer.active.viewportY = p.term.buffer.active.baseY;
  p.sleep();
  p.wake();
  p._onOp(snapSeq(ctx, 11));
  assert.equal(p.term.line, undefined, '맨 아래에 있던 화면을 옮겼다');
});

test('FR-UQF-24: 끝난 터미널은 덮개를 걷지 않고 잠들지도 않는다', () => {
  const { ctx, p } = pane(rows('L1', '$ '));
  let hides = 0, resets = 0;
  p._hideOverlay = () => { hides++ };
  p.term.reset = () => { resets++ };
  p._onOp(new Uint8Array([ctx.OP.EXIT]));
  p._onWsReady();
  p.sleep();
  assert.deepEqual([hides, resets], [0, 0]);
});

test('묶음이 실리기 전의 휠은 사라지지 않는다 — 실린 뒤 한 번 묻고 연다', async () => {
  const { ctx, p, ch, views, loads, land } = unloaded(rows('L100', '$ '));
  p._onOp(snapSeq(ctx, 100));
  p.history.onUp();
  p.history.onUp();
  assert.deepEqual([...new Set(loads.map((l) => l.name))], ['uiact']);
  assert.equal(asks(ch).length, 0);
  await land();
  assert.deepEqual(asks(ch).map((m) => m.before), [101]);
  answer(ch, p, { from: 98, top: 0, lines: ['L98', 'L99', 'L100'] });
  assert.equal(views.length, 1);
});

test('묶음이 실리기 전의 Shift+PageUp 도 실린 뒤 연다', async () => {
  const { ctx, p, ch, land } = unloaded(rows('L100', '$ '));
  p._onOp(snapSeq(ctx, 100));
  assert.equal(p.history.onKey({ type: 'keydown', key: 'PageUp', shiftKey: true }), false);
  p.history.onKey({ type: 'keydown', key: 'Shift' });
  await land();
  assert.deepEqual(asks(ch).map((m) => m.before), [101]);
});

test('묶음이 실리기 전에 고른 검색 결과는 그 줄로 열고, 겹친 휠이 가로채지 않는다', async () => {
  for (const wheelFirst of [true, false]) {
    const { ctx, p, ch, land } = unloaded(rows('L100', '$ '));
    p._onOp(snapSeq(ctx, 100));
    if (wheelFirst) p.history.onUp();
    p.openHistoryAt(40);
    if (!wheelFirst) p.history.onUp();
    await land();
    assert.deepEqual(asks(ch).map((m) => m.before), [42]);
  }
});

test('묶음을 기다리는 동안 입력하거나 잠들거나 칸이 닫히면 열지 않는다', async () => {
  for (const stop of [(p) => p.history.onKey({ type: 'keydown', key: 'e' }), (p) => p.sleep(), (p) => { p.term = null }]) {
    const { ctx, p, ch, land } = unloaded(rows('L100', '$ '));
    p._onOp(snapSeq(ctx, 100));
    p.history.onUp();
    stop(p);
    const opens = ch.sent.length;
    await land();
    assert.equal(asks(ch).length, 0);
    assert.equal(ch.sent.length, opens);
    assert.equal(p.history.want, -1);
  }
});

test('묶음을 받지 못하면 다음 손짓이 다시 싣는다', async () => {
  const { ctx, p, ch, loads, land, fail } = unloaded(rows('L100', '$ '));
  p._onOp(snapSeq(ctx, 100));
  p.history.onUp();
  await fail();
  assert.equal(loads.length, 0);
  p.history.onUp();
  assert.equal(loads.length, 1);
  await land();
  assert.equal(asks(ch).length, 1);
});

test('묶음 없이도 번호 세기·잠들기·키는 돈다', () => {
  const { ctx, p, loads } = unloaded(rows('L9', '$ '));
  p._onOp(snapSeq(ctx, 9));
  p.history.track();
  assert.equal(p.history.topNo(), 9);
  assert.equal(p.history.onKey({ type: 'keydown', key: 'Escape' }), false);
  p.sleep();
  p.wake();
  p._onOp(snapSeq(ctx, 11));
  assert.equal(p.history.topNo(), 11);
  assert.equal(loads.length, 0);
});

test('FR-UQF-28: 데몬의 줄 번호가 어긋나도 글자를 맞춰 보던 줄로 간다', () => {
  const rs = rows('', '', '', 'L10', 'L11', 'L12', 'L13', 'L14', 'L15', 'L16', 'L17', '$ ');
  const { ctx, p } = pane(rs);
  p._onOp(snapSeq(ctx, 0));
  p.term.buffer.active.viewportY = 4;
  p.sleep();
  rs.splice(0, 3);
  rs.push({ s: 'L18' }, { s: 'L19' });
  p.wake();
  p._onOp(snapSeq(ctx, 0));
  assert.equal(rs[p.term.line].s, 'L11');
});

test('FR-UQF-28: 보던 줄이 사라졌으면 남은 맨 위로 간다', () => {
  const rs = rows('L10', 'L11', 'L12', 'L13', '$ ');
  const { ctx, p } = pane(rs);
  p._onOp(snapSeq(ctx, 10));
  p.term.buffer.active.viewportY = 1;
  p.sleep();
  rs.splice(0, 5, ...rows('N30', 'N31', 'N32', '$ '));
  p.wake();
  p._onOp(snapSeq(ctx, 30));
  assert.equal(p.term.line, 0);
});
