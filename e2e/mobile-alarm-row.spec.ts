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

const post = (page: Page, p: string, b: object) =>
  page.evaluate(([p, b]) => fetch(p as string, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.status), [p, b]);

const activate = (page: Page, id: string) =>
  page.evaluate((id) => { const a = (window as any).app; a.layout.winState._activateWindow(id); a.render(); }, id);

const visibleTools = (page: Page) =>
  page.evaluate(() => {
    const v: (string | undefined)[] = [];
    document.querySelectorAll('#area .pn').forEach((p) => {
      const r = p.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) v.push((p.querySelector('.pn-tab.active') as HTMLElement | null)?.dataset.toolid);
    });
    return v;
  });

async function twoTabWindow(page: Page) {
  const home = await page.evaluate(() => (window as any).app.tool.life.aw().id);
  await post(page, '/api/commands', { action: 'newWindow' });
  await expect.poll(() => page.evaluate((h) => (window as any).app.tool.life.aw().id !== h, home)).toBe(true);
  const other = await page.evaluate(() => (window as any).app.tool.life.aw().id);
  await post(page, '/api/commands', { action: 'newTab' });
  await expect.poll(() => page.evaluate((id) => {
    const a = (window as any).app;
    const w = a.ws.windows.find((x: any) => x.id === id);
    return a.flattenPanes(w.layout)[0].tabs.filter((t: any) => t.toolId).length;
  }, other)).toBe(2);
  const pane = await page.evaluate((id) => {
    const a = (window as any).app;
    const p = a.flattenPanes(a.ws.windows.find((x: any) => x.id === id).layout)[0];
    return { active: p.tabs.find((t: any) => t.id === p.activeTab).toolId, idle: p.tabs.find((t: any) => t.id !== p.activeTab).toolId };
  }, other);
  await activate(page, home);
  return { home, other, ...pane };
}

test.describe('MOBILE_ALARM_ROW_SRS', () => {
  test('TC-MAR-1: 알람이 걸린 창 행은 그 알람 탭으로 간다', async ({ page }) => {
    await gotoMobile(page);
    const w = await twoTabWindow(page);
    await post(page, '/api/tools/attention/set', { toolId: w.idle, reason: 'signal' });
    await expect.poll(() => page.evaluate((t) => (window as any).app.attn.attnHas(t), w.idle)).toBe(true);
    await page.evaluate(() => (window as any).app.mobile._toggleDrawer(true));
    await page.locator('#windows .si[data-sid="' + w.other + '"]').click();
    await expect.poll(() => visibleTools(page)).toContain(w.idle);
    await expect.poll(() => page.evaluate((t) => (window as any).app.attn.attnHas(t), w.idle)).toBe(false);
    expect(await page.evaluate(() => !!(window as any).app.drawerOpen)).toBe(false);
  });

  test('TC-MAR-2: 알람이 없는 창 행은 그 창의 지난 탭을 보인다', async ({ page }) => {
    await gotoMobile(page);
    const w = await twoTabWindow(page);
    await page.evaluate(() => (window as any).app.mobile._toggleDrawer(true));
    await page.locator('#windows .si[data-sid="' + w.other + '"]').click();
    await expect.poll(() => visibleTools(page)).toContain(w.active);
  });
});
