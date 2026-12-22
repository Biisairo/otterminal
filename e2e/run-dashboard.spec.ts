import { Page } from '@playwright/test';

import { test, expect, waitForInit } from './fixtures';

type Json = Record<string, any>;
const NOW = Math.floor(Date.now() / 1000);
const RUN = 'aaaaaaaa-7777-4777-8777-777777777777';

const member = (id: string, role: string, state: string, over: Json = {}): Json =>
  ({ id, role, agent: 'claude', toolId: 'tool-' + id, state, createdAt: NOW - 300, actions: { 'run.member.detach': { ok: false } }, ...over });

function graph(over: Json = {}): Json {
  return { runId: RUN, short: 'aaaaaaaa', objective: '결제 화면을 고친다', state: 'open', isolation: 'none', createdAt: NOW - 600,
    coordinatorToolId: 'tool-c', actions: {}, members: [], edges: [], messages: [], timeline: [], ...over };
}

async function mockRun(page: Page, g: Json) {
  await page.route('**/api/runs', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ runs: [{ ...g, id: g.runId }] }) }));
  await page.route('**/api/runs/*/graph', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(g) }));
}

const view = (page: Page) => page.locator('#area .run-view.vis');
const openTab = (page: Page) =>
  page.evaluate((id) => (window as any).app.layout.tabAdd.addTab((window as any).app.focused, 'run', { runId: id }), RUN);

test('V-URT-5 (FR-URT-20): 확인이 필요한 멤버가 요약 바로 아래에 역할 · 상태 · 이유와 함께 선다', async ({ page }) => {
  await mockRun(page, graph({ members: [
    member('w', '백엔드', 'working'), member('q', '프론트', 'waiting'),
    member('f', '리뷰어', 'failed', { outcome: 'failed', reportedAt: NOW - 50, summary: '빌드가 깨졌다' }),
    member('l', '문서', 'lost', { recoverable: true }),
  ] }));
  await waitForInit(page);
  await openTab(page);
  const rows = view(page).locator('.run-att-row');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('프론트');
  await expect(rows.nth(0)).toContainText('기다림');
  await expect(rows.nth(0)).toContainText('답이나 승인을 기다립니다');
  await expect(rows.nth(1)).toContainText('빌드가 깨졌다');
  await expect(rows.nth(2).locator('.run-recover')).toBeVisible();
  await expect(rows.nth(2)).toHaveClass(/inactive/);
  const top = (s: string) => view(page).locator(s).evaluate((e) => e.getBoundingClientRect().top);
  expect(await top('.run-att')).toBeGreaterThan(await top('.run-summary'));
  expect(await top('.run-att')).toBeLessThan(await top('.run-graph-wrap'));
});

test('V-URT-5 (FR-URT-20): 누르면 그 멤버의 탭으로 간다', async ({ page }) => {
  await waitForInit(page);
  const at = await page.evaluate(() => {
    const app = (window as any).app;
    const w = app.ws.windows.find((x: any) => x.id === app.ws.activeWindow);
    return { tab: w.layout.tabs[0].id, tool: w.layout.tabs[0].toolId };
  });
  await mockRun(page, graph({ members: [member('q', '프론트', 'waiting', { toolId: at.tool })] }));
  await openTab(page);
  await view(page).locator('.run-att-row').focus();
  await page.keyboard.press('Enter');
  await expect(view(page)).toHaveCount(0);
  expect(await page.evaluate(() => { const app = (window as any).app; return app.ws.windows.find((x: any) => x.id === app.ws.activeWindow).layout.activeTab })).toBe(at.tab);
});

test('V-URT-5 (FR-URT-21): 보고 구역은 결과와 요약을 보이고 긴 요약만 접는다', async ({ page }) => {
  await mockRun(page, graph({ members: [
    member('a', '백엔드', 'done', { outcome: 'succeeded', reportedAt: NOW - 90, summary: '짧은 요약' }),
    member('b', '프론트', 'done', { outcome: 'succeeded', reportedAt: NOW - 30, summary: '긴 요약 문장이 이어진다. '.repeat(80) }),
    member('c', '문서', 'working'),
  ] }));
  await waitForInit(page);
  await openTab(page);
  const reps = view(page).locator('.run-rep');
  await expect(reps).toHaveCount(2);
  await expect(reps.nth(0).locator('.run-rep-head')).toContainText('프론트');
  await expect(reps.nth(0).locator('.run-rep-outcome')).toHaveText('성공');
  await expect(reps.nth(1).locator('.run-rep-text')).toHaveText('짧은 요약');
  await expect(reps.nth(1).locator('.run-rep-more')).toBeHidden();
  const more = reps.nth(0).locator('.run-rep-more');
  await expect(more).toHaveText('펼치기');
  const h = () => reps.nth(0).locator('.run-rep-text').evaluate((e) => e.clientHeight);
  const folded = await h();
  await more.click();
  await expect(more).toHaveText('접기');
  expect(await h()).toBeGreaterThan(folded);
});

