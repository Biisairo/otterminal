import * as fs from 'fs';
import * as path from 'path';

import AxeBuilder from '@axe-core/playwright';
import { Page } from '@playwright/test';

import { test, expect, rmTree, waitForInit, waitSettled, enterExplorer, openGit, gitFixture, cleanGitFixture } from './fixtures';
import { TMP, realPath } from './osenv';

let BASE = '';
let REPOS = '';
test.beforeAll(() => {
  BASE = realPath(fs.mkdtempSync(path.join(TMP, 'otter-uqa-')));
  fs.mkdirSync(path.join(BASE, 'ex'));
  fs.writeFileSync(path.join(BASE, 'ex', 'pick.txt'), 'x');
  REPOS = path.join(BASE, 'repos');
  gitFixture(REPOS);
  fs.writeFileSync(path.join(REPOS, 'basic', 'uqa-new.txt'), 'one\n');
});
test.afterAll(() => {
  cleanGitFixture(REPOS);
  rmTree(BASE);
});

const menu = (page: Page) => page.locator('.ui-menu');
const active = (page: Page, sel: string) => page.evaluate((s) => !!document.activeElement?.closest(s), sel);
const HANGUL = /[가-힣]/;

test('FR-UQF-231: 단축키로 터미널에서 목록 패널로 나오고, 다시 누르면 돌아간다', async ({ page }) => {
  await waitForInit(page);
  const term = page.locator('#area .pn.focused .xterm-helper-textarea');
  await term.focus();
  await page.keyboard.press('Control+Shift+KeyL');
  await expect.poll(() => active(page, '#sidebar .sbl-item')).toBe(true);
  await page.keyboard.press('Tab');
  await expect.poll(() => active(page, '.xterm')).toBe(false);
  await page.locator('#sidebar .sbl-item.active').first().focus();
  await page.keyboard.press('Control+Shift+KeyL');
  await expect(term).toBeFocused();
});

test('FR-UQF-232: 탭에서 Shift+F10 은 메뉴를, F2 는 이름 바꾸기를 연다', async ({ page }) => {
  await waitForInit(page);
  const tab = page.locator('#area .pn-tab.active').first();
  await tab.focus();
  await page.keyboard.press('Shift+F10');
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  await expect(tab).toBeFocused();
  await page.keyboard.press('F2');
  await expect(page.locator('#area .pn-tab .rename-input')).toBeFocused();
  await page.keyboard.press('Escape');
});

test('FR-UQF-232: 탐색기에서 Shift+F10 은 고른 파일의 메뉴다', async ({ page, request }) => {
  await enterExplorer(page, request, path.join(BASE, 'ex'));
  await page.locator('.ed-row').filter({ hasText: 'pick.txt' }).first().click({ modifiers: ['ControlOrMeta'] });
  await page.locator('.ed-tree').first().focus();
  await page.keyboard.press('Shift+F10');
  await expect(menu(page)).toBeVisible();
  await expect(menu(page).locator('[data-id="delete"],[data-id="del"]')).toHaveCount(1);
  await page.keyboard.press('Escape');
});

test('FR-UQF-232: 변경 목록을 키보드로 옮기고, 접고, Diff 를 연다', async ({ page }) => {
  await waitForInit(page);
  await openGit(page, path.join(REPOS, 'basic'));
  const files = page.locator('.git-files:visible').first();
  const row = files.locator('.git-file').first();
  await expect(row).toBeVisible({ timeout: 15000 });
  await expect(files.locator('[tabindex="0"]:is(.git-file,.git-group-head,.git-dir)')).toHaveCount(1);
  const head = files.locator('.git-group:has(.git-file) .git-group-head').first();
  await head.focus();
  await page.keyboard.press('Enter');
  await expect(files.locator('.git-group:has(.git-group-head:focus) .git-file')).toHaveCount(0);
  await expect(head.or(files.locator('.git-group-head:focus')).first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(row).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => active(page, '.git-file')).toBe(true);
  const p = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.path);
  await page.keyboard.press('Shift+F10');
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  await files.locator(`.git-file[data-path="${p}"]`).first().focus();
  await page.keyboard.press('Enter');
  await expect(files.locator(`.git-file.sel[data-path="${p}"]`)).toHaveCount(1);
});

