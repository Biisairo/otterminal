import { test, expect, waitForInit } from './fixtures';

test.describe('UNSLOP2 — 레일 이름 (FR-UN2-U2-1)', () => {
  test('한 단어 이름은 글자 중간에서 꺾이지 않고 넘치면 말줄임이다', async ({ page }) => {
    await waitForInit(page, { mode: 'desktop' });
    const rows = page.locator('#sidebar .sbl-item.si');
    const n = await rows.count();
    await page.evaluate(() => (window as any).app.testing.loadScreen('remote'));
    await page.evaluate(() => (window as any).app.testing.execRemote('newWindow', {}));
    await expect(rows).toHaveCount(n + 1);
    await page.evaluate(() => (window as any).app.testing.execRemote('renameWindow', { location: 'W1.P1.T1', name: 'otterminal' }));
    await expect(rows.filter({ hasText: 'otterminal' })).toHaveCount(1);
    await page.locator('#sidebar .sb-collapse').click();
    await expect(page.locator('#sidebar')).toHaveAttribute('data-rail', /.*/);
    const m = await page.locator('#sidebar .sbl-item.si .sbl-name', { hasText: 'otterminal' }).evaluate((e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      return { lines: new Set(Array.from(r.getClientRects()).map((q) => Math.round(q.top))).size, over: e.scrollWidth > e.clientWidth, to: getComputedStyle(e).textOverflow };
    });
    expect(m.lines, '한 단어가 두 줄로 꺾였다').toBe(1);
    expect(m.over).toBe(true);
    expect(m.to).toBe('ellipsis');
  });
});

test.describe('UNSLOP2 — 경계선 (FR-UN2-C5-1)', () => {
  test('사이드바·활동 패널 손잡이는 1px 이고 끄는 폭은 15px 이다', async ({ page }) => {
    await waitForInit(page);
    for (const sel of ['#sb-handle', '#agents-handle']) {
      const h = page.locator(sel);
      await expect(h).toBeVisible();
      const got = await h.evaluate((el) => ({
        w: Math.round(el.getBoundingClientRect().width),
        hit: Math.round(parseFloat(getComputedStyle(el, '::before').width)),
      }));
      expect(got, sel).toEqual({ w: 1, hit: 15 });
      const edge = await h.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const y = r.top + r.height / 2;
        return [-6, 6].map((dx) => el.contains(document.elementFromPoint(r.left + r.width / 2 + dx, y)));
      });
      expect(edge, sel + ' 양옆 6px 를 다른 요소가 덮는다').toEqual([true, true]);
    }
  });
});
