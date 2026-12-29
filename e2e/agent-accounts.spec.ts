import { test, expect, waitForInit, stubEmptyLimits, stubTopic, closeSettings } from './fixtures';

const NOW = () => Math.floor(Date.now() / 1000);
const win = (pct: number, inSec: number) => ({ pct, resetsAt: NOW() + inSec, resetsInSec: inSec, level: pct >= 90 ? 'critical' : pct >= 70 ? 'warn' : '' });

function mock() {
  return {
    active: 'c1',
    installed: { codex: true, pi: true } as Record<string, boolean>,
    accounts: {
      codex: [
        { id: 'c1', email: 'ann@x.com', organizationName: 'Team', alias: 'Ann', color: 'acct-3', disabled: false, priority: 0,
          usage: { status: 'ok', ageSeconds: 10, windows: { fiveHour: win(34, 7800), sevenDay: win(72, 368000) } } },
        { id: 'c2', email: 'bob@y.org', color: 'acct-6', disabled: false, priority: 0,
          usage: { status: 'ok', ageSeconds: 10, windows: { fiveHour: win(5, 9000), sevenDay: win(10, 400000) } } },
        { id: 'c3', email: 'eve@z.net', color: 'acct-1', disabled: false, priority: 0, usage: { status: 'relogin_required' } },
      ] as any[],
      pi: [] as any[],
    } as Record<string, any[]>,
    maps: { codex: { folders: {}, tabs: {} }, pi: { folders: {}, tabs: {} } } as Record<string, any>,
    sent: [] as any[],
  };
}

type Mock = ReturnType<typeof mock>;

