import { execFileSync } from 'child_process';
import { mkdtempSync, writeFileSync } from 'fs';
import { join } from 'path';

import AxeBuilder from '@axe-core/playwright';
import { Page } from '@playwright/test';

import { test, expect, waitForInit, waitSettled, openGit, rmTree } from './fixtures';
import { TMP, realPath } from './osenv';

const dirs: string[] = [];
test.afterAll(() => { for (const d of dirs) rmTree(d) });

function repoWith(tag: string, files: Record<string, string>) {
  const dir = realPath(mkdtempSync(join(TMP, 'otter-rerun-' + tag + '-')));
  dirs.push(dir);
  const git = (...args: string[]) => execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe' });
  git('init', '-q', '-b', 'main', '.');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body);
  git('add', '-A');
  git('commit', '-qm', 'init');
  return dir;
}

const changeRow = (page: Page, name: string) =>
  page.locator(`#area .ed-side .git-group[data-group="working"] .git-file[data-path="${name}"]`);
const openFile = (page: Page, path: string) => page.evaluate((p) =>
  (window as any).app.testing.edOpenFile(p, { pin: true }), path);

test('FR-UQF-56: 잠든 탭의 파일이 밖에서 바뀐 뒤 Diff 를 열면 지금 내용이 보인다', async ({ page }) => {
  const dir = repoWith('sleep', { 'a.txt': 'one\n', 'b.txt': 'other\n' });
  await waitForInit(page, { clearLocalStorage: true });
  await openGit(page, dir);
  await openFile(page, join(dir, 'a.txt'));
  await expect(page.locator('.cm-content:visible').first()).toContainText('one');
  await openFile(page, join(dir, 'b.txt'));
  await expect.poll(() => page.evaluate((p) =>
    [...(window as any).app.testing.edDocs.get(p).views].every((v: any) => v.asleep === true),
  join(dir, 'a.txt')), { timeout: 15000 }).toBe(true);
  writeFileSync(join(dir, 'a.txt'), 'one\nfromoutside\n');
  await changeRow(page, 'a.txt').click();
  await expect(page.locator('.git-diff .cm-content:visible').last()).toContainText('fromoutside');
});

test('FR-UQF-83: 서브모듈이 없으면 되돌리기 확인창이 서브모듈을 말하지 않는다', async ({ page }) => {
  const dir = repoWith('sub', { 'a.txt': 'one\n' });
  writeFileSync(join(dir, 'a.txt'), 'two\n');
  await waitForInit(page, { clearLocalStorage: true });
  await openGit(page, dir);
  const row = changeRow(page, 'a.txt');
  await row.hover();
  await row.locator('.git-file-act[data-act="discard"]').click();
  const box = page.locator('#git-confirm .gc-box');
  await expect(box).toContainText('a.txt');
  await expect(box).not.toContainText('서브모듈');
});

test('FR-UQF-6: 활성 탭을 다시 눌러도 터미널에 입력되고 Backspace 가 탭을 닫지 않는다', async ({ page }) => {
  await waitForInit(page, { clearLocalStorage: true });
  await page.locator('#area .pn-tab-add').first().click();
  const tabs = page.locator('#area .pn.focused .pn-tab');
  await expect(tabs).toHaveCount(2);
  await waitSettled(page);
  await tabs.nth(1).click({ position: { x: 10, y: 12 } });
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('.xterm'))).toBe(true);
  await page.keyboard.press('Backspace');
  await page.keyboard.type('echo tab-$((2+3))');
  await page.keyboard.press('Enter');
  await expect(page.locator('#area .pn.focused .xterm-rows')).toContainText('tab-5');
  await expect(tabs).toHaveCount(2);
});

