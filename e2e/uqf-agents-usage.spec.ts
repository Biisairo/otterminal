import { test, expect, waitForInit, stubEmptyLimits, stubTopic } from './fixtures';

const JSON_HDR = { 'Content-Type': 'application/json' };
const DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);
const win = (pct: number, inSec: number) => ({ pct, resetsAt: now() + inSec, resetsInSec: inSec, level: pct >= 90 ? 'critical' : pct >= 70 ? 'warn' : '' });

async function openPanel(page) {
  await page.evaluate(() => {
    if (!document.getElementById('agents-panel')!.classList.contains('open')) (window as any).app.testing.agentsToggle();
  });
  await expect(page.locator('#agents-panel.open')).toBeVisible();
}

async function accountsPage(page, accounts: Record<string, unknown>[], otherStatusLines: Record<string, unknown>[] = []) {
  await stubEmptyLimits(page);
  await stubTopic(page, 'claude.accounts', () => ({
    activeId: 'a', autoswitch: { enabled: false, status: 'off' }, otherStatusLines, accounts,
  }));
  await waitForInit(page);
  await openPanel(page);
  return page.locator('#agents-panel .act-usage-foot');
}

const account = (id: string, active: boolean, usage: Record<string, unknown>) =>
  ({ id, email: id + '@example.com', color: 'acct-3', disabled: false, priority: 0, active, usage });
const healthy = () => ({ status: 'ok', ageSeconds: 10, windows: { fiveHour: win(34, 7800), sevenDay: win(72, 4 * DAY) } });

test('FR-UQF-174: 계정이 없고 statusLine 줄이 하나면 요약 한 줄만 있고 펼침 단추가 아니다', async ({ page, request }) => {
  await waitForInit(page);
  const toolId = await page.locator('#area .pn.focused .pn-tab.active').getAttribute('data-toolid');
  const r = await request.post('/api/tools/usage', { headers: JSON_HDR, data: { toolId, usage: { rateLimits: {
    five_hour: { usedPct: 72, resetsAt: now() + 7800 }, seven_day: { usedPct: 95, resetsAt: now() + 4 * DAY },
  } } } });
  expect(r.ok()).toBeTruthy();
  await openPanel(page);
  const foot = page.locator('#agents-panel .act-usage-foot');
  await expect(foot.locator('.act-usage-sum')).toBeVisible({ timeout: 10000 });
  await expect(foot.locator('.cacct-cell-pct')).toHaveText(['72%', '95%']);
  await expect(foot.locator('.act-usage-sum .cacct-name')).toHaveText('statusLine');
  await expect(foot.locator('.act-usage-sl')).toHaveCount(0);
  await expect(foot.locator('button')).toHaveCount(0);
  await expect(foot.locator('.act-usage-sum')).not.toHaveAttribute('aria-expanded', /.*/);
});

test('FR-UQF-174: statusLine 줄이 둘이면 전처럼 펼치고 접는다', async ({ page }) => {
  const line = (name: string) => ({ name, windows: { fiveHour: win(10, 7800), sevenDay: win(20, 4 * DAY) }, observedAt: now(), ageSeconds: 5, stale: false });
  const foot = await accountsPage(page, [], [line('aa***@'), line('bb***@')]);
  const sum = foot.locator('button.act-usage-sum');
  await expect(sum).toHaveAttribute('aria-expanded', 'true', { timeout: 10000 });
  await expect(foot.locator('.act-usage-sl')).toHaveCount(2);
  await sum.click();
  await expect(foot.locator('.act-usage-sl')).toHaveCount(0);
});

test('FR-UQF-175: 막대의 툴팁은 보이는 줄과 같은 말이고 요일과 시각을 적는다', async ({ page }) => {
  const foot = await accountsPage(page, [account('a', true, healthy())]);
  const week = foot.locator('.cacct[data-id="a"] > .act-usage-win').nth(1);
  await expect(week).toHaveAttribute('title', /^7d · 72% 사용 · .+ 후 초기화 · [일월화수목금토] \d\d:\d\d$/, { timeout: 10000 });
  expect(await week.getAttribute('title')).toContain((await week.locator('.act-usage-reset').textContent())!);
});

for (const status of ['relogin_required', 'no_credentials']) {
  test('FR-UQF-176: 로그인해야 하는 계정은 /login 을 안내하고 전환을 강조하지 않는다 (' + status + ')', async ({ page }) => {
    const foot = await accountsPage(page, [account('a', true, healthy()), account('b', false, { status })]);
    await foot.locator('.cacct[data-id="b"] .cacct-head').click();
    const pop = foot.locator('.cacct[data-id="b"] .cacct-pop');
    await expect(pop.locator('.cacct-relogin')).toContainText('/login', { timeout: 10000 });
    await expect(pop.locator('.cacct-relogin')).toContainText('현재 로그인한 계정 추가');
    await expect(pop.locator('.cacct-switch')).toBeVisible();
    await expect(pop.locator('.cacct-switch')).not.toHaveClass(/ui-btn-primary/);
    await expect(pop.locator('.cacct-resets-unknown')).toHaveCount(0);
    expect(await pop.locator('.cacct-pop-sec').evaluateAll((els) => els.filter((e) => !e.childElementCount).length)).toBe(0);
  });
}

test('FR-UQF-176: 쓸 수 있는 계정과 키체인 문제는 로그인을 안내하지 않는다', async ({ page }) => {
  const foot = await accountsPage(page, [account('a', true, healthy()), account('b', false, healthy()),
    account('c', false, { status: 'keychain_unavailable' })]);
  for (const id of ['b', 'c']) {
    await foot.locator('.cacct[data-id="' + id + '"] .cacct-head').click();
    const pop = foot.locator('.cacct[data-id="' + id + '"] .cacct-pop');
    await expect(pop.locator('.cacct-switch')).toHaveClass(/ui-btn-primary/, { timeout: 10000 });
    await expect(pop.locator('.cacct-relogin')).toHaveCount(0);
  }
});
