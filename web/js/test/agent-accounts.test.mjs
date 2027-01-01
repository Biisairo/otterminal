import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AGENTS, BASE, PANELS, load, plain } from './harness.mjs';

const say = (k, p) => (p ? k + ' ' + JSON.stringify(p) : k);
const NOW = 1_794_000_000;
const win = (pct, level = '') => ({ pct, resetsAt: NOW + 7800, resetsInSec: 7800, level });
const ANN = { id: 'c1', email: 'ann@x.com', alias: 'work', color: 'acct-2', active: true,
  usage: { status: 'ok', windows: { fiveHour: win(34), sevenDay: win(95, 'critical') } } };
const BOB = { id: 'c2', email: 'bob@x.com', color: 'acct-5', active: false, usage: { status: 'relogin_required', windows: {} } };
const PI = { id: 'p1', email: '', alias: '회사', color: 'acct-7', active: false, usage: {} };
const body = (codex, pi) => ({
  codex: { activeId: 'c1', accounts: codex, autoswitch: { enabled: true, status: 'on' } },
  pi: { activeId: '', accounts: pi },
});
const drain = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)) };

function rig(first, { maps = {}, posts = {} } = {}) {
  const calls = [], toasts = [], loads = [], menus = [];
  const state = { reply: { ok: true, status: 200, data: first } };
  const reply = (path) => {
    const u = new URL(path, 'http://x');
    const agent = u.searchParams.get('agent');
    if (u.pathname === '/api/agent-accounts') return state.reply;
    if (u.pathname.endsWith('/mappings')) return { ok: true, status: 200, data: maps[agent] || { folders: {}, tabs: {} } };
    if (u.pathname.endsWith('/resolve')) return { ok: true, status: 200, data: { path: u.searchParams.get('cwd') } };
    return posts[u.pathname] || { ok: true, status: 200, data: {} };
  };
  const send = (method) => (path, sent, o) => {
    const q = o && o.query ? (path.includes('?') ? '&' : '?') + new URLSearchParams(o.query) : '';
    calls.push([method, path + q, sent]);
    return Promise.resolve(reply(path + q));
  };
  const store = new Map();
  const ctx = load([...BASE, ...PANELS, 'core/helpers.js', 'core/path.js', ...AGENTS, 'core/claude-accounts-controller.js',
    'core/claude-maps.js', 'core/agent-accounts-controller.js', 'core/git-accounts-controller.js', 'core/claude-accounts-view.js', 'core/claude-accounts-acts.js',
    'core/agent-accounts.js'], {
    expose: ['ClaudeAccountsController', 'AgentAccountsController', 'AgentAccountDesk', 'claudeAcctAlertText'],
    globals: {
      App: class {}, t: say, MS_PER_SEC: 1000, LIMIT_STALE_MS: 600000, TAB_TYPE_TERMINAL: 'terminal',
      ACTIVITY_STATE: {}, AGENT_STATE_FAILED: 'failed', AGENT_STATE_ICON: {},
      Screens: { register() {}, ready: () => true, load: (n) => { loads.push(n); return Promise.resolve() } },
      STORE_KEYS: { claudeAcctFold: 'fold' },
      PrefStore: { local: { json: (k, d) => store.get(k) || d, setJson: (k, v) => store.set(k, v) } },
      TIMERS: { defer: (fn) => fn(), disposeOwner() {} },
      TOAST_ERR_MS: 8000,
      Toast: { show: (...args) => toasts.push(args) },
      UIKit: { menu: (items) => menus.push(items) },
      apiErrText: (_r, what) => 'fail ' + what,
      stateFetch: (src, path) => (src ? src : Promise.resolve(reply(path))),
      apiGet: (path, o) => send('GET')(path, undefined, o),
      apiPost: send('POST'), apiPut: send('PUT'),
    },
  });
  const app = new ctx.App();
  Object.assign(app, {
    renders: 0, render() { app.renders++ }, _activity: new Map(), tools: new Map(), _claudeAccts: [], _claudeMaps: null,
    agents: { agentsRender() {} }, settings: { all: () => [] },
    wsSync: { _restoreBegin: () => 1, _restoreLive: () => true, _restoreEnd() {} },
  });
  app.claude = new ctx.ClaudeAccountsController(app);
  app.agentAccts = new ctx.AgentAccountsController(app);
  return { ctx, app, accts: app.agentAccts, calls, toasts, loads, menus, state };
}

