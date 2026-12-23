import { Page } from '@playwright/test';

import { test, expect, waitForInit } from './fixtures';

// UX_RUN_TELEGRAM_SRS V-URT-32 (FR-URT-90~93) — 레일 배지, 팔레트 창의 종류, 자동 전환, 알림 설명의 자리.

async function openSettings(page: Page, tab: string) {
  await page.click('#settings-btn');
  await expect(page.locator('#area #modal')).toBeVisible({ timeout: 10000 });
  await page.click('.mtab[data-tab="' + tab + '"]');
}

test('V-URT-32 (FR-URT-90): 레일의 아이콘은 배지가 있든 없든 같은 자리이고 배지는 오른쪽 위에 겹친다', async ({ page }) => {
  await waitForInit(page);
  await page.locator('#sidebar .sb-collapse').click();
  await expect(page.locator('#sidebar')).toHaveAttribute('data-rail', /.*/);
  await expect(page.locator('#agents-panel')).toHaveAttribute('data-rail', /.*/);
  const got = await page.evaluate(() => {
    const out: any[] = [];
    const sets = [['#sidebar .sb-tab', '.sb-tab-icon', '.sb-tab-badge'], ['#agents-panel .ag-tab', '.ag-tab-icon', '.ag-tab-n']];
    for (const [tab, icon, badge] of sets) for (const el of document.querySelectorAll(tab)) {
      const i = el.querySelector(icon)!, b = el.querySelector(badge) as HTMLElement;
      const x = () => { const r = i.getBoundingClientRect(); return (r.left + r.right) / 2 };
      const t = el.getBoundingClientRect(), mid = (t.left + t.right) / 2;
      b.hidden = true;
      const off = x();
      for (const n of ['1', '12', '99+']) {
        b.hidden = false;
        b.textContent = n;
        const r = b.getBoundingClientRect(), c = i.getBoundingClientRect();
        out.push({ tab, n, moved: Math.abs(x() - off), center: Math.abs(off - mid) <= 1.5, inside: r.left >= t.left && r.right <= t.right && r.top >= t.top && r.bottom <= t.bottom,
          corner: (r.top + r.bottom) / 2 < (c.top + c.bottom) / 2 && r.right >= c.right });
      }
    }
    return out;
  });
  expect(got.length).toBeGreaterThanOrEqual(18);
  for (const g of got) expect(g, JSON.stringify(g)).toMatchObject({ moved: 0, center: true, inside: true, corner: true });
});

test('V-URT-32 (FR-URT-92): 팔레트의 창 행에 창 · 저장소 · 채팅을 적는다', async ({ page }) => {
  await waitForInit(page);
  await page.evaluate(() => {
    const a = (window as any).app;
    a.ws.windows.push({ id: 'u6-repo', type: 'editor', name: 'u6win', layout: null }, { id: 'u6-chat', type: 'chat', name: 'u6win', layout: null }, { id: 'u6-term', type: 'terminal', name: 'u6win', layout: null });
  });
  await page.keyboard.press('Control+Shift+KeyP');
  await page.locator('.cpl.vis .cpl-q').fill('u6win');
  const rows = page.locator('.cpl.vis .cpl-row[data-sec="tab"]');
  await expect(rows).toHaveCount(3);
  await expect(rows.locator('.cpl-detail')).toHaveText(['저장소', '채팅', '창']);
});

test('V-URT-32 (FR-URT-93): 데스크톱 알림의 설명은 데스크톱 알림 행에 붙는다', async ({ page }) => {
  await waitForInit(page);
  await openSettings(page, 'notify');
  const hint = page.locator('#panel-notify .ds-row:has(#attn-desktop) + .ds-hint');
  await expect(hint).toContainText('데스크톱 알림은 브라우저 권한 허용이 필요합니다');
  await expect(page.locator('#panel-notify .ds-row:has(#attn-sound) + .ds-hint')).toHaveCount(0);
});

test('V-URT-32 (FR-URT-91): 자동 전환의 칸마다 설명이 있고, 꺼져 있으면 아래 칸이 흐리다', async ({ page }) => {
  await waitForInit(page);
  await openSettings(page, 'claude');
  const box = page.locator('#panel-claude .cacct-set-auto');
  await expect(box).toBeVisible({ timeout: 15000 });
  await expect(box).toContainText('되돌아오기 여유(%p)');
  await expect(box).toContainText('두 계정 사이를 자꾸 오가지 않게 두는 차이입니다');
  await expect(box).not.toContainText('히스테리시스');
  const look = () => box.evaluate((el) => {
    const ink = (e: Element) => getComputedStyle(e).color;
    const rows = [...el.querySelectorAll(':scope > label')];
    return {
      hints: rows.every((r) => !!r.nextElementSibling?.classList.contains('ds-hint') && !!r.nextElementSibling.textContent!.trim()),
      described: rows.every((r) => r.querySelector('input,select')!.getAttribute('aria-describedby') === r.nextElementSibling!.id),
      glued: rows.every((r) => Math.abs(r.nextElementSibling!.getBoundingClientRect().top - r.getBoundingClientRect().bottom) <= 1),
      on: ink(rows[0].querySelector('span')!), rest: [...new Set(rows.slice(1).flatMap((r) => [ink(r.querySelector('span')!), ink(r.querySelector('input,select')!)]))],
      hint: ink(rows[0].nextElementSibling!), locked: el.querySelectorAll(':disabled').length,
    };
  });
  const sw = box.locator('input.ui-switch');
  await expect(sw).not.toBeChecked();
  const off = await look();
  expect(off).toMatchObject({ hints: true, described: true, glued: true, rest: [off.hint], locked: 0 });
  expect(off.on).not.toBe(off.hint);
  await sw.check();
  const on = await look();
  expect(on.on).toBe(off.on);
  expect(on.rest).not.toContain(off.hint);
});
