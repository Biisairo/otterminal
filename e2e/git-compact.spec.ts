import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

import { Page } from '@playwright/test';

import { test, expect, rmTree, switchToEditorRoot, gotoWithEditors } from './fixtures';
import { TMP, realPath } from './osenv';

const j = (...p: string[]) => path.join(...p);
const git = (d: string, ...a: string[]) => execFileSync('git', ['-C', d, ...a], { stdio: 'ignore' });
const N = 60;
const body = (edit: Record<number, string> = {}) =>
  Array.from({ length: N }, (_, i) => edit[i + 1] ?? 'row' + (i + 1)).join('\n') + '\n';
const FOLD_KEY = 'gitDiffHideUnchanged';

const repos: string[] = [];
test.afterAll(() => { for (const d of repos) rmTree(d) });

function mkRepo(): string {
  const d = realPath(fs.mkdtempSync(j(TMP, 'otter-gcp-')));
  repos.push(d);
  git(d, 'init', '-q', '-b', 'main', '.');
  git(d, 'config', 'user.name', 'Fixture');
  git(d, 'config', 'user.email', 'fixture@example.invalid');
  git(d, 'config', 'commit.gpgsign', 'false');
  fs.writeFileSync(j(d, 'b.txt'), body());
  git(d, 'add', '-A');
  git(d, 'commit', '-qm', 'init');
  fs.writeFileSync(j(d, 'b.txt'), body({ 30: 'B-CHANGED' }));
  return d;
}

const diffEl = (page: Page, sel: string) => page.locator(`#area .ed-area .git-view.git-diff ${sel}`);

async function openDiff(page: Page, request: import('@playwright/test').APIRequestContext, repo: string) {
  const r = await request.post('/api/editors/add', { data: { path: repo } });
  expect(r.ok(), await r.text()).toBeTruthy();
  await gotoWithEditors(page);
  await switchToEditorRoot(page, repo);
  const row = page.locator('#area .ed-side .git-view.git-changes .git-group[data-group="working"] .git-file[data-path="b.txt"]');
  await expect(row).toBeVisible({ timeout: 10000 });
  await row.click();
  await expect(diffEl(page, '.git-diff-path')).toHaveText('b.txt');
  await expect(diffEl(page, '.git-diff-side-mod .cm-changedLine').first()).toBeVisible({ timeout: 10000 });
}

test('TC-GCP-1: 접기 선택이 없으면 Diff 는 접힌 채 열린다 (FR-GCP-1)', async ({ page, request }) => {
  const repo = mkRepo();
  await page.addInitScript((k) => localStorage.removeItem(k), FOLD_KEY);
  await openDiff(page, request, repo);
  await expect(diffEl(page, '.git-diff-fold input')).toBeChecked();
  await expect(diffEl(page, '.cm-collapsedLines').first()).toBeVisible({ timeout: 10000 });
});

test('TC-GCP-2: 끈 선택이 저장돼 있으면 접지 않는다 (FR-GCP-2)', async ({ page, request }) => {
  const repo = mkRepo();
  await page.addInitScript((k) => localStorage.setItem(k, '0'), FOLD_KEY);
  await openDiff(page, request, repo);
  await expect(diffEl(page, '.git-diff-fold input')).not.toBeChecked();
  await expect(diffEl(page, '.git-diff-side-mod .cm-line').filter({ hasText: /^row1$/ })).toHaveCount(1);
  await expect(diffEl(page, '.cm-collapsedLines')).toHaveCount(0);
});
