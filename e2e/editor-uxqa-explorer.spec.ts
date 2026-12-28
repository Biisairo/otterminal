import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync,
} from 'fs';
import { homedir } from 'os';
import { basename, join } from 'path';

import { Page } from '@playwright/test';

import { test, expect, rmTree, enterExplorer, waitForInit } from './fixtures';
import { TMP, allowAgain, cssPath, denyRead, isWin, realPath, readIsDenied } from './osenv';

let BASE = '';
test.beforeAll(() => { BASE = realPath(mkdtempSync(join(TMP, 'otter-uqf-ex-'))) });
test.afterAll(() => { rmTree(BASE) });

const text = (page: Page, key: string, params: Record<string, unknown> = {}) =>
  page.evaluate(([k, p]) => (window as any).t(k, p), [key, params] as const);

function mkRoot(tag: string) {
  const d = join(BASE, tag);
  mkdirSync(join(d, 'sub', 'deep'), { recursive: true });
  writeFileSync(join(d, 'sub', 'inner.txt'), 'I\n');
  writeFileSync(join(d, 'a.txt'), 'A\n');
  writeFileSync(join(d, 'b.txt'), 'B\n');
  writeFileSync(join(d, 'beta.txt'), 'BB\n');
  return realPath(d);
}

const row = (page: Page, p: string) => page.locator(`.ed-tree .ed-row[data-path="${cssPath(p)}"]`);
const tree = (page: Page) => page.locator('.ed-explorer .ed-tree');
const input = (page: Page) => page.locator('.ed-tree .ed-input');
const picked = (page: Page) => page.evaluate(() => {
  const a = (window as any).app;
  const t = a.testing.edTree(a.testing.aw());
  return { sel: t._sel as string, set: [...t._selSet] as string[] };
});
const sel = async (page: Page) => (await picked(page)).sel;
const activeRoot = (page: Page) => page.evaluate(() => {
  const a = (window as any).app;
  return a.testing.edRootOf(a.testing.aw()) as string;
});

async function pick(page: Page, p: string) {
  await row(page, p).click();
  await tree(page).focus();
  await expect.poll(() => sel(page)).toBe(p);
}

async function openAdd(page: Page) {
  await page.locator('#sb-tabs [role=tab]').nth(1).click();
  await page.locator('#repo-add').click();
  const box = page.locator('#editor-add-dlg input[data-key="path"]');
  await expect(box).toBeVisible();
  return box;
}

async function addPath(page: Page, path: string) {
  const box = await openAdd(page);
  await box.fill(path);
  await expect(page.locator('#editor-add-dlg').getByRole('button', { name: await text(page, 'editor.add_run'), exact: true })).toBeEnabled();
  await box.press('Enter');
  await expect(page.locator('#editor-add-dlg')).toHaveCount(0);
}

test.describe('FR-UQF-61 — 후보 목록의 Esc', () => {
  test('UQF-61: Esc 는 목록만 닫고, 한 번 더 누르면 대화상자를 닫는다', async ({ page }) => {
    await waitForInit(page);
    const box = await openAdd(page);
    await box.fill('');
    const list = page.locator('.path-suggest');
    await expect(list).toBeVisible();
    await box.fill('/');
    await box.fill('');
    await expect(list).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(list).toBeHidden();
    await expect(box).toBeVisible();
    await expect(box).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#editor-add-dlg')).toHaveCount(0);
  });
});

test.describe('FR-UQF-63 — 추가한 저장소로 간다', () => {
  test('UQF-63: 새 폴더와 이미 있는 폴더 모두 그 창으로 옮긴다', async ({ page }) => {
    const one = mkRoot('add1');
    const two = mkRoot('add2');
    await waitForInit(page);
    for (const dir of [one, two, one]) {
      await addPath(page, dir);
      await expect.poll(() => activeRoot(page)).toBe(dir);
      await expect(page.locator(`.sbl-item.active[data-ed-root="${cssPath(dir)}"]`)).toHaveCount(1);
    }
  });

  test('UQF-63: ~ 는 홈으로 풀리고, 홈이면 홈 창으로 간다', async ({ page }) => {
    await waitForInit(page);
    const home = await page.evaluate(() => (window as any).app.testing.edHome() as string);
    const dir = mkdtempSync(join(home || homedir(), 'uqf-home-'));
    try {
      await addPath(page, '~/' + basename(dir));
      await expect.poll(() => activeRoot(page)).toBe(realPath(dir));
      await addPath(page, '~');
      await expect.poll(() => activeRoot(page)).toBe(home);
    } finally {
      rmTree(dir);
    }
  });
});

