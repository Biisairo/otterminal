import { test, expect, waitForInit } from './fixtures';

const JSON_HEADERS = { 'Content-Type': 'application/json' };

async function setSize(request: any, uiFontSize: number) {
  const cur = await (await request.get('/api/settings')).json();
  await request.put('/api/settings', { headers: JSON_HEADERS, data: { ...cur, uiFontSize } });
}

const height = (page: any, sel: string) =>
  page.locator(sel).first().evaluate((e: Element) => Math.round(e.getBoundingClientRect().height * 10) / 10);

const outside = (page: any) => page.evaluate(() => {
  const out: string[] = [];
  const name = (e: Element) => e.tagName + '#' + e.id + '.' + e.getAttribute('class');
  const shown = (e: Element) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
  };
  for (const sel of ['#topbar', '.pn-tabs', '#status-bar', '#agents-panel', '#sidebar', '#sb-panel-windows .sb-actions']) {
    const root = document.querySelector(sel)!;
    const R = root.getBoundingClientRect();
    const seen = [...root.querySelectorAll('button,.ui-icon,.sb-item')].filter(shown);
    for (const e of seen) {
      const r = e.getBoundingClientRect();
      if (r.top < R.top - 1 || r.bottom > R.bottom + 1 || r.left < R.left - 1 || r.right > R.right + 1) out.push(sel + ' > ' + name(e));
    }
    const icons = seen.filter((e) => e.matches('.ui-icon')).map((e) => ({ e, r: e.getBoundingClientRect() }));
    for (let i = 0; i < icons.length; i++) for (let j = i + 1; j < icons.length; j++) {
      const a = icons[i].r, b = icons[j].r;
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(sel + ' 겹침 ' + i + ',' + j);
    }
  }
  return out;
});

test.describe('UI 글자 크기에 따른 틀 (FR-UQF-143)', () => {
  test.beforeEach(async ({ request }) => { await setSize(request, 14) });
  test.afterEach(async ({ request }) => { await setSize(request, 14) });

  test('기본 크기와 그보다 작은 크기에서는 틀의 픽셀이 그대로다', async ({ page, request }) => {
    for (const size of [14, 8]) {
      await setSize(request, size);
      await waitForInit(page);
      expect(await height(page, '#topbar')).toBe(32);
      expect(await height(page, '.pn-tabs')).toBe(28);
      expect(await height(page, '#status-bar')).toBe(22);
      expect(await height(page, '#windows .sbl-item')).toBe(30);
      expect(await page.locator('#agents-panel').evaluate((e: Element) => e.getBoundingClientRect().width)).toBe(40);
      expect(await page.locator('#sidebar').evaluate((e: Element) => e.getBoundingClientRect().width)).toBe(200);
    }
  });

  for (const size of [20, 24, 32]) {
    test(`${size}px 에서 단추와 아이콘이 잘리거나 겹치지 않는다`, async ({ page, request }) => {
      await setSize(request, size);
      await waitForInit(page);
      await expect.poll(() => outside(page), { timeout: 10000 }).toEqual([]);
      expect(await height(page, '#topbar')).toBeCloseTo(32 * size / 14, 0);
    });
  }

  test('화면을 연 채 크기가 바뀌면 터미널도 줄어든 칸에 맞춘다', async ({ page, request }) => {
    await waitForInit(page);
    const rows = () => page.evaluate(() => {
      const app = (window as any).app;
      return [...app.tools.values()].find((p: any) => p.el.classList.contains('vis')).term.rows;
    });
    const before = await rows();
    await setSize(request, 32);
    await expect.poll(() => height(page, '#topbar'), { timeout: 10000 }).toBeGreaterThan(60);
    await expect.poll(rows, { timeout: 10000 }).toBeLessThan(before - 3);
  });
});
