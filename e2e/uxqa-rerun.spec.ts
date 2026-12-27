import { execFileSync } from 'child_process';
import { mkdtempSync, writeFileSync } from 'fs';
import { join } from 'path';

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
