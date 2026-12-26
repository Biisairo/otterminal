import { BrowserContext, Page } from '@playwright/test';

import { expect, stubTopic } from './fixtures';
import { BOT, ME, room } from './chat-room-fx';

export const OPEN_ITEM = '.row-menu .ui-menu-item[data-id="popout"]';
export const BTN = '#popout-btn';
export const MARK = '.popout-mark';

export const activeOf = (page: Page) => page.evaluate(() => (window as any).app.ws.activeWindow);
export const activeType = (page: Page) => page.evaluate(() => (window as any).app.testing.aw()?.type || '');
export const activeRoot = (page: Page) => page.evaluate(() => {
  const t = (window as any).app.testing;
  return t.edRootOf(t.aw());
});
export const repoRow = (page: Page, root: string) => page.locator(`#sb-panel-repo .sbl-item[data-ed-root=${JSON.stringify(root)}]`);
export const sbTab = (page: Page, id: string) => page.locator(`#sb-tabs .sb-tab[data-panel="${id}"]`);
export const popups = (page: Page) => page.context().pages().filter((p) => p !== page && p.url().includes('popout='));

export async function popupReady(p: Page) {
  await p.waitForURL(/[?&]popout=/, { timeout: 20000 });
  await p.waitForSelector('#boot', { state: 'detached', timeout: 20000 });
  await p.waitForFunction(() => (window as any).app?.testing.popoutLinked?.() === true, undefined, { timeout: 20000 });
}

export async function popupFrom(page: Page, act: () => Promise<unknown>): Promise<Page> {
  const [p] = await Promise.all([page.waitForEvent('popup', { timeout: 20000 }), act()]);
  await popupReady(p);
  return p;
}

export async function connected(page: Page, n = 1) {
  await expect.poll(() => page.evaluate(() => (window as any).app.testing.popoutCount())).toBe(n);
}

export async function mockChat(ctx: BrowserContext) {
  const st: any = {
    me: { id: ME, label: 'mac/User' }, helper: false,
    rooms: [room('r1', '#ops'), room('r2', '#dev')], online: { nodes: [], participants: [BOT] },
  };
  await stubTopic(ctx, 'chat', () => st);
  await ctx.route('**/api/chat**', (route) => {
    const op = new URL(route.request().url()).pathname.split('/').pop();
    const body = route.request().method() === 'GET' ? st : op === 'history' ? { messages: [] } : { ok: true };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
}
