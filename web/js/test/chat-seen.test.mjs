import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AGENTS, BASE, CHAT, PANELS, SCREENS_LOADED, controllers, load, plain } from './harness.mjs';

const KEY = 'otter.chat.seen';

function memStore(m) {
  return {
    get: (k) => (m.has(k) ? m.get(k) : null),
    set: (k, v) => { m.set(k, String(v)); return true },
    remove: (k) => m.delete(k),
    json: (k, def) => (m.has(k) ? JSON.parse(m.get(k)) : def),
    setJson: (k, v) => { m.set(k, JSON.stringify(v)); return true },
  };
}

function rig({ saved = new Map(), node = [], rooms = [{ id: 'r1', joined: true, people: [] }], fail = false } = {}) {
  const posts = [];
  const st = { node, fail };
  const ctx = load([...BASE, ...PANELS, 'core/helpers.js', ...AGENTS, 'core/constants-chat.js', 'core/chat-log.js', ...CHAT, 'core/edges-mesh.js'], {
    globals: {
      App: class {},
      Screens: SCREENS_LOADED,
      PrefStore: { local: memStore(saved) },
      STORE_KEYS: { activityTab: 'activityTab' },
      TAB_TYPE_CHAT: 'chat',
      MS_PER_SEC: 1000,
      TIMERS: { defer: (fn) => fn() },
      UIKit: { icon: () => ({}), button: () => ({}) },
      stateFetch: (src) => src,
      t: (k) => k,
      apiPost: async (_, body) => {
        posts.push(plain(body));
        if (st.fail) return { ok: false };
        const upto = body.before ? st.node.findIndex((x) => x.id === body.before) : st.node.length;
        return { ok: true, data: { messages: st.node.slice(Math.max(0, upto - 50), upto) } };
      },
      claudeAcctFootViews: () => [],
      claudeAcctStatusLines: () => [],
      claudeAcctAutoView: () => ({}),
    },
  });
  ctx.document.getElementById = () => null;
  const app = controllers(ctx, new ctx.App());
  app.wsSync = { _restoreBegin: () => 1, _restoreLive: () => true, _restoreEnd: () => {} };
  app._chat = { me: { id: 'N-me' }, rooms };
  app.chat.window._chatRepaint = () => {};
  app.chat.views._chatViewsPaint = () => {};
  const shown = new Set();
  app.chat.views._chatRoomShown = (id) => shown.has(id);
  const announced = [];
  app.attn = { claim: { _attnAnnounceChat: (id) => announced.push(id) } };
  const settle = async () => { for (let i = 0; i < 200; i++) await null };
  const change = async () => { await app.chat._chatRestore(Promise.resolve({ ok: true, status: 200, data: app._chat })); await settle() };
  return { app, posts, st, saved, shown, announced, s: app.chat._chatS(), open: change, change, resume: async () => { app.chat._chatResume(); await settle() } };
}

const m = (n, more = {}) => ({ id: 'm' + n, at: n, room: 'r1', from: 'N-b', text: 't' + n, ...more });
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => m(a + i));
const ids = (s) => Array.from(s.list('r1'), (x) => x.id);

test('FR-UQF-182: 채널이 이어지거나 앱을 새로고침하면 지난 글을 다시 묻는다', () => {
  const { STATE_REGISTRY } = load(['core/state-registry.js'], { expose: ['STATE_REGISTRY'] });
  const e = STATE_REGISTRY.find((d) => d.restore === 'chat._chatResume');
  assert.deepEqual(plain(e.revalidateOn), ['chan:open', 'softreload']);
});

test('FR-UQF-182: 이어진 뒤 빠진 글이 합쳐지고, 상태만 바뀐 때는 다시 묻지 않는다', async () => {
  const r = rig({ node: range(1, 2) });
  await r.open();
  assert.deepEqual(ids(r.s), ['m1', 'm2']);
  await r.change();
  assert.equal(r.posts.length, 1);
  r.st.node = range(1, 4);
  await r.resume();
  assert.deepEqual(ids(r.s), ['m1', 'm2', 'm3', 'm4']);
  assert.equal(r.s.unread('r1'), 2);
});

