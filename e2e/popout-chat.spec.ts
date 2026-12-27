import { Page } from '@playwright/test';

import { test, expect, waitForInit, waitSettled } from './fixtures';
import { LIST, VIEW, arrive, enterRoom, post } from './chat-room-fx';
import { BTN, MARK, activeOf, activeType, connected, mockChat, popupFrom, popups, sbTab } from './popout-fx';

const badge = (page: Page) => sbTab(page, 'chat').locator('.sb-tab-badge');

async function openChatPopup(page: Page) {
  await mockChat(page.context());
  await waitForInit(page);
  await sbTab(page, 'chat').click();
  await expect.poll(() => activeType(page)).toBe('chat');
}

test('TC-SPU-1·5: 채팅 창에도 단추가 있고, 팝업에는 방 목록과 채팅만 보인다', async ({ page }) => {
  await openChatPopup(page);
  await expect(page.locator(BTN)).toBeVisible();
  const p = await popupFrom(page, () => page.locator(BTN).click());
  await expect(p).toHaveTitle(/^채팅 — /);
  await expect(p.locator(LIST + ' .chat-room:not(.chat-mine)')).toHaveCount(2);
  for (const id of ['#sb-head', '#sb-bottom', '#topbar', '#status-bar', '#agents-panel']) await expect(p.locator(id)).toBeHidden();
  await enterRoom(p);
  await expect.poll(() => activeType(p)).toBe('chat');
  await expect.poll(() => activeType(page)).not.toBe('chat');
});

test('TC-SPU-10·23·24: 채팅 탭을 골라도 중앙은 그대로고 탭에 표식이 있다', async ({ page }) => {
  await openChatPopup(page);
  await popupFrom(page, () => page.locator(BTN).click());
  await connected(page);
  await expect(sbTab(page, 'chat').locator(MARK)).toBeVisible();
  const at = await activeOf(page);
  await sbTab(page, 'chat').click();
  await page.evaluate(() => (window as any).app.render());
  await expect(sbTab(page, 'chat')).toHaveClass(/active/);
  expect(await activeOf(page)).toBe(at);
});

test('TC-SPU-14: 메인에서 고른 방이 팝업에 열린다', async ({ page }) => {
  await openChatPopup(page);
  const p = await popupFrom(page, () => page.locator(BTN).click());
  await connected(page);
  const at = await activeOf(page);
  await sbTab(page, 'chat').click();
  await page.locator(LIST + ' .chat-room:not(.chat-mine)[data-room="r2"]').click();
  await expect(p.locator(VIEW + ' .chat-input')).toBeVisible();
  await expect(p.locator('#area .pn-tab.active')).toContainText('dev');
  expect(await activeOf(page)).toBe(at);
  expect(popups(page)).toHaveLength(1);
});

test('TC-SPU-18: 쓰던 글은 팝업에서 이어 쓰고, 팝업을 닫으면 메인에 남는다 (FR-UQF-197)', async ({ page }) => {
  await openChatPopup(page);
  await enterRoom(page);
  await page.locator(VIEW + ' .chat-input').fill('쓰던 글');
  await waitSettled(page);
  const p = await popupFrom(page, () => page.locator(BTN).click());
  await connected(page);
  await expect(p.locator(VIEW + ' .chat-input')).toHaveValue('쓰던 글');
  await p.locator(VIEW + ' .chat-input').fill('쓰던 글을 팝업에서 이었다');
  await p.close();
  await connected(page, 0);
  await sbTab(page, 'windows').click();
  await sbTab(page, 'chat').click();
  await enterRoom(page);
  await expect(page.locator(VIEW + ' .chat-input')).toHaveValue('쓰던 글을 팝업에서 이었다');
});

test('TC-SPU-19: 팝업에 보이는 방은 메인에서도 읽은 글이고, 보이지 않는 방은 오른다', async ({ page }) => {
  await openChatPopup(page);
  const p = await popupFrom(page, () => page.locator(BTN).click());
  await connected(page);
  await arrive(page, post('m0', '먼저 온 글'));
  await expect(badge(page)).toHaveText('1');
  await enterRoom(p);
  await expect(badge(page)).toBeHidden();
  await arrive(page, post('m1', '보이는 방'));
  await expect(badge(page)).toBeHidden();
  await arrive(page, post('m2', '안 보이는 방', { room: 'r2' }));
  await expect(badge(page)).toHaveText('1');
  await p.close();
  await connected(page, 0);
  await arrive(page, post('m3', '닫은 뒤'));
  await expect(badge(page)).toHaveText('2');
});
