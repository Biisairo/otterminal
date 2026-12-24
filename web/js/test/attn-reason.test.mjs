import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { BASE, load } from './harness.mjs';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');

function el(tag) {
  const e = {
    tag, className: '', textContent: '', title: '', children: [], style: {}, dataset: {}, parentNode: null,
    classList: { add() {}, remove() {}, contains: (c) => c === 'open' },
    appendChild(c) { return e.insertBefore(c, null) },
    insertBefore(c, ref) {
      if (c.parentNode) c.parentNode.children.splice(c.parentNode.children.indexOf(c), 1);
      const i = ref ? e.children.indexOf(ref) : -1;
      if (i < 0) e.children.push(c); else e.children.splice(i, 0, c);
      c.parentNode = e;
      return c;
    },
    removeChild(c) { e.children.splice(e.children.indexOf(c), 1); c.parentNode = null; return c },
    replaceChildren() { for (const c of [...e.children]) e.removeChild(c) },
    addEventListener() {},
    querySelector: () => el('button'),
  };
  return e;
}

function rig() {
  const center = el('center');
  const notes = [];
  const ctx = load([...BASE, 'ui/repaint.js', 'core/attn-center.js', 'core/attn-center-view.js', 'core/attn-controller.js'], {
    expose: ['AttnCenter', 'AttnController'],
    globals: {
      App: function App() {}, TIMERS: { disposeOwner() {} }, Screens: { register() {}, call() {} },
      document: { getElementById: (id) => (id === 'attn-center' ? center : null), createElement: el },
      escHtml: (s) => s, t: (k, o) => (o && o.t ? k + ' ' + o.t : k), tn: (_k, n) => String(n), tabName: (tab) => tab.name, ATTN_DETAIL_VIEW_MAX: 200,
      MS_PER_SEC: 1000, TIP_ATTN_CLEAR_ALL: '', TIP_ATTN_DISMISS: '', UIKit: { button: () => el('button') },
      AttnClaim: function AttnClaim() {}, AttnNext: function AttnNext() {},
      ErrorLog: { quiet: (_k, fn) => fn() },
      Notification: Object.assign(function Notification(title, opts) { notes.push({ title, body: opts.body }); this.close = () => {} }, { permission: 'granted' }),
      window: { focus() {} },
    },
  });
  const a = new ctx.App();
  a._attn = new Map();
  a._activity = new Map();
  a.attnDesktop = true;
  a.attnDetail = true;
  a.tool = { life: { _toolName: (id) => id, findToolLocation: () => ({ win: { name: 'w' }, tab: { name: 't' } }) } };
  a.attn = new ctx.AttnController(a);
  return { a, center, notes };
}

const reasons = (center) => center.children.filter((c) => c.className === 'attn-item')
  .map((r) => r.children.find((c) => c.className === 'attn-reason').textContent);

test('TC-AWT-1: 알림 센터의 사유 글자는 사유마다 다르고 기다림은 도구를 붙인다', () => {
  const { a, center } = rig();
  a._activity.set('w1', { state: 'waiting', tool: 'Bash' });
  a._activity.set('w2', { state: 'waiting', tool: '' });
  a._attn.set('w1', { reason: 'waiting' });
  a._attn.set('w2', { reason: 'waiting' });
  a._attn.set('d', { reason: 'done' });
  a._attn.set('i', { reason: 'idle' });
  a._attn.set('s', { reason: 'signaled' });
  a._attn.set('x', { reason: 'e2e' });
  a._attn.set('z', { reason: 'interrupted' });
  a._attn.set('zz', { reason: 'todo_stalled' });
  a.attn.center._attnCenterRender();
  assert.deepEqual(reasons(center), [
    'attn.head_waiting · Bash', 'attn.head_waiting', 'attn.head_done', 'attn.reason_idle', 'attn.head_other', 'attn.head_other', 'attn.head_interrupted', 'attn.head_todo_stalled',
  ]);
});

test('TC-AWT-1: 같은 도구의 사유가 바뀌면 그 줄이 다시 그려진다', () => {
  const { a, center } = rig();
  a._attn.set('t', { reason: 'done' });
  a.attn.center._attnCenterRender();
  a._activity.set('t', { state: 'waiting', tool: 'Edit' });
  a._attn.set('t', { reason: 'waiting' });
  a.attn.center._attnCenterRender();
  assert.deepEqual(reasons(center), ['attn.head_waiting · Edit']);
});

test('TC-AWT-3: 데스크톱 알림 제목은 기다림이면 도구를 붙이고 다른 사유는 그대로다', () => {
  const { a, notes } = rig();
  a._activity.set('w', { state: 'waiting', tool: 'Bash', detail: 'git push' });
  a.attn._attnDesktopNotify('waiting', 'w');
  a._activity.set('d', { state: 'done', tool: 'Bash' });
  a.attn._attnDesktopNotify('done', 'd');
  a.attn._attnDesktopNotify('idle', 'i');
  a.attn._attnDesktopNotify('signaled', 's');
  assert.deepEqual(notes.map((n) => n.title), ['attn.head_waiting · Bash', 'attn.head_done', 'attn.head_idle', 'attn.head_other']);
  assert.equal(notes[0].body, 'git push\nw · t');
});

test('FR-CMK-43: 끝난 명령의 사유는 성공·실패와 걸린 시간을 말한다', () => {
  const { a, notes } = rig();
  for (const r of ['cmd_done:12999', 'cmd_failed:125000', 'cmd_done:x']) a.attn._attnDesktopNotify(r, 'c');
  assert.deepEqual(notes.map((n) => n.title), ['attn.head_cmd_done 12', 'attn.head_cmd_failed 2 5', 'attn.head_other']);
});

test('TC-AWT-2: 사유 문구가 ko·en 사전에 있고 알림 신호는 없다', () => {
  for (const lang of ['ko', 'en']) {
    const boot = readFileSync(join(WEB, 'i18n', lang + '.js'), 'utf8');
    const uiact = readFileSync(join(WEB, 'i18n', 'uiact.' + lang + '.js'), 'utf8');
    for (const k of ['attn.head_done', 'attn.head_waiting', 'attn.head_idle', 'attn.head_other', 'attn.head_todo_stalled']) assert.ok(boot.includes("'" + k + "'"), lang + ' ' + k);
    assert.ok(uiact.includes("'attn.reason_idle'"), lang + ' reason_idle');
    assert.ok(!(uiact + boot).includes('attn.reason_signal'), lang + ' reason_signal');
  }
});