test('FR-UQF-182: 한 쪽을 넘게 빠졌으면 가진 글에 닿을 때까지 받는다. 먼저 온 새 글이 있어도 같다', async () => {
  const r = rig({ node: range(1, 60) });
  await r.open();
  r.st.node = range(1, 200);
  r.app.chat._onChatMessage({ msg: m(200) });
  await r.resume();
  assert.deepEqual(ids(r.s), range(11, 200).map((x) => x.id));
  assert.equal(r.s.unread('r1'), 140);
});

test('FR-UQF-182: 빠진 글이 상한을 넘으면 상한에서 멈춘다', async () => {
  const r = rig({ node: range(1, 10) });
  await r.open();
  r.st.node = range(1, 2000);
  await r.resume();
  assert.equal(r.s.list('r1').length, 500);
  assert.equal(r.s.last('r1').id, 'm2000');
  assert.ok(r.posts.length <= 12, String(r.posts.length));
});

test('FR-UQF-182: 읽기에 실패하면 다음 바뀜에서 다시 묻는다', async () => {
  const r = rig({ node: range(1, 3), fail: true });
  await r.open();
  assert.deepEqual(ids(r.s), []);
  r.st.fail = false;
  await r.change();
  assert.deepEqual(ids(r.s), ['m1', 'm2', 'm3']);
});

test('FR-UQF-182: 이어진 때는 방마다 한 번 알리고 새로고침에서는 소리 없이 알람만 건다', async () => {
  const saved = new Map([[KEY, JSON.stringify({ r1: { id: 'm1', at: 1 } })]]);
  const r = rig({ saved, node: range(1, 3) });
  await r.open();
  assert.equal(r.s.unread('r1'), 2);
  assert.equal(r.s.alarmed('r1'), true);
  assert.deepEqual(r.announced, []);
  r.st.node = range(1, 6);
  await r.resume();
  assert.deepEqual(r.announced, ['m6']);
});

test('FR-UQF-182: 내 단계에 걸리지 않는 글은 세기만 하고 알람을 걸지 않는다', async () => {
  const r = rig({ node: range(1, 1) });
  await r.open();
  r.st.node = [m(1), m(2, { call: ['N-x'] })];
  await r.resume();
  assert.equal(r.s.unread('r1'), 1);
  assert.equal(r.s.alarmed('r1'), false);
  assert.deepEqual(r.announced, []);
});

test('FR-UQF-193: 기록이 없는 방은 지난 글을 안 읽은 것으로 세지 않고, 그 뒤부터 센다', async () => {
  const r = rig({ node: range(1, 5) });
  await r.open();
  assert.equal(r.s.unread('r1'), 0);
  const again = rig({ saved: r.saved, node: range(1, 7) });
  await again.open();
  assert.equal(again.s.unread('r1'), 2);
});

test('FR-UQF-193: 기록이 없는 방에 먼저 온 글은 안 읽은 채로 남는다', async () => {
  const r = rig({ node: range(1, 3) });
  r.app.chat._onChatMessage({ msg: m(3) });
  await r.open();
  assert.equal(r.s.unread('r1'), 1);
  const again = rig({ saved: r.saved, node: range(1, 3) });
  await again.open();
  assert.equal(again.s.unread('r1'), 1);
});

test('FR-UQF-193: 빈 방에서 시작해도 뒤에 온 글을 센다. 내 글은 세지 않는다', async () => {
  const r = rig();
  await r.open();
  const again = rig({ saved: r.saved, node: [m(1), m(2, { from: 'N-me' })] });
  await again.open();
  assert.equal(again.s.unread('r1'), 1);
});

test('FR-UQF-193: 보이는 방은 온 글까지 본 것으로 적고, 본 글이 노드에서 사라졌으면 시각으로 견준다', async () => {
  const r = rig({ node: range(1, 2) });
  r.shown.add('r1');
  await r.open();
  r.app.chat._onChatMessage({ msg: m(3) });
  assert.equal(JSON.parse(r.saved.get(KEY)).r1.id, 'm3');
  const again = rig({ saved: r.saved, node: range(4, 5) });
  await again.open();
  assert.equal(again.s.unread('r1'), 2);
});

test('FR-UQF-193: 나간 방의 기록은 남지 않는다', async () => {
  const saved = new Map([[KEY, JSON.stringify({ gone: { id: 'x', at: 1 } })]]);
  const r = rig({ saved, node: range(1, 2) });
  await r.open();
  assert.deepEqual(Object.keys(JSON.parse(saved.get(KEY))), ['r1']);
});
