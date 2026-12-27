import { Page, APIRequestContext } from '@playwright/test';

import { test, expect, waitForInit, waitSettled } from './fixtures';

const TOAST = '#win-undo';

const plainIds = (page: Page) => page.evaluate(() =>
  (window as any).app.testing.plainWindows().map((w: any) => w.id) as string[]);
const activeWindow = (page: Page) => page.evaluate(() => (window as any).app.ws.activeWindow as string);
const firstTool = (page: Page, sid: string) => page.evaluate((id) => {
  const w = (window as any).app.ws.windows.find((x: any) => x.id === id);
  let n = w?.layout;
  while (n?.children) n = n.children[0];
  return (n?.tabs?.[0]?.toolId ?? null) as string | null;
}, sid);
const row = (page: Page, sid: string) => page.locator(`#windows .si[data-sid="${sid}"]`);

async function alive(request: APIRequestContext, id: string) {
  const state = await (await request.get('/api/state')).json();
  return (state.tools || []).some((t: any) => t.id === id) as boolean;
}

async function addWindow(page: Page) {
  const before = await plainIds(page);
  await page.click('#add-window');
  await expect.poll(async () => (await plainIds(page)).length, { timeout: 10000 }).toBe(before.length + 1);
  await waitSettled(page);
  return (await plainIds(page)).find((x) => !before.includes(x))!;
}

const typed = async (page: Page, text: string) => {
  await page.keyboard.type('echo ' + text);
  await page.keyboard.press('Enter');
};
const slotText = (page: Page, i: number) => page.locator(`#area .slot[data-slot="${i}"] .xterm-rows`).first();

test.describe('창 닫기 (FR-UQF-1~3)', () => {
  test('FR-UQF-1: 창의 마지막 탭을 닫고 되돌리면 셸이 그대로 돌아온다', async ({ page, request }) => {
    await waitForInit(page, { clearLocalStorage: true });
    const sid = await addWindow(page);
    const tool = (await firstTool(page, sid))!;
    await typed(page, 'keep-$((40+2))');
    await expect(page.locator('#area .pn.focused .xterm-rows')).toContainText('keep-42');

    await page.keyboard.press('Control+Shift+W');
    await expect(row(page, sid)).toHaveCount(0);
    await expect(page.locator(TOAST)).toHaveCount(1);
    expect(await alive(request, tool)).toBe(true);

    await page.locator(`${TOAST} .toast-act`).click();
    await expect(row(page, sid)).toHaveClass(/active/);
    expect(await firstTool(page, sid)).toBe(tool);
    await expect(page.locator('#area .pn.focused .xterm-rows')).toContainText('keep-42');
  });

  test('FR-UQF-1: 마지막 탭을 백그라운드로 보내면 되돌리기를 띄우지 않고 도구는 산다', async ({ page, request }) => {
    await waitForInit(page, { clearLocalStorage: true });
    const sid = await addWindow(page);
    const tool = (await firstTool(page, sid))!;
    await page.locator('#area .pn-tab.active').click({ button: 'right' });
    await page.locator('.tab-menu [data-id="background"], .tab-menu [data-item="background"]').first().click();
    await expect(row(page, sid)).toHaveCount(0);
    expect(await page.locator(TOAST).count()).toBe(0);
    expect(await alive(request, tool)).toBe(true);
  });

  test('FR-UQF-2: 창이 둘일 때 둘째를 닫으면 첫 창으로 가고 새 창이 생기지 않는다', async ({ page }) => {
    await waitForInit(page, { clearLocalStorage: true });
    const [first] = await plainIds(page);
    const second = await addWindow(page);
    await page.keyboard.press('Control+Shift+D');
    await expect(row(page, second)).toHaveCount(0);
    await expect.poll(() => activeWindow(page)).toBe(first);
    expect(await plainIds(page)).toEqual([first]);
  });

  test('FR-UQF-3: 슬롯에서 창을 닫으면 강조된 칸이 목록 선택·입력의 대상이고, 되돌리면 원래 칸에 선다', async ({ page }) => {
    await waitForInit(page, { clearLocalStorage: true });
    await addWindow(page);
    await addWindow(page);
    const [a, b, c] = await plainIds(page);
    await page.evaluate(([x, y, z]) => {
      const ops = (window as any).app.slot.ops;
      ops.slotAdd(); ops.slotAdd();
      ops.slotOpen(0, z); ops.slotOpen(1, x); ops.slotOpen(2, y);
      ops.slotFocusTo(0);
    }, [a, b, c]);
    await waitSettled(page);

    await page.keyboard.press('Control+Shift+D');
    await expect(row(page, c)).toHaveCount(0);
    await expect(page.locator('#area .slot.slot-focused')).toHaveAttribute('data-slot', '1');
    await expect(row(page, a)).toHaveClass(/active/);
    await typed(page, 'to-a-$((1+1))');
    await expect(slotText(page, 1)).toContainText('to-a-2');

    await page.locator(`${TOAST} .toast-act`).click();
    await expect.poll(() => page.evaluate(() => (window as any).app.slots.windows)).toEqual([c, a, b]);
    await expect(page.locator('#area .slot.slot-focused')).toHaveAttribute('data-slot', '0');
    await expect(row(page, c)).toHaveClass(/active/);
  });
});

test.describe('탭의 가운데 (FR-UQF-4)', () => {
  test('FR-UQF-4: 이름이 짧은 탭의 가운데를 누르면 그 탭으로 간다', async ({ page }) => {
    await waitForInit(page, { clearLocalStorage: true });
    await page.keyboard.press('Control+Shift+T');
    await expect(page.locator('#area .pn-tab')).toHaveCount(2);
    await page.evaluate(() => {
      const a = (window as any).app;
      for (const t of a.ws.windows.find((w: any) => w.id === a.ws.activeWindow).layout.tabs) { t.name = '~'; t.nameSource = 'manual' }
      a.render();
    });
    const id = (await page.locator('#area .pn-tab').first().getAttribute('data-tab-id'))!;
    const first = page.locator(`#area .pn-tab[data-tab-id="${id}"]`);
    await expect(first).not.toHaveClass(/active/);
    await first.hover();
    const box = (await first.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(first).toHaveClass(/active/);
    await expect(page.locator('#area .pn-tab')).toHaveCount(2);
  });

  test('FR-UQF-4: 고정 폭이 하한(40px)이어도 비활성 탭의 가운데는 닫기가 아니다', async ({ page }) => {
    await waitForInit(page, { clearLocalStorage: true });
    await page.keyboard.press('Control+Shift+T');
    await expect(page.locator('#area .pn-tab')).toHaveCount(2);
    await page.evaluate(() => {
      const w = window as any;
      w.tabFixedWidth = true; w.tabWidthPx = 40; w.applyTabWidth();
    });
    const id = (await page.locator('#area .pn-tab').first().getAttribute('data-tab-id'))!;
    const first = page.locator(`#area .pn-tab[data-tab-id="${id}"]`);
    await first.hover();
    const box = (await first.boundingBox())!;
    expect(box.width).toBeLessThan(45);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(first).toHaveClass(/active/);
    await expect(page.locator('#area .pn-tab')).toHaveCount(2);
    await expect(first.locator('.pn-tab-x')).toBeVisible();
  });
});
