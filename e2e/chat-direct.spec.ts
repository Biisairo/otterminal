import { Page } from '@playwright/test';

import { test, expect } from './fixtures';
import { BOT, LIST, USER, VIEW, arrive, openChat, person, post, room } from './chat-room-fx';

const OTHER = person('AAAA-o', 'mac/other');
const ONLINE = { nodes: [{ fp: 'AAAA', name: 'mac', online: true, self: true }], participants: [USER, BOT, OTHER] };
const DIRECT = room('d1', '', { kind: 'direct', people: [USER, BOT] });
const who = (page: Page, text: string) => page.locator(LIST + ' .chat-person').filter({ hasText: text });
const directs = (rig: { posts: { op: string }[] }) => rig.posts.filter((p) => p.op === 'direct').length;

test('V-TCN-15 접속자 행이 개인채팅이다: 처음 누르면 열고, 다시 누르면 그 방이며, 내 대화에 쌓이지 않는다', async ({ page }) => {
  const rig = await openChat(page, { rooms: [room('r1', 'ops')], online: ONLINE });
  rig.reply.direct = { body: { room: DIRECT } };
  rig.st.rooms.push(DIRECT);
  await who(page, 'builder').click();
  await expect(page.locator(VIEW + ' .chat-title')).toHaveText('builder');
  expect(directs(rig)).toBe(1);

  await page.locator(LIST + ' .chat-room:not(.chat-mine)[data-room="r1"]').click();
  await expect(page.locator(VIEW + ' .chat-title')).toHaveText('#ops');
  await who(page, 'builder').click();
  await expect(page.locator(VIEW + ' .chat-title')).toHaveText('builder');
  expect(directs(rig)).toBe(1);
  await expect(who(page, 'builder')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator(LIST + ' .chat-mine')).toHaveCount(1);
  await expect(page.locator(LIST + ' .chat-mine[data-room="d1"]')).toHaveCount(0);
});

test('V-TCN-15 접속자 행에 개인채팅의 마지막 글과 안 읽은 수와 나가기가 있다', async ({ page }) => {
  await openChat(page, { rooms: [room('r1', 'ops'), DIRECT], online: ONLINE });
  await arrive(page, post('m1', '끝났습니다', { room: 'd1' }));
  const row = who(page, 'builder');
  await expect(row.locator('.chat-row-last-text')).toHaveText('끝났습니다');
  await expect(row.locator('.chat-row-n')).toHaveText('1');
  await expect(row).toHaveClass(/attn/);
  await expect(who(page, 'other').locator('.chat-row-last')).toHaveCount(0);
  await row.hover();
  await row.locator('.chat-row-more').click();
  await expect(page.locator('.chat-menu')).toContainText('나가기');
});

test('V-TCN-15 접속자 목록에 상대가 없는 개인채팅은 내 대화에 남는다', async ({ page }) => {
  const gone = person('BBBB-x', 'far/x');
  await openChat(page, { rooms: [room('d2', '', { kind: 'direct', people: [USER, gone] })], online: ONLINE });
  await expect(page.locator(LIST + ' .chat-mine[data-room="d2"]')).toHaveCount(1);
});
