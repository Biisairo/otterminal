import { Page } from '@playwright/test';

import { test, expect, waitSettled } from './fixtures';

async function gotoMobile(page: Page) {
  await page.context().addInitScript(() => {
    sessionStorage.setItem('displayMode', 'mobile');
  });
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await page.waitForSelector('body.mobile', { timeout: 10000 });
  await waitSettled(page);
}

test.describe('MOBILE_CHAT_TAB_SRS', () => {
  test('TC-MCT-1: 모바일에서 고른 채팅 탭은 다시 그려도 남는다', async ({ page }) => {
    await gotoMobile(page);
    const before = await page.evaluate(() => (window as any).app.tool.life.aw()?.id);
    await page.evaluate(() => (window as any).app.testing.sbSetTab('chat'));
    await page.evaluate(() => (window as any).app.render());
    await page.evaluate(() => (window as any).app.render());
    const s = await page.evaluate(() => ({ tab: (window as any).app.testing.sbTab, win: (window as any).app.tool.life.aw()?.id }));
    expect(s.win).toBe(before);
    expect(s.tab).toBe('chat');
  });

  test('TC-MCT-2: 채팅 탭에서 다른 창으로 옮기면 탭이 따라간다', async ({ page }) => {
    await gotoMobile(page);
    await page.evaluate(() => fetch('/api/commands', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'newWindow' }) }));
    await expect.poll(() => page.evaluate(() => (window as any).app.ws.windows.filter((w: any) => !w.type).length)).toBeGreaterThan(1);
    const first = await page.evaluate(() => { const a = (window as any).app; return a.ws.windows.find((w: any) => !a.git.isGitWin(w) && !a.editor.isEditorWin(w) && !a.git.isChatWin(w))?.id; });
    await page.evaluate((id) => { const a = (window as any).app; a.layout.winState._activateWindow(id); a.render(); }, first);
    const other = await page.evaluate(() => {
      const a = (window as any).app;
      const cur = a.tool.life.aw()?.id;
      const w = a.ws.windows.find((x: any) => x.id !== cur && !a.git.isGitWin(x) && !a.editor.isEditorWin(x) && !a.git.isChatWin(x));
      return w ? w.id : null;
    });
    expect(other).toBeTruthy();
    await page.evaluate(() => (window as any).app.testing.sbSetTab('chat'));
    await page.evaluate(() => (window as any).app.render());
    await page.evaluate((id) => { const a = (window as any).app; a.layout.winState._activateWindow(id); a.render(); }, other);
    await expect.poll(() => page.evaluate(() => (window as any).app.testing.sbTab)).toBe('windows');
  });
});
