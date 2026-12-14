import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import * as path from 'path';

import { APIRequestContext, Page } from '@playwright/test';

import { test, expect, waitForInit, waitSettled, nextFrames, openGit, clickGitView, gitFixture, cleanGitFixture, stubTopic } from './fixtures';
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

const VIEW = { width: 412, height: 839 };
const TABS = ['windows', 'repo', 'chat', 'agents'];
const mobile = (page: Page) => waitForInit(page, { mode: 'mobile', viewport: VIEW, clearOnFirstLoad: 'mBottomTab' });
const bar = (page: Page) => page.locator('#m-bottom-bar');
const btn = (page: Page, id: string) => page.locator('#m-bottom-bar .m-bb-btn[data-m-tab="' + id + '"]');
const activeTab = (page: Page) => page.evaluate(() => {
  const b = document.querySelector('#m-bottom-bar .m-bb-btn.active') as HTMLElement | null;
  return b ? b.dataset.mTab : '';
});

async function mockChat(page: Page) {
  const st = {
    me: { id: 'me', label: 'mac/User' }, helper: false,
    rooms: [{ id: 'r1', kind: 'group', name: 'ops', purpose: '', joined: true, members: 2, people: [] }],
    online: { nodes: [], participants: [] },
  };
  await stubTopic(page, 'chat', () => st);
  await page.route('**/api/chat**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(st) }));
}

async function simulateKeyboard(page: Page, kb: number) {
  await page.evaluate((h) => {
    const vv = window.visualViewport!;
    const base = (window as any).__vvBase ?? (((window as any).__vvBase = vv.height));
    Object.defineProperty(vv, 'height', { get: () => base - h, configurable: true });
    Object.defineProperty(vv, 'offsetTop', { get: () => 0, configurable: true });
    vv.dispatchEvent(new Event('resize'));
  }, kb);
}

async function restoreViewport(page: Page) {
  await page.evaluate(() => {
    const vv = window.visualViewport!;
    delete (vv as unknown as Record<string, unknown>).height;
    delete (vv as unknown as Record<string, unknown>).offsetTop;
    vv.dispatchEvent(new Event('resize'));
  });
}

test.describe('모바일 아래 막대 (WINDOW_SPLIT_RESTORE FR-WSR-20~27)', () => {
  test('TC-WSR-20 (FR-WSR-20·23): 네 칸, 처음에는 고른 칸이 없고, 상단바에 에이전트·☰ 단추가 없고 알림은 에이전트 배지로 보인다', async ({ page }) => {
    await mobile(page);
    await expect(bar(page)).toBeVisible();
    const ids = await page.evaluate(() => [...document.querySelectorAll('#m-bottom-bar .m-bb-btn')].map((e) => (e as HTMLElement).dataset.mTab));
    expect(ids).toEqual(TABS);
    expect(await activeTab(page)).toBe('');
    const h = await bar(page).evaluate((el) => el.getBoundingClientRect().height);
    expect(h).toBeGreaterThanOrEqual(48);
    await expect(page.locator('#m-act-btn')).toHaveCount(0);
    await expect(page.locator('#m-drawer-toggle')).toHaveCount(0);

    const tabsW = () => page.locator('#area .pn.focused .pn-tabs').evaluate((el) => Math.round(el.getBoundingClientRect().width));
    const before = await tabsW();
    await page.evaluate(() => {
      const a = (window as any).app;
      a.testing.attn.set(a.testing.focusedTerminal().id, { reason: 'e2e' });
      a.testing.attnRefresh();
    });
    await expect(btn(page, 'agents').locator('.m-bb-badge')).toHaveText('1');
    await expect(page.locator('#attn-badge')).toBeHidden();
    expect(await tabsW()).toBe(before);
  });

  test('TC-WSR-21 (FR-WSR-21·22): 저장소 화면에서 행을 누르면 Repo 창이 작업에 보이고, 채팅 화면에서 방을 누르면 채팅 탭이 보인다', async ({ page, request }) => {
    const root = await pin(request, makeRepo('otter-wsr21-'));
    await mockChat(page);
    await mobile(page);
    await btn(page, 'repo').click();
    await expect.poll(() => activeTab(page)).toBe('repo');
    await expect(page.locator('body')).toHaveClass(/drawer-open/);
    await expect(page.locator('#sb-tabs')).toBeHidden();
    const row = page.locator(`#repo-entries .ed-entry[data-git-repo="${cssPath(root)}"]`);
    await expect(row).toBeVisible({ timeout: 15000 });
    await row.click();
    await expect.poll(() => activeTab(page)).toBe('');
    await expect(page.locator('body')).not.toHaveClass(/drawer-open/);
    await expect.poll(() => page.evaluate(() => {
      const a = (window as any).app;
      return a.editor.edRootOf(a.tool.life.aw());
    })).toBe(root);
    await expect(page.locator('#m-repo-seg')).toBeVisible();

    await btn(page, 'chat').click();
    await expect.poll(() => activeTab(page)).toBe('chat');
    const room = page.locator('#sb-panel-chat .chat-room:not(.chat-mine)[data-room="r1"]');
    await expect(room).toBeVisible({ timeout: 10000 });
    await room.click();
    await expect.poll(() => activeTab(page)).toBe('');
    await expect(page.locator('#area .pn-tab').filter({ hasText: '#ops' })).toHaveCount(1);
  });

  test('TC-WSR-22 (FR-WSR-24·25): 마지막 칸이 새로고침 뒤 되살아나고, 키보드가 열리면 아래 막대가 숨는다', async ({ page }) => {
    await mobile(page);
    await btn(page, 'repo').click();
    await expect.poll(() => activeTab(page)).toBe('repo');
    const win = await page.evaluate(() => (window as any).app.tool.life.aw().id);
    await page.reload();
    await page.waitForSelector('#boot', { state: 'detached', timeout: 15000 });
    await waitSettled(page);
    await expect.poll(() => activeTab(page)).toBe('repo');
    await expect(page.locator('body')).toHaveClass(/drawer-open/);
    expect(await page.evaluate(() => (window as any).app.tool.life.aw().id)).toBe(win);

    await btn(page, 'repo').click();
    await expect.poll(() => activeTab(page)).toBe('');
    await expect(page.locator('body')).not.toHaveClass(/drawer-open/);
    await expect(bar(page)).toBeVisible();
    await simulateKeyboard(page, 300);
    await expect(page.locator('body')).toHaveClass(/keyboard-up/);
    await expect(bar(page)).toBeHidden();
    await restoreViewport(page);
    await expect(bar(page)).toBeVisible();
  });

  test('TC-WSR-23 (FR-WSR-26): 작업 중인 에이전트가 있으면 에이전트 칸에 점과 수가 보인다', async ({ page }) => {
    await mobile(page);
    const agents = btn(page, 'agents');
    const id = await page.evaluate(() => (window as any).app.testing.focusedTerminal().id);
    const n = agents.locator('.m-bb-n');
    await expect(n).toBeHidden();
    await expect(agents.locator('.m-bb-dot')).toBeHidden();
    await page.evaluate((t: string) => (window as any).app.testing.onToolActivity({ toolId: t, state: 'working' }), id);
    await expect(n).toHaveText('1');
    await expect(agents.locator('.m-bb-dot')).toBeVisible();
    await expect(agents).toHaveAttribute('aria-label', /1/);
    await expect(agents.locator('.m-bb-badge')).toBeHidden();
    await page.evaluate((t: string) => (window as any).app.testing.onToolActivity({ toolId: t, state: 'done' }), id);
    await expect(n).toBeHidden();
    await expect(agents.locator('.m-bb-dot')).toBeHidden();
    await expect(agents).not.toHaveAttribute('aria-label', /1/);
  });

  test('TC-WSR-24 (FR-WSR-21·27): 에이전트 칸은 시트를 열고, 설정은 창 화면 아래의 ⚙ 로 연다', async ({ page }) => {
    await mobile(page);
    await btn(page, 'agents').click();
    await expect.poll(() => activeTab(page)).toBe('agents');
    await expect(page.locator('#agents-panel')).toHaveClass(/\bopen\b/);
    await btn(page, 'windows').click();
    await expect.poll(() => activeTab(page)).toBe('windows');
    await expect(page.locator('#agents-panel')).not.toHaveClass(/\bopen\b/);
    await expect(page.locator('#windows')).toBeVisible();
    await page.locator('#sb-bottom #settings-btn').click();
    await expect(page.locator('#area #modal')).toBeVisible({ timeout: 10000 });
    await expect.poll(() => activeTab(page)).toBe('');
  });

  test('TC-WSR-25 (FR-WSR-21 개정): 고른 칸을 다시 누르면 서랍·시트가 닫히고 작업 화면이 보인다', async ({ page }) => {
    await mobile(page);
    const shown = () => page.evaluate(() => ({
      drawer: document.body.classList.contains('drawer-open'),
      sheet: document.getElementById('agents-panel')!.classList.contains('open'),
    }));
    for (const id of TABS) {
      await btn(page, id).click();
      await expect.poll(() => activeTab(page)).toBe(id);
      expect(await shown()).toEqual({ drawer: id !== 'agents', sheet: id === 'agents' });
      await btn(page, id).click();
      await expect.poll(() => activeTab(page)).toBe('');
      await expect.poll(shown).toEqual({ drawer: false, sheet: false });
    }
  });

  test('TC-WSR-27 (FR-WSR-28): Repo 창의 변경·탐색기 화면은 상단바 아래에서 시작한다 — 단추가 상단바에 가리지 않는다', async ({ page, request }) => {
    const root = await pin(request, makeRepo('otter-wsr27-'));
    await mobile(page);
    await btn(page, 'repo').click();
    const row = page.locator(`#repo-entries .ed-entry[data-git-repo="${cssPath(root)}"]`);
    await expect(row).toBeVisible({ timeout: 15000 });
    await row.click();
    const hidden = () => page.evaluate(() => {
      const t = document.getElementById('topbar')!.getBoundingClientRect();
      return [...document.querySelectorAll('#area .ed-side button, #area .ed-side .ed-head-name')]
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.top < t.bottom - 1 && r.right > t.left + 1).length;
    });
    for (const seg of ['changes', 'explorer']) {
      await page.locator(`#m-repo-seg .m-seg-btn[data-seg="${seg}"]`).click();
      await expect(page.locator(seg === 'explorer' ? '#area .ed-side .ed-head' : '#area .ed-side .ed-side-acts')).toBeVisible();
      await expect.poll(hidden, { message: seg }).toBe(0);
    }
  });

  test('TC-WSR-26 (FR-WSR-21 개정): 칸을 오가도 작업 화면의 창은 바뀌지 않는다 — 창은 목록의 행을 눌러야 바뀐다', async ({ page, request }) => {
    const root = await pin(request, makeRepo('otter-wsr26-'));
    await mobile(page);
    const aw = () => page.evaluate(() => (window as any).app.tool.life.aw().id);
    const first = await aw();
    for (const id of ['repo', 'windows', 'repo', 'chat', 'agents', 'repo', 'windows']) {
      await btn(page, id).click();
      await expect.poll(() => activeTab(page)).toBe(id);
      expect(await aw()).toBe(first);
    }
    await btn(page, 'windows').click();
    await expect.poll(() => activeTab(page)).toBe('');
    await expect(page.locator('#area .pn.focused .xterm-screen')).toBeVisible();

    await btn(page, 'repo').click();
    const row = page.locator(`#repo-entries .ed-entry[data-git-repo="${cssPath(root)}"]`);
    await expect(row).toBeVisible({ timeout: 15000 });
    await row.click();
    await expect.poll(() => page.evaluate(() => {
      const a = (window as any).app;
      return a.editor.edRootOf(a.tool.life.aw());
    })).toBe(root);
    const repoWin = await aw();
    await btn(page, 'windows').click();
    await expect.poll(() => activeTab(page)).toBe('windows');
    await expect(page.locator('#windows')).toBeVisible();
    await nextFrames(page, 4);
    expect(await activeTab(page)).toBe('windows');
    expect(await aw()).toBe(repoWin);
    await page.locator(`#windows .si[data-sid="${first}"]`).click();
    await expect.poll(() => activeTab(page)).toBe('');
    await expect.poll(aw).toBe(first);
  });
});
