import { test, expect, waitForInit } from './fixtures';

const JSON_HDR = { 'Content-Type': 'application/json' };
const item = '#attn-center.open .attn-item';

async function addTab(page) {
  const tabs = page.locator('#area .pn.focused .pn-tab');
  const n = await tabs.count();
  await page.locator('#area .pn.focused .pn-tab-add').click();
  await expect(tabs).toHaveCount(n + 1, { timeout: 10000 });
  return (await page.locator('#area .pn.focused .pn-tab.active').getAttribute('data-toolid'))!;
}

async function report(request, toolId: string, body: Record<string, unknown>) {
  const r = await request.post('/api/tools/activity/set', { headers: JSON_HDR, data: { toolId, tool: '', detail: '', agent: 'claude', ...body } });
  expect(r.ok()).toBeTruthy();
}

const favicon = (page) => page.locator('link[rel="icon"][type="image/svg+xml"]').getAttribute('href');

test.afterEach(async ({ request }) => {
  await request.post('/api/tools/attention/clear-all', { headers: JSON_HDR });
});

test('FR-UQF-159·162: API 오류로 끝난 턴은 카드·탭·센터·파비콘에서 오류이고 새로고침해도 남는다', async ({ page, request }) => {
  await waitForInit(page);
  const failed = await addTab(page);
  const done = await addTab(page);
  await addTab(page);
  for (const id of [failed, done]) await report(request, id, { state: 'working', hook: 'UserPromptSubmit' });
  await report(request, done, { state: 'done', hook: 'Stop', detail: '## 결과 **고침**' });
  await report(request, failed, { state: 'done', hook: 'StopFailure', detail: 'rate_limit' });
  const check = async () => {
    await expect(page.locator(`#area .pn-tab[data-toolid="${failed}"] .state-icon`)).toHaveAttribute('data-state', 'failed');
    await expect(page.locator(`#area .pn-tab[data-toolid="${done}"] .state-icon`)).toHaveAttribute('data-state', 'done');
    await expect.poll(() => favicon(page)).toContain('red');
    await page.locator('#attn-badge').click();
    const reasons = page.locator(item + ' .attn-reason');
    await expect(reasons).toHaveCount(2);
    expect((await reasons.allTextContents()).sort()).toEqual(['오류로 멈춤', '작업 완료'].sort());
    await expect(page.locator(item + ' .attn-detail').filter({ hasText: '사용량 한도' })).toHaveCount(1);
    await expect(page.locator(item + ' .attn-detail').filter({ hasText: '결과 고침' })).toHaveCount(1);
    await expect(page.locator('#attn-center')).not.toContainText('rate_limit');
    await page.keyboard.press('Escape');
  };
  await check();
  await page.reload();
  await waitForInit(page);
  await check();
});

test('FR-UQF-163: 권한 요청의 명령은 뒤에 온 일반 안내로 덮이지 않는다', async ({ page, request }) => {
  await waitForInit(page);
  const id = await addTab(page);
  await addTab(page);
  await report(request, id, { state: 'working', hook: 'UserPromptSubmit' });
  await report(request, id, { state: 'waiting', hook: 'PermissionRequest', tool: 'Bash', detail: 'git push origin main' });
  await report(request, id, { state: 'waiting', hook: 'Notification', detail: 'Claude needs your permission to use Bash' });
  await page.locator('#attn-badge').click();
  await expect(page.locator(item + ' .attn-reason')).toHaveText('입력 대기 중 · Bash');
  await expect(page.locator(item + ' .attn-detail')).toHaveText('git push origin main');
});

test('FR-UQF-164: otterctl notify 의 라벨과 OSC 9 의 글이 센터에 보이고 옛 답은 붙지 않는다', async ({ page, request }) => {
  await waitForInit(page);
  const label = await addTab(page);
  await page.keyboard.type('otterctl notify "배포가 끝났습니다"\n');
  await expect(page.locator('#attn-badge .attn-count')).toHaveText('1', { timeout: 15000 });
  await report(request, label, { state: 'idle', hook: 'SessionStart', detail: '옛 답' });
  await page.locator('#attn-badge').click();
  await expect(page.locator(item + ' .attn-reason')).toHaveText(['배포가 끝났습니다']);
  await expect(page.locator(item + ' .attn-detail')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await request.post('/api/tools/attention/clear-all', { headers: JSON_HDR });
  const osc = await addTab(page);
  expect(osc).not.toBe(label);
  await page.keyboard.type("printf '\\033]9;빌드 끝\\007'\n");
  await expect(page.locator('#attn-badge .attn-count')).toHaveText('1', { timeout: 15000 });
  await page.locator('#attn-badge').click();
  await expect(page.locator(item + ' .attn-reason')).toHaveText(['빌드 끝']);
});

test('FR-UQF-165·166: 센터를 키보드로 열고 고르고 닫으며, 창 이름이 함께 보인다', async ({ page, request }) => {
  await waitForInit(page);
  const a = await addTab(page);
  const b = await addTab(page);
  await addTab(page);
  for (const id of [a, b]) await request.post('/api/tools/attention/set', { headers: JSON_HDR, data: { toolId: id, reason: 'signaled' } });
  const badge = page.locator('#attn-badge');
  await expect(badge.locator('.attn-count')).toHaveText('2');
  await expect(badge).toHaveAttribute('aria-expanded', 'false');
  await badge.focus();
  await page.keyboard.press('Enter');
  await expect(badge).toHaveAttribute('aria-expanded', 'true');
  const go = page.locator(item + ' .attn-go');
  await expect(go).toHaveCount(2);
  await expect(go.first()).toBeFocused();
  const win = await page.evaluate(() => (window as any).app.ws.windows.find((w) => w.id === (window as any).app.ws.activeWindow).name);
  await expect(page.locator(item + ' .attn-win').first()).toHaveText(win);

  await page.keyboard.press('Escape');
  await expect(page.locator('#attn-center.open')).toHaveCount(0);
  await expect(badge).toBeFocused();
  await expect(badge).toHaveAttribute('aria-expanded', 'false');

  await page.keyboard.press('Enter');
  await expect(go.first()).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(go).toHaveCount(1);
  await expect(go.first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#attn-center.open')).toHaveCount(0);
  await expect(page.locator('#area .pn.focused .pn-tab.active')).toHaveAttribute('data-toolid', b);
  await expect(page.locator('#area .pn.focused .xterm-helper-textarea:focus')).toHaveCount(1);
});
