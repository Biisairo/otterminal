import { CONSTANTS, TERM_PANE, fakeClock, load, plain } from './harness.mjs';

const tick = () => new Promise((r) => setImmediate(r));

export function fakeTerm(rows) {
  const buf = {
    type: 'normal', cursorY: 0, viewportY: 0,
    get baseY() { return Math.max(0, rows.length - 1) },
    get length() { return rows.length },
    getLine(i) { const r = rows[i]; return r && { isWrapped: !!r.w, translateToString: () => r.s } },
  };
  const change = [];
  const term = {
    cols: 80, rows: 2, options: { theme: {} }, decos: [], osc: new Map(), modes: { bracketedPasteMode: false },
    buffer: { active: buf, normal: buf, onBufferChange(f) { change.push(f); return { dispose() { change.splice(change.indexOf(f), 1) } } } },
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
    onRender() {}, focus() {}, reset() {}, dispose() {},
    switchTo(type) { buf.type = type; for (const f of [...change]) f() },
  };
  buf.viewportY = buf.baseY;
  return term;
}

export function setup(rows = [{ s: '$ ' }]) {
  const clock = fakeClock();
  const loads = [];
  const asks = [];
  const answers = [];
  const ctx = load(['core/i18n.js', 'i18n/ko.js', 'i18n/cmdmark.ko.js', ...CONSTANTS, 'core/settings-schema.js', 'core/settings-state.js',
    'core/timer-hub.js', 'ui/clipboard.js', 'ui/term-clipboard.js', ...TERM_PANE, 'core/constants-cmdmark.js', 'ui/cmdmark.js', 'ui/cmd-pin.js'], {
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

export const mark = (id, state, o = {}) => ({ id, aid: '7', n: id + 1, depth: 0, state, code: 0, start: null, out: null, end: null, began: 0, ended: 1200, ...o });
export const answer = (...marks) => ({ ok: true, data: { supported: true, marks } });
