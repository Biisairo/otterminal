import { Page } from '@playwright/test';

import { test, expect, waitForInit, waitSettled, gitFixture, cleanGitFixture, makeCopyFx, stubTopic } from './fixtures';
import { tmpPath } from './osenv';

const VIEW = { width: 412, height: 839 };
const FIXTURES = tmpPath('otter-git-fx-wsum-' + process.pid);
const copyFx = makeCopyFx(FIXTURES);
const TABS = ['work', 'windows', 'git', 'explorer', 'agents'];

test.beforeAll(() => { gitFixture(FIXTURES) });
test.afterAll(() => { cleanGitFixture(FIXTURES) });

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

test.describe('WINDOW_UNIFY 모바일 아래 막대 (FR-WSU-70~77)', () => {
  test('TC-WSU-16 (FR-WSU-70·73): 아래 막대 다섯 칸, 상단바에 에이전트·☰ 단추가 없고 알림은 에이전트 배지로 보인다', async ({ page }) => {
    await mobile(page);
    await expect(bar(page)).toBeVisible();
    const ids = await page.evaluate(() => [...document.querySelectorAll('#m-bottom-bar .m-bb-btn')].map((e) => (e as HTMLElement).dataset.mTab));
    expect(ids).toEqual(TABS);
    expect(await activeTab(page)).toBe('work');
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

  test('TC-WSU-17 (FR-WSU-71·72): Git 에서 파일을 누르면 작업으로 돌아와 Diff 탭이 보이고, 창 화면의 채팅 구역에서 방을 누르면 채팅 탭이 열린다', async ({ page }) => {
    await mockChat(page);
    await mobile(page);
    const repo = copyFx('basic', 'wsum-17');
    await page.evaluate((r) => (window as any).app.git.openGitWindow(r), repo);
    await expect.poll(() => activeTab(page)).toBe('git');
    await expect(page.locator('body')).toHaveClass(/drawer-open/);
    const row = page.locator('#sidebar .ed-side .git-view.git-changes .git-group[data-group="working"] .git-file[data-path="tracked.txt"]');
    await expect(row).toBeVisible({ timeout: 15000 });
    await row.click();
    await expect.poll(() => activeTab(page)).toBe('work');
    await expect(page.locator('body')).not.toHaveClass(/drawer-open/);
    await expect(page.locator('#area .git-view.git-diff.vis')).toBeVisible({ timeout: 15000 });

    await btn(page, 'windows').click();
    await expect.poll(() => activeTab(page)).toBe('windows');
    await expect(page.locator('#windows')).toBeVisible();
    const head = page.locator('#sidebar .m-chat-head');
    await expect(head).toBeVisible();
    if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
    const room = page.locator('#sb-panel-chat .chat-room:not(.chat-mine)[data-room="r1"]');
    await expect(room).toBeVisible({ timeout: 10000 });
    await room.click();
    await expect.poll(() => activeTab(page)).toBe('work');
    await expect(page.locator('#area .pn-tab').filter({ hasText: '#ops' })).toHaveCount(1);
  });

  test('TC-WSU-17b (FR-WSU-72, FR-RTU-51): Git 에서 새 파일 행을 누르면 작업으로 돌아와 편집기 미리보기 탭이 보인다', async ({ page }) => {
    await mobile(page);
    const repo = copyFx('basic', 'wsum-17b');
    await page.evaluate((r) => (window as any).app.git.openGitWindow(r), repo);
    await expect.poll(() => activeTab(page)).toBe('git');
    const row = page.locator('#sidebar .ed-side .git-view.git-changes .git-group[data-group="working"] .git-file[data-path="untracked.txt"]');
    await expect(row).toBeVisible({ timeout: 15000 });
    await row.locator('.git-file-path').click();
    await expect.poll(() => activeTab(page)).toBe('work');
    await expect(page.locator('#area .pn.focused .pn-tab.active.pn-tab-preview')).toHaveText(/untracked\.txt/, { timeout: 15000 });
    await expect(page.locator('#area .git-view.git-diff.vis')).toHaveCount(0);
  });

  test('TC-WSU-18 (FR-WSU-75·76): 마지막 칸이 새로고침 뒤 되살아나고, 키보드가 열리면 아래 막대가 숨는다', async ({ page }) => {
    await mobile(page);
    await btn(page, 'explorer').click();
    await expect.poll(() => activeTab(page)).toBe('explorer');
    await page.reload();
    await page.waitForSelector('#boot', { state: 'detached', timeout: 15000 });
    await waitSettled(page);
    await expect.poll(() => activeTab(page)).toBe('explorer');
    await expect(page.locator('body')).toHaveClass(/drawer-open/);

    await btn(page, 'work').click();
    await expect.poll(() => activeTab(page)).toBe('work');
    await expect(bar(page)).toBeVisible();
    await simulateKeyboard(page, 300);
    await expect(page.locator('body')).toHaveClass(/keyboard-up/);
    await expect(bar(page)).toBeHidden();
    await restoreViewport(page);
    await expect(bar(page)).toBeVisible();
  });

  test('TC-WSU-21 (FR-WSU-78): 작업 중인 에이전트가 있으면 에이전트 칸에 점과 수가 보인다', async ({ page }) => {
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

  test('FR-WSU-77: 설정은 창 화면 아래의 ⚙ 로 연다', async ({ page }) => {
    await mobile(page);
    await btn(page, 'windows').click();
    await expect(page.locator('#sb-bottom #settings-btn')).toBeVisible();
    await page.locator('#sb-bottom #settings-btn').click();
    await expect(page.locator('#area #modal')).toBeVisible({ timeout: 10000 });
    await expect.poll(() => activeTab(page)).toBe('work');
  });
});
