import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

import { Page } from '@playwright/test';

import {
  test, expect, rmTree, enterDocRoot, openDocFile, makeDocDirty, addEditorRoot, waitForInit, switchToEditorRoot,
} from './fixtures';
import { TMP, realPath } from './osenv';

let BASE = '';
test.beforeAll(() => { BASE = realPath(mkdtempSync(join(TMP, 'otter-uqf-ed-'))) });
test.afterAll(() => { rmTree(BASE) });

const text = (page: Page, key: string, params: Record<string, unknown> = {}) =>
  page.evaluate(([k, p]) => (window as any).t(k, p), [key, params] as const);

async function setLeave(page: Page, on: boolean) {
  await page.evaluate((v) => { (window as any).confirmLeave = v }, on);
}

function guardFires(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const ev = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(ev);
    return ev.defaultPrevented;
  });
}

test.describe('FR-UQF-47 — 끊긴 동안의 내부 새로고침', () => {
  test('UQF-47: 저장소 탭과 미저장 편집이 남고, 다시 연결되면 목록을 다시 받는다', async ({ page, context, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'off');
    await openDocFile(page, root);
    await makeDocDirty(page);
    const repoTab = page.locator('.sb-tab[data-panel="repo"]');
    await expect(repoTab).toBeVisible();

    await context.setOffline(true);
    await expect(page.locator('#conn-band')).toBeVisible({ timeout: 10000 });
    await page.keyboard.press('Control+Shift+KeyK');
    await page.evaluate(() => (window as any).app.wsSync.reload.softReload());
    await expect(repoTab).toBeVisible();

    const asked = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/editors' && r.ok(), { timeout: 30000 });
    await context.setOffline(false);
    await expect(page.locator('#conn-band')).toBeHidden({ timeout: 30000 });
    await asked;
    await expect(repoTab).toBeVisible();
    expect(await page.evaluate(() => (window as any).app.editor.sync.edAnyDirty())).toBe(true);
  });
});

test.describe('FR-UQF-48 — 저장하지 않은 편집의 떠남 확인', () => {
  test('UQF-48: 스위치가 꺼져 있어도 편집이 있을 때만 묻고, 저장하면 묻지 않는다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'leave');
    await openDocFile(page, root);
    await setLeave(page, false);
    expect(await guardFires(page)).toBe(false);
    await makeDocDirty(page, 'SAVED');
    expect(await guardFires(page)).toBe(true);
    await page.keyboard.press('ControlOrMeta+KeyS');
    await expect.poll(() => readFileSync(join(root, 'doc.md'), 'utf8').slice(0, 5), { timeout: 15000 }).toBe('SAVED');
    await expect.poll(() => guardFires(page)).toBe(false);
  });

  test('UQF-48: 실제 새로고침에서 브라우저 확인이 뜨고, 취소하면 편집이 남는다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'reload');
    await openDocFile(page, root);
    await setLeave(page, false);
    await page.locator('.file-editor .cm-content').first().click();
    await page.keyboard.type('KEEP');
    const asked: string[] = [];
    page.on('dialog', (d) => { asked.push(d.type()); void d.dismiss() });
    await page.evaluate(() => { setTimeout(() => location.reload(), 0) });
    await expect.poll(() => asked, { timeout: 10000 }).toEqual(['beforeunload']);
    expect(await page.evaluate(() => (window as any).app.editor.sync.edAnyDirty())).toBe(true);
  });
});

test.describe('NFR-UQF-3 — 끊긴 상태의 저장', () => {
  test('UQF-48: 저장이 실패하면 까닭과 다음에 할 일을 말하고 편집은 남는다', async ({ page, context, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'offsave');
    await openDocFile(page, root);
    await makeDocDirty(page, 'LATER');
    await context.setOffline(true);
    await page.keyboard.press('ControlOrMeta+KeyS');
    await expect(page.locator('.file-editor .fe-note').first())
      .toContainText(await text(page, 'editor.save_offline', { what: await text(page, 'core.file_save_fail') }), { timeout: 10000 });
    expect(await page.evaluate(() => (window as any).app.editor.sync.edAnyDirty())).toBe(true);
    await context.setOffline(false);
    await expect(page.locator('#conn-band')).toBeHidden({ timeout: 30000 });
    await page.keyboard.press('ControlOrMeta+KeyS');
    await expect.poll(() => readFileSync(join(root, 'doc.md'), 'utf8').slice(0, 5), { timeout: 15000 }).toBe('LATER');
  });
});

