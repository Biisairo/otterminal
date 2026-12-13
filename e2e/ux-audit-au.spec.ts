import { test, expect, waitForInit } from './fixtures';

/**
 * UX_AUDIT_2026-12-13 — 전수 감사 발견(AU-nn)을 고친 것을 화면에서 잰다.
 */

test('AU-01: 채널이 닫히면 상태바는 끊김을 보이고, 덮개의 지금 다시 연결이 되살린다', async ({ page }) => {
  await waitForInit(page);
  const dot = page.locator('#sb-items .sb-dot');
  await expect(dot).toHaveClass(/\bok\b/);
  await page.evaluate(() => (window as any).app.testing.channel.close());
  await expect(dot).toHaveClass(/\berr\b/);
  const retry = page.locator('#area .tp-overlay.visible .tp-ov-retry').first();
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(dot).toHaveClass(/\bok\b/);
  await expect(page.locator('#area .tp-overlay.visible')).toHaveCount(0);
});

test('AU-02: 활성 탭이 줄 밖이면 줄이 그 탭으로 가고, 넘치면 ⌄ n 목록 단추가 모든 탭을 보인다', async ({ page }) => {
  await waitForInit(page);
  const pid = await page.evaluate(() => (window as any).app.focused);
  await page.evaluate(async (p) => {
    const a = (window as any).app;
    for (let i = 0; i < 29; i++) await a.layout.tabAdd.addTab(p, 'terminal');
  }, pid);
  const tabs = page.locator('#area .pn.focused .pn-tab');
  await expect(tabs).toHaveCount(30);
  const inView = (i: number) => page.evaluate((k) => {
    const pn = document.querySelector('#area .pn.focused')!;
    const s = pn.querySelector('.pn-tabs-scroll')!.getBoundingClientRect();
    const r = pn.querySelectorAll('.pn-tab')[k].getBoundingClientRect();
    return r.left >= s.left - 1 && r.right <= s.right + 1;
  }, i);
  const switchTo = (i: number) => page.evaluate(([p, k]) => {
    const a = (window as any).app;
    const id = (document.querySelectorAll('#area .pn.focused .pn-tab')[k as number] as HTMLElement).dataset.tabId;
    a.layout.tabOps.switchTab(p, id, 0);
  }, [pid, i]);
  await switchTo(29);
  await expect.poll(() => inView(29)).toBe(true);
  await switchTo(0);
  await expect.poll(() => inView(0)).toBe(true);
  await switchTo(29);
  await expect.poll(() => inView(29)).toBe(true);
  const more = page.locator('#area .pn.focused .pn-tab-more');
  await expect(more).toBeVisible();
  const hidden = await page.evaluate(() => {
    const pn = document.querySelector('#area .pn.focused')!;
    const s = pn.querySelector('.pn-tabs-scroll')!.getBoundingClientRect();
    return [...pn.querySelectorAll('.pn-tab')].filter((t) => { const r = t.getBoundingClientRect(); return r.left < s.left - 1 || r.right > s.right + 1 }).length;
  });
  await expect(more).toHaveText(String(hidden));
  await more.click();
  const items = page.locator('.ui-menu.tab-menu [role="menuitem"]');
  await expect(items).toHaveCount(30);
  await items.first().click();
  await expect(tabs.first()).toHaveClass(/\bactive\b/);
  await expect.poll(() => inView(0)).toBe(true);
});

test('AU-03: 창 닫기 되돌리기 토스트는 긴 이름을 줄이고 단추를 다 보이며, 작업 패널을 덮지 않는다', async ({ page }) => {
  await waitForInit(page, { clearLocalStorage: true });
  const sid = await page.evaluate(async () => {
    const a = (window as any).app;
    const before = new Set(a.ws.windows.map((w: any) => w.id));
    await a.layout.addWindow();
    const w = a.ws.windows.find((x: any) => !before.has(x.id));
    w.name = 'very-long-window-name-'.repeat(8);
    if (!document.getElementById('agents-panel')!.classList.contains('open')) a.testing.agentsToggle();
    a.render();
    return w.id;
  });
  await expect(page.locator('#agents-panel')).toHaveClass(/\bopen\b/);
  await page.locator(`#windows .si[data-sid="${sid}"] .si-x`).click();
  const toast = page.locator('#win-undo');
  await expect(toast).toBeVisible();
  const g = await page.evaluate(() => {
    const t = document.getElementById('win-undo')!.getBoundingClientRect();
    const b = document.querySelector('#win-undo .toast-act')!.getBoundingClientRect();
    const p = document.getElementById('agents-panel')!.getBoundingClientRect();
    const txt = document.querySelector('#win-undo .toast-text') as HTMLElement;
    return { tl: t.left, tr: t.right, bl: b.left, br: b.right, pl: p.left, vw: innerWidth, clipped: txt.scrollWidth > txt.clientWidth, title: txt.title };
  });
  expect(g.br).toBeLessThanOrEqual(g.tr);
  expect(g.bl).toBeGreaterThanOrEqual(g.tl);
  expect(g.tr).toBeLessThanOrEqual(g.pl);
  expect(g.clipped).toBe(true);
  expect(g.title).toContain('very-long-window-name-');
});
