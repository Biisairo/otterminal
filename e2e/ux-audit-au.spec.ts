import { test, expect, waitForInit } from './fixtures';

/**
 * UX_AUDIT_2026-12-13 — 전수 감사 발견(AU-nn)을 고친 것을 화면에서 잰다.
 */

test('AU-01: 채널이 닫히면 상태바는 끊김을 보이고, 덮개의 지금 다시 연결이 되살린다', async ({ page }) => {
  await waitForInit(page);
  const dot = page.locator('#sb-items .sb-dot');
  await expect(dot).toHaveClass(/\bok\b/);
  await page.evaluate(() => (window as any).app.testing.channel.close());
  await expect(dot).toHaveClass(/\berr\b/);
  const retry = page.locator('#area .tp-overlay.visible .tp-ov-retry').first();
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(dot).toHaveClass(/\bok\b/);
  await expect(page.locator('#area .tp-overlay.visible')).toHaveCount(0);
});
