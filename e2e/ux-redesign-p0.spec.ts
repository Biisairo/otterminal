import { mkdirSync, mkdtempSync } from 'fs';
import { join } from 'path';

import { Page } from '@playwright/test';

import { test, expect, waitForInit, addEditorRoot, switchToEditorRoot, rmTree } from './fixtures';
import { TMP, realPath } from './osenv';

let BASE = '';
test.beforeAll(() => { BASE = realPath(mkdtempSync(join(TMP, 'otter-uxr-'))) });
test.afterAll(() => { rmTree(BASE) });

const statusRefs = (page: Page) => page.locator('#status-bar .sb-ref').allTextContents();

const focusZone = (page: Page) => page.evaluate(() => {
  const a = document.activeElement as HTMLElement | null;
  if (!a) return 'none';
  if (a.closest('#modal-overlay')) return 'settings';
  if (a.closest('.ui-menu')) return 'menu';
  if (a.closest('.xterm')) return 'terminal';
  return 'other';
});

const renderAndSettle = (page: Page) => page.evaluate(() => new Promise<void>((resolve) => {
  const a = (window as any).app;
  a.render();
  a.render();
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
}));

async function focusTerminal(page: Page) {
  await page.waitForSelector('#area .pn.focused .xterm-helper-textarea', { timeout: 15000 });
  await page.locator('#area .pn.focused .xterm').click();
  await expect.poll(() => focusZone(page)).toBe('terminal');
}

test.describe('UX 재설계 0단계', () => {
  test('TC-UXR-1: 설정 모달이 열린 동안 렌더가 포커스를 터미널로 가져가지 않는다 (UX-31)', async ({ page }) => {
    await waitForInit(page);
    await focusTerminal(page);
    await page.click('#settings-btn');
    await expect.poll(() => focusZone(page)).toBe('settings');
    await renderAndSettle(page);
    expect(await focusZone(page)).toBe('settings');
  });

  test('TC-UXR-2: 메뉴가 열린 동안 렌더가 포커스를 터미널로 가져가지 않는다 (UX-31)', async ({ page }) => {
    await waitForInit(page);
    await focusTerminal(page);
    await page.locator('#area .pn.focused .pn-tab.active').click({ button: 'right' });
    const item = page.locator('.ui-menu [role=menuitem]').first();
    await expect(item).toBeVisible();
    await item.focus();
    await expect.poll(() => focusZone(page)).toBe('menu');
    await renderAndSettle(page);
    expect(await focusZone(page)).toBe('menu');
  });

  test('TC-UXR-3: 저장소 창에서는 상태바의 위치가 그 창의 루트를 따른다 (UX-24)', async ({ page, request }) => {
    const root = join(BASE, 'uxr-cwd-root');
    mkdirSync(root, { recursive: true });
    const savedRoot = await addEditorRoot(request, root);
    await waitForInit(page);
    await switchToEditorRoot(page, savedRoot);
    await expect.poll(async () => (await statusRefs(page)).some((s) => s.includes('uxr-cwd-root'))).toBe(true);
  });
});
