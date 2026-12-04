import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AGENTS, BASE, CHAT, PANELS, SCREENS_LOADED, controllers, load, plain } from './harness.mjs';

/**
 * CHAT_COLLAB_SRS §3.5 — 사람 화면 (TC-CCB-8 단위).
 *
 *   FR-CCB-50 지난 글 이어 받기 · FR-CCB-51 카드·포크 경고 · FR-CCB-52 답장 인용 · FR-CCB-53 판 낮음
 */

function pure() {
  return load(['core/i18n.js', 'i18n/ko.js', 'i18n/chat.ko.js', 'core/constants.js', 'core/constants-chat.js', 'core/chat-store.js', 'core/chat-log.js'],
    { expose: ['CHAT_QUOTE_CHARS', 'CHAT_QUOTE_GONE', 'CHAT_HISTORY_PAGE', 'CHAT_KEEP'] });
}

function rig() {
  const posts = [];
  const replies = [];
  const ctx = load([...BASE, ...PANELS, 'core/helpers.js', ...AGENTS, 'core/constants-chat.js', 'core/chat-log.js', ...CHAT, 'core/edges-mesh.js'], {
    expose: ['ChatStore', 'CHAT_HISTORY_PAGE', 'CHAT_QUOTE_GONE'],
    globals: {
      App: class {},
      Screens: SCREENS_LOADED,
      PrefStore: { local: { get: () => null, set: () => true } },
      STORE_KEYS: { activityTab: 'activityTab' },
      TAB_TYPE_CHAT: 'chat',
      MS_PER_SEC: 1000,
      TIMERS: { defer: (fn) => fn() },
      UIKit: { icon: () => ({}), button: () => ({}) },
      Toast: { show: () => {} },
      apiErrText: () => '',
      t: (k, p) => (p ? k + JSON.stringify(p) : k),
      apiPost: async (path, body) => { posts.push({ path, body: plain(body) }); return replies.shift() || { ok: true, data: { ok: true } } },
      claudeAcctFootViews: () => [],
      claudeAcctStatusLines: () => [],
      claudeAcctAutoView: () => ({}),
    },
  });
  ctx.document.getElementById = () => null;
  const app = controllers(ctx, new ctx.App());
  app._chat = { me: { id: 'N-me', label: 'n/User' }, rooms: [{ id: 'r1', joined: true, people: [] }] };
  app.chat.window._chatRepaint = () => {};
  app.chat.views._chatViewsPaint = () => {};
  return { ctx, app, posts, replies };
}

const m = (id, at, text = 't', from = 'N-b') => ({ id, at, text, from, fromLabel: 'n/b', room: 'r1' });

test('FR-CCB-52: 인용의 앞부분은 줄바꿈을 한 칸으로 접고 정해진 글자 수에서 자른다', () => {
  const c = pure();
  assert.equal(c.chatSnippet('  가\n\n나\t다  '), '가 나 다');
  const long = 'ㄱ'.repeat(c.CHAT_QUOTE_CHARS + 5);
  const s = c.chatSnippet(long);
  assert.equal([...s].length, c.CHAT_QUOTE_CHARS + 1);
  assert.ok(s.endsWith('…'));
  assert.equal(c.chatSnippet(''), '');
  assert.equal(c.chatSnippet(undefined), '');
});

test('FR-CCB-52: 원글은 대화에서 먼저, 없으면 받아 둔 것에서 찾는다. 사본에 없던 글은 없음 표시다', () => {
  const c = pure();
  const list = [m('a', 1, 'first')];
  const cache = new Map([['b', m('b', 2, 'second')], ['z', c.CHAT_QUOTE_GONE]]);
  assert.equal(c.chatQuoteOf('a', list, cache).text, 'first');
  assert.equal(c.chatQuoteOf('b', list, cache).text, 'second');
  assert.equal(c.chatQuoteOf('z', list, cache), c.CHAT_QUOTE_GONE);
  assert.equal(c.chatQuoteOf('q', list, cache), null);
});

test('FR-CCB-50: 이어 받을 기준은 가장 오래된 글이다', () => {
  const c = pure();
  assert.equal(c.chatOlderCursor([m('a', 1), m('b', 2)]), 'a');
  assert.equal(c.chatOlderCursor([]), '');
});

test('FR-CCB-50: 쪽이 덜 차거나 대화가 상한에 닿으면 더 받지 않는다', () => {
  const c = pure();
  assert.equal(c.chatPageFull(c.CHAT_HISTORY_PAGE, 10), false);
  assert.equal(c.chatPageFull(c.CHAT_HISTORY_PAGE - 1, 10), true);
  assert.equal(c.chatPageFull(0, 0), true);
  assert.equal(c.chatPageFull(c.CHAT_HISTORY_PAGE, c.CHAT_KEEP), true);
});

