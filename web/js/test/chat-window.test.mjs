import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSTANTS, BASE, CHAT, GIT, HELPERS, LAYOUT, SCREENS_LOADED, controllers, load, plain } from './harness.mjs';

/**
 * WINDOW_UNIFY_SRS FR-WSU-40·41 — 채팅 탭은 포커스 칸에 열리고, 방 하나에 탭 하나다.
 */
function world() {
  const ctx = load([...BASE, 'core/pref-store.js', 'core/i18n.js', 'i18n/ko.js', ...CONSTANTS, 'core/server-meta.js', ...HELPERS, ...CHAT, ...LAYOUT, ...GIT], {
    globals: { App: function App() {}, Screens: SCREENS_LOADED, ErrorLog: { push() {} }, crypto: { randomUUID: (() => { let n = 0; return () => 'id' + (++n) })() } },
  });
  const a = controllers(ctx, new ctx.App());
  a.editor.edOn = () => true;
  a.slot.paneTabSet = (p, id) => { p.activeTab = id };
  return { ctx, a };
}

const pane = (id, tabs) => ({ type: 'pane', id, tabs, activeTab: tabs[0] && tabs[0].id });
const chat = (id, roomId) => ({ id, type: 'chat', roomId, name: roomId });
const term = (id) => ({ id, type: 'terminal', toolId: 't-' + id });

test('TC-WSU-12u: 창 목록(plainWindows)은 옛 Git 창만 뺀 모든 창이다', () => {
  const { a } = world();
  a.ws = { windows: [{ id: 'P', layout: pane('p', [term('x')]) }, { id: 'Q', layout: pane('q', [chat('c', 'r')]) }, { id: 'G', type: 'git', layout: null }] };
  assert.deepEqual(plain(a.git.plainWindows().map((s) => s.id)), ['P', 'Q']);
});

test('TC-WSU-12v: 방을 열면 포커스 칸에 채팅 탭이 서고, 같은 방은 그 탭으로 간다', () => {
  const { a } = world();
  const P = { id: 'P', layout: pane('p', [term('x')]) };
  a.ws = { windows: [P], activeWindow: 'P' };
  a.editor.pane = { edTarget: () => ({ w: P, rid: 'p' }) };
  a.mobile.mobileShowPane = () => false;
  a.chat._chatRoom = () => ({ id: 'r1', kind: 'group', name: 'ops' });
  a.chat._chatMe = () => ({ id: 'me' });
  let revealed = 0;
  a.layout.tabAdd._revealTab = () => { revealed++ };
  a.focus.setFocusState = () => {};
  a.render = () => {};
  a.wsSave.save = () => {};
  a.chat.window._chatOpenTab('r1');
  assert.equal(a.ws.windows.length, 1);
  assert.deepEqual(plain(P.layout.tabs.map((x) => [x.type, x.roomId || '', x.name || ''])), [['terminal', '', ''], ['chat', 'r1', '#ops']]);
  a.chat.window._chatOpenTab('r1');
  assert.equal(revealed, 1);
  assert.equal(P.layout.tabs.length, 2);
});
