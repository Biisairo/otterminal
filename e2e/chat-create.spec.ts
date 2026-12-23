import { Page } from '@playwright/test';

import { test, expect } from './fixtures';
import { LIST, VIEW, openChat, room } from './chat-room-fx';

// UX_RUN_TELEGRAM_SRS V-URT-30 (FR-URT-84) — 방 만들기: 빈 이름을 막고, 거절되면 창과 쓴 내용을 둔다.

const BOX = '.ui-modal:has(.chat-create)';
const name = (page: Page) => page.locator(BOX + ' .chat-create-name');
const purpose = (page: Page) => page.locator(BOX + ' .chat-create-purpose');
const ok = (page: Page) => page.locator(BOX + ' .confirm-ok');
const note = (page: Page) => page.locator(BOX + ' .chat-create-note');

test('V-URT-30 (FR-URT-84): 이름이 비면 만들기를 막는다', async ({ page }) => {
  const rig = await openChat(page);
  await page.locator(LIST + ' .chat-new').click();
  await expect(name(page)).toBeFocused();
  await expect(ok(page)).toBeDisabled();
  await name(page).fill('   ');
  await expect(ok(page)).toBeDisabled();
  await name(page).fill('dev');
  await expect(ok(page)).toBeEnabled();
  await name(page).fill('');
  await expect(ok(page)).toBeDisabled();
  await page.locator(BOX + ' .confirm-cancel').click();
  await expect(page.locator(BOX)).toHaveCount(0);
  expect(rig.posts.filter((p) => p.op === 'create')).toHaveLength(0);
});

test('V-URT-30 (FR-URT-84): 서버가 거절하면 창과 쓴 내용을 두고 이유를 문장으로 보이며, 고쳐서 만든다', async ({ page }) => {
  const rig = await openChat(page);
  await page.locator(LIST + ' .chat-new').click();
  await name(page).fill('dev');
  await purpose(page).fill('개발 이야기');
  await expect(note(page)).toBeHidden();

  const why: [number, string, RegExp][] = [
    [400, 'chat_name_invalid', /방 이름은 한 줄/],
    [400, 'chat_purpose_invalid', /목적은 한 줄/],
    [409, 'chat_rooms_full', /방이 너무 많습니다/],
    [503, 'chat_unavailable', /준비되지 않았습니다/],
    [502, 'chat_unreachable', /닿지 못했습니다/],
  ];
  for (const [status, code, text] of why) {
    rig.reply.create = { status, code, body: { code, message: 'name 또는 purpose' } };
    await ok(page).click();
    await expect(note(page)).toHaveText(text);
    await expect(name(page)).toHaveValue('dev');
    await expect(purpose(page)).toHaveValue('개발 이야기');
    await expect(ok(page)).toBeEnabled();
  }

  rig.st.rooms.push(room('r2', 'dev'));
  rig.reply.create = { body: { room: { id: 'r2' } } };
  await ok(page).click();
  await expect(page.locator(BOX)).toHaveCount(0);
  await expect(page.locator(VIEW + ' .chat-title')).toHaveText('#dev');
  expect(rig.posts.filter((p) => p.op === 'create').pop()!.body).toEqual({ name: 'dev', purpose: '개발 이야기' });
});
