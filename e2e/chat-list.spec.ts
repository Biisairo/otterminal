import { Page } from '@playwright/test';

import { test, expect } from './fixtures';
import { LIST, openChat, enterRoom, room, post, arrive } from './chat-room-fx';

// UX_RUN_TELEGRAM_SRS V-URT-31 (FR-URT-85·86) — 방 목록의 순서, 둘째 줄, 이름.

const DAY = 24 * 60 * 60 * 1000;
const LONG = 'example-org/very-long-repository-name#32 아주 긴 방 이름';
const open = (page: Page) => page.locator(LIST + ' .chat-room:not(.chat-mine)');
const order = (page: Page, sel = '.chat-room:not(.chat-mine)') => page.locator(LIST + ' ' + sel).evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.room));

async function openList(page: Page) {
  const now = Date.now();
  return openChat(page, {
    rooms: [room('r1', 'alpha'), room('r2', '#' + LONG, { members: 4 }), room('r3', 'zeta'), room('r4', 'beta', { joined: false })],
    history: {
      r1: [post('a1', '**사흘** 전 `글`', { at: now - 3 * DAY })],
      r2: [post('b1', '먼저 온 글', { room: 'r2', at: now - 2000 }), post('b2', '마지막 글은\n두 줄이고 길어서 한 줄에 다 들어가지 않는다 '.repeat(3), { room: 'r2', at: now - 1000 })],
    },
  });
}

test('V-URT-31 (FR-URT-85): 새 글이 온 방이 위로 오고 둘째 줄에 마지막 글과 시각이 선다', async ({ page }) => {
  await openList(page);
  await expect.poll(() => order(page)).toEqual(['r2', 'r1', 'r4', 'r3']);
  await expect.poll(() => order(page, '.chat-mine')).toEqual(['r2', 'r1', 'r3']);
  const row = (id: string) => page.locator(`${LIST} .chat-room:not(.chat-mine)[data-room="${id}"]`);
  await expect(row('r2').locator('.chat-row-last-text')).toHaveText(/^마지막 글은 두 줄이고/);
  await expect(row('r2').locator('.chat-row-last-at')).toHaveText(/^\d\d:\d\d$/);
  await expect(row('r1').locator('.chat-row-last-text')).toHaveText('사흘 전 글');
  await expect(row('r1').locator('.chat-row-last-at')).not.toHaveText(/:/);
  await expect(row('r3').locator('.chat-row-last')).toHaveCount(0);
  const g = await row('r2').evaluate((el) => {
    const r = (s: string) => el.querySelector(s)!.getBoundingClientRect();
    const b = el.getBoundingClientRect(), t = r('.chat-row-last-text'), at = r('.chat-row-last-at');
    return { below: t.top >= r('.chat-row-name').bottom - 1, apart: at.left >= t.right, inside: at.right <= b.right };
  });
  expect(g).toEqual({ below: true, apart: true, inside: true });

  await arrive(page, post('c1', '', { room: 'r3', images: [{ id: 'i', node: 'AAAA' }] }));
  await expect.poll(() => order(page)).toEqual(['r3', 'r2', 'r1', 'r4']);
  await expect(row('r3').locator('.chat-row-last-text')).toHaveText('(이미지)');
});

test('V-URT-31 (FR-URT-85): 내가 보낸 글도 순서를 바꾼다', async ({ page }) => {
  const rig = await openList(page);
  await expect.poll(() => order(page)).toEqual(['r2', 'r1', 'r4', 'r3']);
  await enterRoom(page);
  rig.reply.send = { body: { ok: true, msg: post('s1', '내 글', { from: 'AAAA-me', fromLabel: 'mac/User', fromKind: 'user' }) } };
  await page.locator('#area .chat-view.vis .chat-input').fill('내 글');
  await page.keyboard.press('Enter');
  await expect.poll(() => order(page)).toEqual(['r1', 'r2', 'r4', 'r3']);
});

test('V-URT-31 (FR-URT-86): 이름에 # 을 겹치지 않고 참가자 수와 전체 이름은 툴팁이다', async ({ page }) => {
  await openList(page);
  await expect(open(page)).toHaveCount(4);
  const row = page.locator(LIST + ' .chat-room:not(.chat-mine)[data-room="r2"]');
  await expect(row.locator('.chat-row-name')).toHaveText(LONG);
  await expect(row).not.toContainText('참가자');
  await expect(row).toHaveAttribute('title', '#' + LONG + ' · 참가자 4');
});
