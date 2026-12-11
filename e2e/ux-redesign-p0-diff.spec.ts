import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

import { test, expect, rmTree, switchToEditorRoot, gotoWithEditors } from './fixtures';
import { TMP, realPath } from './osenv';

const j = (...p: string[]) => path.join(...p);
const git = (d: string, ...a: string[]) => execFileSync('git', ['-C', d, ...a], { stdio: 'ignore' });
const N = 300;
const body = (edit: Record<number, string> = {}) =>
  Array.from({ length: N }, (_, i) => edit[i + 1] ?? 'row' + (i + 1)).join('\n') + '\n';

const repos: string[] = [];
test.afterAll(() => { for (const d of repos) rmTree(d) });

test('TC-UXR-5: Diff 를 처음 열면 첫 변경이 화면 안에 있다 (UX-13)', async ({ page, request }) => {
  const d = realPath(fs.mkdtempSync(j(TMP, 'otter-uxr-diff-')));
  repos.push(d);
  git(d, 'init', '-q', '-b', 'main', '.');
  git(d, 'config', 'user.name', 'Fixture');
  git(d, 'config', 'user.email', 'fixture@example.invalid');
  git(d, 'config', 'commit.gpgsign', 'false');
  fs.writeFileSync(j(d, 'b.txt'), body());
  git(d, 'add', '-A');
  git(d, 'commit', '-qm', 'init');
  fs.writeFileSync(j(d, 'b.txt'), body({ 280: 'B-CHANGED' }));
  const r = await request.post('/api/editors/add', { data: { path: d } });
  expect(r.ok(), await r.text()).toBeTruthy();
  await page.addInitScript(() => localStorage.setItem('gitDiffHideUnchanged', '0'));
  await gotoWithEditors(page);
  await switchToEditorRoot(page, d);
  const row = page.locator('#area .ed-side .git-view.git-changes .git-group[data-group="working"] .git-file[data-path="b.txt"]');
  await expect(row).toBeVisible({ timeout: 10000 });
  await row.click();
  const diff = page.locator('#area .ed-area .git-view.git-diff');
  await expect(diff.locator('.git-diff-path')).toHaveText('b.txt');
  const box = diff.locator('.git-diff-fold input');
  await expect(box).toBeVisible();
  expect(await box.isChecked()).toBe(false);
  const target = diff.locator('.git-diff-side-mod .cm-line').filter({ hasText: /^B-CHANGED$/ });
  await expect(target).toBeInViewport({ timeout: 10000 });
});