async function ready(first, opts) {
  const r = rig(first, opts);
  await r.accts.restore();
  await drain();
  return r;
}
const desk = (r, agent) => r.accts.desks.find((d) => d.agent === agent);
const TAB = { type: 'terminal', toolId: 't1' };

test('등록한 계정이 없으면 화면 묶음도 지정도 받지 않는다', async () => {
  const r = await ready(body([], []));
  assert.deepEqual([r.loads, r.calls], [[], []]);
  assert.deepEqual([r.accts.tabItems(TAB, {}), r.accts.folderItems('/r', '/r', {}), r.accts.foots()].map(plain), [[], [], []]);
  assert.deepEqual(plain(r.accts.tint(TAB)), { tint: null, title: '' });
});

test('계정이 생기면 묶음을 싣고 에이전트마다 지정을 받는다. 503 이면 비운다', async () => {
  const r = await ready(body([ANN], [PI]));
  assert.deepEqual(r.loads, ['cacct']);
  assert.deepEqual(r.calls.map((c) => c[1]), ['/api/agent-accounts/mappings?agent=codex', '/api/agent-accounts/mappings?agent=pi']);
  r.state.reply = { ok: false, status: 500 };
  await r.accts.restore();
  assert.equal(r.accts.foots().length, 1, '실패가 마지막 값을 지웠다');
  r.state.reply = { ok: false, status: 503 };
  await r.accts.restore();
  await drain();
  assert.deepEqual(plain(r.accts.foots()), []);
  assert.deepEqual(plain(r.accts.tabItems(TAB, {})), []);
});

test('FR-MAC-40: 한도는 codex 만 claude 와 같은 모양으로 보이고 초기화 칸은 없다', async () => {
  const r = await ready(body([ANN, BOB], [PI]));
  r.app._claudeAcctPopId = 'c1';
  const feet = r.accts.foots();
  assert.deepEqual(plain(feet.map((f) => f.agent)), ['codex']);
  const [ann, bob] = feet[0].accounts;
  assert.deepEqual(plain(ann.mini.map((c) => c.n)), [34, 95]);
  assert.equal(ann.wide, true);
  assert.equal(ann.more.resetsUnknown, false);
  assert.equal(feet[0].next, true);
  assert.equal(feet[0].auto.on, true);
  assert.equal(bob.status, 'cacct.st.relogin_required');
  r.app._claudeAcctPopId = 'c2';
  const lost = r.accts.foots()[0].accounts[1].more;
  assert.equal(lost.relogin, 'aacct.relogin_how');
  assert.deepEqual([lost.canSwitch, lost.signIn], [false, true]);
  JSON.stringify(feet);
});

test('FR-MAC-40·45: 길이가 다른 창은 그 이름으로 칸에 서고, 창이 없으면 모름이다', async () => {
  const month = { ...ANN, usage: { status: 'ok', windows: { scoped: [{ name: '30d', ...win(80) }, { name: 'Big 5h', ...win(10) }] } } };
  const none = { ...BOB, usage: { status: 'unavailable' } };
  const r = await ready(body([month, none], []));
  r.app._claudeAcctPopId = 'c1';
  const [a, b] = r.accts.foots()[0].accounts;
  assert.deepEqual([a.mini[0].label, a.mini[0].n, a.mini[1]], ['30d', 80, null]);
  assert.deepEqual(plain(a.bars.map((x) => x.label)), ['30d']);
  assert.deepEqual(plain(a.more.scoped.map((x) => x.label)), ['Big 5h']);
  assert.equal(b.status, 'aacct.unknown');
});

