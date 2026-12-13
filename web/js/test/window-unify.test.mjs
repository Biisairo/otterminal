import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSTANTS, BASE, CHAT, GIT, HELPERS, LAYOUT, SCREENS_LOADED, controllers, load } from './harness.mjs';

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
const term = (id) => ({ id, type: 'terminal', toolId: 't-' + id });
const ed = (id, filePath) => ({ id, type: 'editor', filePath, name: filePath.split('/').pop() });
const chat = (id, roomId) => ({ id, type: 'chat', roomId, name: roomId });

test('TC-WSU-3: 어느 창에든 모든 탭 종류가 선다', () => {
  const { a } = world();
  const P = { id: 'P', layout: pane('p', []) };
  for (const k of ['terminal', 'editor', 'git', 'run', 'chat', 'settings']) assert.equal(a.layout.tabAdd._tabTypeFits(P, k), true, k);
});

test('TC-WSU-15a: 옛 Repo·채팅 창은 읽을 때 걷어내고, 일반 창은 남긴다', () => {
  const { a } = world();
  const list = [
    { id: 'P', name: 'work', layout: pane('p', [term('x')]) },
    { id: 'E', name: 'webapp', type: 'editor', editor: { root: '/r/webapp', side: 'changes' }, layout: pane('e', [ed('e1', '/r/webapp/a.js')]) },
    { id: 'C', name: 'chat', type: 'chat', layout: pane('c', [chat('c1', 'room')]) },
  ];
  const r = a.layout.winState._migrateKindWindows(list, () => false);
  assert.deepEqual(list.map((w) => w.id), ['P']);
  assert.equal(r.removed, 2);
  assert.equal(r.recovered, 0);
  assert.ok(list.every((w) => !w.type));
});

test('TC-WSU-15b: 저장하지 않은 편집기 탭만 일반 창 하나로 옮긴다', () => {
  const { a } = world();
  const list = [
    { id: 'P', name: 'work', layout: pane('p', [term('x')]) },
    { id: 'E1', type: 'editor', editor: { root: '/r/a' }, layout: pane('e1', [ed('d1', '/r/a/x.js'), ed('k1', '/r/a/y.js')]) },
    { id: 'E2', type: 'editor', editor: { root: '/r/b' }, layout: pane('e2', [ed('d2', '/r/b/z.js')]) },
  ];
  const dirty = new Set(['d1', 'd2']);
  const r = a.layout.winState._migrateKindWindows(list, (tab) => dirty.has(tab.id));
  assert.equal(r.recovered, 2);
  assert.equal(list.length, 2);
  const rec = list[1];
  assert.ok(!rec.type);
  assert.equal(rec.name, a.layout.winState.recoveredName());
  const ids = [];
  const walk = (n) => { if (!n) return; if (n.type === 'pane') ids.push(...n.tabs.map((t) => t.id)); else (n.children || []).forEach(walk); };
  walk(rec.layout);
  assert.deepEqual(ids.sort(), ['d1', 'd2']);
});

test('TC-WSU-15c: 일반 창의 루트 없는 git 탭은 지운다', () => {
  const { a } = world();
  const P = { id: 'P', layout: pane('p', [term('x'), { id: 'g1', type: 'git', gitView: 'history' }, { id: 'g2', type: 'git', gitView: 'history', root: '/r/a' }]) };
  const list = [P];
  a.layout.winState._migrateKindWindows(list, () => false);
  assert.deepEqual(P.layout.tabs.map((t) => t.id), ['x', 'g2']);
});

test('TC-WSU-1u: 채팅 정규화는 일반 창의 채팅 탭을 닫지 않는다', () => {
  const { a } = world();
  const P = { id: 'P', layout: pane('p', [term('x'), chat('c1', 'r1')]) };
  const list = [P];
  if (a.chat.window && a.chat.window._chatNormalize) a.chat.window._chatNormalize(list);
  assert.deepEqual(P.layout.tabs.map((t) => t.id), ['x', 'c1']);
});
