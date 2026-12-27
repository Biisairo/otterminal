import { Page } from '@playwright/test';

import { test, expect, waitForInit } from './fixtures';

/**
 * THEME_COLOR_HSV_SRS: 테마색 (TC-TCH-7·8).
 */

const cssVar = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase(), name);
const saved = async (request: any) => (await (await request.get('/api/settings')).json()).themeColor;
const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

async function openTheme(page: Page) {
  await page.click('#settings-btn');
  await expect(page.locator('#area #modal')).toBeVisible({ timeout: 10000 });
  await page.click('.mtab[data-tab="theme"]');
  await expect(page.locator('#panel-theme')).toBeVisible();
}

async function slide(page: Page, axis: string, value: number, commit: boolean) {
  await page.locator(`#theme-color-sliders .tc-range[data-axis="${axis}"]`).evaluate((e: HTMLInputElement, a) => {
    e.value = String(a.value);
    e.dispatchEvent(new Event('input', { bubbles: true }));
    if (a.commit) e.dispatchEvent(new Event('change', { bubbles: true }));
  }, { value, commit });
}

test.describe('테마색', () => {
  test.afterEach(async ({ request }) => {
    const cur = await (await request.get('/api/settings')).json();
    await request.put('/api/settings', { data: { ...cur, themeColor: '', customTheme: null } });
  });

  test('TC-TCH-7: 켜고 H·S·V 를 움직이면 --bg 가 그 색이고, 놓으면 저장되며, 끄면 원본이다', async ({ page, request }) => {
    await waitForInit(page);
    await page.evaluate("customTheme=null;currentThemeName='Tokyo Night';applyThemeObj(THEMES['Tokyo Night'])");
    const vars0: Record<string, string> = await page.evaluate("themeVarsOf(THEMES['Tokyo Night'])");
    await openTheme(page);
    const row = page.locator('#theme-color-row');
    await expect(row).toBeVisible();
    expect((await row.boundingBox())!.y).toBeLessThan((await page.locator('#theme-list').boundingBox())!.y);
    const ranges = page.locator('#theme-color-sliders .tc-range');
    await expect(ranges).toHaveCount(3);
    await expect(ranges.first()).toBeDisabled();
    await expect(row.locator('.tc-swatch')).toHaveCount(8);
    await expect(row.locator('.tc-reset')).toBeDisabled();
    await row.locator('input.ui-switch').check();
    await expect(ranges.first()).toBeEnabled();
    await slide(page, 'h', 200, false);
    await slide(page, 's', 0.5, false);
    await slide(page, 'v', 0.25, false);
    const want: string = await page.evaluate('hexOfHsv(200,0.5,0.25)');
    await expect.poll(() => cssVar(page, '--bg')).toBe(want);
    expect(await page.evaluate('getAppliedTheme().ui.bg')).toBe(want);
    await expect(row.locator('.tc-hex')).toHaveText(want);
    await slide(page, 'v', 0.25, true);
    await expect.poll(() => saved(request)).toBe(want);
    await row.locator('input.ui-switch').uncheck();
    await expect.poll(() => cssVar(page, '--bg')).toBe(vars0['--bg'].toLowerCase());
    for (const k of ['--text', '--accent', '--accent2', '--danger']) expect(await cssVar(page, k), k).toBe(vars0[k].toLowerCase());
    await expect.poll(() => saved(request)).toBe('');
  });

  test('TC-TCH-7: 초기화는 지금 테마의 기본 배경색이고, 테마를 바꿔도 --bg 는 테마색이다', async ({ page, request }) => {
    await waitForInit(page);
    await page.evaluate("customTheme=null;currentThemeName='Tokyo Night';applyThemeObj(THEMES['Tokyo Night'])");
    await openTheme(page);
    const row = page.locator('#theme-color-row');
    await row.locator('input.ui-switch').check();
    await slide(page, 'h', 30, true);
    await slide(page, 'v', 0.9, true);
    const picked: string = await page.evaluate('themeColor');
    await page.locator('#theme-list .tl-item').filter({ hasText: /^Dracula$/ }).click();
    await expect.poll(() => page.evaluate('currentThemeName')).toBe('Dracula');
    await expect.poll(() => cssVar(page, '--bg')).toBe(picked);
    await row.locator('.tc-reset').click();
    const draculaBg: string = await page.evaluate("THEMES['Dracula'].ui.bg.slice(0,7).toLowerCase()");
    await expect.poll(() => saved(request)).toBe(draculaBg);
    await expect.poll(() => cssVar(page, '--bg')).toBe(draculaBg);
  });

  test('TC-TCH-7: 견본은 H 만 바꾸고, 목록의 점과 미리보기가 변환 결과다', async ({ page }) => {
    await waitForInit(page);
    await openTheme(page);
    const row = page.locator('#theme-color-row');
    await row.locator('input.ui-switch').check();
    await slide(page, 's', 0.4, true);
    await slide(page, 'v', 0.3, true);
    await row.locator('.tc-swatch').nth(2).click();
    const color: string = await page.evaluate('themeColor');
    expect(color).toBe(await page.evaluate('hexOfHsv(90,0.4,0.3)'));
    const want: string = await page.evaluate(`themeColorTheme(THEMES['Dracula'],${JSON.stringify(color)}).ui.accent`);
    const dot = page.locator('#theme-list .tl-item').filter({ hasText: /^Dracula$/ }).locator('.tl-dots span').nth(1);
    await expect.poll(() => dot.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(rgb(want));
    const applied: string = await page.evaluate('getAppliedTheme().ui.accent');
    expect(applied).toBe(await cssVar(page, '--accent'));
    await expect(page.locator('#theme-preview .pv-dot').first()).toHaveCSS('background-color', rgb(applied));
  });

  test('TC-TCH-7: 사용자 정의 편집기는 원본 값을 보이고, 켜져 있으면 안내가 선다', async ({ page }) => {
    await waitForInit(page);
    await page.evaluate("customTheme=null;currentThemeName='Tokyo Night';applyThemeObj(THEMES['Tokyo Night'])");
    await openTheme(page);
    await page.click('#custom-toggle');
    const hint = page.locator('#custom-editor .tc-hint');
    await expect(hint).toBeHidden();
    await page.locator('#theme-color-row input.ui-switch').check();
    await expect(hint).toBeVisible();
    const bgInput = page.locator('#ce-ui .ce-item').first().locator('input[type="color"]');
    const orig: string = await page.evaluate('getCurrentTheme().ui.bg');
    await expect(bgInput).toHaveValue(orig);
    await page.locator('#theme-color-row .tc-reset').click();
    await slide(page, 'v', 0.6, true);
    await expect.poll(() => cssVar(page, '--bg')).not.toBe(orig.toLowerCase());
    await expect(bgInput).toHaveValue(orig);
  });

  test('TC-TCH-8: 390px 모바일에서 손잡이·단추가 행 안에 들고 터치 하한을 지킨다', async ({ page }) => {
    await waitForInit(page, { mode: 'mobile', viewport: { width: 390, height: 844 } });
    await page.click('#m-bottom-bar .m-bb-btn[data-m-tab="windows"]');
    await openTheme(page);
    await page.locator('#theme-color-row input.ui-switch').check();
    const g = await page.evaluate(() => {
      const row = document.getElementById('theme-color-row')!;
      const sl = document.getElementById('theme-color-sliders')!;
      const inner = (el: HTMLElement) => el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight);
      const ctl = [...row.querySelectorAll<HTMLElement>('.tc-swatch, .tc-reset, .ui-switch, .tc-now')];
      const ranges = [...sl.querySelectorAll<HTMLElement>('.tc-range')];
      const side = (e: HTMLElement) => { const b = e.getBoundingClientRect(); return Math.min(b.width, b.height); };
      return {
        rowInner: inner(row),
        right: Math.max(...ctl.map((e) => e.getBoundingClientRect().right)),
        slInner: inner(sl.parentElement as HTMLElement),
        rangeRight: Math.max(...ranges.map((e) => e.getBoundingClientRect().right)),
        touchSide: Math.min(...[...row.querySelectorAll<HTMLElement>('.tc-swatch, .tc-reset, .tc-now')].map(side)),
        rangeH: Math.min(...ranges.map((e) => e.getBoundingClientRect().height)),
        touch: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--touch-min')),
      };
    });
    expect(g.right).toBeLessThanOrEqual(g.rowInner + 0.5);
    expect(g.rangeRight).toBeLessThanOrEqual(g.slInner + 0.5);
    expect(g.touchSide).toBeGreaterThanOrEqual(g.touch - 0.5);
    expect(g.rangeH).toBeGreaterThanOrEqual(g.touch - 0.5);
  });
});