test('FR-MAC-60~62: 전환은 그 에이전트의 경로로 보내고 밖에서 띄운 것과 새 등록을 알린다', async () => {
  const done = { ok: true, status: 200, data: { from: 'c1', to: 'c2', outgoing: 'added', pinnedRunning: true } };
  const r = await ready(body([ANN, BOB], []), { posts: { '/api/agent-accounts/switch': done } });
  const d = desk(r, 'codex');
  r.calls.length = 0;
  await d._claudeAcctSwitch('c2');
  await d._claudeAcctSmart('next-available');
  assert.deepEqual(plain(r.calls.filter((c) => c[0] === 'POST')), [
    ['POST', '/api/agent-accounts/switch?agent=codex', { id: 'c2' }],
    ['POST', '/api/agent-accounts/switch?agent=codex', { strategy: 'next-available' }],
  ]);
  assert.equal(r.toasts.length, 2);
  for (const part of ['aacct.switch_added', 'aacct.switch_note', 'aacct.switch_running']) assert.ok(r.toasts[0][0].includes(part), part);
  assert.deepEqual(plain(r.toasts[0].slice(1)), ['', 8000, { cls: 'toast-long' }]);
  done.data = { from: 'c1', to: 'c2', outgoing: 'known' };
  await d._claudeAcctSwitch('c2');
  assert.equal(r.toasts[2][0], 'aacct.switch_note');
  done.data = { from: 'c1', to: 'c1', noop: true, reason: 'stay' };
  r.toasts.length = 0;
  await d._claudeAcctSmart('best');
  assert.deepEqual(r.toasts.map((x) => x[0]), ['cacct.reason.stay']);
  await d._claudeAcctRefresh('c1');
  assert.ok(r.calls.some((c) => c[1] === '/api/agent-accounts/refresh?agent=codex'));
});

test('알림은 에이전트의 이름을 말하고 claude 의 알림은 그대로다', () => {
  const { ctx } = rig(body([], []));
  const own = ctx.claudeAcctAlertText({ kind: 'relogin', name: 'work' });
  assert.ok(own.startsWith('cacct.alert.relogin'));
  assert.equal(ctx.claudeAcctAlertText({ kind: 'relogin', name: 'work', agent: 'codex' }), 'Codex · ' + own);
  assert.ok(ctx.claudeAcctAlertText({ kind: 'all_exhausted', agent: 'codex' }).startsWith('Codex · aacct.alert_exhausted'));
  assert.ok(ctx.claudeAcctAlertText({ kind: 'all_exhausted' }).startsWith('cacct.alert.all_exhausted'));
});

test('FR-MAC-82: 탭 색은 도는 에이전트의 지정, 없으면 claude·codex·pi 의 첫 지정이고 툴팁에는 모두 있다', async () => {
  const maps = { codex: { folders: {}, tabs: { t1: { accountId: 'c1' } } }, pi: { folders: {}, tabs: { t1: { accountId: 'p1' } } } };
  const r = await ready(body([ANN], [PI]), { maps });
  assert.ok(r.accts.tint(TAB).title.startsWith('aacct.tab_title {"agent":"Codex","name":"work"'), r.accts.tint(TAB).title);
  const seen = () => { const x = r.accts.tint(TAB); return [x.tint && x.tint.color, x.title.split('\n').length] };
  assert.deepEqual(seen(), ['acct-2', 2]);
  r.app._activity.set('t1', { state: 'working', agent: 'pi' });
  assert.deepEqual(seen(), ['acct-7', 2]);
  r.app._activity.set('t1', { state: 'working', agent: 'omp' });
  assert.deepEqual(seen(), ['acct-2', 2]);
  r.app._claudeAccts = [{ id: 'a', email: 'a@x.com', color: 'acct-1' }];
  r.app._claudeMaps = { folders: {}, tabs: { t1: { accountId: 'a' } } };
  assert.deepEqual(seen(), ['acct-1', 3]);
  r.app._activity.set('t1', { state: 'working', agent: 'codex' });
  assert.deepEqual(seen(), ['acct-2', 3]);
  r.app._claudeMaps = { folders: {}, tabs: {} };
  r.app._activity.set('t1', { state: 'working', agent: 'claude' });
  assert.deepEqual(seen(), [null, 2]);
});