test.describe('FR-UQF-64 — 사라졌거나 읽을 수 없는 폴더', () => {
  test('UQF-64: 루트가 지워지면 알리고, 목록에서 뺄 수 있다', async ({ page, request }) => {
    const root = mkRoot('gone');
    await enterExplorer(page, request, root);
    await expect(row(page, join(root, 'a.txt'))).toBeVisible();
    rmTree(root);
    const gone = page.locator('.ed-tree .ed-root-gone');
    await expect(gone).toContainText(await text(page, 'editor.root_gone'), { timeout: 15000 });
    await expect(page.locator('.ed-tree .ed-row')).toHaveCount(0);
    await gone.getByRole('button').click();
    await expect(page.locator(`.sbl-item[data-ed-root="${cssPath(root)}"]`)).toHaveCount(0);
    await expect.poll(() => activeRoot(page)).not.toBe(root);
  });

  test('UQF-64: 이름이 바뀐 루트도 알리고, 돌아온 뒤 새로고침하면 목록이 다시 선다', async ({ page, request }) => {
    test.skip(isWin, 'Windows 는 감시하는 폴더 자신의 이름이 바뀐 것을 알리지 않는다 (ReadDirectoryChangesW)');
    const root = mkRoot('moved');
    await enterExplorer(page, request, root);
    await expect(row(page, join(root, 'a.txt'))).toBeVisible();
    renameSync(root, root + '-away');
    const gone = page.locator('.ed-tree .ed-root-gone');
    await expect(gone).toBeVisible({ timeout: 15000 });
    renameSync(root + '-away', root);
    await page.locator('.ed-explorer .ed-head-refresh').click();
    await expect(row(page, join(root, 'a.txt'))).toBeVisible();
    await expect(gone).toHaveCount(0);
  });

  test('UQF-64: 읽을 수 없는 하위 폴더는 펼친 자리에 까닭을 보인다', async ({ page, request }) => {
    const root = mkRoot('locked');
    const dir = join(root, 'sub');
    denyRead(dir);
    try {
      test.skip(!readIsDenied(dir), '이 계정은 읽기 거부를 지나친다');
      await enterExplorer(page, request, root);
      await row(page, dir).click();
      const why = page.locator('.ed-tree .ed-tree-err');
      await expect(why).toContainText(await text(page, 'editor.fs_err_msg.permission_denied'));
      await expect(why).not.toContainText('permission_denied');
      await expect(page.locator('.ed-tree .ed-root-gone')).toHaveCount(0);
    } finally {
      allowAgain(dir);
    }
  });
});