test('V-URT-5 (FR-URT-20·21): 해당 멤버가 없으면 두 구역이 보이지 않는다', async ({ page }) => {
  await mockRun(page, graph({ members: [member('w', '백엔드', 'working')] }));
  await waitForInit(page);
  await openTab(page);
  await expect(view(page).locator('.run-card').first()).toBeVisible();
  await expect(view(page).locator('.run-att')).toBeHidden();
  await expect(view(page).locator('.run-reports')).toBeHidden();
});

test('V-URT-7 (FR-URT-24): 더 보기를 누르면 다음 50줄이 이어진다', async ({ page }) => {
  await mockRun(page, graph({ timeline: Array.from({ length: 60 }, (_, i) => ({ at: NOW - 600 + i, kind: 'report', memberId: 'x' + i, text: 'succeeded' })) }));
  await waitForInit(page);
  await openTab(page);
  const rows = view(page).locator('.run-tl-row');
  await expect(rows).toHaveCount(50);
  await view(page).locator('.run-tl-more').click();
  await expect(rows).toHaveCount(60);
  await expect(view(page).locator('.run-tl-more')).toHaveCount(0);
});

test('V-URT-7 (FR-URT-25): 받는 동안 불러오는 중, 실패하면 이유와 다시 시도', async ({ page }) => {
  await mockRun(page, graph());
  let n = 0, free = () => {};
  const held = new Promise<void>((r) => { free = r });
  await page.route('**/api/runs/*/graph', async (r) => {
    if (n++) return r.fallback();
    await held;
    return r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"boom"}' });
  });
  await waitForInit(page);
  await openTab(page);
  const miss = view(page).locator('.run-miss');
  await expect(miss).toHaveText('불러오는 중…');
  free();
  await expect(miss).toHaveClass(/err/);
  await miss.locator('.run-retry').click();
  await expect(view(page).locator('.run-summary')).toContainText('결제 화면을 고친다');
  await expect(miss).toBeHidden();
});

test('V-URT-7 (FR-URT-28): 실패 문구는 그 카드에만 선다', async ({ page }) => {
  const on = { tabId: 't', actions: { 'run.member.detach': { ok: true } } };
  await mockRun(page, graph({ members: [member('a', '백엔드', 'working', on), member('b', '프론트', 'working', on)] }));
  let bad = 'a';
  await page.route('**/api/runs/detach', (r) => {
    const id = JSON.parse(r.request().postData() || '{}').memberId;
    return r.fulfill({ status: id === bad ? 409 : 200, contentType: 'application/json', body: '{}' });
  });
  await waitForInit(page);
  await openTab(page);
  const card = (id: string) => view(page).locator(`.run-card[data-member="${id}"]`);
  await card('a').locator('.run-card-detach').click();
  await expect(card('a').locator('.run-card-err')).toHaveCount(1);
  await card('b').locator('.run-card-detach').click();
  await expect(card('b').locator('.run-card-err')).toHaveCount(0);
  await expect(card('a').locator('.run-card-err')).toHaveCount(1);
  bad = '';
  await card('a').locator('.run-card-detach').click();
  await expect(card('a').locator('.run-card-err')).toHaveCount(0);
});

test('V-URT-4 (FR-URT-15): 카드에 Tab 으로 닿고 다시 그려도 포커스가 남는다', async ({ page }) => {
  const g = graph({ members: [member('a', '백엔드', 'working')] });
  await mockRun(page, g);
  await waitForInit(page);
  await openTab(page);
  const card = view(page).locator('.run-card[data-member="a"]');
  await view(page).locator('.run-card.coord').focus();
  await page.keyboard.press('Tab');
  await expect(card).toBeFocused();
  g.members[0].state = 'waiting';
  await page.evaluate(() => (window as any).app.testing.runsPanel()._runViewsRefresh());
  await expect(card).toHaveClass(/state-waiting/);
  await expect(card).toBeFocused();
});