test('도는 에이전트가 바뀌면 탭을 다시 칠하고, 그대로면 칠하지 않는다', async () => {
  const r = await ready(body([ANN], []));
  r.app._activity.set('t1', { state: 'working', agent: 'codex' });
  r.app.renders = 0;
  r.accts.seen();
  r.accts.seen();
  assert.equal(r.app.renders, 1);
});

test('FR-MAC-26·81: 메뉴는 계정이 있는 에이전트만 보이고, 고르면 그 경로로 지정하며 다음 실행부터라고 적는다', async () => {
  const r = await ready(body([], [PI]));
  const items = r.accts.tabItems(TAB, {});
  assert.deepEqual(plain(items.map((x) => [x.id, x.label, x.disabled])), [['acct-pi', 'aacct.menu_pi', false]]);
  assert.equal(r.accts.tabItems({ type: 'editor' }, {})[0].disabled, 'cacct.map.tab_only_terminal');
  items[0].onClick();
  const menu = r.menus.pop();
  assert.ok(menu.some((x) => x.static && x.label.startsWith('aacct.map_note')));
  await menu.find((x) => x.id === 'acct:p1').onClick();
  assert.deepEqual(plain(r.calls.pop()), ['PUT', '/api/agent-accounts/mappings?agent=pi', { toolId: 't1', accountId: 'p1' }]);
  const folder = r.accts.folderItems('/r', '/r/a', {});
  assert.deepEqual(plain(folder.map((x) => [x.id, x.why])), [['link-pi', ''], ['unlink-pi', 'cacct.map.folder_none']]);
  folder[0].run();
  const pick = r.menus.pop();
  assert.ok(pick.some((x) => x.static && x.label.startsWith('aacct.map_note')));
  await pick.find((x) => x.id === 'acct:p1').onClick();
  assert.deepEqual(plain(r.calls.pop()[2]), { folder: '/r/a', accountId: 'p1' });
});

test('FR-MAC-3·8: 로그인은 일반 창의 새 탭에서 otterctl 로 실행하고, 컨테이너 창은 쓰지 않는다', async () => {
  const r = await ready(body([ANN], []));
  const added = [];
  const pane = { type: 'pane', id: 'w2p', tabs: [] };
  r.app.git = { plainWindows: () => [{ id: 'w1', layout: {}, sandbox: 'x' }, { id: 'w2', layout: pane }], _gitPaneOf: (w) => w.layout.id };
  r.app.layout = { tabAdd: { addTab: async (...a) => { added.push(a); return { uuid: 'u', toolId: 'new' } } } };
  const d = desk(r, 'codex');
  await d.signIn();
  assert.deepEqual(plain(added), [['w2p', 'terminal', { windowId: 'w2' }]]);
  assert.deepEqual(plain(r.calls.pop()), ['POST', '/api/tools/input',
    { id: 'new', text: 'otterctl account login --agent codex', execute: true }]);
  await d.signIn('c2');
  assert.equal(r.calls.pop()[2].text, 'otterctl account login --agent codex c2');
  r.app.git.plainWindows = () => [];
  r.toasts.length = 0;
  await d.signIn();
  assert.equal(r.toasts[0][1], 'err');
  assert.ok(r.toasts[0][0].includes('otterctl account login --agent codex'));
  assert.deepEqual(plain(r.toasts[0].slice(2)), [8000, { cls: 'toast-long' }]);
});
