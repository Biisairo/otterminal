import { Page } from '@playwright/test';

import { test, expect, gotoSettled } from './fixtures';

async function setup(page: Page) {
  await gotoSettled(page);
  return page.evaluate(async () => {
    const app = (window as any).app;
    const rid = app.focused;
    await app.layout.tabAdd.addTab(rid, 'terminal', { name: 'B' });
    const pn = app.testing.flattenPanes(app.testing.aw().layout).find((p: any) => p.id === rid);
    const [a, b] = pn.tabs.slice(-2);
    if (!document.getElementById('agents-panel')!.classList.contains('open')) app.testing.agentsToggle();
    for (const t of [a, b]) app.testing.onToolActivity({ toolId: t.toolId, state: 'working', tool: 'Bash' });
    return { rid, a: { id: a.id, tool: a.toolId }, b: { id: b.id, tool: b.toolId } };
  });
}

const activity = (page: Page, toolId: string, tool: string) =>
  page.evaluate(([id, t]) => (window as any).app.testing.onToolActivity({ toolId: id, state: 'working', tool: t, detail: t + '.ts' }), [toolId, tool]);

const activeTab = (page: Page, rid: string) => page.evaluate((r) => {
  const app = (window as any).app;
  return app.testing.flattenPanes(app.testing.aw().layout).find((p: any) => p.id === r).activeTab;
}, rid);

test.describe('AGENT_CARD_INPLACE — 에이전트 카드 제자리 갱신 (FR-ACI-3)', () => {
  test('TC-ACI-3a: 도구가 바뀌어도 카드 요소는 같고 글만 바뀐다', async ({ page }) => {
    const t = await setup(page);
    const card = page.locator(`#agents-panel .ag-card[data-toolid="${t.a.tool}"]`);
    await expect(card).toHaveCount(1, { timeout: 10000 });
    await page.evaluate((id) => { (document.querySelector(`#agents-panel .ag-card[data-toolid="${id}"]`) as any).__keep = 1 }, t.a.tool);
    for (const tool of ['Read', 'Grep', 'Edit', 'Bash']) await activity(page, t.a.tool, tool);
    await expect(card.locator('.ag-state')).toHaveText(/Bash/);
    await expect(card.locator('.ag-detail')).toHaveText('Bash.ts');
    expect(await page.evaluate((id) => (document.querySelector(`#agents-panel .ag-card[data-toolid="${id}"]`) as any).__keep, t.a.tool)).toBe(1);
  });

  test('TC-ACI-3b: 누르는 사이에 도구가 바뀌어도 클릭이 그 탭으로 간다', async ({ page }) => {
    const t = await setup(page);
    const card = page.locator(`#agents-panel .ag-card[data-toolid="${t.a.tool}"]`);
    await expect(card).toHaveCount(1, { timeout: 10000 });
    expect(await activeTab(page, t.rid)).toBe(t.b.id);
    await card.hover();
    await page.mouse.down();
    await activity(page, t.a.tool, 'Grep');
    await activity(page, t.a.tool, 'Edit');
    await page.mouse.up();
    await expect.poll(() => activeTab(page, t.rid)).toBe(t.a.id);
  });
});
