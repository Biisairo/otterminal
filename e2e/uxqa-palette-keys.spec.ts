import * as fs from 'fs';
import * as path from 'path';

import AxeBuilder from '@axe-core/playwright';
import { Page } from '@playwright/test';

import { test, expect, rmTree, waitForInit, waitSettled, addEditorRoot, switchToEditorRoot, keepToolBusy } from './fixtures';
import { TMP, realPath } from './osenv';

let BASE = '';
let ROOT = '';
const LINES = 12;

test.beforeAll(() => {
  BASE = realPath(fs.mkdtempSync(path.join(TMP, 'otter-uqk-')));
  ROOT = path.join(BASE, 'root');
  fs.mkdirSync(ROOT, { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'uqkfile.txt'), Array.from({ length: LINES }, (_, i) => 'uqk line ' + (i + 1)).join('\n'));
  ROOT = realPath(ROOT);
});
test.afterAll(() => {
  rmTree(BASE);
});

const pal = (page: Page) => page.locator('.cpl.vis');
const q = (page: Page) => page.locator('.cpl.vis .cpl-q');
const term = (page: Page) => page.locator('#area .pn.focused .xterm-helper-textarea');
const confirmBox = (page: Page) => page.locator('.confirm-overlay');
const tabs = (page: Page) => page.locator('#area .pn.focused .pn-tab');
const tr = (page: Page, key: string) => page.evaluate((k) => (window as any).t(k), key);

async function openPalette(page: Page) {
  await page.keyboard.press('Control+Shift+KeyP');
  await expect(q(page)).toBeFocused({ timeout: 5000 });
}

async function openConfirm(page: Page) {
  await keepToolBusy(page);
  await term(page).focus();
  await page.keyboard.press('Control+Shift+KeyW');
  await expect(confirmBox(page)).toHaveCount(1, { timeout: 10000 });
}

async function openFile(page: Page, request: any) {
  await addEditorRoot(request, ROOT);
  await page.context().addInitScript(() => { sessionStorage.setItem('displayMode', 'desktop') });
  await waitForInit(page);
  await switchToEditorRoot(page, ROOT);
  await openPalette(page);
  await page.keyboard.type('uqkfile');
  await expect(page.locator('.cpl.vis .cpl-row[data-sec="file"]').first()).toBeVisible({ timeout: 10000 });
  await page.keyboard.press('Enter');
  await expect(page.locator('#area .cm-content').first()).toContainText('uqk line 1', { timeout: 10000 });
}

test('FR-UQF-225·226: 확인창이 떠 있으면 앱 단축키와 팔레트가 뒤 화면을 바꾸지 않는다', async ({ page }) => {
  await waitForInit(page);
  await openConfirm(page);
  const before = await tabs(page).count();
  const panes = await page.locator('#area .pn').count();
  for (const k of ['Control+Shift+KeyP', 'Control+Tab', 'Control+Shift+KeyT', 'Control+Shift+KeyH', 'Control+Shift+KeyW']) {
    await page.keyboard.press(k);
  }
  // **예외 (`TEST-16`)**: 뒤 화면이 **바뀌지 않음**을 잰다.
  await page.waitForTimeout(500);
  await expect(pal(page)).toHaveCount(0);
  await expect(confirmBox(page)).toHaveCount(1);
  expect(await tabs(page).count()).toBe(before);
  expect(await page.locator('#area .pn').count()).toBe(panes);
  await page.keyboard.press('Escape');
  await expect(confirmBox(page)).toHaveCount(0);
  await page.keyboard.press('Control+Shift+KeyT');
  await expect(tabs(page)).toHaveCount(before + 1, { timeout: 10000 });
});

test('FR-UQF-225: 포커스가 팔레트 밖에 있어도 Esc 는 팔레트를 닫는다', async ({ page }) => {
  await waitForInit(page);
  await term(page).focus();
  await openPalette(page);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('Escape');
  await expect(pal(page)).toHaveCount(0);
  await expect(term(page)).toBeFocused();
});

test('FR-UQF-227: 입력칸에서도 Ctrl+Shift 앱 단축키가 듣고, 글자와 편집 키는 입력칸의 것이다', async ({ page }) => {
  await waitForInit(page);
  await page.click('#settings-btn');
  const search = page.locator('#modal-search');
  await expect(search).toBeVisible();
  await search.click();
  await page.keyboard.type('abc');
  await page.keyboard.press('Control+Shift+ArrowLeft');
  await expect(search).toBeFocused();
  await page.keyboard.press('Shift+KeyT');
  await expect(search).toHaveValue(/T$|^T/);
  await openPalette(page);
  await page.keyboard.press('Escape');
  await expect(search).toBeFocused();
});

test('FR-UQF-228: 바깥을 눌러 닫아도 포커스는 연 자리로 돌아간다', async ({ page }) => {
  await waitForInit(page);
  await term(page).focus();
  await openPalette(page);
  await page.mouse.click(5, 400);
  await expect(pal(page)).toHaveCount(0);
  await expect(term(page)).toBeFocused();
});