test.describe('FR-UQF-65 — 탐색기의 키와 이동', () => {
  test('UQF-65: → 는 첫 자식으로, ← 는 부모로 간다', async ({ page, request }) => {
    const root = mkRoot('arrows');
    await enterExplorer(page, request, root);
    await tree(page).focus();
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => sel(page)).toBe(join(root, 'sub'));
    await page.keyboard.press('ArrowRight');
    await expect(row(page, join(root, 'sub', 'inner.txt'))).toBeVisible();
    expect(await sel(page)).toBe(join(root, 'sub'));
    await page.keyboard.press('ArrowRight');
    expect(await sel(page)).toBe(join(root, 'sub', 'deep'));
    await page.keyboard.press('ArrowLeft');
    expect(await sel(page)).toBe(join(root, 'sub'));
    await page.keyboard.press('ArrowLeft');
    await expect(row(page, join(root, 'sub', 'inner.txt'))).toHaveCount(0);
    await page.keyboard.press('ArrowLeft');
    expect(await sel(page)).toBe(join(root, 'sub'));
  });

  test('UQF-65: Home·End·글자로 옮긴다', async ({ page, request }) => {
    const root = mkRoot('jump');
    await enterExplorer(page, request, root);
    await tree(page).focus();
    await page.keyboard.press('End');
    await expect.poll(() => sel(page)).toBe(join(root, 'beta.txt'));
    await page.keyboard.press('Home');
    expect(await sel(page)).toBe(join(root, 'sub'));
    await page.keyboard.press('b');
    expect(await sel(page)).toBe(join(root, 'b.txt'));
    await page.keyboard.press('b');
    expect(await sel(page)).toBe(join(root, 'beta.txt'));
    await page.keyboard.press('b');
    expect(await sel(page)).toBe(join(root, 'b.txt'));
    await page.keyboard.press('z');
    expect(await sel(page)).toBe(join(root, 'b.txt'));
  });

  test('UQF-65: Shift+↑↓ 는 시작한 행부터 넓히고 좁힌다', async ({ page, request }) => {
    const root = mkRoot('range');
    const [a, b, beta] = ['a.txt', 'b.txt', 'beta.txt'].map((n) => join(root, n));
    await enterExplorer(page, request, root);
    await pick(page, a);
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    expect((await picked(page)).set.sort()).toEqual([a, b, beta]);
    await page.keyboard.press('Shift+ArrowUp');
    expect((await picked(page)).set.sort()).toEqual([a, b]);
    await page.keyboard.press('Shift+ArrowUp');
    await page.keyboard.press('Shift+ArrowUp');
    expect((await picked(page)).set.sort()).toEqual([a, join(root, 'sub')]);
    await page.keyboard.press('ArrowDown');
    expect((await picked(page)).set.length).toBe(1);
  });

  test('UQF-65: 잘라낸 항목은 흐려지고, 붙이거나 다른 것을 복사하면 돌아온다', async ({ page, request }) => {
    const root = mkRoot('cut');
    const a = join(root, 'a.txt');
    await enterExplorer(page, request, root);
    await pick(page, a);
    await page.keyboard.press('ControlOrMeta+KeyX');
    await expect(row(page, a)).toHaveClass(/\bed-cut\b/);
    await expect(row(page, join(root, 'b.txt'))).not.toHaveClass(/\bed-cut\b/);
    await page.keyboard.press('ControlOrMeta+KeyC');
    await expect(row(page, a)).not.toHaveClass(/\bed-cut\b/);
    await page.keyboard.press('ControlOrMeta+KeyX');
    await row(page, join(root, 'sub')).click();
    await page.keyboard.press('ControlOrMeta+KeyV');
    await expect(row(page, join(root, 'sub', 'a.txt'))).toBeVisible();
    await expect(row(page, join(root, 'sub', 'a.txt'))).not.toHaveClass(/\bed-cut\b/);
  });

  test('UQF-65: 이름 변경이 실패하면 치던 이름이 남고, 고쳐서 다시 할 수 있다', async ({ page, request }) => {
    const root = mkRoot('rename');
    await enterExplorer(page, request, root);
    await pick(page, join(root, 'a.txt'));
    await page.keyboard.press('F2');
    await input(page).fill('b.txt');
    await input(page).press('Enter');
    await expect(page.locator('.ed-op-err')).toContainText(await text(page, 'editor.fs_err_msg.exists'));
    await expect(input(page)).toHaveValue('b.txt');
    await expect(input(page)).toBeFocused();
    await input(page).press('Enter');
    await expect(page.locator('.ed-op-err')).toBeVisible();
    await expect(input(page)).toHaveValue('b.txt');
    await input(page).fill('c.txt');
    await input(page).press('Enter');
    await expect(row(page, join(root, 'c.txt'))).toBeVisible();
    await expect(input(page)).toHaveCount(0);
    expect(existsSync(join(root, 'a.txt'))).toBe(false);
    expect(readFileSync(join(root, 'b.txt'), 'utf8')).toBe('B\n');
  });

  test('UQF-65: 끌어 옮기기 충돌은 어느 폴더인지 말한다', async ({ page, request }) => {
    const root = mkRoot('drag');
    writeFileSync(join(root, 'sub', 'a.txt'), 'other\n');
    writeFileSync(join(root, 'sub', 'b.txt'), 'other\n');
    await enterExplorer(page, request, root);
    const why = await text(page, 'editor.move_exists', { dir: 'sub' });
    await row(page, join(root, 'a.txt')).dragTo(row(page, join(root, 'sub')));
    await expect(page.locator('.ed-op-err')).toContainText(why);
    await pick(page, join(root, 'a.txt'));
    await page.keyboard.press('Shift+ArrowDown');
    await row(page, join(root, 'b.txt')).dragTo(row(page, join(root, 'sub')));
    await expect(page.locator('.ed-op-err')).toContainText(why);
    expect(readFileSync(join(root, 'a.txt'), 'utf8')).toBe('A\n');
  });
});
