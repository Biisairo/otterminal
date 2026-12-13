import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSTANTS, BASE, CHAT, GIT, HELPERS, LAYOUT, SCREENS_LOADED, controllers, load, plain } from './harness.mjs';

/**
 * CHAT_WINDOW_SRS — 채팅 창 (TC-CW-3~6).
 *
 *   FR-CW-2   채팅 창은 하나 — 여럿이면 첫 창으로 합치고 같은 방은 버린다
 *   FR-CW-11  분할은 채팅 창에서 아무 일도 하지 않는다
 *   FR-CW-5   창 목록(plainWindows)에 채팅 창이 없다
 */
function world() {
  const ctx = load([...BASE, 'core/pref-store.js', 'core/i18n.js', 'i18n/ko.js', ...CONSTANTS, 'core/server-meta.js', ...HELPERS, ...CHAT, ...LAYOUT, ...GIT], {
    globals: { App: function App() {}, Screens: SCREENS_LOADED, ErrorLog: { push() {} }, crypto: { randomUUID: (() => { let n = 0; return () => 'id' + (++n) })() } },
  });
  const a = controllers(ctx, new ctx.App());
  a.editor.isEditorWin = (s) => !!(s && s.type === 'editor');
  a.editor.edOn = () => true;
  a.slot.paneTabSet = (p, id) => { p.activeTab = id };
  return { ctx, a };
}

const pane = (id, tabs) => ({ type: 'pane', id, tabs, activeTab: tabs[0] && tabs[0].id });
const chat = (id, roomId) => ({ id, type: 'chat', roomId, name: roomId });
const term = (id) => ({ id, type: 'terminal', toolId: 't-' + id });

test('TC-CW-3b: 분할은 채팅 창에서 아무 일도 하지 않는다', async () => {
  const { a } = world();
  const C = { id: 'C', type: 'chat', layout: pane('p', [chat('t1', 'r1')]) };
  a.ws = { windows: [C], activeWindow: 'C' };
  a.focused = 'p';
  let made = 0;
  a.tool.life._newTool = async () => { made++; return { id: 'x' } };
  await a.layout.tabOps.split('h');
  assert.equal(made, 0);
  assert.equal(C.layout.type, 'pane');
});

test('TC-CW-5: 채팅 창이 둘이면 첫 창으로 합치고 같은 방은 하나다', () => {
  const { a } = world();
  const C1 = { id: 'C1', type: 'chat', layout: pane('p1', [chat('a', 'r1')]) };
  const C2 = { id: 'C2', type: 'chat', layout: pane('p2', [chat('b', 'r1'), chat('c', 'r2')]) };
  const list = [C1, C2];
  assert.equal(a.chat.window._chatNormalize(list), 1);
  assert.deepEqual(plain(list.map((s) => s.id)), ['C1']);
  assert.deepEqual(plain(C1.layout.tabs.map((x) => x.roomId)), ['r1', 'r2']);
});

test('TC-CW-6: 창 목록(plainWindows)에 채팅 창이 없다', () => {
  const { a } = world();
  a.ws = { windows: [{ id: 'P', layout: pane('p', [term('x')]) }, { id: 'C', type: 'chat', layout: null }] };
  assert.deepEqual(plain(a.git.plainWindows().map((s) => s.id)), ['P']);
  assert.equal(a.git.isKindWin(a.ws.windows[1]), true);
});

test('FR-CW-3·12: 방을 열면 채팅 창이 생기고 칸이 생긴다. 같은 방은 한 탭이다', () => {
  const { a } = world();
  a.ws = { windows: [{ id: 'P', layout: pane('p', [term('x')]) }], activeWindow: 'P' };
  a.chat._chatRoom = () => ({ id: 'r1', kind: 'group', name: 'ops' });
  a.chat._chatMe = () => ({ id: 'me' });
  let revealed = 0;
  a.layout.switchWindow = (id) => { a.ws.activeWindow = id };
  a.layout.tabAdd._revealTab = () => { revealed++ };
  a.focus.setFocusState = () => {};
  a.render = () => {};
  a.wsSave.save = () => {};
  a.chat.window._chatOpenTab('r1');
  const C = a.chat.window.chatWindow();
  assert.ok(C);
  assert.equal(a.ws.activeWindow, C.id);
  assert.deepEqual(plain(C.layout.tabs.map((x) => [x.type, x.roomId, x.name])), [['chat', 'r1', '#ops']]);
  a.chat.window._chatOpenTab('r1');
  assert.equal(revealed, 1);
  assert.equal(C.layout.tabs.length, 1);
  assert.equal(a.ws.windows.filter((s) => s.type === 'chat').length, 1);
});
