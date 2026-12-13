import { Page } from '@playwright/test';

import { test, expect, waitForInit, addEditorRoot, switchToEditorRoot, SPLIT_H, rmTree } from './fixtures';
import * as fs from 'fs';
import * as path from 'path';
import { TMP, realPath } from './osenv';

const settingsTabs = (page: Page) => page.evaluate(() => {
  const a = (window as any).app;
  const out: { win: string; tab: string }[] = [];
  for (const w of a.ws.windows) for (const pn of a.testing.flattenPanes(w.layout)) for (const t of pn.tabs || []) if (t.type === 'settings') out.push({ win: w.id, tab: t.id });
  return out;
});
const view = (page: Page) => page.locator('#area #modal');
const focusedTab = (page: Page) => page.locator('#area .pn.focused .pn-tab.active .pn-tab-label');
const awId = (page: Page) => page.evaluate(() => (window as any).app.testing.aw()?.id ?? null);

async function openGear(page: Page) {
  await page.click('#settings-btn');
  await expect(view(page)).toBeVisible({ timeout: 10000 });
}

test.describe('설정 탭 (SETTINGS_TAB_SRS)', () => {
  test('TC-STB-1: ⚙ 는 포커스 칸에 설정 탭을 열고, 모달이 아니며, Esc 로 닫히지 않는다', async ({ page }) => {
    await waitForInit(page);
    await page.locator(SPLIT_H).click();
    await expect(page.locator('#area .pn')).toHaveCount(2);
    await openGear(page);
    await expect(focusedTab(page)).toHaveText('설정');
    await expect(page.locator('#modal-overlay')).toHaveCount(0);
    expect(await settingsTabs(page)).toHaveLength(1);
    const otherId = await page.locator('#area .pn:not(.focused)').getAttribute('data-paneid');
    const other = page.locator(`#area .pn[data-paneid="${otherId}"]`);
    await other.locator('.xterm').click();
    await page.keyboard.type('echo stb1-typed');
    await expect(other.locator('.xterm-rows')).toContainText('stb1-typed', { timeout: 10000 });
    await view(page).locator('#modal-search').click();
    await page.keyboard.press('Escape');
    await expect(view(page)).toBeVisible();
    expect(await settingsTabs(page)).toHaveLength(1);
  });

  test('TC-STB-2: 이미 있으면 그 탭으로 간다 · 갈래를 고른다 · 원격으로 둘이 오면 첫 것만 남는다', async ({ page, request }) => {
    await waitForInit(page);
    const w1 = await awId(page);
    await openGear(page);
    const first = await settingsTabs(page);
    await page.evaluate(async () => { await (window as any).app.testing.mkWindow(); (window as any).app.render() });
    await expect.poll(() => awId(page)).not.toBe(w1);
    await page.click('#settings-btn');
    await expect.poll(() => awId(page)).toBe(w1);
    expect(await settingsTabs(page)).toEqual(first);
    await page.evaluate(() => (window as any).app.testing.openSettings('shortcuts'));
    await expect(view(page).locator('.mtab.active')).toHaveAttribute('data-tab', 'shortcuts');

    const get = await request.get('/api/workspace');
    const rev = get.headers()['etag'] || '0';
    const win = (id: string, tab: string) => ({ id, name: id, layout: { type: 'pane', id: 'p-' + id, activeTab: tab, tabs: [{ id: tab, type: 'settings', name: '설정' }] } });
    await request.put('/api/workspace', {
      headers: { 'If-Match': rev, 'Content-Type': 'application/json' },
      data: JSON.stringify({ schemaVersion: 2, activeWindow: 'stb-a', windows: [win('stb-a', 'stb-tab-a'), win('stb-b', 'stb-tab-b')] }),
    });
    await expect.poll(async () => (await settingsTabs(page)).map((x) => x.tab), { timeout: 15000 }).toEqual(['stb-tab-a']);
  });

  test('TC-STB-3: Repo 창에서 열리고, 채팅 창에서 누르면 일반 창에 열린다', async ({ page, request }) => {
    const base = realPath(fs.mkdtempSync(path.join(TMP, 'otter-stb-')));
    try {
      await addEditorRoot(request, base);
      await waitForInit(page);
      const plain = await awId(page);
      await switchToEditorRoot(page, base);
      await openGear(page);
      const inRepo = await page.evaluate(() => { const a = (window as any).app; return a.testing.isEditorWin(a.testing.aw()) });
      expect(inRepo).toBe(true);
      await page.locator('#area .pn.focused .pn-tab.active .pn-tab-x').click();
      await expect.poll(async () => (await settingsTabs(page)).length).toBe(0);
      await page.locator('#sb-tabs .sb-tab[data-panel="chat"]').click();
      await expect.poll(() => page.evaluate(() => (window as any).app.testing.aw()?.type || '')).toBe('chat');
      await openGear(page);
      const tabs = await settingsTabs(page);
      expect(tabs).toHaveLength(1);
      expect(tabs[0].win).toBe(plain);
    } finally { rmTree(base) }
  });

  test('TC-STB-4: 새로고침 뒤에도 같은 자리에 있고, 다른 화면에도 보인다', async ({ page, browser }) => {
    await waitForInit(page);
    await openGear(page);
    const before = await settingsTabs(page);
    await page.reload();
    await expect(view(page)).toBeVisible({ timeout: 15000 });
    expect(await settingsTabs(page)).toEqual(before);
    await expect(view(page).locator('.mtab').first()).toBeVisible();
    const ctx = await browser.newContext();
    try {
      const p2 = await ctx.newPage();
      await p2.goto('/');
      await expect.poll(async () => (await settingsTabs(p2)).map((x) => x.tab), { timeout: 15000 }).toEqual(before.map((x) => x.tab));
    } finally { await ctx.close() }
  });

  test('TC-STB-5: × 로 닫히고, 서버 패널에 저장 안 한 수정이 있으면 묻는다', async ({ page }) => {
    await waitForInit(page);
    await openGear(page);
    await page.evaluate(() => (window as any).app.testing.openSettings('profile'));
    await expect(view(page).locator('#pf-save')).toBeVisible();
    await page.locator('#pf-name').fill('stbdirty' + Date.now() % 1000);
    await expect(page.locator('#pf-save')).toBeEnabled();
    await page.evaluate(() => { const a = (window as any).app; (window as any).__asked = 0; a.testing.confirmClose = async () => { (window as any).__asked++; return false } });
    const x = page.locator('#area .pn.focused .pn-tab.active .pn-tab-x');
    await x.click();
    await expect.poll(() => page.evaluate(() => (window as any).__asked)).toBe(1);
    expect(await settingsTabs(page)).toHaveLength(1);
    await page.evaluate(() => { (window as any).app.testing.confirmClose = async () => true });
    await x.click();
    await expect.poll(async () => (await settingsTabs(page)).length).toBe(0);
    await expect(view(page)).toHaveCount(0);
  });

  test('TC-STB-6: 같은 창을 두 칸이 볼 때 설정 화면은 한 칸에만 있다', async ({ page }) => {
    await waitForInit(page);
    await openGear(page);
    const w = await awId(page);
    await page.evaluate(() => (window as any).app.slot.ops.slotAdd());
    await page.evaluate((id) => (window as any).app.slot.ops.slotOpen(1, id), w);
    await page.evaluate(() => (window as any).app.render());
    await expect(page.locator('#area .slot')).toHaveCount(2);
    await expect(page.locator('#area #modal')).toHaveCount(1);
    const shown = () => page.evaluate(() => [...document.querySelectorAll('#area .slot')].map((s) => !!s.querySelector('#modal')));
    const before = await shown();
    expect(before.filter(Boolean)).toHaveLength(1);
    const loser = before.indexOf(false);
    await page.locator(`#area .slot[data-slot="${loser}"] .pn-tab`).filter({ hasText: '설정' }).click();
    await expect.poll(shown).toEqual(before.map((v) => !v));
    await expect(page.locator('#area #modal')).toHaveCount(1);
  });

  test('TC-STB-7: 설정 화면은 칸 크기를 따르고, 좁은 칸에서는 접힌 배치다', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await waitForInit(page);
    await openGear(page);
    const box = await view(page).boundingBox();
    const body = await page.locator('#area .pn.focused .pn-body').boundingBox();
    expect(box!.width).toBeGreaterThan(1000);
    expect(Math.abs(box!.width - body!.width)).toBeLessThanOrEqual(2);
    expect(Math.abs(box!.height - body!.height)).toBeLessThanOrEqual(2);
    const cols = () => view(page).evaluate((el) => getComputedStyle(el).display);
    expect(await cols()).toBe('grid');
    for (let i = 0; i < 3; i++) await page.locator(SPLIT_H).click();
    await page.locator('#area .pn').filter({ has: page.locator('#modal') }).locator('.pn-tab').filter({ hasText: '설정' }).click();
    await expect.poll(async () => (await view(page).boundingBox())!.width).toBeLessThan(720);
    await expect.poll(cols).not.toBe('grid');
  });

  test('TC-STB-8: 모바일 — ⚙ → 설정 탭 → 갈래 → 상세 → 뒤로 → 목록', async ({ page }) => {
    await waitForInit(page, { mode: 'mobile' });
    await page.evaluate(() => (window as any).app.testing.openSettings());
    await expect(view(page)).toBeVisible({ timeout: 10000 });
    expect(await settingsTabs(page)).toHaveLength(1);
    await expect(view(page)).toHaveAttribute('data-mview', 'list');
    await view(page).locator('.mtab[data-tab="display"]').click();
    await expect(view(page)).toHaveAttribute('data-mview', 'detail');
    await page.keyboard.press('Escape');
    await expect(view(page)).toHaveAttribute('data-mview', 'list');
    await view(page).locator('.mtab[data-tab="display"]').click();
    await view(page).locator('#modal-back').click();
    await expect(view(page)).toHaveAttribute('data-mview', 'list');
    expect(await settingsTabs(page)).toHaveLength(1);
  });
});

