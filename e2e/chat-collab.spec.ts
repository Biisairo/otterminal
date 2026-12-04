import { Page } from '@playwright/test';

import { test, expect, waitForInit, stubTopic } from './fixtures';

// CHAT_COLLAB_SRS §3.5 — 사람 화면 (TC-CCB-8 e2e, FR-CCB-50~53).
//
// 채팅 상태와 /api/chat 은 가짜다. history 는 인자(before·ids)에 따라 다른 쪽을 돌려준다.

const ME = 'AAAA-me';
const ROOM = 'r1';
const VIEW = '#area .chat-view.vis';
const LOG = VIEW + ' .chat-log';
const BASE = Date.UTC(2026, 11, 4, 1, 0, 0);

const msg = (i: number, extra: Record<string, unknown> = {}) => ({ id: 'm' + i, room: ROOM, from: 'BBBB-b', fromLabel: 'pc/builder',
  fromKind: 'agent', text: 'msg ' + i, at: BASE + i * 1000, ...extra });

function state() {
  const me = { id: ME, label: 'mac/User', kind: 'user', node: 'AAAA', online: true };
  return {
    me: { id: ME, label: 'mac/User' }, helper: false,
    rooms: [{ id: ROOM, kind: 'group', name: '#ops', purpose: '', joined: true, members: 3, notify: 'called',
      people: [me, { id: 'BBBB-b', label: 'pc/builder', kind: 'agent', node: 'BBBB', online: true, card: '빌드 고치는 중' },
        { id: 'BBBB-c', label: 'pc/rogue', kind: 'agent', node: 'BBBB', online: true, forked: true }] }],
    online: { nodes: [{ fp: 'AAAA', name: 'mac', online: true, self: true }, { fp: 'BBBB', name: 'pc', online: true, chatLow: true }],
      participants: [] },
  };
}

type Posted = { path: string, body: any };

const mine = (id: string, text: string, extra: Record<string, unknown> = {}) => ({ id, room: ROOM, from: ME, fromLabel: 'mac/User',
  fromKind: 'user', text, at: Date.now(), ...extra });

async function stubChat(page: Page, pages: { first: object[], older: object[], quotes: object[], gone: string[] }) {
  const st = state();
  const posts: Posted[] = [];
  let sends = 0;
  await stubTopic(page, 'chat', () => st);
  await page.route('**/api/chat**', (route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(st) });
    const path = new URL(req.url()).pathname;
    const body = req.postDataJSON() || {};
    posts.push({ path, body });
    let out: object = { ok: true };
    if (path.endsWith('/send')) out = { ok: true, msg: mine('s' + ++sends, body.text, body.reply ? { reply: body.reply } : {}) };
    if (path.endsWith('/history')) {
      if (body.ids) out = { messages: pages.quotes, gone: pages.gone };
      else if (body.before) out = { messages: pages.older };
      else out = { messages: pages.first };
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  await waitForInit(page);
  return posts;
}

async function openRoom(page: Page) {
  if (!(await page.locator('#sb-panel-chat').isVisible())) await page.locator('#sb-tabs .sb-tab[data-panel="chat"]').click();
  await page.locator('#sb-panel-chat .chat-room:not(.chat-mine)[data-room="' + ROOM + '"]').click();
  await expect(page.locator(VIEW + ' .chat-title')).toHaveText('#ops');
}

const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => msg(a + i));

test('V-CCB-1 방에 들어가면 지난 글이 보이고, 위로 올리면 앞 쪽을 이어 받아 보던 글이 그대로 보인다 (FR-CCB-50)', async ({ page }) => {
  const posts = await stubChat(page, { first: range(50, 100), older: range(0, 50), quotes: [], gone: [] });
  await openRoom(page);
  await expect(page.locator(LOG + ' .chat-msg')).toHaveCount(50);
  const firstText = page.locator(LOG + ' .chat-msg-text').first();
  await expect(firstText).toHaveText('msg 50');
  await page.locator(LOG).evaluate((l) => { l.scrollTop = 0 });
  await expect(page.locator(LOG + ' .chat-msg')).toHaveCount(100);
  const older = posts.find((p) => p.path.endsWith('/history') && p.body.before);
  expect(older!.body).toEqual({ room: ROOM, before: 'm50', limit: 50 });
  await expect.poll(() => page.locator(LOG).evaluate((l) => l.scrollTop)).toBeGreaterThan(0);
});

