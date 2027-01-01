import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AGENTS, BASE, PANELS, load, plain } from './harness.mjs';

const say = (k, p) => (p ? k + ' ' + JSON.stringify(p) : k);
const ME = { id: 'a1', label: '개인', name: 'Kim', email: 'me@x', username: 'kim', hosts: ['github.com'], color: 'acct-1' };
const CORP = { id: 'a2', label: '회사', name: 'Kim', email: 'kim@corp', username: '', hosts: ['git.corp'], color: 'acct-2' };
const book = (accounts, folders = {}, tabs = {}) => ({ defaultId: accounts[0]?.id || '', accounts, folders, tabs });
const drain = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)) };
const TAB = { type: 'terminal', toolId: 't1' };

function rig(first) {
  const calls = [], loads = [], menus = [];
  const state = { reply: { ok: true, status: 200, data: first } };
  const send = (method) => (path, body, o) => {
    calls.push([method, path, body]);
    if (path.endsWith('/resolve')) return Promise.resolve({ ok: true, status: 200, data: { path: o.query.cwd } });
    return Promise.resolve(state.reply);
  };
  const ctx = load([...BASE, ...PANELS, 'core/helpers.js', 'core/path.js', ...AGENTS, 'core/claude-accounts-controller.js',
    'core/claude-maps.js', 'core/git-accounts-controller.js', 'core/git-accounts.js'], {
    expose: ['GitAccountsController'],
    globals: {
      App: class {}, t: say, TAB_TYPE_TERMINAL: 'terminal', ACTIVITY_STATE: {}, AGENT_STATE_FAILED: 'failed', AGENT_STATE_ICON: {},
      Screens: { register() {}, ready: () => true, load: (n) => { loads.push(n); return Promise.resolve() } },
      TIMERS: { defer: (fn) => fn(), disposeOwner() {} },
      Toast: { show() {} }, UIKit: { menu: (items) => menus.push(items) }, apiErrText: () => '',
      stateFetch: () => Promise.resolve(state.reply),
      apiGet: (path, o) => send('GET')(path, undefined, o), apiPut: send('PUT'),
    },
  });
  const app = new ctx.App();
  Object.assign(app, { render() {}, tools: new Map(), settings: { section: () => null },
    wsSync: { _restoreBegin: () => 1, _restoreLive: () => true, _restoreEnd() {} } });
  app.agentAccts = { git: new ctx.GitAccountsController(app) };
  return { app, git: app.agentAccts.git, calls, loads, menus, state };
}

async function ready(first) {
  const r = rig(first);
  await r.git.restore();
  await drain();
  return r;
}

test('등록한 계정이 없으면 묶음을 싣지 않고 메뉴도 없다', async () => {
  const r = await ready(book([]));
  assert.deepEqual([r.loads, r.calls], [[], []]);
  assert.deepEqual(plain([r.git.tabItems(TAB, {}), r.git.folderItems('/r', '/r', {})]), [[], []]);
});

test('탭 메뉴에서 계정을 지정하고 푼다', async () => {
  const r = await ready(book([ME, CORP], {}, { t1: 'a2' }));
  assert.deepEqual(r.loads, ['cacct']);
  const [item] = r.git.tabItems(TAB, {});
  assert.deepEqual([item.id, item.label, item.disabled], ['acct-git', 'gacct.menu', false]);
  item.onClick();
  const menu = r.menus[0];
  assert.deepEqual(plain(menu.filter((i) => i.id).map((i) => [i.id, i.label, !!i.cur])),
    [['acct:a1', '개인', false], ['acct:a2', '회사', true], ['clear', 'cacct.map.tab_clear', false]]);
  assert.equal(menu.at(-1).label, 'gacct.map_note');
  r.state.reply = { ok: true, status: 200, data: book([ME, CORP], {}, { t1: 'a1' }) };
  menu[0].onClick();
  await drain();
  assert.deepEqual(plain(r.calls.at(-1)), ['PUT', '/api/git-accounts/mappings', { toolId: 't1', accountId: 'a1' }]);
  assert.equal(r.git.body.tabs.t1, 'a1');
  assert.equal(r.git.tabItems({ type: 'editor' }, {})[0].disabled, 'cacct.map.tab_only_terminal');
});

test('폴더 메뉴는 처음 열어도 지금 연결을 안다', async () => {
  const r = await ready(book([ME, CORP], { '/r/work': 'a2' }));
  const [link, unlink] = r.git.folderItems('/r', '/r/work', {});
  assert.deepEqual([link.id, link.label, link.why, unlink.id, unlink.why], ['link-git', 'gacct.menu', '', 'unlink-git', '']);
  assert.equal(r.git.folderItems('/r', '/r/other', {})[1].why, 'cacct.map.folder_none');
  link.run();
  assert.equal(r.menus[0].find((i) => i.id === 'acct:a2').cur, true);
  unlink.run();
  await drain();
  assert.deepEqual(plain(r.calls.at(-1)), ['PUT', '/api/git-accounts/mappings', { folder: '/r/work', accountId: '' }]);
});

test('503 이면 비우고, 실패하면 마지막 값을 둔다', async () => {
  const r = await ready(book([ME]));
  r.state.reply = { ok: false, status: 500 };
  await r.git.restore();
  assert.equal(r.git.tabItems(TAB, {}).length, 1);
  r.state.reply = { ok: false, status: 503 };
  await r.git.restore();
  assert.equal(r.git.tabItems(TAB, {}).length, 0);
});
