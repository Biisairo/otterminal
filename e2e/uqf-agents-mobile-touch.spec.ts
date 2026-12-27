import { APIRequestContext, Page } from '@playwright/test';

import { test, expect, waitForInit, waitShellReady } from './fixtures';

const JSON_HDR = { 'Content-Type': 'application/json' };
const VIEW = { width: 390, height: 844 };
const agentsBtn = (page: Page) => page.locator('#m-bottom-bar .m-bb-btn[data-m-tab="agents"]');
const rows = (page: Page) => page.locator('#agents-body .attn-item');
const focusedId = (page: Page) => page.evaluate(() => (window as any).app.tool.search.focusedTerminal()?.id);
const color = (page: Page, name: string) => page.evaluate((v) => {
  const probe = document.createElement('span');
  probe.style.color = 'var(' + v + ')';
  document.body.appendChild(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  return c;
}, name);

async function nextTab(page: Page) {
  const first = await focusedId(page);
  const tabs = page.locator('#area .pn.focused .pn-tab');
  const n = await tabs.count();
  await page.locator('#area .pn.focused .pn-tab-add').tap();
  await expect(tabs).toHaveCount(n + 1, { timeout: 10000 });
  await expect.poll(() => focusedId(page)).not.toBe(first);
  await waitShellReady(page);
  return focusedId(page);
}

async function twoTabs(page: Page) {
  await waitForInit(page, { mode: 'mobile', viewport: VIEW, clearLocalStorage: true });
  await waitShellReady(page);
  const first = await focusedId(page);
  return { first, second: await nextTab(page) };
}

async function alarm(request: APIRequestContext, toolId: string, reason: string) {
  const r = await request.post('/api/tools/attention/set', { headers: JSON_HDR, data: { toolId, reason } });
  expect(r.ok()).toBeTruthy();
}

async function quietCard(request: APIRequestContext, toolId: string) {
  const r = await request.post('/api/tools/activity/set', { headers: JSON_HDR, data: { toolId, state: 'done', tool: '', detail: '', agent: 'claude', hook: 'Stop' } });
  expect(r.ok()).toBeTruthy();
}

const working = (page: Page, toolId: string) =>
  page.evaluate((id) => (window as any).app.testing.onToolActivity({ toolId: id, state: 'working' }), toolId);

test.afterEach(async ({ request }) => {
  await request.post('/api/tools/attention/clear-all', { headers: JSON_HDR });
});

test('FR-UQF-207·170: 셸의 알림이 막대에 알림 색으로 먼저 보이고, 시트 맨 위의 목록에서 그 탭으로 간다', async ({ page, request }) => {
  const { first, second } = await twoTabs(page);
  const btn = agentsBtn(page);
  await btn.tap();
  await page.locator('#agents-head .ag-tab[data-sec="todo"]').tap();
  await btn.tap();
  await expect(page.locator('#agents-panel')).not.toHaveClass(/\bopen\b/);

  await working(page, second);
  await expect(btn.locator('.m-bb-n')).toHaveText('1');
  await alarm(request, first, 'text:배포가 끝났습니다');
  const badge = btn.locator('.m-bb-badge');
  await expect(badge).toHaveText('1');
  await expect(badge).toHaveCSS('background-color', await color(page, '--attn'));
  await expect(btn.locator('.m-bb-n')).toBeHidden();
  await expect(btn.locator('.m-bb-dot')).toBeHidden();
  await expect(btn).toHaveAttribute('aria-label', /1개의 알람.*1개 작업 중/);

  await btn.tap();
  await expect(page.locator('#agents-panel')).toHaveClass(/\bopen\b/);
  await expect(page.locator('#agents-head .ag-tab[data-sec="agents"]')).toHaveClass(/active/);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).locator('.attn-reason')).toHaveText('배포가 끝났습니다');
  await expect(page.locator('#agents-body > *').first()).toHaveClass(/attn-head/);
  const box = await rows(page).locator('.attn-go').evaluate((el) => ({ h: el.getBoundingClientRect().height, over: el.scrollWidth - el.clientWidth }));
  expect(box.h).toBeGreaterThanOrEqual(44);
  expect(box.over).toBeLessThanOrEqual(0);

  await rows(page).locator('.attn-go').tap();
  await expect.poll(() => focusedId(page)).toBe(first);
  await expect(page.locator('#agents-panel')).not.toHaveClass(/\bopen\b/);
  await expect(badge).toBeHidden();
  await working(page, second);
  await expect(btn.locator('.m-bb-n')).toHaveText('1');
});

