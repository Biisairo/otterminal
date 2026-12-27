import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BASE, load, plain } from './harness.mjs';

function rig() {
  const notes = [], jumps = [], toasts = [];
  const ctx = load([...BASE, 'core/agent-text.js', 'core/attn-center.js', 'core/attn-controller.js', 'core/attn-next.js'], {
    expose: ['AttnController'],
    globals: {
      App: function App() {}, TIMERS: { disposeOwner() {} }, Screens: { register() {}, call() {} }, Toast: { show: (m) => toasts.push(m) },
      t: (k) => k, tabName: (tab) => tab.name, ATTN_DETAIL_VIEW_MAX: 200, MS_PER_SEC: 1000, ACTIVITY_STATE: { DONE: 'done' }, AGENT_STATE_FAILED: 'failed', ATTN_TURN_FAILED: 'turn_failed', AGENT_STATE_LABEL: {},
      AttnClaim: function AttnClaim() {}, ErrorLog: { quiet: (_k, fn) => fn() },
      Notification: Object.assign(function Notification(_title, opts) { notes.push(opts.body); this.close = () => {} }, { permission: 'granted' }),
      window: { focus() {} },
    },
  });
  const a = new ctx.App();
  a._attn = new Map();
  a._activity = new Map();
  a.attnDesktop = true;
  a.attnDetail = true;
  a.tool = { life: { findToolLocation: () => ({ win: { name: 'w' }, tab: { name: 't' } }) } };
  a.attn = new ctx.AttnController(a);
  a.attn._agFocusedTool = () => a.focusedTool || '';
  a.attn.jumpToTool = (id) => { jumps.push(id); a._attn.delete(id) };
  const put = (o) => { for (const [id, reason] of Object.entries(o)) a._attn.set(id, { reason }) };
  return { a, notes, jumps, toasts, put };
}

test('V-ANR-1: 입력 대기 → 실패 → 그 밖, 같은 종류는 먼저 선 것부터 간다', () => {
  const { a, jumps, put } = rig();
  put({ d1: 'done', f: 'cmd_failed:1000', w1: 'waiting', d2: 'cmd_done:1000', s: 'todo_stalled', w2: 'waiting' });
  for (let i = 0; i < 6; i++) a.attn.next.go();
  assert.deepEqual(jumps, ['w1', 'w2', 'f', 's', 'd1', 'd2']);
});

test('FR-UQF-159: 오류로 멈춘 턴은 먼저 온 완료보다 앞이다', () => {
  const { a, put } = rig();
  put({ d: 'done', f: 'turn_failed', w: 'waiting' });
  assert.deepEqual(plain(a.attn.next.order()), ['w', 'f', 'd']);
});

test('V-ANR-1: 포커스 탭의 알림은 급해도 맨 뒤다', () => {
  const { a, put } = rig();
  put({ w: 'waiting', d: 'done' });
  a.focusedTool = 'w';
  assert.deepEqual(plain(a.attn.next.order()), ['d', 'w']);
});

test('V-ANR-1: 까닭을 모르는 알림은 활동 상태로 기다림을 가린다', () => {
  const { a, put } = rig();
  put({ x: 'signaled', y: 'signaled' });
  a._activity.set('y', { state: 'waiting' });
  assert.deepEqual(plain(a.attn.next.order()), ['y', 'x']);
});

test('V-ANR-1: 알림이 없으면 알리고 움직이지 않는다', () => {
  const { a, jumps, toasts } = rig();
  a.attn.next.go();
  assert.deepEqual([jumps, toasts], [[], ['attn.none']]);
});

test('V-ANR-5: 내용 보이기를 끄면 데스크톱 알림은 자리만 말한다', () => {
  const { a, notes } = rig();
  a._activity.set('d', { state: 'done', detail: '고쳤습니다' });
  a.attn._attnDesktopNotify('done', 'd');
  a.attnDetail = false;
  a.attn._attnDesktopNotify('done', 'd');
  assert.deepEqual(notes, ['고쳤습니다\nw · t', 'w · t']);
  assert.equal(a.attn._attnDetail('d', 'done'), '고쳤습니다');
});

test('V-ANR-2: 기본 키가 없고 어떤 키에도 걸리지 않으며 없음으로 보인다', () => {
  const ctx = load(['core/shortcuts.js'], { expose: ['SHORTCUT_DEFAULTS', 'SHORTCUT_LABELS', 'matchShortcut', 'keyLabel'], globals: { t: (k) => k, IS_MAC: false } });
  assert.equal(ctx.SHORTCUT_DEFAULTS.attnNext, '');
  assert.equal(ctx.SHORTCUT_LABELS.attnNext, 'shortcut.attn_next');
  assert.equal(ctx.matchShortcut({ code: '', altKey: false, shiftKey: false, ctrlKey: false, metaKey: false }, ''), false);
  assert.equal(ctx.keyLabel(''), 'keys.none');
  assert.equal(ctx.keyLabel('Ctrl+KeyG'), 'Ctrl+G');
});

test('V-ANR-3: 팔레트의 에이전트는 알림이 선 것부터 보인다', () => {
  const ctx = load(['core/agent-text.js', 'core/search-syntax.js', 'core/command-palette.js'], {
    expose: ['CommandPalette'], globals: { tabName: (tab) => tab.name, AGENT_STATE_LABEL: {} },
  });
  const app = {
    _activity: new Map(), fgNames: {},
    agents: { _agentOrderSync: () => ['a', 'b', 'c'] },
    attn: { next: { order: () => ['c', 'shell', 'b'] } },
    tool: { life: { findToolLocation: (id) => ({ win: { name: 'w' }, tab: { name: id } }) } },
  };
  assert.deepEqual(plain(new ctx.CommandPalette(app)._agentItems().map((x) => x.name)), ['c', 'b', 'a']);
});