test('V-CCB-2 답장은 원글의 보낸 이와 앞부분을 위에 보이고, 없는 원글은 원글 없음이다 (FR-CCB-52)', async ({ page }) => {
  const first = [msg(1, { text: '첫 질문' }), msg(2, { reply: 'm1', text: '여기 답' }), msg(3, { reply: 'x9', text: '먼 답' }),
    msg(4, { reply: 'zz', text: '잃은 답' })];
  const posts = await stubChat(page, { first, older: [], quotes: [msg(9, { id: 'x9', text: '오래된 원글' })], gone: ['zz'] });
  await openRoom(page);
  const quotes = page.locator(LOG + ' .chat-msg-quote');
  await expect(quotes).toHaveCount(3);
  await expect(quotes.nth(0).locator('.chat-quote-text')).toHaveText('첫 질문');
  await expect(quotes.nth(1).locator('.chat-quote-text')).toHaveText('오래된 원글');
  await expect(page.locator(LOG + ' .chat-msg-quote.gone')).toHaveCount(1);
  const asked = posts.filter((p) => p.body.ids);
  expect(asked.length).toBe(1);
  expect(asked[0].body.ids.sort()).toEqual(['x9', 'zz']);
});

test('V-CCB-3 답장 단추로 보낸 글은 send 에 원글 id 를 싣는다 (FR-CCB-52)', async ({ page }) => {
  const posts = await stubChat(page, { first: [msg(1, { text: '질문' })], older: [], quotes: [], gone: [] });
  await openRoom(page);
  await page.locator(LOG + ' .chat-msg').first().hover();
  await page.locator(LOG + ' .chat-msg-reply').first().click();
  await expect(page.locator(VIEW + ' .chat-reply-bar')).toBeVisible();
  await page.locator(VIEW + ' .chat-input').fill('답입니다');
  await page.locator(VIEW + ' .chat-input').press('Enter');
  await expect.poll(() => posts.filter((p) => p.path.endsWith('/send')).length).toBe(1);
  expect(posts.find((p) => p.path.endsWith('/send'))!.body.reply).toBe('m1');
  await expect(page.locator(VIEW + ' .chat-reply-bar')).toBeHidden();
  await expect(page.locator(LOG + ' .chat-msg-quote .chat-quote-text').last()).toHaveText('질문');
});

test('V-CCB-4 참가자 카드·포크 경고와 판 낮은 노드를 보인다 (FR-CCB-51·53)', async ({ page }) => {
  await stubChat(page, { first: [], older: [], quotes: [], gone: [] });
  await openRoom(page);
  await expect(page.locator(VIEW + ' .chat-person-card')).toHaveText('빌드 고치는 중');
  await expect(page.locator(VIEW + ' .chat-person .chat-forked')).toHaveCount(1);
  await expect(page.locator('#sb-panel-chat .chat-node.low .chat-node-low')).toHaveCount(1);
});

test('V-CCB-5 보낸 내 글은 진짜 id 로 한 번만 보이고, 다른 창구에서 보낸 내 글도 보인다 (FR-CCB-54)', async ({ page }) => {
  const posts = await stubChat(page, { first: [], older: [], quotes: [], gone: [] });
  await openRoom(page);
  await page.locator(VIEW + ' .chat-input').fill('여기서 보냄');
  await page.locator(VIEW + ' .chat-input').press('Enter');
  await expect.poll(() => posts.filter((p) => p.path.endsWith('/send')).length).toBe(1);
  await expect(page.locator(LOG + ' .chat-msg')).toHaveCount(1);
  await page.evaluate(([m]) => (window as any).app.chat._onChatMessage({ msg: m }), [mine('s1', '여기서 보냄')]);
  await page.evaluate(([m]) => (window as any).app.chat._onChatMessage({ msg: m }), [mine('t9', '다른 창에서 보냄')]);
  await expect(page.locator(LOG + ' .chat-msg')).toHaveCount(2);
  await expect(page.locator(LOG + ' .chat-msg-text').last()).toHaveText('다른 창에서 보냄');
});
