import { test, expect, waitForInit, waitShellReady } from './fixtures';
import { chain, otterctl, echoCmd, sleepCmd } from './osenv';

const HOOK_JSON = '{"hook_event_name":"UserPromptSubmit","prompt":"e2e"}';
const NOTIFY_DONE = chain(
  `${echoCmd(HOOK_JSON)} | ${otterctl('activity', 'claude')}`,
  sleepCmd(2),
  otterctl('notify', 'done'),
);

const focusedId = (page: any) => page.evaluate(() => (window as any).app.tool.search.focusedTerminal()?.id);

test('모바일 활동 시트의 알람 카드를 누르면 알람이 난 도구의 탭으로 간다', async ({ page }) => {
  await waitForInit(page, { mode: 'mobile', viewport: { width: 390, height: 844 } });
  await waitShellReady(page);
  const first = await focusedId(page);
  await page.locator('#area .pn.focused .xterm-screen').tap();
  await page.keyboard.type(NOTIFY_DONE);
  await page.keyboard.press('Enter');
  const tabs = page.locator('#area .pn.focused .pn-tab');
  const before = await tabs.count();
  await page.locator('#area .pn.focused .pn-tab-add').tap();
  await expect(tabs).toHaveCount(before + 1, { timeout: 10000 });
  await expect.poll(() => focusedId(page)).not.toBe(first);
  await expect(tabs.first()).toHaveClass(/attn/, { timeout: 15000 });
  await page.getByRole('button', { name: 'Work — everything that is running' }).tap();
  const hit = await page.evaluate((id) => {
    (window as any).app.testing.onToolActivity({ toolId: id, state: 'idle', tool: 'claude' });
    const c = document.querySelector(`.ag-card[data-toolid="${id}"]`) as HTMLElement | null;
    if (!c) return 'no-card';
    const r = c.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const cls = c.className + ' | top=' + (top ? (top as HTMLElement).className : 'none') + ' inside=' + c.contains(top);
    c.click();
    return cls;
  }, first);
  expect(hit).not.toBe('no-card');
  await expect.poll(() => focusedId(page), { timeout: 10000 }).toBe(first);
  await expect(tabs.first()).toHaveClass(/active/);
  await expect(tabs.first()).not.toHaveClass(/attn/);
});
