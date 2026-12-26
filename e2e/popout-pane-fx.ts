import { Page } from '@playwright/test';

import { expect } from './fixtures';
import { popupFrom } from './popout-fx';

export const POP = '.pn-popout';
export const OUT = '#area .pn-out';
export const OUT_TAB = '.tab-menu .ui-menu-item[data-id="popout"]';
export const BACK = '.pn-out-back';
export const RAISE = '.pn-out-raise';

export const paneOf = (id: string) => '#area .pn[data-paneid="' + id + '"]';
export const panesIn = (page: Page): Promise<{ id: string; tabs: { id: string; toolId: string; name: string }[] }[]> => page.evaluate(() => {
  const a = (window as any).app;
  return a.flattenPanes(a.testing.aw()?.layout).map((p: any) => ({ id: p.id, tabs: p.tabs.map((x: any) => ({ id: x.id, toolId: x.toolId, name: x.name })) }));
});
export const focusedOf = (page: Page) => page.evaluate(() => (window as any).app.focused);
export const popPane = (page: Page, id: string) => popupFrom(page, () => page.locator(paneOf(id) + ' ' + POP).click());

export async function popTab(page: Page, tabId: string) {
  await page.locator('#area .pn-tab[data-tab-id="' + tabId + '"]').click({ button: 'right' });
  return popupFrom(page, () => page.locator(OUT_TAB).click());
}

export async function threeTabs(page: Page) {
  const [a] = await panesIn(page);
  await page.evaluate(async (id) => { const l = (window as any).app.layout.tabAdd; await l.addTab(id, 'terminal'); await l.addTab(id, 'terminal') }, a.id);
  await expect(page.locator('#area .pn-tab')).toHaveCount(3);
  return (await panesIn(page))[0];
}

export async function splitTwo(page: Page) {
  await page.evaluate(() => (window as any).app.layout.tabOps.split('horizontal'));
  await expect.poll(async () => (await panesIn(page)).length).toBe(2);
  await expect(page.locator('#area .pn')).toHaveCount(2);
  return panesIn(page);
}

export async function waitClosed(p: Page) {
  await expect.poll(() => p.isClosed(), { timeout: 10000 }).toBe(true);
}
