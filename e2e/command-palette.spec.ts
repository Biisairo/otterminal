import * as fs from 'fs';
import * as path from 'path';

import { Page } from '@playwright/test';

import { test, expect, rmTree, waitForInit, addEditorRoot, switchToEditorRoot } from './fixtures';
import { TMP, realPath } from './osenv';

const j = (...p: string[]) => path.join(...p);
let BASE = '';
let ROOT = '';

test.beforeAll(() => {
  BASE = realPath(fs.mkdtempSync(j(TMP, 'otter-cpl-')));
  ROOT = j(BASE, 'root');
  fs.mkdirSync(j(ROOT, 'docs'), { recursive: true });
  fs.writeFileSync(j(ROOT, 'cplfile_zz.txt'), Array.from({ length: 12 }, (_, i) => 'cpl line ' + (i + 1)).join('\n') + '\n');
  fs.writeFileSync(j(ROOT, 'docs', 'a.md'), 'cplneedle in md\n');
  fs.writeFileSync(j(ROOT, 'b.txt'), 'cplneedle in txt\n');
  ROOT = realPath(ROOT);
});
test.afterAll(() => {
  rmTree(BASE);
});

const pal = (page: Page) => page.locator('.cpl.vis');
const q = (page: Page) => page.locator('.cpl.vis .cpl-q');
const rows = (page: Page, sec?: string) => page.locator(sec ? `.cpl.vis .cpl-row[data-sec="${sec}"]` : '.cpl.vis .cpl-row');

async function openKey(page: Page) {
  await page.keyboard.press('Control+Shift+KeyP');
  await expect(pal(page)).toBeVisible({ timeout: 5000 });
}

test('TC-CPL-1: 키로 열고 입력 칸이 포커스를 가지며 Esc 로 닫으면 터미널로 돌아간다', async ({ page }) => {
  await waitForInit(page);
  const term = page.locator('#area .pn.focused .xterm-helper-textarea');
  await term.focus();
  await openKey(page);
  await expect(q(page)).toBeFocused();
  await page.keyboard.type('zz');
  await expect(q(page)).toHaveValue('zz');
  await page.keyboard.press('Escape');
  await expect(pal(page)).toBeHidden();
  await expect(term).toBeFocused();
});

test('TC-CPL-2: 상단바 단추로 열린다 — 툴팁에 키가 붙는다', async ({ page }) => {
  await waitForInit(page);
  const btn = page.locator('#palette-btn');
  await expect(btn).toBeVisible();
  await btn.click();
  await expect(pal(page)).toBeVisible({ timeout: 5000 });
  await page.keyboard.press('Escape');
  await expect(pal(page)).toBeHidden();
});

test('TC-CPL-2m: 모바일에는 단추가 없고 키도 열지 않는다', async ({ page }) => {
  await page.context().addInitScript(() => { sessionStorage.setItem('displayMode', 'mobile') });
  await page.goto('/');
  await page.waitForSelector('body.mobile', { timeout: 15000 });
  await expect(page.locator('#palette-btn')).toBeHidden();
  await page.keyboard.press('Control+Shift+KeyP');
  await expect.poll(() => page.locator('.cpl.vis').count()).toBe(0);
});

test('TC-CPL-3: >명령 은 키 표기를 보이고 Enter 로 실행한다', async ({ page }) => {
  await waitForInit(page);
  const before = await page.locator('#area .pn.focused .pn-tab').count();
  const label: string = await page.evaluate('SHORTCUT_LABELS.newTab');
  const key: string = await page.evaluate('displayKey(shortcuts.newTab)');
  await openKey(page);
  await page.keyboard.type('>' + label);
  const row = rows(page, 'cmd').filter({ hasText: label }).first();
  await expect(row).toBeVisible({ timeout: 5000 });
  await expect(row.locator('.cpl-key')).toHaveText(key);
  await page.keyboard.press('Enter');
  await expect(pal(page)).toBeHidden();
  await expect(page.locator('#area .pn.focused .pn-tab')).toHaveCount(before + 1, { timeout: 10000 });
});