test('FR-UQF-233: 목록·작업 패널 탭의 이름은 툴팁이 떠도 남고 수를 함께 말한다', async ({ page }) => {
  await waitForInit(page);
  const names = () => page.locator('.sb-tab:visible,.ag-tab:visible').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || ''));
  for (const n of await names()) expect(n).toMatch(HANGUL);
  await page.locator('.sb-tab').first().focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('.ui-tip')).toBeVisible();
  expect(await page.evaluate(() => document.activeElement!.getAttribute('aria-label') || '')).toMatch(HANGUL);
});

test('FR-UQF-234: 한국어 화면의 고정 단추는 툴팁과 같은 한국어 이름을 갖는다', async ({ page }) => {
  await waitForInit(page);
  const bad = await page.evaluate(() => [...document.querySelectorAll('#app [data-i18n-title][aria-label]:not([data-i18n-aria-label])')]
    .filter((e) => e.getAttribute('aria-label') !== e.getAttribute('title') || !/[가-힣]/.test(e.getAttribute('aria-label')!))
    .map((e) => e.id || e.className));
  expect(bad).toEqual([]);
  for (const s of ['.slot-ctl', '#search-input']) expect(await page.locator(s).getAttribute('aria-label')).toMatch(HANGUL);
});

test('FR-UQF-243: 구역 표지와 제목이 있다', async ({ page }) => {
  await waitForInit(page);
  await waitSettled(page);
  await expect(page.locator('#area')).toHaveAttribute('role', 'main');
  const r = await new AxeBuilder({ page }).withRules(['landmark-one-main', 'page-has-heading-one', 'region', 'landmark-unique', 'landmark-no-duplicate-main']).exclude('.xterm').analyze();
  expect(r.violations.map((v) => v.id + ' ' + v.nodes.map((n) => n.target.join(' ')).join(','))).toEqual([]);
});

test('FR-UQF-244: 키로 연 단축키 목록과 목록 패널 탭에는 포커스가 있다', async ({ page }) => {
  await waitForInit(page);
  await page.keyboard.press('Control+Shift+Slash');
  await expect(page.locator('#modal-search')).toBeFocused({ timeout: 10000 });
  await page.locator('#area .pn-tab, #modal').first().waitFor();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('Control+Shift+Digit3');
  await expect.poll(() => active(page, '#sidebar,#area')).toBe(true);
});

test('FR-UQF-235·236·245: 인터넷이 끊기면 곧 알리고, 새 탭의 실패는 연결을 까닭으로 말한다', async ({ page, context }) => {
  await waitForInit(page);
  const band = page.locator('#conn-band');
  const cover = page.locator('#area .tp-overlay.visible:visible');
  await expect(band).toBeHidden();
  await context.setOffline(true);
  await expect(cover.locator('.tp-ov-retry')).toBeVisible({ timeout: 4000 });
  await expect(cover).toContainText(await page.evaluate(() => (window as any).t('term.disconnected')));
  await expect(band).toBeHidden();
  await page.keyboard.press('Control+Shift+KeyT');
  const box = page.locator('.confirm-overlay');
  await expect(box).toContainText(await page.evaluate(() => (window as any).t('core.conn_lost')), { timeout: 10000 });
  await expect(box).not.toContainText('create pane failed');
  await page.keyboard.press('Escape');
  await context.setOffline(false);
  await expect(cover).toHaveCount(0, { timeout: 15000 });
  await expect(band).toBeHidden();
});

test('FR-UQF-235: 끊김 표시는 하나다 — 터미널이 보이면 칸의 덮개, 아니면 위쪽 띠', async ({ page, context }) => {
  await waitForInit(page);
  const band = page.locator('#conn-band');
  const cover = page.locator('#area .tp-overlay.visible:visible');
  await page.locator('#settings-btn').click();
  await expect(page.locator('#area #modal')).toBeVisible();
  await context.setOffline(true);
  await expect(band).toBeVisible({ timeout: 10000 });
  await expect(cover).toHaveCount(0);
  await page.locator('#area .pn-tab[data-toolid]').first().click();
  await expect(cover).toHaveCount(1);
  await expect(band).toBeHidden();
  await page.locator('#area .pn-tab:not([data-toolid])').first().click();
  await expect(band).toBeVisible();
  await context.setOffline(false);
  await expect(band).toBeHidden({ timeout: 30000 });
});