test.describe('항목 단위 검색 (FR-STS)', () => {
  test('TC-STS-1: 맞는 항목을 갈래 이름과 함께 한 목록으로, 그 자리에서 바꾸고, 없으면 안내, 비우면 원래 갈래', async ({ page }) => {
    await waitForInit(page);
    await openGear(page);
    await page.evaluate(() => (window as any).app.testing.openSettings('theme'));
    const q = view(page).locator('#modal-search');
    await q.fill('글꼴');
    await expect(page.locator('#ds-uifont')).toBeVisible();
    await expect(page.locator('#ds-termfont')).toBeVisible();
    await expect(page.locator('#ds-tabfix')).toBeHidden();
    const name = (t: string) => view(page).locator(`.mtab[data-tab="${t}"]`).evaluate((e) => (e.textContent || '').trim());
    const heads = await view(page).locator('.sts-head:visible').allTextContents();
    expect(heads.map((h) => h.trim())).toEqual(expect.arrayContaining([await name('display'), await name('terminal')]));
    expect(await page.evaluate(() => (CSS as any).highlights?.get('sts')?.size || 0)).toBeGreaterThan(0);
    await page.locator('#ds-uifont').fill('Menlo');
    await page.locator('#ds-uifont').blur();
    await expect.poll(() => page.evaluate('uiFontFamily')).toBe('Menlo');
    await page.locator('#ds-uifont').fill('');
    await page.locator('#ds-uifont').blur();
    await q.fill('zzqx없는낱말');
    await expect(view(page).locator('.sts-empty')).toHaveText('맞는 설정이 없습니다');
    await q.fill('');
    await expect(view(page).locator('.sts-empty')).toBeHidden();
    await expect(page.locator('#panel-theme')).toBeVisible();
    await expect(page.locator('#panel-display')).toBeHidden();
    await expect(view(page).locator('.mtab.active')).toHaveAttribute('data-tab', 'theme');
  });
});

