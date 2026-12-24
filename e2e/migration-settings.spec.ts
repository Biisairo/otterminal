import { test, expect, waitForInit, closeSettings } from './fixtures';

/**
 * ISSUE_TREE_OPS_SRS 묶음 M — 맥락 기준 migration 설정 둘 (TC-ITM-1 화면 쪽).
 *
 * Settings ▸ Terminal 에 훅의 켬·기준이 서고, 저장된 값을 서버가
 * 훅 판정에 쓴다(`GET /api/tools/migration-advice` 의 ctxPct).
 */

const settings = async (request) => (await request.get('/api/settings')).json();

test.afterEach(async ({ request }) => {
  const cur = await settings(request);
  delete cur.migrationHook; delete cur.migrationHookCtxPct;
  await request.put('/api/settings', { data: cur });
});

test('TC-ITM-1: 맥락 migration 설정 둘이 따로 저장되고 서버 판정이 그 값을 쓴다', async ({ page, request }) => {
  await waitForInit(page);
  await page.click('#settings-btn');
  await page.click('.mtab[data-tab="terminal"]');
  const hook = page.locator('#ds-mighook');
  const hookPct = page.locator('#ds-mighookpct');
  await expect(hook).not.toBeChecked();
  await expect(hookPct).toHaveValue('50');

  await hookPct.fill('65');
  await hookPct.blur();
  await expect.poll(() => settings(request).then((s: any) => s.migrationHookCtxPct), { timeout: 10000 }).toBe(65);
  await expect(hook).not.toBeChecked();
  const adv = await (await request.get('/api/tools/migration-advice?id=none')).json();
  expect(adv.ctxPct).toBe(65);

  await hook.check();
  await expect.poll(() => settings(request).then((s: any) => s.migrationHook), { timeout: 10000 }).toBe(true);
  await expect(hookPct).toHaveValue('65');
  await closeSettings(page);
});
