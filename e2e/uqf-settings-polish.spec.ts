import { test, expect, waitForInit } from './fixtures';

const settings = async (request: any) => (await request.get('/api/settings')).json();
const patch = async (request: any, over: Record<string, unknown>) =>
  request.put('/api/settings', { data: { ...(await settings(request)), ...over } });

async function openTab(page: any, tab: string) {
  if (!(await page.locator('#area #modal').isVisible())) await page.click('#settings-btn');
  await expect(page.locator('#area #modal')).toBeVisible();
  await page.click(`#modal .mtab[data-tab="${tab}"]`);
  await expect(page.locator('#panel-' + tab)).toBeVisible();
}

const PRESET = { name: 'uqf 프리셋', layout: { type: 'pane', tabs: 1 } };
const CLEAN = { layoutPresets: [], defaultPreset: -1, tabFixedWidth: false, tabWidthPx: 160 };

test.describe('설정 화면 다듬기 (FR-UQF-152·158)', () => {
  test.beforeEach(async ({ request }) => { await patch(request, CLEAN) });
  test.afterEach(async ({ request }) => { await patch(request, CLEAN) });

  test('고르기 칸에 펼침 표시가 있다', async ({ page }) => {
    await waitForInit(page);
    await openTab(page, 'display');
    for (const id of ['#ds-locale', '#ds-mode']) {
      await expect(page.locator(id)).not.toHaveCSS('background-image', 'none');
    }
  });

  test('상태바 항목은 이름을 눌러도 바뀐다', async ({ page }) => {
    await waitForInit(page);
    await openTab(page, 'statusbar');
    const row = page.locator('#panel-statusbar .sbs-row').first();
    const was = await row.locator('input').isChecked();
    await row.locator('span').click();
    expect(await row.locator('input').isChecked()).toBe(!was);
    await row.locator('span').click();
    expect(await row.locator('input').isChecked()).toBe(was);
  });

  test('프리셋 이름을 고치는 법을 적고, 좁은 패널의 단추 글자가 한 글자로 잘리지 않는다', async ({ page, request }) => {
    await patch(request, { layoutPresets: [PRESET], defaultPreset: 0 });
    await waitForInit(page);
    await expect(page.locator('#add-preset')).toBeVisible();
    const cut = await page.locator('#sb-panel-windows .sb-actions .ui-btn-label').evaluateAll((els: HTMLElement[]) =>
      els.filter((e) => e.offsetWidth > 0 && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    expect(cut).toEqual([]);
    await openTab(page, 'presets');
    await expect(page.locator('#panel-presets')).toContainText('두 번 누르면');
  });

  test('탭 너비가 40px 이어도 이름의 앞 글자가 보인다', async ({ page, request }) => {
    await patch(request, { tabFixedWidth: true, tabWidthPx: 40 });
    await waitForInit(page);
    const tab = page.locator('.pn-tab').first();
    await expect.poll(() => tab.evaluate((e: Element) => e.getBoundingClientRect().width)).toBe(40);
    await page.mouse.move(700, 500);
    const label = await tab.locator('.pn-tab-label').evaluate((e: HTMLElement) =>
      ({ w: e.clientWidth, cut: getComputedStyle(e).textOverflow }));
    expect(label.w).toBeGreaterThanOrEqual(16);
    expect(label.cut).toBe('clip');
    await tab.hover();
    await expect(tab.locator('.pn-tab-x')).toBeVisible();
  });

  test('모바일 기준 너비는 가까운 값으로 맞추고, 비우면 기본값이다', async ({ page }) => {
    await waitForInit(page);
    await openTab(page, 'display');
    const bp = page.locator('#ds-bp');
    for (const [typed, want] of [['100', '320'], ['5000', '2000'], ['900', '900'], ['', '768']]) {
      await bp.fill(typed);
      await bp.blur();
      await expect(bp).toHaveValue(want);
      await page.evaluate(() => sessionStorage.removeItem('mobileBreakpoint'));
    }
  });

  test('폰트·font 로도 글꼴을 찾고, 터미널 탭을 화면의 이름으로 부른다', async ({ page }) => {
    await waitForInit(page);
    await openTab(page, 'display');
    await expect(page.locator('#panel-display')).not.toContainText('Terminal 탭');
    const families = page.locator('#modal .ds-row:visible', { hasText: '글꼴' });
    for (const q of ['글꼴', '폰트', 'font', 'FONT']) {
      await page.fill('#modal-search', q);
      await expect(families, q).toHaveCount(2);
    }
    await page.fill('#modal-search', '없는폰트이름');
    await expect(families).toHaveCount(0);
  });
});