test.describe('수정됨 · 기본값으로 (FR-STD)', () => {
  test('TC-STD-1: 기본값과 다르면 수정됨·기본값으로 가 서고, 누르면 돌아간다 — 서버 패널에는 없다', async ({ page }) => {
    await waitForInit(page);
    await openGear(page);
    await page.evaluate(() => (window as any).app.testing.openSettings('display'));
    const box = page.locator('#ds-confirmleave');
    const row = page.locator('.ds-row').filter({ has: box });
    if (await box.isChecked()) await row.locator('.std-reset').click();
    await expect(box).not.toBeChecked();
    await expect(row.locator('.std-mod')).toBeHidden();
    await box.click();
    await expect(row.locator('.std-mod')).toBeVisible();
    await expect(row.locator('.std-mod')).toHaveText('수정됨');
    const reset = row.locator('.std-reset');
    await expect(reset).toHaveText('기본값으로');
    await reset.click();
    await expect(box).not.toBeChecked();
    await expect(row.locator('.std-mod')).toBeHidden();
    await expect.poll(() => page.evaluate('confirmLeave')).toBe(false);
    await page.evaluate(() => (window as any).app.testing.openSettings('profile'));
    await expect(page.locator('#panel-profile .std-mod')).toHaveCount(0);
    await expect(page.locator('#panel-profile .std-reset')).toHaveCount(0);
  });
});
