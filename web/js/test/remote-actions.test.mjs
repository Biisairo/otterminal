import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { BASE, TOOL, controllers, load, plain } from './harness.mjs';

/**
 * OPTIMIZE_REFACTOR_SRS FR-OPT-11-2 (FEC-23 · IPC-17): `_execRemote` 는 action 표다.
 *
 * 표의 이름은 서버의 허용 표(`rust/crates/webserver/hub/src/commands.rs` `CMD_ACTIONS`)와 **같은 집합**이다 —
 * 서버가 받는 action 은 전부 여기 처리기가 있고, 받지 않는 action 의 처리기는 없다.
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');

function serverActions() {
  const src = readFileSync(join(ROOT, 'rust/crates/webserver/hub/src/commands.rs'), 'utf8');
  const i = src.indexOf('const CMD_ACTIONS: &[(&str, CmdSpec)] = &[');
  assert.ok(i >= 0, 'CMD_ACTIONS 표가 있다');
  const body = src.slice(i, src.indexOf('\n];\n', i));
  return [...body.matchAll(/^\s*\("([A-Za-z]+)",/gm)].map((m) => m[1]).sort();
}

const noFns = (v) => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x !== 'function')) : v);

function world() {
  const calls = [];
  const ctx = load([...BASE, 'core/window-order.js', 'core/layout-groups.js', ...TOOL], {
    globals: { App: function App() {}, TIMERS: { disposeOwner() {} }, OpenUrl: { handle() {} }, TAB_TYPE_TERMINAL: 'terminal', t: (k) => k, errText: (p, e) => p + ' — ' + e.message, clampEntityName: (s) => s,
      Toast: { show: (...args) => { calls.push(['toast', ...args]) } } },
    expose: ['REMOTE_ACTIONS', 'LayoutGroups'],
  });
  const a = controllers(ctx, new ctx.App());
  const cmd = a.tool.cmd;   // REFACTOR3_FE_APPCTL_SRS 9j: 자리 풀이·시선 되돌리기는 부품 `ToolCmd` 의 것이다
  const rec = (name, ret) => (...args) => { calls.push(plain([name, ...args.map(noFns)])); return ret };
  a.calls = calls;
  a.ws = { activeWindow: 'w1', windows: [{ id: 'w1' }] };
  a.focused = 'p1';
  cmd._resolveLocation = (loc) => (loc === 'W1.P1.T1'
    ? { windowId: 'w1', paneId: 'p1', tabId: 't1', win: { id: 'w1' }, pane: { id: 'p1' }, tab: { id: 't1' } }
    : null);
  cmd._focusLocation = rec('_focusLocation');
  a.executeAction = rec('executeAction');
  cmd._viewMark = () => null;
  cmd._viewRestore = rec('_viewRestore');
  a.layout.groups = new ctx.LayoutGroups(a);
  a.layout.tabOps.closeTab = rec('closeTab');
  a.layout.tabOps.closeWindowActive = rec('closeWindowActive');
  a.layout.delWindow = rec('delWindow');
  a.render = rec('render');
  a.tool._notify = rec('_notify');
  a.tool.cmd._echoResult = rec('_echoResult');
  a.layout.tabAdd.addTab = (...args) => { calls.push(['addTab', ...args]); return Promise.resolve({ uuid: 'tNew', toolId: 'x' }) };
  a.layout.tabOps.split = (...args) => { calls.push(['split', ...args]); return Promise.resolve({ panes: ['pN'], tabs: ['tN'] }) };
  a.layout._mkWindow = (...args) => { calls.push(['_mkWindow', ...args]); return Promise.resolve({ win: 'wN', pane: 'pN', tab: 'tN' }) };
  return { ctx, a, calls };
}

const tick = () => new Promise((r) => setImmediate(r));

test('처리기 표의 이름은 서버 허용 표와 같은 집합이다', () => {
  const { ctx } = world();
  assert.deepEqual(Object.keys(ctx.REMOTE_ACTIONS).sort(), serverActions());
});

test('처리기는 전부 함수다', () => {
  const { ctx } = world();
  for (const [k, v] of Object.entries(ctx.REMOTE_ACTIONS)) assert.equal(typeof v, 'function', k);
});

test('closeTab 의 자리를 못 찾으면 아무것도 닫지 않는다 (FR-RUN-6b)', () => {
  const { a, calls } = world();
  a.tool.cmd._execRemote('closeTab', { location: 'W9.P9.T9' });
  assert.deepEqual(calls.filter((c) => c[0] === 'closeTab' || c[0] === 'executeAction'), []);
});

test('closeTab 에 자리가 있으면 그 탭을 닫고, 없으면 공통 경로다', () => {
  const { a, calls } = world();
  a.tool.cmd._execRemote('closeTab', { location: 'W1.P1.T1', force: true });
  assert.deepEqual(calls.find((c) => c[0] === 'closeTab'), ['closeTab', 'p1', 't1', 'w1', { force: true, keepView: true }]);
  a.tool.cmd._execRemote('closeTab', { force: true });
  assert.deepEqual(calls.find((c) => c[0] === 'executeAction'), ['executeAction', 'closeTab', { force: true }]);
});

test('closeWindow 는 답(force·keepTool)이 있을 때만 직접 닫고, 아니면 공통 경로다', async () => {
  const { a, calls } = world();
  a.tool.cmd._execRemote('closeWindow', {});
  assert.deepEqual(calls.find((c) => c[0] === 'executeAction'), ['executeAction', 'closeWindow', {}]);
  assert.equal(calls.find((c) => c[0] === 'closeWindowActive'), undefined);
  a.tool.cmd._execRemote('closeWindow', { force: true, keepTool: true });
  assert.deepEqual(calls.find((c) => c[0] === 'closeWindowActive'), ['closeWindowActive', { force: true, keepTool: true }]);
});

test('closeWindow 에 자리가 있으면 그 window 를 활성으로 만들지 않고 닫는다 — -n 이 없어도 시선이 그대로다', () => {
  const { a, calls } = world();
  a.tool.cmd._execRemote('closeWindow', { location: 'W1.P1.T1', force: true });
  assert.deepEqual(calls.find((c) => c[0] === 'delWindow'), ['delWindow', 'w1', { force: true }]);
  a.tool.cmd._execRemote('closeWindow', { location: 'W1.P1.T1' });
  assert.deepEqual(calls.filter((c) => c[0] === 'delWindow')[1], ['delWindow', 'w1', {}]);
  assert.deepEqual(calls.filter((c) => ['_focusLocation', 'executeAction', 'closeWindowActive'].includes(c[0])), []);
});

test('closeWindow 의 자리를 못 찾으면 아무것도 닫지 않는다', () => {
  const { a, calls } = world();
  a.tool.cmd._execRemote('closeWindow', { location: 'W9.P9.T9', force: true });
  assert.deepEqual(calls.filter((c) => ['delWindow', 'executeAction', 'closeWindowActive'].includes(c[0])), []);
});

test('시선 이동 action 은 executeAction 으로 간다', () => {
  const { a, calls } = world();
  for (const act of ['windowNext', 'tabPrev', 'paneLeft']) a.tool.cmd._execRemote(act, {});
  assert.deepEqual(calls.filter((c) => c[0] === 'executeAction').map((c) => c[1]), ['windowNext', 'tabPrev', 'paneLeft']);
});

test('생성 명령은 처리기의 결과를 reqId 로 echo 한다', async () => {
  const { a, calls } = world();
  a.tool.cmd._execRemote('newTab', { reqId: 'r1' });
  a.tool.cmd._execRemote('splitV', { reqId: 'r2', location: 'W1.P1.T1' });
  a.tool.cmd._execRemote('newWindow', { reqId: 'r3', name: 'n' });
  await tick();
  const echoes = calls.filter((c) => c[0] === '_echoResult').sort((x, y) => x[1].localeCompare(y[1]));
  assert.deepEqual(JSON.parse(JSON.stringify(echoes)), [
    ['_echoResult', 'r1', { newTabs: [{ uuid: 'tNew', toolId: 'x' }] }],
    ['_echoResult', 'r2', { newPanes: ['pN'], newTabs: ['tN'] }],
    ['_echoResult', 'r3', { newWindows: ['wN'], newPanes: ['pN'], newTabs: ['tN'] }],
  ]);
  const sp = calls.find((c) => c[0] === 'split');
  assert.equal(sp[1], 'vertical');
  assert.equal(sp[2].targetPane, 'p1');
});

async function reply(setup, action, args) {
  const w = world();
  setup(w.a, w.ctx);
  w.a.tool.cmd._execRemote(action, { reqId: 'r', ...args });
  await tick();
  const got = w.calls.filter((c) => c[0] === '_echoResult');
  assert.equal(got.length, 1, action + ' 이 한 번 답한다');
  return { res: JSON.parse(JSON.stringify(got[0][2])), calls: w.calls };
}

test('FR-UQF-253 그룹·복귀 명령은 결과를 답한다', async () => {
  const groups = (a) => { a.ws.windowGroups = [{ id: 'g1', name: 'x' }]; a.wsSave = { save() {} } };
  for (const action of ['renameGroup', 'deleteGroup']) {
    assert.deepEqual((await reply(groups, action, { group: 'nope', name: 'n' })).res, { error: 'not_found' });
    assert.deepEqual((await reply(groups, action, { group: 'g1', name: 'n' })).res, {});
  }
  const restore = (r) => (a) => { a.tool.life._restoreTool = () => Promise.resolve(r) };
  assert.deepEqual((await reply(restore({ error: 'not_found' }), 'restoreTool', { toolId: 'x' })).res, { error: 'not_found' });
  assert.deepEqual((await reply(restore({}), 'restoreTool', { toolId: 'x' })).res, {});
  assert.deepEqual((await reply(restore({}), 'restoreTool', { toolId: 'x', location: 'W9.P9.T9' })).res, { error: 'not_found' });
});

test('FR-UQF-263 만들지 못하면 까닭을 답하고 화면에는 토스트로 알린다', async () => {
  for (const [action, name, owner] of [['newWindow', '_mkWindow', 'layout'], ['newTab', 'addTab', 'tabAdd']]) {
    const { res, calls } = await reply((a) => {
      const at = owner === 'layout' ? a.layout : a.layout.tabAdd;
      at[name] = () => Promise.reject(new Error('폴더가 없습니다'));
    }, action, {});
    assert.deepEqual(res, { error: '폴더가 없습니다' });
    assert.equal(calls.filter((c) => c[0] === 'toast').length, 1);
    assert.equal(calls.filter((c) => c[0] === '_notify').length, 0);
  }
  assert.deepEqual((await reply((a) => { a.layout.tabAdd.addTab = () => Promise.resolve() }, 'newTab', {})).res, { error: 'rejected' });
  assert.deepEqual((await reply(() => {}, 'newTab', { location: 'W9.P9.T9' })).res, { error: 'not_found' });
});

test('FR-UQF-262 칸이 작아 나누지 못한 것을 답한다', async () => {
  assert.deepEqual((await reply((a) => { a.layout.tabOps.split = () => Promise.resolve({ error: 'too_small' }) }, 'splitH', { count: 99 })).res, { error: 'too_small' });
});

test('FR-UQF-267 닫기는 확인창을 띄우는 순간 답한다', async () => {
  const pending = new Promise(() => {});
  const at = { location: 'W1.P1.T1' };
  const asks = (key) => (a) => { const o = key === 'closeTab' ? a.layout.tabOps : a.layout; o[key] = (...args) => { args.at(-1).onAsk(); return pending } };
  const closes = (key) => (a) => { const o = key === 'closeTab' ? a.layout.tabOps : a.layout; o[key] = () => Promise.resolve() };
  for (const [action, key] of [['closeTab', 'closeTab'], ['closeWindow', 'delWindow']]) {
    assert.deepEqual((await reply(asks(key), action, at)).res, { needsConfirm: true });
    assert.deepEqual((await reply(closes(key), action, at)).res, {});
    assert.deepEqual((await reply(() => {}, action, { location: 'W9.P9.T9' })).res, { error: 'not_found' });
    assert.deepEqual((await reply((a) => { a.executeAction = (_, o) => { o.onAsk(); return pending } }, action, {})).res, { needsConfirm: true });
  }
});

test('reqId 가 없으면 echo 하지 않는다', async () => {
  const { a, calls } = world();
  a.tool.cmd._execRemote('newTab', {});
  await tick();
  assert.equal(calls.filter((c) => c[0] === '_echoResult').length, 0);
});

test('표에 없는 action 은 종전처럼 공통 경로로 간다', () => {
  const { a, calls } = world();
  a.tool.cmd._execRemote('focusBack', {});
  assert.deepEqual(calls.find((c) => c[0] === 'executeAction'), ['executeAction', 'focusBack']);
});
