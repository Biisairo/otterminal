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

test('V-UXS-38 모바일 첨부 칩의 빼기 단추는 칩과 같은 자리·크기로 서고 터치 하한을 지킨다', async ({ page }) => {
  await openImageRoom(page, { mobile: true });
  await page.locator(VIEW + ' .chat-attach-input').setInputFiles([pngFile('a.png')]);
  const chip = page.locator(VIEW + ' .chat-chip');
  await expect(chip).toHaveCount(1);
  const [c, b, min] = await chip.evaluate((el) => {
    const r = (e: Element) => { const x = e.getBoundingClientRect(); return [x.left, x.top, x.width, x.height]; };
    const probe = document.createElement('div');
    probe.style.width = 'var(--touch-min)';
    document.body.append(probe);
    const m = probe.getBoundingClientRect().width;
    probe.remove();
    return [r(el), r(el.querySelector('.chat-chip-remove')!), m];
  });
  expect(min).toBeGreaterThan(0);
  expect(c[2]).toBeGreaterThanOrEqual(min);
  expect(c[3]).toBeGreaterThanOrEqual(min);
  for (let i = 0; i < 4; i++) expect(Math.abs(b[i] - c[i]), JSON.stringify({ chip: c, btn: b })).toBeLessThanOrEqual(1);
});