test('FR-UQF-207: 시트의 알림을 하나씩 지우고, 다 지우면 목록이 사라진다', async ({ page, request }) => {
  const { first, second } = await twoTabs(page);
  await nextTab(page);
  await alarm(request, first, 'signaled');
  await alarm(request, second, 'x'.repeat(70));
  await expect(agentsBtn(page).locator('.m-bb-badge')).toHaveText('2');
  await agentsBtn(page).tap();
  await expect(rows(page)).toHaveCount(2);
  const wide = await page.locator('#agents-body').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(wide).toBeLessThanOrEqual(0);
  await rows(page).first().locator('.attn-x').tap();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.locator('#agents-panel')).toHaveClass(/\bopen\b/);
  await page.locator('#agents-body .attn-clear-all').tap();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('#agents-body .ag-sec-empty')).toBeVisible();
  await expect(agentsBtn(page).locator('.m-bb-badge')).toBeHidden();
});

test('FR-UQF-171: 모바일 카드의 메뉴 단추가 보이고 손가락으로 누를 크기다', async ({ page, request }) => {
  const { first } = await twoTabs(page);
  await quietCard(request, first);
  await agentsBtn(page).tap();
  const card = page.locator(`.ag-card[data-toolid="${first}"]`);
  const more = card.locator('.ag-more');
  await expect(more).toHaveCSS('opacity', '1');
  await expect.poll(() => more.evaluate((el) => {
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2;
    return r.width >= 40 && r.height >= 40 && [r.top + 2, r.bottom - 2].every((y) => el.contains(document.elementFromPoint(x, y)));
  })).toBe(true);
  await more.tap();
  await expect(page.locator('.ui-menu [data-id="goto"]')).toBeVisible();
});

test('FR-UQF-223: 모바일 메뉴는 꺼진 항목의 까닭을 글로 보이고 단축키를 감춘다', async ({ page, request }) => {
  const { first } = await twoTabs(page);
  await quietCard(request, first);
  await agentsBtn(page).tap();
  await page.locator(`.ag-card[data-toolid="${first}"] .ag-more`).tap();
  const off = page.locator('.ui-menu [data-id="attn-clear"]');
  await expect(off).toHaveClass(/disabled/);
  const why = (await off.getAttribute('title'))!;
  await expect(off.locator('.ui-menu-why')).toHaveText(why);
  const g = await off.evaluate((el) => {
    const w = el.querySelector('.ui-menu-why')!.getBoundingClientRect(), r = el.getBoundingClientRect();
    const label = document.createRange();
    label.selectNode(el.querySelector('.ui-menu-why')!.previousSibling!);
    return { below: w.top >= label.getBoundingClientRect().bottom - 1, inside: w.bottom <= r.bottom && w.right <= r.right };
  });
  expect(g).toEqual({ below: true, inside: true });
  await expect(page.locator('.ui-menu [data-id="goto"] .ui-menu-why')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await agentsBtn(page).tap();
  await page.locator('#area .pn-tab').first().dispatchEvent('contextmenu', { clientX: 60, clientY: 60 });
  await expect(page.locator('.ui-menu.tab-menu')).toBeVisible();
  await expect(page.locator('.ui-menu .ui-menu-key')).toHaveCount(0);
});