test('TC-CPL-4: 탭 이름으로 찾아 고르면 그 탭이 활성이다', async ({ page }) => {
  await waitForInit(page);
  const first = page.locator('#area .pn.focused .pn-tab').first();
  const toolId = await first.getAttribute('data-toolid');
  await page.evaluate(async () => {
    const a = (window as any).app;
    const w = a.ws.windows.find((x: any) => x.id === a.tool.life.aw().id);
    const pn = (function walk(n: any): any { return n.tabs ? n : walk(n.children[0]) })(w.layout);
    pn.tabs[0].name = 'cpl-target-zz';
    await a.layout.tabAdd.addTab(a.focused, 'terminal');
    a.render();
  });
  const tab = page.locator(`#area .pn-tab[data-toolid="${toolId}"]`);
  await expect(tab).not.toHaveClass(/active/, { timeout: 10000 });
  await openKey(page);
  await page.keyboard.type('cpl-target-zz');
  await expect(rows(page, 'tab').first()).toBeVisible({ timeout: 5000 });
  await page.keyboard.press('Enter');
  await expect(tab).toHaveClass(/active/, { timeout: 10000 });
});

test('TC-CPL-5·6: 저장소의 편집기 탭에서 — 파일을 열고, :n 으로 그 줄로 간다', async ({ page, request }) => {
  await addEditorRoot(request, ROOT);
  await page.context().addInitScript(() => { sessionStorage.setItem('displayMode', 'desktop') });
  await waitForInit(page);
  await switchToEditorRoot(page, ROOT);
  await page.evaluate((p: string) => (window as any).app.testing.edOpenFile(p, { pin: true }), j(ROOT, 'b.txt'));
  await expect(page.locator('#area .cm-content').first()).toContainText('cplneedle in txt', { timeout: 10000 });
  await openKey(page);
  await page.keyboard.type('cplfile_zz');
  const f = rows(page, 'file').first();
  await expect(f).toBeVisible({ timeout: 10000 });
  await page.keyboard.press('Enter');
  await expect(page.locator('#area .cm-content').first()).toContainText('cpl line 1', { timeout: 10000 });
  await openKey(page);
  await page.keyboard.type(':7');
  await page.keyboard.press('Enter');
  await expect(pal(page)).toBeHidden();
  await expect(page.locator('#area .cm-activeLine').first()).toHaveText('cpl line 7', { timeout: 10000 });
});

test('TC-CPL-6s: 설정 탭 이름으로 찾아 고르면 설정이 그 탭으로 열리고 검색 칸이 채워진다', async ({ page }) => {
  await waitForInit(page);
  const name = ((await page.locator('#modal .mtab[data-tab="theme"]').textContent()) || '').trim();
  await openKey(page);
  await page.keyboard.type(name);
  const row = rows(page, 'setting').first();
  await expect(row).toBeVisible({ timeout: 5000 });
  await row.click();
  await expect(page.locator('#modal .mtab.active[data-tab="theme"]')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('#modal-search')).toHaveValue(name);
});

test('TC-CPL-7: %낱말 in:필터 는 그 파일들의 줄만 보인다', async ({ page, request }) => {
  await addEditorRoot(request, ROOT);
  await page.context().addInitScript(() => { sessionStorage.setItem('displayMode', 'desktop') });
  await waitForInit(page);
  await switchToEditorRoot(page, ROOT);
  await page.evaluate((p: string) => (window as any).app.testing.edOpenFile(p, { pin: true }), j(ROOT, 'b.txt'));
  await expect(page.locator('#area .cm-content').first()).toContainText('cplneedle in txt', { timeout: 10000 });
  await openKey(page);
  await page.keyboard.type('%cplneedle in:*.md');
  await expect(rows(page, 'grep')).toHaveCount(1, { timeout: 10000 });
  await expect(rows(page, 'grep').first()).toContainText('docs/a.md');
});