async function enterFiles(page: Page, request: any, name: string, files: Record<string, string>) {
  const dir = join(BASE, name);
  mkdirSync(dir, { recursive: true });
  for (const [f, body] of Object.entries(files)) {
    mkdirSync(join(dir, f, '..'), { recursive: true });
    writeFileSync(join(dir, f), body);
  }
  const root = await addEditorRoot(request, dir);
  await waitForInit(page);
  await switchToEditorRoot(page, root);
  return root;
}

const openFile = async (page: Page, path: string) => {
  await page.evaluate((p) => (window as any).app.testing.edOpenFile(p, { pin: true }), path);
  await expect(page.locator('.file-editor .cm-content').first()).toBeVisible({ timeout: 30000 });
};
const body = (page: Page) => page.locator('.file-editor .cm-content').first();
const panel = (page: Page) => page.locator('.ed-find.vis');
const rows = (page: Page) => panel(page).locator('.ed-find-row');
const cursorLine = (page: Page) => page.evaluate(() => {
  const v = (window as any).app.editor.search._edActiveEditor()._view;
  return v.state.doc.lineAt(v.state.selection.main.from).number;
});

test.describe('FR-UQF-49·50 — 파일 찾기 패널과 포커스', () => {
  test('UQF-49: 빠른 열기로 처음 여는 파일은 곧바로 칠 수 있다', async ({ page, request }) => {
    await enterFiles(page, request, 'focus', { 'a.txt': 'aaa\n', 'b.txt': 'bbb\n' });
    await page.keyboard.press('ControlOrMeta+KeyP');
    await expect(panel(page)).toBeVisible();
    await page.keyboard.type('b.txt');
    await expect(rows(page)).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(body(page)).toBeFocused({ timeout: 15000 });
    await page.keyboard.type('Q');
    await expect(body(page)).toContainText('Qbbb');
  });

  test('UQF-50: Esc 로 닫으면 편집기로 돌아가고, Tab 은 패널 안에 머문다', async ({ page, request }) => {
    const root = await enterFiles(page, request, 'esc', { 'a.txt': 'aaa\n' });
    await openFile(page, join(root, 'a.txt'));
    await body(page).click();
    for (const key of ['ControlOrMeta+KeyP', 'ControlOrMeta+Shift+KeyF']) {
      await page.keyboard.press(key);
      await expect(panel(page).locator('.ed-find-q')).toBeFocused();
      await expect(panel(page).locator('[role="dialog"]')).toHaveAttribute('aria-label', /.+/);
      for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement!.closest('.ed-find'))).toBe(true);
      await page.keyboard.press('Escape');
      await expect(page.locator('.ed-find.vis')).toHaveCount(0);
      await expect(body(page)).toBeFocused();
    }
    await page.keyboard.press('ControlOrMeta+KeyP');
    await expect(panel(page)).toBeVisible();
  });
});

