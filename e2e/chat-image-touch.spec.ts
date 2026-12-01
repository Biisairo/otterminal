import { test, expect } from './fixtures';
import { VIEW, openImageRoom, pngFile } from './chat-image-fx';

// CHAT_IMAGE_SRS V-CIM-10 — 모바일(터치)에서 첨부 단추로 넣어 보낸다.

test('V-CIM-10 모바일 첨부 단추로 이미지를 넣어 보낸다', async ({ page }) => {
  const seen = await openImageRoom(page, { mobile: true });
  const attach = page.locator(VIEW + ' .chat-attach');
  await expect(attach).toBeVisible();
  const chooser = page.waitForEvent('filechooser');
  await attach.tap();
  await (await chooser).setFiles([pngFile('a.png')]);
  await expect(page.locator(VIEW + ' .chat-chip')).toHaveCount(1);
  await page.locator(VIEW + ' .chat-input').press('Enter');
  await expect.poll(() => seen.sends.length).toBe(1);
  await expect(page.locator(VIEW + ' .chat-msg .chat-imgs img')).toHaveCount(1);
});