async function install(page: any, st: Mock) {
  await stubEmptyLimits(page);
  const one = (agent: string) => ({
    activeId: agent === 'codex' ? st.active : '',
    accounts: st.accounts[agent].map((a) => ({ usage: {}, ...a, active: agent === 'codex' && a.id === st.active })),
    ranges: { alias: { min: 1, max: 24 } },
    ...(agent === 'codex' ? { autoswitch: { enabled: false, status: 'off' } } : {}),
  });
  const all = () => ({ codex: one('codex'), pi: one('pi') });
  await stubTopic(page, 'agent.accounts', all);
  await page.route('**/api/agent-accounts**', async (route: any) => {
    const req = route.request();
    const url = new URL(req.url());
    const act = url.pathname.replace('/api/agent-accounts', '').replace(/^\//, '');
    const agent = url.searchParams.get('agent') || '';
    const body = req.postData() ? JSON.parse(req.postData()) : {};
    const json = (data: any) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    if (req.method() !== 'GET') st.sent.push([req.method(), act, agent, body]);
    switch (req.method() + ' ' + act) {
      case 'GET ': return json(agent ? one(agent) : all());
      case 'GET installed': return json(st.installed);
      case 'GET mappings': return json(st.maps[agent]);
      case 'GET history': return json({ entries: [] });
      case 'GET resolve': return json({ source: 'none', path: url.searchParams.get('cwd') });
      case 'GET autoswitch': case 'PUT autoswitch': return json({ settings: { enabled: false, threshold: 90, intervalSeconds: 60,
        cooldownSeconds: 300, hysteresisPct: 10, strategy: 'best', unhealthyTicks: 3 }, state: { status: 'off', quarantined: [] } });
      case 'POST switch': { const from = st.active; st.active = body.id; return json({ from, to: body.id, outgoing: 'known', pinnedRunning: true }) }
      case 'POST add': st.accounts[agent].push({ id: 'p1', email: '', alias: body.alias, color: 'acct-7', disabled: false, priority: 0 });
        return json({ created: true, account: { id: 'p1', email: '', alias: body.alias } });
      case 'PUT mappings': {
        const m = body.toolId ? st.maps[agent].tabs : st.maps[agent].folders;
        if (body.accountId) m[body.toolId || body.folder] = { accountId: body.accountId }; else delete m[body.toolId || body.folder];
        return json(st.maps[agent]);
      }
      default: return json({});
    }
  });
}

test('V-MAC-7: codex 의 한도 묶음, 전환, 다시 로그인, 탭 지정과 색', async ({ page }) => {
  const st = mock();
  await install(page, st);
  await waitForInit(page);
  await page.locator('#agents-panel .ag-collapse').click();
  const foot = page.locator('#agents-panel .act-usage-foot');
  await expect(foot.locator('.cacct')).toHaveCount(3, { timeout: 10000 });
  await expect(foot.locator('.act-usage-head .act-usage-name')).toHaveText(/Codex 계정|Codex accounts/);
  await expect(foot.locator('.act-usage-sum .cacct-name')).toHaveText('Ann');

  await foot.locator('.cacct[data-id="c3"] .cacct-head').click();
  const pop = foot.locator('.cacct[data-id="c3"] .cacct-pop');
  await expect(pop.locator('.cacct-sign-in')).toBeVisible();
  await expect(pop.locator('.cacct-switch, .cacct-resets')).toHaveCount(0);
  await foot.locator('.cacct[data-id="c2"] .cacct-head').click();
  await foot.locator('.cacct[data-id="c2"] .cacct-switch').click();
  await expect(foot.locator('.cacct.active')).toHaveAttribute('data-id', 'c2');
  expect(st.sent).toContainEqual(['POST', 'switch', 'codex', { id: 'c2' }]);
  const note = page.locator('.toast').filter({ hasText: /다시 띄우세요|Restart any Codex/ });
  await expect(note).toContainText(/앞 계정|previous account/);
  expect(await note.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);

  const tab = page.locator('#area .pn.focused .pn-tab.active');
  const toolId = await tab.getAttribute('data-toolid');
  await tab.click({ button: 'right' });
  const menu = page.locator('.ui-menu.tab-menu');
  await expect(menu.locator('.ui-menu-item[data-id="acct-codex"]')).toBeVisible();
  await expect(menu.locator('.ui-menu-item[data-id="acct-pi"]')).toHaveCount(0);
  await menu.locator('.ui-menu-item[data-id="acct-codex"]').click();
  await expect(page.locator('.ui-menu.cacct-pick-menu')).toContainText(/다음 실행부터|next start/);
  await page.locator('.ui-menu.cacct-pick-menu .ui-menu-item[data-id="acct:c2"]').click();
  await expect.poll(() => st.sent.at(-1)).toEqual(['PUT', 'mappings', 'codex', { toolId, accountId: 'c2' }]);
  await expect(tab).toHaveClass(/cacct-tint/);
  await expect(tab).toHaveAttribute('title', /Codex.*bob@y\.org/);

  const before = await page.locator('#area .pn.focused .pn-tab').count();
  await foot.locator('.cacct[data-id="c3"] .cacct-head').click();
  await foot.locator('.cacct[data-id="c3"] .cacct-sign-in').click();
  await expect(page.locator('#area .pn.focused .pn-tab')).toHaveCount(before + 1);
  await expect.poll(() => page.evaluate(() => {
    const p = (window as any).app.tool.search.focusedTerminal();
    const b = p && p.term && p.term.buffer.active;
    let s = '';
    for (let i = 0; b && i < b.length; i++) s += b.getLine(i).translateToString(true);
    return s;
  }), { timeout: 15000 }).toContain('otterctl account login --agent codex c3');
});

test('V-MAC-7: 설정의 Codex·pi 구역, 자동 전환의 위험 안내, 묶음 만들기', async ({ page }) => {
  const st = mock();
  await install(page, st);
  await waitForInit(page);
  await page.click('#settings-btn');
  await page.click('button.mtab[data-tab="codex"]');
  const codex = page.locator('#cacct-set-codex');
  await expect(codex.locator('.cacct-set-row')).toHaveCount(3, { timeout: 10000 });
  await expect(codex.locator('.cacct-set-sign-in')).toHaveCount(1);
  await expect(codex.locator('.cacct-set-login-new')).toBeVisible();
  await expect(codex.locator('.cacct-set-unclaimed')).toHaveCount(0);
  await codex.locator('.cacct-set-on input').click();
  await codex.locator('.cacct-set-auto-save').click();
  const ask = page.locator('.cacct-set-confirm');
  await expect(ask).toContainText(/정지|suspended/);
  expect(st.sent).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(ask).toHaveCount(0);
  expect(st.sent).toEqual([]);
  await codex.locator('.cacct-set-auto-save').click();
  await ask.locator('button').last().click();
  await expect.poll(() => st.sent).toEqual([['PUT', 'autoswitch', 'codex', { enabled: true }]]);

  await page.click('button.mtab[data-tab="pi"]');
  const pi = page.locator('#cacct-set-pi');
  await pi.locator('.cacct-set-link input').first().fill('회사');
  await pi.locator('.cacct-set-add').click();
  await expect(pi.locator('.cacct-set-row .cacct-set-name')).toHaveText('회사');
  expect(st.sent.at(-1)).toEqual(['POST', 'add', 'pi', { alias: '회사' }]);
  await expect(pi.locator('.cacct-set-row input[type="number"], .cacct-set-auto, .cacct-history-btn')).toHaveCount(0);
  await closeSettings(page);
});

test('V-MAC-7: 설치되지 않았고 계정도 없으면 설정과 메뉴에 없다', async ({ page }) => {
  const st = mock();
  st.accounts.codex = [];
  st.installed = { codex: false, pi: false };
  await install(page, st);
  await waitForInit(page);
  await page.locator('#area .pn.focused .pn-tab.active').click({ button: 'right' });
  await expect(page.locator('.ui-menu.tab-menu .ui-menu-item[data-id="close"]')).toBeVisible();
  await expect(page.locator('.ui-menu.tab-menu .ui-menu-item[data-id^="acct-"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  const asked = page.waitForResponse('**/api/agent-accounts/installed');
  await page.click('#settings-btn');
  await asked;
  await expect(page.locator('button.mtab[data-tab="claude"]')).toBeVisible();
  await expect(page.locator('button.mtab[data-tab="codex"]')).toBeHidden();
  await expect(page.locator('button.mtab[data-tab="pi"]')).toBeHidden();
});
