import { Page } from '@playwright/test';

import { test, expect } from './fixtures';
import { BOT, LIST, USER, VIEW, arrive, enterRoom, openChat, person, post, room } from './chat-room-fx';

const input = (page: Page) => page.locator(VIEW + ' .chat-input');
const ops = (rig: any, op: string) => rig.posts.filter((p: any) => p.op === op);

async function slowSend(page: Page) {
  let go = () => {};
  const gate = new Promise<void>((done) => { go = done });
  await page.route('**/api/chat/send', async (route) => { await gate; await route.fallback() });
  return () => go();
}

test('FR-UQF-188 보내는 동안 이어 친 글과 고른 답장이 남는다', async ({ page }) => {
  const rig = await openChat(page);
  await enterRoom(page);
  await arrive(page, post('m1', '물음'));
  const go = await slowSend(page);
  await input(page).fill('첫 글');
  await input(page).press('Enter');
  await expect(input(page)).toHaveValue('');
  await input(page).pressSequentially('이어 친 글');
  const msg = page.locator(VIEW + ' .chat-msg').first();
  await msg.hover();
  await msg.locator('.chat-msg-reply').click();
  go();
  await expect.poll(() => ops(rig, 'send').map((p: any) => p.body.text)).toEqual(['첫 글']);
  await expect(page.locator(VIEW + ' .chat-send')).toBeEnabled();
  await expect(input(page)).toHaveValue('@builder 이어 친 글');
  await expect(page.locator(VIEW + ' .chat-reply-bar')).toBeVisible();
});

test('FR-UQF-188 보내지 못하면 보낸 글이 돌아오고 이어 친 글은 그 아래에 남는다', async ({ page }) => {
  const rig = await openChat(page);
  rig.reply.send = { status: 502, code: 'chat_unreachable', body: { code: 'chat_unreachable' } };
  await enterRoom(page);
  const go = await slowSend(page);
  await input(page).fill('첫 글');
  await input(page).press('Enter');
  await expect(input(page)).toHaveValue('');
  await input(page).pressSequentially('둘째');
  go();
  await expect(page.locator('.toast.err')).toHaveCount(1);
  await expect(input(page)).toHaveValue('첫 글\n둘째');
});

test('FR-UQF-192 만들기 창의 두 칸에서 Enter 로 만들고, 조합 중이거나 이름이 비면 만들지 않는다', async ({ page }) => {
  const rig = await openChat(page);
  const box = page.locator('.ui-modal:has(.chat-create)');
  const name = box.locator('.chat-create-name'), purpose = box.locator('.chat-create-purpose');
  await page.locator(LIST + ' .chat-new').click();
  await name.press('Enter');
  await purpose.press('Enter');
  await name.fill('dev');
  await name.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })));
  await expect(box).toBeVisible();
  expect(ops(rig, 'create')).toHaveLength(0);
  rig.st.rooms.push(room('r2', 'dev'), room('r3', 'ops2'));
  rig.reply.create = { body: { room: { id: 'r2' } } };
  await name.press('Enter');
  await expect(box).toHaveCount(0);
  await expect(page.locator(VIEW + ' .chat-title')).toHaveText('#dev');
  await page.locator(LIST + ' .chat-new').click();
  await name.fill('ops3');
  await purpose.fill('목적');
  rig.reply.create = { body: { room: { id: 'r3' } } };
  await purpose.press('Enter');
  await expect(box).toHaveCount(0);
  expect(ops(rig, 'create').map((p: any) => p.body)).toEqual([{ name: 'dev', purpose: '' }, { name: 'ops3', purpose: '목적' }]);
});

const leaveFrom = async (page: Page, id: string) => {
  const row = page.locator(`${LIST} .chat-room:not(.chat-mine)[data-room="${id}"]`);
  await row.hover();
  await row.locator('.chat-row-more').click();
  await page.locator('.chat-menu .ui-menu-item[data-id="leave"]').click();
};

test('FR-UQF-194 이 기기의 마지막 참가자가 나갈 때만 묻고, 무엇이 지워지는지 말한다', async ({ page }) => {
  const far = person('BBBB-x', 'linux/reviewer');
  const rig = await openChat(page, { rooms: [
    room('alone', 'alone', { members: 1, people: [USER] }),
    room('far', 'far', { members: 2, people: [USER, far] }),
    room('near', 'near', { members: 2, people: [USER, BOT] }),
  ] });
  const ask = page.locator('.confirm-overlay, .ui-modal').filter({ has: page.locator('.confirm-ok') });
  await leaveFrom(page, 'near');
  await expect.poll(() => ops(rig, 'leave').map((p: any) => p.body.room)).toEqual(['near']);
  await expect(ask).toHaveCount(0);

  await leaveFrom(page, 'alone');
  await expect(ask).toContainText('#alone');
  await expect(ask).toContainText('방과 대화가 지워집니다');
  await ask.locator('.confirm-cancel').click();
  await expect(ask).toHaveCount(0);
  expect(ops(rig, 'leave')).toHaveLength(1);

  await leaveFrom(page, 'far');
  await expect(ask).toContainText('이 기기에서 지난 글이 지워집니다');
  await ask.locator('.confirm-ok').click();
  await expect.poll(() => ops(rig, 'leave').map((p: any) => p.body.room)).toEqual(['near', 'far']);
});
