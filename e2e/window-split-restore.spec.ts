import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import * as path from 'path';

import { APIRequestContext, Page } from '@playwright/test';

import { test, expect, waitForInit, openGit, clickGitView, gitFixture, cleanGitFixture } from './fixtures';
import { TMP, cssPath, realPath, tmpPath } from './osenv';

const FIXTURES = tmpPath('otter-git-fx-wsr-' + process.pid);
test.beforeAll(() => { gitFixture(FIXTURES) });
test.afterAll(() => { cleanGitFixture(FIXTURES) });
const fx = (name: string) => realPath(path.join(FIXTURES, name));

const top = (page: Page) => page.locator('#window-name');
const SEP = ' › ';

function makeRepo(prefix: string) {
  const dir = mkdtempSync(path.join(TMP, prefix));
  execFileSync('git', ['init', '-q', dir]);
  mkdirSync(path.join(dir, 'src'));
  writeFileSync(path.join(dir, 'src', 'a.txt'), 'x');
  return dir;
}

async function pin(request: APIRequestContext, p: string) {
  const r = await request.post('/api/git/repos/pin', { data: { path: p } });
  expect(r.ok(), `pin 실패: ${await r.text()}`).toBeTruthy();
  return (await r.json()).root as string;
}

const rootName = (page: Page, root: string) =>
  page.evaluate((r) => (window as any).app.editor.edName(r), root);

test.describe('상단 표시줄 — 이동 경로 (WINDOW_SPLIT_RESTORE FR-WSR-10)', () => {
  test('TC-WSR-10: Repo 창의 편집기 탭은 루트 이름 › 루트 안 경로 조각이다', async ({ page, request }) => {
    const root = await pin(request, makeRepo('otter-wsr10-'));
    await waitForInit(page);
    await openGit(page, root);
    await page.evaluate((f) => (window as any).app.testing.edOpenFile(f), path.join(root, 'src', 'a.txt'));
    const want = [await rootName(page, root), 'src', 'a.txt'].join(SEP);
    await expect(top(page)).toHaveText(want, { timeout: 15000 });
    await expect(top(page)).toHaveAttribute('title', want);
    await expect(top(page).locator('.tt-sep')).toHaveCount(2);
  });

  test('TC-WSR-11: Repo 창의 Git 뷰 탭은 루트 이름 › 뷰 이름이다', async ({ page }) => {
    const root = fx('basic');
    await waitForInit(page);
    await openGit(page, root);
    await clickGitView(page, 'history');
    const want = await page.evaluate(() => {
      const a = (window as any).app;
      const w = a.tool.life.aw();
      return a.editor.edName(a.editor.edRootOf(w)) + ' › ' + a.renderer._rWinTab(w);
    });
    expect(want).toMatch(/ › \S/);
    await expect(top(page)).toHaveText(want, { timeout: 15000 });
  });

  test('TC-WSR-12: Repo 창의 Diff 탭은 루트 › 경로 조각 · 비교 축이다', async ({ page }) => {
    const root = fx('basic');
    await waitForInit(page);
    await openGit(page, root);
    await page.locator(`#area .ed-side .git-view.git-changes .git-group[data-group="working"] .git-file[data-path="${cssPath('tracked.txt')}"]`).click();
    await expect(page.locator('#area .pn-body .git-view.git-diff')).toBeVisible({ timeout: 20000 });
    const want = await page.evaluate((r) => {
      const a = (window as any).app;
      return a.editor.edName(r) + ' › tracked.txt · ' + (window as any).eval('GIT_AXIS_LABEL')['worktree-index'];
    }, root);
    await expect(top(page)).toHaveText(want, { timeout: 15000 });
  });

  test('TC-WSR-13: 일반 창의 터미널 탭은 종전대로 창 이름 · 탭 이름이다', async ({ page }) => {
    await waitForInit(page);
    await expect.poll(() => page.evaluate(() => {
      const a = (window as any).app;
      const w = a.tool.life.aw();
      const want = a.renderer._rWinName(w) + ' · ' + a.renderer._rWinTab(w);
      return document.getElementById('window-name')!.textContent === want;
    })).toBe(true);
    await expect(top(page)).not.toContainText('›');
  });
});
