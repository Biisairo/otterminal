import { test, expect, waitForInit } from './fixtures';
import { holdCmd } from './osenv';

const JSON_HDR = { 'Content-Type': 'application/json' };
const SESSION = '11111111-1111-4111-8111-111111111111';

async function addTab(page) {
  const tabs = page.locator('#area .pn.focused .pn-tab');
  const n = await tabs.count();
  await page.locator('#area .pn.focused .pn-tab-add').click();
  await expect(tabs).toHaveCount(n + 1, { timeout: 10000 });
  return (await page.locator('#area .pn.focused .pn-tab.active').getAttribute('data-toolid'))!;
}

async function post(request, path: string, data: Record<string, unknown>) {
  const r = await request.post(path, { headers: JSON_HDR, data });
  expect(r.ok(), path + ' ' + r.status()).toBeTruthy();
}

const report = (request, toolId: string, state: string) =>
  post(request, '/api/tools/activity/set', { toolId, state, tool: '', detail: '', agent: 'claude' });

async function openPanel(page) {
  await page.evaluate(() => {
    if (!document.getElementById('agents-panel')!.classList.contains('open')) (window as any).app.testing.agentsToggle();
  });
}

test('FR-UQF-161: 훅 없이 죽은 에이전트의 기다림 카드는 저절로 사라진다', async ({ page, request }) => {
  await waitForInit(page);
  const dead = await addTab(page);
  await page.keyboard.type(holdCmd(300) + '\n');
  await expect.poll(async () => (await (await request.get('/api/tools/' + dead + '/busy')).json()).busy, { timeout: 15000 }).toBe(true);
  await post(request, '/api/tools/session', { toolId: dead, sessionId: SESSION, agent: 'claude' });
  await report(request, dead, 'waiting');
  await openPanel(page);
  await page.locator('#agents-panel .ag-tab[data-sec="agents"]').click();
  const card = page.locator(`#agents-panel .ag-card[data-toolid="${dead}"]`);
  await expect(card).toBeVisible({ timeout: 10000 });
  // **예외 (`TEST-16`)**: 살아 있는 동안 카드가 **사라지지 않음**을 잰다.
  await page.waitForTimeout(3000);
  await expect(card).toBeVisible();
  await page.locator('#area .pn.focused .pn-tab.active').click();
  await page.locator('#area .pn.focused .xterm-helper-textarea').first().focus();
  await page.keyboard.press('Control+c');
  await expect(card).toHaveCount(0, { timeout: 20000 });
  await page.reload();
  await waitForInit(page);
  const { activities } = await (await request.get('/api/tools/activity')).json();
  expect((activities || []).filter((a) => a.toolId === dead)).toEqual([]);
});

test('FR-UQF-167: 백그라운드 행은 붙인 이름·원래 창·에이전트 상태를 보이고 되살리면 이름이 돌아온다', async ({ page, request }) => {
  await waitForInit(page);
  const id = await addTab(page);
  await addTab(page);
  const where = await page.evaluate((toolId) => {
    const loc = (window as any).app.tool.life.findToolLocation(toolId);
    return { tab: loc.tab.id, win: loc.win.name };
  }, id);
  await post(request, '/api/commands', { action: 'renameTab', args: { location: where.tab, name: '내 작업' } });
  const label = page.locator('#area .pn-tab', { hasText: '내 작업' });
  await expect(label).toHaveCount(1);
  await report(request, id, 'waiting');
  await post(request, '/api/commands', { action: 'detachTab', args: { toolId: id } });
  await expect(label).toHaveCount(0);
  const row = page.locator(`#agents-panel .bg-row[data-toolid="${id}"]`);
  const check = async () => {
    await page.keyboard.press('Control+Shift+KeyB');
    await expect(row.locator('.bg-name')).toHaveText('내 작업', { timeout: 10000 });
    await expect(row.locator('.bg-win')).toHaveText(where.win);
    await expect(row.locator('.bg-state')).toHaveAttribute('aria-label', '기다림');
  };
  await check();
  await page.evaluate(() => (window as any).app.wsSave.save());
  await expect.poll(async () => (await (await request.get('/api/state')).json()).workspace?.bgNames?.[id]?.name).toBe('내 작업');
  await page.reload();
  await waitForInit(page);
  await check();
  await report(request, id, 'done');
  await expect(row.locator('.bg-state')).toHaveAttribute('aria-label', '완료');
  await row.click();
  await expect(label).toHaveCount(1, { timeout: 10000 });
  await expect(label).toHaveAttribute('data-toolid', id);
  await expect.poll(() => page.evaluate((toolId) => (window as any).app.ws.bgNames[toolId], id)).toBeUndefined();
});