test.describe('FR-UQF-53 — 파일 안 찾기의 자리', () => {
  const lines = Array.from({ length: 300 }, (_, i) => (i % 50 === 0 ? 'needle' : 'line') + ' ' + (i + 1)).join('\n') + '\n';

  async function at(page: Page, request: any, name: string, line: number) {
    const root = await enterFiles(page, request, name, { 'n.txt': lines });
    await openFile(page, join(root, 'n.txt'));
    await body(page).click();
    await page.keyboard.press('Control+KeyG');
    await page.keyboard.type(String(line));
    await page.keyboard.press('Enter');
    await expect.poll(() => cursorLine(page)).toBe(line);
    await page.keyboard.press('ControlOrMeta+KeyF');
    await page.keyboard.type('needle');
  }

  test('UQF-53: 커서 뒤의 첫 일치에서 시작하고, Esc 뒤 그 자리를 고친다', async ({ page, request }) => {
    await at(page, request, 'find', 220);
    const count = page.locator('.fe-find-count').first();
    await expect(count).toHaveText('6/6');
    await expect(page.locator('.cm-line', { hasText: 'needle 251' })).toBeVisible();
    await page.keyboard.press('Shift+Enter');
    await expect(count).toHaveText('5/6');
    await page.keyboard.press('Escape');
    await expect(body(page)).toBeFocused();
    expect(await cursorLine(page)).toBe(201);
    await page.keyboard.type('X');
    await expect(page.locator('.cm-line', { hasText: 'X 201' })).toBeVisible();
  });

  test('UQF-53: 뒤에 일치가 없으면 처음으로 감고, 못 찾으면 커서를 옮기지 않는다', async ({ page, request }) => {
    await at(page, request, 'wrap', 290);
    const count = page.locator('.fe-find-count').first();
    await expect(count).toHaveText('1/6');
    await page.keyboard.type('zzz');
    await expect(count).toHaveText(await text(page, 'editor.find_none'));
    await page.keyboard.press('Escape');
    expect(await cursorLine(page)).toBe(290);
  });
});

test.describe('FR-UQF-59·60 — 찾기 결과', () => {
  test('UQF-59: 흐린 일치·최근 파일·정렬·강조', async ({ page, request }) => {
    const many: Record<string, string> = { 'foo-file.ts': 'x\n', 'other.ts': 'x\n' };
    for (let i = 0; i < 40; i++) many['m/m' + String(i).padStart(2, '0') + '.txt'] = 'one\nhay NEEDLE hay\nneedle\n';
    const root = await enterFiles(page, request, 'scan', many);
    await openFile(page, join(root, 'other.ts'));
    await openFile(page, join(root, 'm/m03.txt'));
    await page.keyboard.press('ControlOrMeta+KeyP');
    await expect(rows(page).first()).toContainText('other.ts');
    await page.keyboard.type('foofile');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('foo-file.ts');
    expect((await rows(page).first().locator('mark').allTextContents()).join('')).toBe('foofile');
    await page.keyboard.press('Escape');
    await page.keyboard.press('ControlOrMeta+Shift+KeyF');
    await page.keyboard.type('needle');
    await expect(rows(page)).toHaveCount(80);
    const got = await rows(page).locator('.ed-find-path').allTextContents();
    expect(got).toEqual([...got].sort());
    await expect(rows(page).first().locator('mark')).toHaveText('NEEDLE');
  });

  test('UQF-60: 다시 열면 찾을 말과 필터가 함께 남고, 필터 때문에 없으면 그렇게 말한다', async ({ page, request }) => {
    await enterFiles(page, request, 'glob', { 'a.txt': 'foo\n' });
    await page.keyboard.press('ControlOrMeta+Shift+KeyF');
    await page.keyboard.type('foo');
    await expect(rows(page)).toHaveCount(1);
    await panel(page).locator('.ed-find-glob').fill('*.zzz');
    await expect(panel(page).locator('.ed-find-note')).toHaveText(await text(page, 'editor.search_empty_glob', { glob: '*.zzz' }));
    await page.keyboard.press('Escape');
    await page.keyboard.press('ControlOrMeta+Shift+KeyF');
    const q = panel(page).locator('.ed-find-q');
    await expect(q).toHaveValue('foo');
    expect(await q.evaluate((e: HTMLInputElement) => e.selectionEnd! - e.selectionStart!)).toBe(3);
    await expect(panel(page).locator('.ed-find-glob')).toHaveValue('*.zzz');
    await expect(panel(page).locator('.ed-find-note')).toContainText('*.zzz');
  });
});