test('FR-UQF-229: 범위 밖 줄은 첫 줄·끝 줄로 접고 그 수를 보인다', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => { if (/line number/i.test(e.message)) errors.push(e.message) });
  await openFile(page, request);
  for (const [input, line] of [[':9999', LINES], [':0', 1], [':5', 5]] as [string, number][]) {
    await openPalette(page);
    await page.keyboard.type(input);
    await expect(page.locator('.cpl.vis .cpl-row[data-sec="line"]')).toContainText(String(line));
    await page.keyboard.press('Enter');
    await expect(page.locator('#area .cm-activeLine').first()).toHaveText('uqk line ' + line, { timeout: 10000 });
  }
  expect(errors).toEqual([]);
});

test('FR-UQF-230: 팔레트는 combobox 이고 지금 항목과 결과 수를 알린다', async ({ page }) => {
  await waitForInit(page);
  await openPalette(page);
  await expect(q(page)).toHaveAttribute('role', 'combobox');
  const listId = await q(page).getAttribute('aria-controls');
  await expect(page.locator('#' + listId)).toHaveAttribute('role', 'listbox');
  const current = () => page.evaluate(() => {
    const id = document.querySelector('.cpl.vis .cpl-q')!.getAttribute('aria-activedescendant');
    const el = id ? document.getElementById(id) : null;
    return el ? { role: el.getAttribute('role'), sel: el.getAttribute('aria-selected'), cls: el.classList.contains('sel'), text: el.textContent } : null;
  });
  const a = await current();
  expect(a).toMatchObject({ role: 'option', sel: 'true', cls: true });
  await page.keyboard.press('ArrowDown');
  const b = await current();
  expect(b).toMatchObject({ role: 'option', sel: 'true', cls: true });
  expect(b!.text).not.toBe(a!.text);
  await expect(page.locator('.cpl.vis [role="status"]')).toHaveText(/\d/);
  await waitSettled(page);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).include('.cpl').analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
  await q(page).fill('>zzzz-없는-명령');
  await expect(page.locator('.cpl.vis [role="status"]')).toHaveText(await page.evaluate('ED_SEARCH_EMPTY') as string);
  expect(await current()).toBeNull();
});

test('FR-UQF-237: 묶음이 늦게 와도 친 글자는 팔레트에 들어가고, 받지 못하면 닫고 알린다', async ({ page }) => {
  await waitForInit(page);
  await term(page).focus();
  let fail = true;
  await page.route(/\/b\/palette\.js/, async (route) => {
    if (fail) { await route.abort(); return }
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.keyboard.press('Control+Shift+KeyP');
  await expect(page.locator('#toast-host .toast.err')).toHaveCount(1, { timeout: 5000 });
  await expect(pal(page)).toHaveCount(0);
  await expect(term(page)).toBeFocused();
  fail = false;
  const label = await page.evaluate('SHORTCUT_LABELS.newTab') as string;
  await page.keyboard.press('Control+Shift+KeyP');
  await page.keyboard.type('>' + label);
  await expect(q(page)).toHaveValue('>' + label);
  await expect(page.locator('.cpl.vis .cpl-row[data-sec="cmd"]').first()).toContainText(label, { timeout: 10000 });
});

test('FR-UQF-240: 앞글자 안내는 앞글자가 있는 구역에만 붙는다', async ({ page }) => {
  await waitForInit(page);
  await openPalette(page);
  const more = await page.evaluate(() => {
    const out: { sec: string; text: string }[] = [];
    for (const g of document.querySelectorAll('.cpl.vis .cpl-group')) {
      const m = g.querySelector('.cpl-more');
      if (m) out.push({ sec: (g as HTMLElement).dataset.sec!, text: m.textContent! });
    }
    return out;
  });
  expect(more.find((m) => m.sec === 'cmd')?.text).toContain('>');
  const setting = more.find((m) => m.sec === 'setting');
  expect(setting).toBeTruthy();
  expect(setting!.text).not.toMatch(/앞글자|[>@#%]/);
});

test('FR-UQF-241: 막 친 앞글자는 안내를, 잘못된 정규식은 한 줄만 보인다', async ({ page }) => {
  await waitForInit(page);
  await openPalette(page);
  const notes = page.locator('.cpl.vis .cpl-note');
  for (const [input, key] of [['%', 'palette.grep_hint'], ['@', 'palette.no_agent'], ['#', 'palette.no_chat']]) {
    await q(page).fill(input);
    await expect(notes).toHaveText([await tr(page, key)]);
  }
  await q(page).fill('/[/');
  await expect(notes).toHaveText([await page.evaluate('ED_FIND_BAD_RE') as string]);
  // **예외 (`TEST-16`)**: 서버 찾기의 지연이 지나도 오류 줄이 **늘지 않음**을 잰다.
  await page.waitForTimeout(600);
  await expect(notes).toHaveCount(1);
});

test('FR-UQF-242: 모두 저장이 팔레트에 있고 저장소 창에서 저장한다', async ({ page, request }) => {
  await openFile(page, request);
  await page.locator('#area .cm-content').first().click();
  await page.keyboard.type('ZZ');
  const label = await page.evaluate('SHORTCUT_LABELS.edSaveAll') as string;
  await openPalette(page);
  await page.keyboard.type('>' + label);
  await expect(page.locator('.cpl.vis .cpl-row[data-sec="cmd"]').first()).toContainText(label);
  await page.keyboard.press('Enter');
  await expect.poll(() => fs.readFileSync(path.join(ROOT, 'uqkfile.txt'), 'utf8')).toContain('ZZ');
});
