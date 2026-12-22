import { Page } from '@playwright/test';

import { test, expect, waitForInit } from './fixtures';

type Json = Record<string, any>;
const NOW = Math.floor(Date.now() / 1000);
const RUN = 'aaaaaaaa-7777-4777-8777-777777777777';

function graph(over: Json = {}): Json {
  return { runId: RUN, short: 'aaaaaaaa', objective: '결제 화면을 고친다', state: 'open', isolation: 'none', createdAt: NOW - 600,
    coordinatorToolId: 'tool-c', actions: {}, members: [], edges: [], messages: [], timeline: [], ...over };
}

async function mockRun(page: Page, g: Json) {
  await page.route('**/api/runs', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ runs: [{ ...g, id: g.runId }] }) }));
  await page.route('**/api/runs/*/graph', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(g) }));
}

for (const [width, stays] of [[1000, false], [1280, true]] as const) {
  test(`V-URT-7 (FR-URT-26): 폭 ${width}px 에서 Run 을 열면 작업 패널은 ${stays ? '그대로다' : '닫힌다'}`, async ({ page }) => {
    await mockRun(page, graph());
    await page.setViewportSize({ width, height: 800 });
    await waitForInit(page);
    if (!(await page.locator('#agents-panel.open').count())) await page.keyboard.press('Control+Shift+KeyO');
    await page.locator('#agents-panel .runs-row').click();
    await expect(page.locator('#area .run-view.vis .run-summary')).toBeVisible();
    await expect(page.locator('#agents-panel.open')).toHaveCount(stays ? 1 : 0);
  });
}

test('V-URT-4 (FR-URT-16): 팔레트에서 목적과 id 로 열린 Run 을 찾아 연다', async ({ page }) => {
  await mockRun(page, graph());
  await waitForInit(page);
  await page.evaluate(() => (window as any).app.testing.runsPanel()._runsRefresh());
  for (const text of ['결제', RUN.slice(0, 13)]) {
    await page.keyboard.press('Control+Shift+KeyP');
    await page.locator('.cpl.vis .cpl-q').fill(text);
    const row = page.locator('.cpl.vis .cpl-row[data-sec="run"]');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('결제 화면을 고친다');
    if (text === '결제') { await page.keyboard.press('Escape'); continue }
    await row.click();
  }
  await expect(page.locator('#area .run-view.vis .run-summary')).toContainText('결제 화면을 고친다');
});
