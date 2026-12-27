import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BASE, controllers, load, plain, TOOL } from './harness.mjs';

function setup({ ok = true, boot = ['p1', 'p2'] } = {}) {
  const ctx = load(['core/layout-tree.js', ...BASE, ...TOOL], {
    globals: {
      crypto: { randomUUID: () => 'new', getRandomValues: (a) => a },
      App: function App() {}, TIMERS: { disposeOwner() {} }, t: (k) => k, tn: (k) => k,
      Screens: { register() {}, call() {} }, ACTIVITY_STATE: { WORKING: 'working' },
      TAB_TYPE_TERMINAL: 'terminal', TAB_TYPE_EDITOR: 'editor', TAB_TYPE_GIT: 'git', TAB_TYPE_CHAT: 'chat',
      TAB_TYPE_SETTINGS: 'settings', TAB_TYPE_TODO: 'todo', DEFAULT_TOOL_NAME: 'Shell', fgTabNames: true,
      RESTORE_PANE_WAIT_TRIES: 1, RESTORE_PANE_WAIT_MS: 1, BG_RESTORE_NO_PANE: 'none', BG_RESTORE_FAIL: 'fail', Toast: { show() {} },
      apiPost: async () => ({ ok }), stateFetch: async () => ({ ok: false }),
    },
  });
  const app = controllers(ctx, new ctx.App());
  const pane = (id, ...tabs) => ({ type: 'pane', id, tabs, activeTab: tabs[0] && tabs[0].id });
  app.ws = {
    activeWindow: 'w2',
    windows: [
      { id: 'w1', name: '배포', layout: pane('r1', { id: 't1', name: '내 작업', type: 'terminal', toolId: 'p1', nameSource: 'manual' },
        { id: 't2', name: 'Shell', type: 'terminal', toolId: 'p2' }) },
      { id: 'w2', name: '다른 창', layout: pane('r2') },
    ],
  };
  Object.assign(app, { focused: 'r2', fgNames: new Map([['p1', 'perl'], ['p2', 'vim']]), tools: new Map(), toolIds: new Set(boot),
    _toolsBoot: new Set(boot), mkTool() {}, render() {} });
  app.git.isKindWin = () => false;
  app.git.plainWindows = () => app.ws.windows;
  app.slot = { paneTabSet() {}, slotKeysOf: () => [] };
  app.wsSave = { save() {} };
  app.wsSync = { _restoreBegin: () => 1 };
  const drop = (toolId) => { for (const w of app.ws.windows) w.layout.tabs = w.layout.tabs.filter((x) => x.toolId !== toolId) };
  return { app, life: app.tool.life, drop, tabs: () => plain(app.ws.windows[1].layout.tabs) };
}

test('FR-UQF-167: 백그라운드로 보낸 탭은 붙인 이름과 원래 창을 남기고 되살리면 그 이름으로 돌아온다', async () => {
  const { app, life, drop, tabs } = setup();
  await life._setToolBackground('p1', true);
  drop('p1');
  assert.deepEqual(plain(app.ws.bgNames), { p1: { name: '내 작업', win: '배포' } });
  assert.equal(life._toolName('p1', 'Shell'), '내 작업');
  await life._restoreTool('p1');
  assert.deepEqual(tabs(), [{ id: 'new', name: '내 작업', type: 'terminal', toolId: 'p1', nameSource: 'manual' }]);
  assert.deepEqual(plain(app.ws.bgNames), {});
});

test('FR-UQF-167: 이름을 붙이지 않은 탭은 지금 돌리는 것의 이름을 따르고 되살린 탭도 자동이다', async () => {
  const { app, life, drop, tabs } = setup();
  life._bgNote('p2');
  drop('p2');
  await life._setToolBackground('p2', true);
  assert.deepEqual(plain(app.ws.bgNames), { p2: { win: '배포' } });
  assert.equal(life._toolName('p2', 'Shell'), 'vim');
  await life._restoreTool('p2');
  assert.deepEqual(tabs(), [{ id: 'new', name: 'Shell', type: 'terminal', toolId: 'p2' }]);
});

test('FR-UQF-167: 되살리지 못하면 이름이 남고, 기록이 없는 도구도 되살아난다', async () => {
  const failed = setup({ ok: false });
  failed.life._bgNote('p1');
  failed.drop('p1');
  await failed.life._restoreTool('p1');
  assert.equal(failed.life._toolName('p1', 'Shell'), '내 작업');
  assert.deepEqual(failed.tabs(), []);
  const bare = setup();
  bare.drop('p1');
  await bare.life._restoreTool('p1');
  assert.equal(bare.tabs()[0].name, 'Shell');
});

test('FR-UQF-167: 끝난 도구의 기록은 부팅 때 지우고, 목록을 모르면 지우지 않는다', () => {
  const kept = () => ({ p1: { win: 'a' }, gone: { win: 'b' } });
  const known = setup();
  known.app.ws.bgNames = kept();
  known.life._bgPrune();
  assert.deepEqual(Object.keys(known.app.ws.bgNames), ['p1']);
  const unknown = setup({ boot: [] });
  unknown.app.ws.bgNames = kept();
  unknown.life._bgPrune();
  assert.deepEqual(Object.keys(unknown.app.ws.bgNames), ['p1', 'gone']);
  const none = setup();
  none.life._bgPrune();
  assert.equal(none.app.ws.bgNames, undefined);
});
