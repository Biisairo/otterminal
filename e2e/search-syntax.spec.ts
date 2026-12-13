import * as fs from 'fs';
import * as path from 'path';

import { APIRequestContext, Page } from '@playwright/test';

import { test, expect, rmTree, switchToEditorRoot, focusExplorer } from './fixtures';
import { TMP, realPath } from './osenv';

const j = (...p: string[]) => path.join(...p);
let BASE = '';
let ROOT = '';

test.beforeAll(() => {
  BASE = realPath(fs.mkdtempSync(j(TMP, 'otter-srx-')));
  ROOT = j(BASE, 'root');
  fs.mkdirSync(j(ROOT, 'src'), { recursive: true });
  fs.mkdirSync(j(ROOT, 'lib'), { recursive: true });
  fs.writeFileSync(j(ROOT, 'src', 'a.ts'), 'needle_q1 one\n');
  fs.writeFileSync(j(ROOT, 'src', 'a.test.ts'), 'needle_q1 two\n');
  fs.writeFileSync(j(ROOT, 'src', 'b.md'), 'needle_q1 three\n');
  fs.writeFileSync(j(ROOT, 'lib', 'c.ts'), 'Needle_q1 four\n');
  ROOT = realPath(ROOT);
});
test.afterAll(() => {
  rmTree(BASE);
});

async function enter(page: Page, request: APIRequestContext) {
  const r = await request.post('/api/editors/add', { data: { path: ROOT } });
  expect(r.ok(), `editors/add 실패: ${await r.text()}`).toBeTruthy();
  await page.context().addInitScript(() => { sessionStorage.setItem('displayMode', 'desktop') });
  await page.goto('/');
  await page.waitForSelector('#area .pn.focused .xterm-helper-textarea', { timeout: 15000 });
  await page.waitForFunction(
    () => !!(window as any).app?.testing.editors && !!(window as any).app.testing.repoSel(),
    undefined, { timeout: 15000 });
  await switchToEditorRoot(page, ROOT);
  await focusExplorer(page);
}

const panel = (page: Page) => page.locator('.ed-find.vis');
const opt = (page: Page, k: string) => panel(page).locator(`.fe-find-opt[data-opt="${k}"]`);
const paths = async (page: Page) =>
  (await panel(page).locator('.ed-find-row .ed-find-path').allTextContents()).map((s) => s.replace(/:\d+$/, '')).sort();

test('TC-SRX-3: 파일 이름 찾기는 Aa·.* 를 갖고, * 는 와일드카드, .* 를 켜면 정규식이다', async ({ page, request }) => {
  await enter(page, request);
  await page.keyboard.press('Control+p');
  await expect(panel(page)).toBeVisible({ timeout: 5000 });
  await expect(opt(page, 'case')).toBeVisible();
  await expect(opt(page, 'regex')).toBeVisible();
  await expect(opt(page, 'word')).toBeHidden();
  await expect(panel(page).locator('.ed-find-glob')).toBeHidden();

  await panel(page).locator('.ed-find-q').fill('src/a*.ts');
  await expect.poll(() => paths(page), { timeout: 10000 }).toEqual(['src/a.test.ts', 'src/a.ts']);

  await opt(page, 'regex').click();
  await expect(opt(page, 'regex')).toHaveClass(/\bon\b/);
  await panel(page).locator('.ed-find-q').fill('^lib/');
  await expect.poll(() => paths(page), { timeout: 10000 }).toEqual(['lib/c.ts']);
});

test('TC-GRF-1: 내용 찾기의 파일 필터와 Aa·ab·.* 가 결과를 거른다', async ({ page, request }) => {
  await enter(page, request);
  await page.keyboard.press('Control+Shift+f');
  await expect(panel(page)).toBeVisible({ timeout: 5000 });
  for (const k of ['case', 'word', 'regex']) await expect(opt(page, k)).toBeVisible();
  const glob = panel(page).locator('.ed-find-glob');
  await expect(glob).toBeVisible();

  await panel(page).locator('.ed-find-q').fill('needle_q1');
  await expect.poll(() => paths(page), { timeout: 10000 }).toEqual(['lib/c.ts', 'src/a.test.ts', 'src/a.ts', 'src/b.md']);

  await glob.fill('*.ts, !*.test.ts');
  await expect.poll(() => paths(page), { timeout: 10000 }).toEqual(['lib/c.ts', 'src/a.ts']);

  await opt(page, 'case').click();
  await expect.poll(() => paths(page), { timeout: 10000 }).toEqual(['src/a.ts']);

  await opt(page, 'regex').click();
  await panel(page).locator('.ed-find-q').fill('(');
  await expect(panel(page).locator('.ed-find-note')).toHaveText(await page.evaluate('ED_FIND_BAD_RE'), { timeout: 10000 });
});
