import { closeSettings, expect, JSON_HDR, test, waitForInit } from './fixtures';

async function openNotify(page) {
  await page.click('#settings-btn');
  await expect(page.locator('#area #modal')).toBeVisible();
  await page.click('button.mtab[data-tab="notify"]');
  await expect(page.locator('#panel-notify')).toBeVisible();
}

test.describe('PC 알림의 종류별 스위치', () => {
  test('끈 값은 새로고침 뒤에도 남는다', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('attnSound', '1'));
    await waitForInit(page);
    await openNotify(page);
    const kinds = page.locator('#attn-kinds input');
    await expect(kinds).toHaveCount(5);
    for (const sw of await kinds.all()) await expect(sw).toBeChecked();
    await page.locator('#attn-kind-done').click();
    await closeSettings(page);
    await page.reload();
    await waitForInit(page);
    await openNotify(page);
    await expect(page.locator('#attn-kind-done')).not.toBeChecked();
    await expect(page.locator('#attn-kind-error')).toBeChecked();
    expect(await page.evaluate(() => localStorage.getItem('attnKindsOff'))).toBe('["done"]');
  });

  test('데스크톱 알림과 사운드를 둘 다 끄면 누를 수 없고 값은 남는다', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('attnSound', '1');
      localStorage.setItem('attnDesktop', '0');
      localStorage.setItem('attnKindsOff', '["waiting"]');
    });
    await waitForInit(page);
    await openNotify(page);
    await expect(page.locator('#attn-kind-waiting')).toBeEnabled();
    await page.locator('#attn-sound').click();
    await expect(page.locator('#attn-kind-waiting')).toBeDisabled();
    await expect(page.locator('#attn-kind-waiting')).not.toBeChecked();
    await page.locator('#attn-sound').click();
    await expect(page.locator('#attn-kind-waiting')).toBeEnabled();
    await expect(page.locator('#attn-kind-waiting')).not.toBeChecked();
  });

  test('끈 종류는 청하지 않고 표식만 선다', async ({ page, request }) => {
    await page.addInitScript(() => {
      localStorage.setItem('attnSound', '1');
      localStorage.setItem('attnKindsOff', '["done"]');
    });
    const claims: number[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/tools/attention/claim')) claims.push(r.postDataJSON().seq);
    });
    await waitForInit(page);
    await page.mouse.click(5, 5);
    const tab = page.locator('#area .pn.focused .pn-tab').first();
    await expect(tab).toHaveAttribute('data-toolid', /.+/, { timeout: 15000 });
    const toolId = (await tab.getAttribute('data-toolid')) as string;
    const marked = () => page.evaluate((id) => (window as any).app.testing.attn.has(id), toolId);
    const report = (state: string) => request.post('/api/tools/activity/set', {
      headers: JSON_HDR, data: { toolId, state, tool: '', detail: '', agent: 'claude' },
    });
    await report('working');
    await report('done');
    await expect.poll(marked).toBe(true);
    expect(claims).toEqual([]);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/tools/attention/claim')),
      request.post('/api/tools/attention/set', { headers: JSON_HDR, data: { toolId, reason: 'signaled' } }),
    ]);
    expect(claims).toHaveLength(1);
    await request.post('/api/tools/attention/clear', { headers: JSON_HDR, data: { toolId } });
  });
});
