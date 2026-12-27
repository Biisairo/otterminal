import { APIRequestContext, Page } from '@playwright/test';

import { test, expect, waitForInit } from './fixtures';

const JSON_HDR = { 'Content-Type': 'application/json' };

async function askResume(page: Page, request: APIRequestContext) {
  const toolId = await page.evaluate(() => (window as any).app.ws.windows[0].layout.tabs[0].toolId);
  const r = await request.post('/api/tools/session', { headers: JSON_HDR, data: { toolId, sessionId: '11111111-1111-4111-8111-111111111111', agent: 'claude' } });
  expect(r.ok()).toBe(true);
  const bodies: any[] = [];
  await page.route('**/api/tools/session/resume', async (route) => {
    bodies.push(route.request().postDataJSON());
    await route.fulfill({ json: { results: [{ toolId, agent: 'claude', outcome: 'skipped', reason: 'unknown', needsForce: bodies.length === 1 }] } });
  });
  await page.locator('#area .pn-tab').first().click({ button: 'right' });
  const item = page.locator('.ui-menu [data-id="resume-session"]');
  await expect(item).not.toHaveClass(/disabled/);
  await item.click();
  return bodies;
}

for (const locale of ['ko', 'en']) {
  for (const width of [1440, 1024]) {
    test(`FR-UQF-160: 이어 열기 확인 토스트의 단추가 보이고 눌린다 (${locale}, ${width})`, async ({ page, request }) => {
      await page.setViewportSize({ width, height: 800 });
      const cur = await (await request.get('/api/settings')).json();
      await request.put('/api/settings', { data: { ...cur, locale } });
      try {
        await waitForInit(page, { mode: 'desktop' });
        const bodies = await askResume(page, request);
        const act = page.locator('.toast .toast-act');
        await expect(act).toBeVisible();
        const g = await act.evaluate((el) => {
          const b = el.getBoundingClientRect(), host = el.closest('.toast')!, t = host.getBoundingClientRect();
          const text = host.querySelector('.toast-text') as HTMLElement;
          return { in: b.left >= t.left && b.right <= t.right && b.top >= t.top && b.bottom <= t.bottom,
            cut: host.scrollWidth > host.clientWidth || text.scrollWidth > text.clientWidth || text.scrollHeight > text.clientHeight + 1,
            x: b.left + b.width / 2, y: b.top + b.height / 2 };
        });
        expect(g.in).toBe(true);
        expect(g.cut).toBe(false);
        await page.mouse.click(g.x, g.y);
        await expect.poll(() => bodies.length).toBe(2);
        expect(bodies[1].force).toBe(true);
      } finally {
        await request.put('/api/settings', { data: cur });
      }
    });
  }
}

test('메뉴의 지금 항목은 체크 표시와 aria-current 를 갖고, 라벨의 왼쪽이 맞는다', async ({ page }) => {
  await waitForInit(page);
  await page.evaluate(() => {
    (window as any).__picked = [];
    const pick = (id: string) => ({ id, label: id, onClick: () => (window as any).__picked.push(id) });
    (window as any).eval('UIKit').menu([{ ...pick('one'), cur: false }, { ...pick('two'), cur: true }, { sep: true }, pick('three')], { at: { x: 40, y: 40 } });
  });
  const items = page.locator('.ui-menu [role="menuitem"]');
  expect(await items.evaluateAll((els) => els.map((e) => [e.getAttribute('aria-current'), !!e.querySelector('.ui-icon')])))
    .toEqual([[null, false], ['true', true], [null, false]]);
  const left = await items.evaluateAll((els) => els.map((e) => Math.round(e.querySelector('span')!.getBoundingClientRect().left)));
  expect(new Set(left).size).toBe(1);
  await items.nth(1).click();
  expect(await page.evaluate(() => (window as any).__picked)).toEqual(['two']);
});

test('지금 항목이 없는 메뉴는 체크 자리를 비워 두지 않는다', async ({ page }) => {
  await waitForInit(page);
  await page.evaluate(() => (window as any).eval('UIKit').menu([{ id: 'a', label: 'a', cur: false }, { id: 'b', label: 'b', disabled: '까닭' }], { at: { x: 40, y: 40 } }));
  const g = await page.locator('.ui-menu [data-id="a"]').evaluate((e) => e.querySelector('span')!.getBoundingClientRect().left - e.getBoundingClientRect().left - parseFloat(getComputedStyle(e).paddingLeft));
  expect(Math.abs(g)).toBeLessThanOrEqual(1);
  await expect(page.locator('.ui-menu [data-id="b"]')).toHaveAttribute('title', '까닭');
  await expect(page.locator('.ui-menu .ui-menu-why')).toHaveCount(0);
});
