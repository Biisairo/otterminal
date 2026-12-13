import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSTANTS, BASE, CHAT, EDITOR, GIT, HELPERS, LAYOUT, REPO_WIN, SCREENS_LOADED, SLOTS, controllers, load } from './harness.mjs';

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

function rootWorld() {
  const ctx = load([...BASE, 'core/pref-store.js', 'core/i18n.js', 'i18n/ko.js', ...CONSTANTS, 'core/constants-api.js', 'core/constants-git.js', 'core/constants-git-diff.js', 'core/server-meta.js', ...HELPERS, ...CHAT, ...LAYOUT, ...SLOTS, ...GIT, ...EDITOR, ...REPO_WIN], {
    globals: { App: function App() {}, Screens: SCREENS_LOADED, ErrorLog: { push() {} }, RPT_SEP: '|', crypto: { randomUUID: (() => { let n = 0; return () => 'id' + (++n) })() } },
  });
  const a = controllers(ctx, new ctx.App());
  a.editor.edOn = () => true;
  a.focus._navNote = () => {};
  a.render = () => {};
  a.wsSave = { save() {} };
  a.focus.setFocusState = () => {};
  a.mobile.mobileShowPane = () => {};
  a.git.surfaces._gitRescheduleAll = () => {};
  const pn = pane('p', [term('x')]);
  const W = { id: 'W', layout: pn };
  a.ws = { windows: [W], activeWindow: 'W' };
  return { ctx, a, W, pn };
}

test('TC-WSU-4a: Git 뷰 탭은 레코드에 root 를 싣고, 같은 창의 (root, 뷰)는 하나다', () => {
  const { a, W, pn } = rootWorld();
  const r1 = a.layout.tabAdd._addGitTab(W, pn, { gitView: 'history', root: '/r/a' });
  const r2 = a.layout.tabAdd._addGitTab(W, pn, { gitView: 'history', root: '/r/a' });
  const r3 = a.layout.tabAdd._addGitTab(W, pn, { gitView: 'history', root: '/r/b' });
  assert.equal(r1.uuid, r2.uuid);
  assert.notEqual(r1.uuid, r3.uuid);
  const git = pn.tabs.filter((t) => t.type === 'git');
  assert.deepEqual(git.map((t) => t.root), ['/r/a', '/r/b']);
  assert.equal(a.layout.tabAdd.findGitViewTab(W, 'history', '/r/b').tab.id, r3.uuid);
  assert.equal(a.layout.tabAdd.findGitViewTab(W, 'history', '/r/c'), null);
});

test('TC-WSU-4b: Diff 탭은 레코드에 root 를 싣는다', () => {
  const { a, W, pn } = rootWorld();
  a.editor.edWindowFor = () => W;
  a.editor.pane.edEnsurePane = () => 'p';
  a.slot.slotFocused = () => 0;
  const r = a.repoWin.gitDiffOpen('/r/a', { path: 'src/a.js', axis: 'unstaged', group: 'unstaged' }, {});
  const tab = pn.tabs.find((t) => t.id === r.uuid);
  assert.equal(tab.root, '/r/a');
  assert.equal(tab.gitView, 'diff');
});

test('TC-WSU-4c: 패널 키에 창 id 가 없고, 루트 탭의 dirty 는 창이 아니라 탭의 root 로 묻는다', () => {
  const { a, W } = rootWorld();
  assert.equal(a.git.surfaces._gitPanelKey('/r/a', 0).includes(W.id), false);
  const asked = [];
  a.git.surfaces._gitViewDirty = (root, view, _closing, tabId) => { asked.push([root, view, tabId]); return true };
  const tab = { id: 'd1', type: 'git', gitView: 'diff', root: '/r/a' };
  assert.equal(a.editor.open.tabDirty(W, tab), true);
  assert.deepEqual(asked, [['/r/a', 'diff', 'd1']]);
});

