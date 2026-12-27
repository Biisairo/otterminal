import { Page } from '@playwright/test';

import { test, expect } from './fixtures';
import { BOT, USER, VIEW, arrive, enterRoom, openChat, person, post, room } from './chat-room-fx';

const A = person('AAAA-aaaaaa1', 'mac/Shell');
const B = person('AAAA-bbbbbb2', 'mac/Shell');

async function open(page: Page) {
  const rig = await openChat(page, { rooms: [room('r1', '#ops', { members: 4, people: [USER, A, B, BOT] })] });
  rig.reply.send = { body: { ok: true } };
  await enterRoom(page);
  return rig;
}

const calls = (rig: any) => rig.posts.filter((p: any) => p.op === 'send').map((p: any) => p.body.call);

test('FR-UQF-183 같은 이름 둘 가운데 고른 참가자만 불린다 — 키보드와 마우스', async ({ page }) => {
  const rig = await open(page);
  const input = page.locator(VIEW + ' .chat-input');
  const items = page.locator(VIEW + ' .chat-mention .ui-menu-item');
  await input.pressSequentially('@She');
  await expect(items).toHaveText(['Shell (aaaaaa)', 'Shell (bbbbbb)']);
  await input.press('ArrowDown');
  await input.press('Enter');
  await input.press('Enter');
  await expect.poll(() => calls(rig)).toEqual([[B.id]]);
  await expect(input).toHaveValue('');
  await input.pressSequentially('@She');
  await items.nth(1).click();
  await input.press('Enter');
  await expect.poll(() => calls(rig)).toEqual([[B.id], [B.id]]);
});

test('FR-UQF-183 둘째의 글에 답장하면 둘째만 불린다', async ({ page }) => {
  const rig = await open(page);
  await arrive(page, post('m1', '둘째의 글', { from: B.id, fromLabel: B.label }));
  const msg = page.locator(VIEW + ' .chat-msg').first();
  await msg.hover();
  await msg.locator('.chat-msg-reply').click();
  const input = page.locator(VIEW + ' .chat-input');
  await input.pressSequentially('네');
  await input.press('Enter');
  await expect.poll(() => calls(rig)).toEqual([[B.id]]);
});
