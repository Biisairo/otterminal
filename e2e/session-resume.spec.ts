import { APIRequestContext, Page } from '@playwright/test';

import { test, expect, waitForInit } from './fixtures';

const JSON_HDR = { 'Content-Type': 'application/json' };
const ITEM = '.ui-menu [data-id="resume-session"]';

async function firstTool(page: Page): Promise<string> {
  return page.evaluate(() => (window as any).app.ws.windows[0].layout.tabs[0].toolId);
}

async function began(request: APIRequestContext, toolId: string) {
  const data = { toolId, sessionId: '11111111-1111-4111-8111-111111111111', agent: 'claude' };
  const r = await request.post('/api/tools/session', { headers: JSON_HDR, data });
  expect(r.ok()).toBe(true);
}

async function mockResume(page: Page, answers: unknown[]) {
  const bodies: unknown[] = [];
  await page.route('**/api/tools/session/resume', async (route) => {
    bodies.push(route.request().postDataJSON());
    await route.fulfill({ json: { results: answers.shift() } });
  });
  return bodies;
}

const openMenu = (page: Page) => page.locator('#area .pn-tab').first().click({ button: 'right' });

test('V-ASR-6 (FR-ASR-21·23): 기록이 없으면 까닭과 함께 막히고, 있으면 켜진다', async ({ page, request }) => {
  await waitForInit(page);
  await openMenu(page);
  await expect(page.locator(ITEM)).toHaveClass(/disabled/);
  await expect(page.locator(ITEM)).toHaveAttribute('title', '이 탭에는 이어 열 에이전트 세션이 없습니다');
  await page.keyboard.press('Escape');

  await began(request, await firstTool(page));
  await openMenu(page);
  await expect(page.locator(ITEM)).not.toHaveClass(/disabled/);
});

test('V-ASR-6 (FR-ASR-21·24): 판정할 수 없으면 「계속」 으로 확인을 받고 강제로 연다', async ({ page, request }) => {
  await waitForInit(page);
  const toolId = await firstTool(page);
  await began(request, toolId);
  const bodies = await mockResume(page, [
    [{ toolId, agent: 'claude', outcome: 'skipped', reason: 'unknown', needsForce: true }],
    [{ toolId, agent: 'claude', outcome: 'resumed' }],
  ]);
  await openMenu(page);
  await expect(page.locator(ITEM)).not.toHaveClass(/disabled/);
  await page.locator(ITEM).click();
  await page.getByRole('button', { name: '계속' }).click();
  await expect(page.getByText('재개 1 · 건너뜀 0 · 실패 0')).toBeVisible();
  expect(bodies).toEqual([{ id: toolId }, { id: toolId, force: true }]);
});

test('V-ASR-6 (FR-ASR-22): 팔레트에서 끊긴 세션을 모두 연다', async ({ page }) => {
  await waitForInit(page);
  const bodies = await mockResume(page, [[
    { toolId: 'a', agent: 'claude', outcome: 'resumed' },
    { toolId: 'b', agent: 'claude', outcome: 'skipped', reason: 'busy' },
  ]]);
  await page.keyboard.press('Control+Shift+KeyP');
  await expect(page.locator('.cpl.vis')).toBeVisible();
  await page.keyboard.type('>끊긴 세션');
  await expect(page.locator('.cpl.vis .cpl-row[data-sec="cmd"]')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.getByText('재개 1 · 건너뜀 1 · 실패 0 — 셸에서 다른 프로그램이 도는 중')).toBeVisible();
  expect(bodies).toEqual([{ all: true }]);
});
