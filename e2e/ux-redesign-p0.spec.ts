import { mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { join } from 'path';

import { Page } from '@playwright/test';

import { test, expect, waitForInit, addEditorRoot, switchToEditorRoot, rmTree, stubEmptyLimits, stubTopic, openGitTab } from './fixtures';
import { TMP, realPath } from './osenv';

let BASE = '';
test.beforeAll(() => { BASE = realPath(mkdtempSync(join(TMP, 'otter-uxr-'))) });
test.afterAll(() => { rmTree(BASE) });

const statusRefs = (page: Page) => page.locator('#status-bar .sb-ref').allTextContents();

const focusZone = (page: Page) => page.evaluate(() => {
  const a = document.activeElement as HTMLElement | null;
  if (!a) return 'none';
  if (a.closest('#modal')) return 'settings';
  if (a.closest('.ui-menu')) return 'menu';
  if (a.closest('.xterm')) return 'terminal';
  return 'other';
});

const renderAndSettle = (page: Page) => page.evaluate(() => new Promise<void>((resolve) => {
  const a = (window as any).app;
  a.render();
  a.render();
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
}));

async function focusTerminal(page: Page) {
  await page.waitForSelector('#area .pn.focused .xterm-helper-textarea', { timeout: 15000 });
  await page.locator('#area .pn.focused .xterm').click();
  await expect.poll(() => focusZone(page)).toBe('terminal');
}

test.describe('UX 재설계 0단계', () => {
  test('TC-UXR-1: 설정 모달이 열린 동안 렌더가 포커스를 터미널로 가져가지 않는다 (UX-31)', async ({ page }) => {
    await waitForInit(page);
    await focusTerminal(page);
    await page.click('#settings-btn');
    await page.locator('#area #modal #modal-search').click();
    await expect.poll(() => focusZone(page)).toBe('settings');
    await renderAndSettle(page);
    expect(await focusZone(page)).toBe('settings');
  });

  test('TC-UXR-2: 메뉴가 열린 동안 렌더가 포커스를 터미널로 가져가지 않는다 (UX-31)', async ({ page }) => {
    await waitForInit(page);
    await focusTerminal(page);
    await page.locator('#area .pn.focused .pn-tab.active').click({ button: 'right' });
    const item = page.locator('.ui-menu [role=menuitem]').first();
    await expect(item).toBeVisible();
    await item.focus();
    await expect.poll(() => focusZone(page)).toBe('menu');
    await renderAndSettle(page);
    expect(await focusZone(page)).toBe('menu');
  });

  test('TC-UXR-3 (FR-WSU-52): 편집기 탭에 포커스가 있으면 상태바의 위치가 그 파일의 루트다 (UX-24)', async ({ page, request }) => {
    const root = join(BASE, 'uxr-cwd-root');
    mkdirSync(root, { recursive: true });
    writeFileSync(join(root, 'a.txt'), 'a\n');
    const savedRoot = await addEditorRoot(request, root);
    await waitForInit(page);
    await switchToEditorRoot(page, savedRoot);
    await page.evaluate((p) => (window as any).app.testing.edOpenFile(p, { pin: true }), join(savedRoot, 'a.txt'));
    await expect.poll(async () => (await statusRefs(page)).some((s) => s.includes('uxr-cwd-root'))).toBe(true);
  });

  test('TC-UXR-4: 한 줄 계정 묶음의 이름·상태·n분 전이 사용량 칸과 겹치지 않는다 (UX-40)', async ({ page }) => {
    const now = Math.floor(Date.now() / 1000);
    const win = (pct: number, inSec: number) => ({ pct, resetsAt: now + inSec, resetsInSec: inSec, level: pct >= 90 ? 'critical' : '' });
    const accounts = [
      { id: 'a', email: 'alice@x.com', color: 'acct-3', disabled: false, priority: 0, active: true,
        usage: { status: 'ok', ageSeconds: 10, windows: { fiveHour: win(20, 7800), sevenDay: win(50, 368000) } } },
      { id: 'b', email: 'a-rather-long-mailbox@example.com', color: 'acct-6', disabled: false, priority: 0, active: false,
        usage: { status: 'relogin_required', stale: true, ageSeconds: 8580, windows: { fiveHour: win(0, 9000), sevenDay: win(100, 86400) } } },
    ];
    await stubEmptyLimits(page);
    await stubTopic(page, 'claude.accounts', () => ({ activeId: 'a', autoswitch: { enabled: false, status: 'off' }, otherStatusLines: [], accounts }));
    await waitForInit(page);
    await page.locator('#agents-panel .ag-collapse').click();
    await expect(page.locator('#agents-panel.open')).toBeVisible();
    const row = page.locator('#agents-panel .act-usage-foot .cacct[data-id="b"]');
    await expect(row.locator('.cacct-age')).toBeVisible({ timeout: 10000 });
    const geo = await row.evaluate((el) => {
      const cells = el.querySelector('.cacct-head > .cacct-cells')!.getBoundingClientRect();
      const parts = [...el.querySelectorAll('.cacct-who > *')].map((c) => {
        const r = c.getBoundingClientRect();
        return { cls: c.className, w: r.width, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      });
      return { cells: { left: cells.left, top: cells.top, bottom: cells.bottom }, parts };
    });
    const overlaps = geo.parts.filter((p) => p.right > geo.cells.left + 0.5 && p.bottom > geo.cells.top + 0.5 && p.top < geo.cells.bottom - 0.5);
    expect(overlaps, JSON.stringify(geo)).toEqual([]);
    const name = geo.parts.find((p) => p.cls === 'cacct-name');
    expect(name && name.w, JSON.stringify(geo)).toBeGreaterThan(16);
  });
  test('TC-UXR-6: 새 탭 + 는 마지막 탭 바로 뒤에 서고, 분할 단추는 줄 오른쪽 끝에 남는다 (UX-01)', async ({ page }) => {
    await waitForInit(page);
    const geo = () => page.evaluate(() => {
      const pn = document.querySelector('#area .pn.focused')!;
      const r = (s: string) => pn.querySelector(s)!.getBoundingClientRect();
      const tabs = [...pn.querySelectorAll('.pn-tab')];
      const last = tabs[tabs.length - 1].getBoundingClientRect();
      const add = r('.pn-tab-add');
      const hit = document.elementFromPoint(add.left + add.width / 2, add.top + add.height / 2);
      return {
        gap: add.left - last.right, barRight: r('.pn-tabs').right, actsRight: r('.pn-acts').right,
        actsLeft: r('.pn-acts').left, addRight: add.right, addHit: !!hit && !!hit.closest('.pn-tab-add'),
      };
    });
    const g1 = await geo();
    expect(Math.abs(g1.gap), JSON.stringify(g1)).toBeLessThanOrEqual(2);
    expect(g1.actsRight).toBe(g1.barRight);
    await page.locator('#area .pn.focused .pn-tab-add').click();
    await expect(page.locator('#area .pn.focused .pn-tab')).toHaveCount(2, { timeout: 10000 });
    const g2 = await geo();
    expect(Math.abs(g2.gap), JSON.stringify(g2)).toBeLessThanOrEqual(2);
    await page.setViewportSize({ width: 640, height: 600 });
    await page.evaluate(async () => {
      const a = (window as any).app;
      for (let i = 0; i < 12; i++) await a.layout.tabAdd.addTab(a.focused, 'terminal');
      a.render();
    });
    const scroll = page.locator('#area .pn.focused .pn-tabs-scroll');
    await expect.poll(() => scroll.evaluate((e) => e.scrollWidth > e.clientWidth), { timeout: 15000 }).toBe(true);
    const g3 = await geo();
    expect(g3.addRight, JSON.stringify(g3)).toBeLessThanOrEqual(g3.actsLeft + 0.5);
    expect(g3.addHit, JSON.stringify(g3)).toBe(true);
    expect(g3.actsRight).toBe(g3.barRight);
  });
  test('TC-UXR-10: 저장소 구역의 고정 항목은 목록 바로 아래에 서고, 목록이 넘치면 바닥에 남는다 (UX-04)', async ({ page, request }) => {
    for (let i = 0; i < 2; i++) {
      const d = join(BASE, 'uxr-fixed-' + i);
      mkdirSync(d, { recursive: true });
      await addEditorRoot(request, d);
    }
    await waitForInit(page);
    await openGitTab(page);
    const entries = page.locator('#repo-entries .ed-entry');
    await expect.poll(() => entries.count(), { timeout: 10000 }).toBeGreaterThanOrEqual(2);
    const near = await page.evaluate(() => {
      const items = [...document.querySelectorAll('#repo-entries .ed-entry')];
      const last = items[items.length - 1].getBoundingClientRect();
      const head = document.querySelector('#sb-repo-sec .sbl-fixed-h')!.getBoundingClientRect();
      return { gap: head.top - last.bottom };
    });
    expect(near.gap, JSON.stringify(near)).toBeLessThanOrEqual(16);

    for (let i = 2; i < 14; i++) {
      const d = join(BASE, 'uxr-fixed-' + i);
      mkdirSync(d, { recursive: true });
      await addEditorRoot(request, d);
    }
    await page.setViewportSize({ width: 1280, height: 400 });
    await expect.poll(() => entries.count(), { timeout: 10000 }).toBeGreaterThanOrEqual(14);
    const list = page.locator('#repo-entries');
    await expect.poll(() => list.evaluate((e) => e.scrollHeight > e.clientHeight), { timeout: 10000 }).toBe(true);
    await expect(page.locator('#repo-root')).toBeInViewport();
    const far = await page.evaluate(() => {
      const panel = document.getElementById('sb-repo-sec')!.getBoundingClientRect();
      const root = document.getElementById('repo-root')!.getBoundingClientRect();
      return { panelBottom: panel.bottom, rootBottom: root.bottom };
    });
    expect(far.rootBottom, JSON.stringify(far)).toBeLessThanOrEqual(far.panelBottom + 1);
  });
  test('TC-UXR-11: Ctrl+Shift+W 는 창이 아니라 탭을 닫는다 (UX-27)', async ({ page }) => {
    await waitForInit(page);
    await page.evaluate(async () => {
      const a = (window as any).app;
      await a.layout.tabAdd.addTab(a.focused, 'terminal');
      a.render();
    });
    const tabs = page.locator('#area .pn.focused .pn-tab');
    await expect(tabs).toHaveCount(2, { timeout: 10000 });
    const winId = await page.evaluate(() => (window as any).app.testing.aw().id);
    await focusTerminal(page);
    await page.keyboard.press('Control+Shift+KeyW');
    const ok = page.locator('.confirm-overlay .confirm-ok');
    await expect.poll(async () => (await ok.count()) > 0 || (await tabs.count()) === 1, { timeout: 10000 }).toBe(true);
    if (await ok.count()) await ok.first().click();
    await expect(tabs).toHaveCount(1, { timeout: 10000 });
    expect(await page.evaluate((id) => {
      const a = (window as any).app;
      return { active: a.testing.aw().id === id, exists: a.ws.windows.some((w: { id: string }) => w.id === id) };
    }, winId)).toEqual({ active: true, exists: true });
  });
});