test('FR-CCB-51: 참가자 행의 서명에 카드와 포크가 들어 바뀌면 다시 그린다', () => {
  const c = pure();
  const p = { id: 'N-b', label: 'n/b', kind: 'agent', online: true };
  const a = c.chatPeopleSig([p], [''], []);
  assert.notEqual(c.chatPeopleSig([{ ...p, card: '빌드 중' }], [''], []), a);
  assert.notEqual(c.chatPeopleSig([{ ...p, forked: true }], [''], []), a);
  assert.equal(c.chatPeopleSig([{ ...p }], [''], []), a);
});

const sent = (id, text, extra = {}) => ({ ok: true, data: { ok: true, msg: { id, room: 'r1', from: 'N-me', fromLabel: 'n/User', fromKind: 'user', text, at: 50, ...extra } } });

test('FR-CCB-54: 보낸 글은 send 가 돌려준 그 글(진짜 id)로 한 번만 들어가고, 같은 글의 방송은 겹치지 않는다', async () => {
  const { app, replies } = rig();
  replies.push(sent('h1', '보냄'));
  assert.equal(await app.chat._chatSend('r1', '보냄', [], []), true);
  app.chat._onChatMessage({ msg: sent('h1', '보냄').data.msg });
  assert.deepEqual(Array.from(app.chat._chatS().list('r1'), (x) => x.id), ['h1']);
  app.chat._chatS().merge('r1', [sent('h1', '보냄').data.msg]);
  assert.deepEqual(Array.from(app.chat._chatS().list('r1'), (x) => x.id), ['h1']);
});

test('FR-CCB-54: 다른 창구에서 보낸 내 글은 방송으로 들어와 읽은 글로 보인다', () => {
  const { app } = rig();
  app.chat._onChatMessage({ msg: sent('h2', '다른 창에서').data.msg });
  assert.deepEqual(Array.from(app.chat._chatS().list('r1'), (x) => x.text), ['다른 창에서']);
  assert.equal(app.chat._chatS().unread('r1'), 0);
  assert.equal(app.chat._chatS().alarmed('r1'), false);
});

test('FR-CCB-52: 답장을 보내면 send 에 원글 id 가 실리고, 답장이 아니면 싣지 않는다', async () => {
  const { app, posts, replies } = rig();
  replies.push(sent('h1', '네', { reply: 'abc' }), sent('h2', '그냥'));
  await app.chat._chatSend('r1', '네', [], [], 'abc');
  await app.chat._chatSend('r1', '그냥', [], []);
  assert.equal(posts[0].path, '/api/chat/send');
  assert.equal(posts[0].body.reply, 'abc');
  assert.equal('reply' in posts[1].body, false);
  assert.equal(app.chat._chatS().list('r1')[0].reply, 'abc');
});

test('FR-CCB-50: 위로 이어 받으면 가장 오래된 글 앞을 쪽 크기로 받아 앞에 채운다', async () => {
  const { ctx, app, posts, replies } = rig();
  app.chat._chatS().merge('r1', [m('c', 30), m('d', 40)]);
  replies.push({ ok: true, data: { messages: [m('a', 10), m('b', 20)] } });
  const r = await app.chat.views._chatOlder('r1');
  assert.deepEqual(posts[0], { path: '/api/chat/history', body: { room: 'r1', before: 'c', limit: ctx.CHAT_HISTORY_PAGE } });
  assert.deepEqual(Array.from(app.chat._chatS().list('r1'), (x) => x.id), ['a', 'b', 'c', 'd']);
  assert.equal(r, true);
  assert.equal(app.chat.views._chatOlderDone('r1'), true);
});

test('FR-CCB-50: 끝에 닿은 방은 다시 묻지 않는다', async () => {
  const { app, posts, replies } = rig();
  app.chat._chatS().merge('r1', [m('c', 30)]);
  replies.push({ ok: true, data: { messages: [] } });
  assert.equal(await app.chat.views._chatOlder('r1'), false);
  assert.equal(await app.chat.views._chatOlder('r1'), false);
  assert.equal(posts.length, 1);
});

test('FR-CCB-52: 화면에 없는 원글은 ids 로 한 번에 받고, gone 은 없음으로 적는다', async () => {
  const { ctx, app, posts, replies } = rig();
  replies.push({ ok: true, data: { messages: [m('x', 5, '원글')], gone: ['y'] } });
  await app.chat.views._chatQuoteLoad('r1', ['x', 'y']);
  await app.chat.views._chatQuoteLoad('r1', ['x', 'y']);
  assert.equal(posts.length, 1);
  assert.deepEqual(posts[0].body, { room: 'r1', ids: ['x', 'y'] });
  const cache = app.chat.views._chatQuotes('r1');
  assert.equal(cache.get('x').text, '원글');
  assert.equal(cache.get('y'), ctx.CHAT_QUOTE_GONE);
});