test('TC-WSU-4d: 루트 탭이 남아 있으면 그 root 의 패널을 거두지 않는다', () => {
  const { a, pn } = rootWorld();
  a.editor.isEditorWin = () => false;
  a.repoWin._gitDiffTabIds = () => new Set();
  a.git.surfaces._gitObsReap = () => {};
  const dead = [];
  const mk = (root) => ({ root, poll: { _reschedule() {} }, destroy() { dead.push(root) } });
  a.gitPanels = new Map([[a.git.surfaces._gitPanelKey('/r/a', 0), mk('/r/a')], [a.git.surfaces._gitPanelKey('/r/b', 0), mk('/r/b')]]);
  pn.tabs.push({ id: 'g', type: 'git', gitView: 'history', root: '/r/a' });
  a.git.surfaces._gitPanelReap();
  assert.deepEqual(dead, ['/r/b']);
  assert.equal(a.gitPanels.size, 1);
});

test('TC-WSU-4e: 옛 Repo 창의 root 없는 git 탭은 읽을 때 그 창의 root 를 받는다', () => {
  const { a } = rootWorld();
  const E = { id: 'E', type: 'editor', editor: { root: '/r/a' }, layout: pane('e', [{ id: 'g', type: 'git', gitView: 'history' }, ed('e1', '/r/a/x.js')]) };
  const n = a.editor.open._fillRootTabs([E]);
  assert.equal(n, 1);
  assert.equal(E.layout.tabs[0].root, '/r/a');
  assert.equal(E.layout.tabs[1].root, undefined);
});

function pollOf({ root = '/r', side = '', tabs = '' } = {}) {
  const ctx = load(['core/constants-git-detect.js', ...BASE, 'git/git-part.js', 'git/git-poll.js'], {
    expose: ['GitPoll'],
    globals: { t: () => '', MS_PER_SEC: 1000, TIMERS: { every: () => ({ stop() {} }) }, REPO_SIDE_CHANGES: 'changes' },
  });
  const none = () => { throw new Error('창을 찾지 않는다') };
  const p = {
    root, repo: root || '/r', _gitMissing: false, _bodyAwake: false,
    app: {
      editor: { edWindowFor: none },
      git: { gitWindow: () => null, surfaces: { gitSideShows: (r) => !!side && r === side, gitTabShows: (r) => !!tabs && r === tabs } },
      slot: { windowVisible: () => true },
    },
  };
  p.poll = new ctx.GitPoll(p);
  return p.poll;
}

test('TC-WSU-11: 감시는 창이 아니라 보이는 루트 탭·사이드가 보이는 root 로 정한다', () => {
  assert.equal(pollOf()._pollOk(), false);
  const awake = pollOf({ tabs: '/r' });
  awake.p._bodyAwake = true;
  assert.equal(awake._pollOk(), true);
  const left = pollOf({ tabs: '/other' });
  left.p._bodyAwake = true;
  assert.equal(left._pollOk(), false);
  assert.equal(pollOf({ side: '/r' })._pollOk(), true);
  assert.equal(pollOf({ side: '/other' })._pollOk(), false);
});

test('TC-WSU-4m: git·편집기 탭도 창 사이로 옮기고, 창 종류 경계가 없다', () => {
  const { a } = rootWorld();
  const A = { id: 'A', layout: pane('pa', [term('x'), { id: 'g', type: 'git', gitView: 'history', root: '/r/a' }]) };
  const B = { id: 'B', layout: pane('pb', [term('y')]) };
  const E = { id: 'E', type: 'editor', editor: { root: '/r/e' }, layout: pane('pe', [ed('e1', '/r/e/a.js'), ed('e2', '/r/e/b.js')]) };
  a.ws = { windows: [A, B, E], activeWindow: 'A' };
  a.tool.life.aw = () => a.ws.windows.find((w) => w.id === a.ws.activeWindow);
  a.layout.switchWindow = (id) => { a.ws.activeWindow = id };
  a.layout.dnd.moveTabToWindow('pa', 'g', 'B');
  assert.deepEqual(B.layout.tabs.map((t) => t.id), ['y', 'g']);
  assert.equal(B.layout.tabs[1].root, '/r/a');
  a.ws.activeWindow = 'E';
  a.layout.dnd.moveTabToWindow('pe', 'e2', 'A');
  assert.deepEqual(A.layout.tabs.map((t) => t.id), ['x', 'e2']);
  a.ws.activeWindow = 'A';
  a.layout.dnd.moveTabToWindow('pa', 'x', 'E');
  assert.deepEqual(E.layout.tabs.map((t) => t.id), ['e1', 'x']);
});
