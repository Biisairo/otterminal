import * as fs from 'fs';
import * as path from 'path';

import { Page } from '@playwright/test';

import { test, expect, rmTree, waitForInit, keepToolBusy, enterExplorer } from './fixtures';
import { TMP, realPath } from './osenv';

let BASE = '';
test.beforeAll(() => {
  BASE = realPath(fs.mkdtempSync(path.join(TMP, 'otter-uqc-')));
  fs.mkdirSync(path.join(BASE, 'victim'));
  fs.writeFileSync(path.join(BASE, 'victim', 'in.txt'), 'x');
});
test.afterAll(() => {
  rmTree(BASE);
});

const box = (page: Page) => page.locator('.confirm-overlay');
const look = (page: Page, sel: string) => page.locator('.confirm-overlay ' + sel).evaluate((el) => {
  const cs = getComputedStyle(el);
  return { bg: cs.backgroundColor, outline: cs.outlineStyle, outlineColor: cs.outlineColor, width: parseFloat(cs.outlineWidth) };
});
const accentFill = (page: Page) => page.evaluate(() => {
  const d = document.body.appendChild(document.createElement('div'));
  d.style.background = 'var(--accent)';
  const c = getComputedStyle(d).backgroundColor;
  d.remove();
  return c;
});

test('FR-UQF-238·247: 닫기 확인창은 도는 탭의 이름을 적고, 마우스로 열어도 기본 단추의 포커스가 보인다', async ({ page }) => {
  await waitForInit(page);
  const id = await keepToolBusy(page);
  const tab = page.locator(`#area .pn-tab[data-toolid="${id}"]`);
  await page.evaluate((toolId) => {
    const a = (window as any).app;
    a.tool.life.findToolLocation(toolId).tab.name = 'uqc-busy';
    a.tool.life.findToolLocation(toolId).tab.nameSource = 'manual';
    a.render();
  }, id);
  await tab.hover();
  await tab.locator('.pn-tab-x').click();
  await expect(box(page)).toBeVisible({ timeout: 10000 });
  await expect(box(page).locator('.confirm-tools li')).toHaveText([/^uqc-busy/]);
  await expect(box(page).locator('.confirm-ok')).toBeFocused();
  const ok = await look(page, '.confirm-ok');
  expect(ok.outline).toBe('solid');
  expect(ok.width).toBeGreaterThanOrEqual(2);
  expect(ok.outlineColor).not.toBe('rgba(0, 0, 0, 0)');
  const bg = await look(page, '.confirm-bg');
  expect(bg.bg).not.toBe(await accentFill(page));
  await page.keyboard.press('Escape');
  await expect(box(page)).toHaveCount(0);
  await expect(tab).toHaveCount(1);
});

test('FR-UQF-238: 창을 닫을 때는 도는 것을 모두 적고, 백그라운드로 보내면 산다', async ({ page }) => {
  await waitForInit(page);
  const id = await keepToolBusy(page);
  await page.locator('#area .pn.focused .xterm-helper-textarea').focus();
  await page.keyboard.press('Control+Shift+KeyD');
  await expect(box(page).locator('.confirm-tools li')).toHaveCount(1, { timeout: 10000 });
  await expect(box(page).locator('.confirm-loss')).toContainText('1');
  await box(page).locator('.confirm-bg').click();
  await expect.poll(() => page.evaluate(async (t) => {
    const r = await (await fetch('/api/tools/background')).json();
    return (r.background || []).some((b: any) => b.toolId === t);
  }, id), { timeout: 10000 }).toBe(true);
});

test('FR-UQF-239: 영구 삭제 확인창은 잃는 수를 적고 기본 포커스를 보인다', async ({ page, request }) => {
  await enterExplorer(page, request, BASE);
  const row = page.locator('.ed-row').filter({ hasText: 'victim' }).first();
  await row.click();
  await page.keyboard.press('Delete');
  await expect(box(page)).toContainText('victim', { timeout: 10000 });
  await expect(box(page)).toContainText('1');
  await expect(box(page).locator('.confirm-ok')).toBeFocused();
  expect((await look(page, '.confirm-ok')).width).toBeGreaterThanOrEqual(2);
  await page.keyboard.press('Escape');
  await expect(box(page)).toHaveCount(0);
  expect(fs.existsSync(path.join(BASE, 'victim', 'in.txt'))).toBe(true);
});