test('FR-UQF-17: 닫은 창을 되돌릴 때 그사이 다시 연 파일의 탭은 하나이고 고치던 글이 남는다', async ({ page }) => {
  await waitForInit(page, { clearLocalStorage: true });
  const memo = async () => {
    await page.keyboard.press('Control+Shift+Digit2');
    await page.locator('.ed-notes').click();
    await expect(page.locator('.ed-notes')).toHaveClass(/active/);
  };
  const open = (name: string) => page.evaluate(async (n) => {
    const a = (window as any).app;
    const path = a.testing.edNotes() + '/' + n;
    await fetch('/api/file/write', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path, content: 'base' }) });
    await a.testing.edOpenFile(path, { pin: true });
  }, name);
  const tabs = page.locator('#area .pn-tab');
  await memo();
  await open('twin-a.md');
  await open('twin-b.md');
  await expect(tabs).toHaveCount(2);
  await page.keyboard.press('Control+Shift+D');
  await expect(page.locator('.win-undo-toast')).toBeVisible();
  await memo();
  await expect(tabs).toHaveCount(0);
  await page.evaluate(() => {
    const a = (window as any).app;
    return a.testing.edOpenFile(a.testing.edNotes() + '/twin-a.md', { pin: true });
  });
  await page.locator('.file-editor.vis .cm-content').click();
  await page.keyboard.type('EDIT');
  await page.locator('.win-undo-toast .toast-act').click();
  await expect(tabs).toHaveCount(2);
  const a = tabs.filter({ hasText: 'twin-a.md' });
  await expect(a).toHaveCount(1);
  await expect(a).toContainText('●');
  await a.click();
  await expect(page.locator('.file-editor.vis .cm-content')).toContainText('EDIT');
});

test('FR-UQF-122: 커밋하지 않은 변경이 있어도 빈 결과는 걸린 필터와 지우기를 보인다', async ({ page }) => {
  const dir = repoWith('filter', { 'a.txt': 'one\n' });
  writeFileSync(join(dir, 'a.txt'), 'two\n');
  await waitForInit(page, { clearLocalStorage: true });
  await openGit(page, dir);
  await page.evaluate(() => (window as any).app.gitPanel.selection.openView('history'));
  const hist = page.locator('#area .pn-body .git-view.git-history');
  const commits = hist.locator('.git-hist-row:not(.uncommitted)');
  await expect(commits).toHaveCount(1);
  await expect(hist.locator('.git-hist-row.uncommitted')).toHaveCount(1);
  await expect(hist.locator('.git-hist-empty')).toHaveCount(0);
  await hist.locator('.git-hist-opts').click();
  await page.locator('.git-hist-optsmenu .git-hist-f[data-f="until"]').fill('2001-02-03');
  await page.locator('.git-hist-apply').click();
  const empty = hist.locator('.git-hist-empty');
  await expect(empty).toContainText('2001-02-03');
  await expect(hist.locator('.git-hist-row.uncommitted')).toHaveCount(1);
  await empty.locator('button').click();
  await expect(commits).toHaveCount(1);
  await expect(empty).toHaveCount(0);
});

test('FR-UQF-127: 틀린 브랜치 이름은 무엇을 고칠지 화면의 말로 알린다', async ({ page }) => {
  const dir = repoWith('refname', { 'a.txt': 'one\n' });
  await waitForInit(page, { clearLocalStorage: true });
  await openGit(page, dir);
  await page.evaluate(() => { (window as any).GitBranches.rename((window as any).app.gitPanel, { short: 'main' }) });
  const box = page.locator('#git-br-rename');
  for (const name of ['bad..name', 'a b', '-x']) {
    await box.locator('.gbr-name').fill(name);
    await expect(box.locator('.gbr-why')).toHaveText(/^브랜치 이름으로 쓸 수 없습니다/);
    await expect(box.locator('.gbr-go')).toBeDisabled();
  }
});

test('FR-UQF-234: 가장자리 표시의 두 슬라이더는 이름이 있다', async ({ page }) => {
  await waitForInit(page, { clearLocalStorage: true });
  await page.evaluate(() => (window as any).app.settings._openSettings('display'));
  await expect(page.locator('#ds-focusedge')).toHaveAccessibleName('포커스 잃은 창 표시');
  await expect(page.locator('#ds-attnedge')).toHaveAccessibleName('알림 가장자리 점멸');
  const { violations } = await new AxeBuilder({ page }).include('#panel-display').withRules(['label-title-only']).analyze();
  expect(violations.flatMap((v) => v.nodes.map((n) => n.html))).toEqual([]);
});
