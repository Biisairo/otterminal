import { test, expect, waitForInit } from './fixtures';

const settings = async (request: any) => (await request.get('/api/settings')).json();
const CLEAN = { themeName: 'Tokyo Night', customTheme: null, themeFollowSystem: false, themeNameDark: 'Tokyo Night', themeNameLight: 'GitHub Light',
  themeColor: '', confirmLeave: false, attnFavicon: true, layoutPresets: [], defaultPreset: -1 };

async function patch(request: any, over: Record<string, unknown>) {
  const cur = await settings(request);
  delete cur.shortcuts;
  await request.put('/api/settings', { data: { ...cur, ...over } });
}

async function openTab(page: any, tab: string) {
  if (!(await page.locator('#area #modal').isVisible())) await page.click('#settings-btn');
  await expect(page.locator('#area #modal')).toBeVisible();
  await page.click(`#modal .mtab[data-tab="${tab}"]`);
  await expect(page.locator('#panel-' + tab)).toBeVisible();
}

const items = (page: any) => page.locator('#theme-list .tl-item');
const item = (page: any, name: string) => items(page).filter({ hasText: new RegExp('^' + name + '$') });
const custom = (page: any) => items(page).filter({ hasText: /^사용자 정의/ });
const box = (page: any) => page.locator('.confirm-overlay');
const editor = (page: any) => page.locator('#custom-editor');
const bg = (page: any) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
const bgInput = (page: any) => page.locator('#ce-ui input[type=color]').first();

test.beforeEach(async ({ request }) => { await patch(request, CLEAN) });
test.afterEach(async ({ request }) => { await patch(request, CLEAN) });

test.describe('사용자 정의 테마 (FR-UQF-132·138·151)', () => {
  test('편집기를 열었다 닫기만 하면 아무것도 생기지 않는다', async ({ page, request }) => {
    await waitForInit(page);
    await openTab(page, 'theme');
    await page.click('#custom-toggle');
    await expect(editor(page)).toBeVisible();
    await page.click('#custom-toggle');
    await openTab(page, 'display');
    await page.locator('#ds-attnfavicon').uncheck();
    await expect.poll(async () => (await settings(request)).attnFavicon, { timeout: 10000 }).toBe(false);
    expect((await settings(request)).customTheme ?? null).toBeNull();
    await openTab(page, 'theme');
    await expect(item(page, 'Tokyo Night')).toHaveAttribute('aria-selected', 'true');
  });

  test('다른 테마를 골라도 보관되고, 새로고침 뒤에 다시 고를 수 있다', async ({ page, request }) => {
    await waitForInit(page);
    await openTab(page, 'theme');
    await page.click('#custom-toggle');
    await bgInput(page).fill('#003300');
    await expect(custom(page)).toHaveAttribute('aria-selected', 'true');
    await expect(custom(page)).toContainText('Tokyo Night');
    await expect.poll(() => bg(page)).toBe('#003300');
    await item(page, 'Nord').click();
    await expect(custom(page)).toHaveAttribute('aria-selected', 'false');
    await expect(editor(page)).toBeHidden();
    await expect.poll(async () => { const s = await settings(request); return [s.themeName, s.customTheme?.ui?.bg] }, { timeout: 10000 })
      .toEqual(['Nord', '#003300']);

    await waitForInit(page, { readyFor: { selector: '#area #modal' } });
    await openTab(page, 'theme');
    await expect(item(page, 'Nord')).toHaveAttribute('aria-selected', 'true');
    expect(await bg(page)).not.toBe('#003300');
    await custom(page).click();
    await expect.poll(() => bg(page)).toBe('#003300');
    await expect.poll(async () => (await settings(request)).themeName, { timeout: 10000 }).toBeNull();
  });

  test('보관한 것이 있을 때 편집을 시작하면 고르게 하고, 원본으로 되돌리기는 묻고 지운다', async ({ page, request }) => {
    await waitForInit(page);
    await openTab(page, 'theme');
    await page.click('#custom-toggle');
    await bgInput(page).fill('#003300');
    await item(page, 'Nord').click();
    await page.click('#custom-toggle');
    await expect(box(page)).toContainText('Nord');
    await page.keyboard.press('Escape');
    await expect(editor(page)).toBeHidden();
    await page.click('#custom-toggle');
    await box(page).locator('.theme-edit-new').click();
    await expect(editor(page)).toBeVisible();
    expect(await bgInput(page).inputValue()).not.toBe('#003300');
    await page.click('#custom-toggle');
    await expect.poll(async () => (await settings(request)).customTheme?.ui?.bg, { timeout: 10000 }).toBe('#003300');
    await page.click('#custom-toggle');
    await box(page).locator('.confirm-ok').click();
    await expect(editor(page)).toBeVisible();
    await expect(bgInput(page)).toHaveValue('#003300');
    const reset = page.locator('.ce-reset');
    await reset.click();
    await expect(box(page)).toContainText('Tokyo Night');
    await page.keyboard.press('Escape');
    await expect(custom(page)).toHaveCount(1);
    await reset.click();
    await box(page).locator('.confirm-ok').click();
    await expect(custom(page)).toHaveCount(0);
    await expect(item(page, 'Tokyo Night')).toHaveAttribute('aria-selected', 'true');
    await expect.poll(async () => { const s = await settings(request); return [s.themeName, s.customTheme] }, { timeout: 10000 })
      .toEqual(['Tokyo Night', null]);
  });

  test('시스템 따르기 중에는 편집할 수 없고 이유를 보인다', async ({ page }) => {
    await waitForInit(page);
    await openTab(page, 'theme');
    await page.click('#custom-toggle');
    await expect(editor(page)).toBeVisible();
    await page.locator('#ds-theme-follow').check();
    await expect(editor(page)).toBeHidden();
    await expect(page.locator('#custom-toggle')).toBeDisabled();
    await expect(page.locator('#custom-why')).toBeVisible();
    await page.locator('#ds-theme-follow').uncheck();
    await expect(page.locator('#custom-toggle')).toBeEnabled();
    await expect(page.locator('#custom-why')).toBeHidden();
  });
});

test.describe('테마 목록 (FR-UQF-145·154)', () => {
  test('Enter 로 고른 뒤에도 포커스가 그 항목에 남아 화살표로 이어 간다', async ({ page }) => {
    await waitForInit(page);
    await openTab(page, 'theme');
    await item(page, 'Tokyo Night').focus();
    await page.keyboard.press('ArrowDown');
    const name = await page.evaluate(() => document.activeElement!.querySelector('.tl-name')!.textContent!);
    await page.keyboard.press('Enter');
    await expect(item(page, name)).toHaveAttribute('aria-selected', 'true');
    await expect(item(page, name)).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(item(page, name)).not.toBeFocused();
    expect(await page.evaluate(() => document.activeElement!.classList.contains('tl-item'))).toBe(true);
  });

  test('반대 모드의 슬롯 항목은 다른 항목과 같은 높이다', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await waitForInit(page);
    await openTab(page, 'theme');
    await page.locator('#ds-theme-follow').check();
    const row = page.locator('#theme-list .tl-item').filter({ hasText: /^Solarized Light$/ });
    const before = (await row.boundingBox())!.height;
    await row.click();
    await expect.poll(() => page.evaluate('themeNameLight')).toBe('Solarized Light');
    expect((await row.boundingBox())!.height).toBe(before);
  });
});

test.describe('여러 창 (FR-UQF-140·141)', () => {
  test('두 창이 동시에 서로 다른 설정을 바꿔도 둘 다 남는다', async ({ page, context, request }) => {
    const other = await context.newPage();
    await waitForInit(page);
    await waitForInit(other);
    await openTab(page, 'display');
    await openTab(other, 'display');
    for (const on of [true, false, true]) {
      await Promise.all([page.locator('#ds-confirmleave').setChecked(on), other.locator('#ds-attnfavicon').setChecked(!on)]);
      await expect.poll(async () => { const s = await settings(request); return [s.confirmLeave, s.attnFavicon] }, { timeout: 10000 }).toEqual([on, !on]);
      await expect(other.locator('#ds-confirmleave')).toBeChecked({ checked: on });
      await expect(page.locator('#ds-attnfavicon')).toBeChecked({ checked: !on });
    }
    await other.close();
  });

  test('다른 곳에서 바꾼 테마·단축키·프리셋이 열려 있는 목록에 보인다', async ({ page, request }) => {
    await waitForInit(page);
    await openTab(page, 'theme');
    await patch(request, { themeName: 'Nord' });
    await expect(item(page, 'Nord')).toHaveAttribute('aria-selected', 'true', { timeout: 10000 });
    await openTab(page, 'shortcuts');
    await patch(request, { shortcuts: { newTab: 'Ctrl+Shift+KeyY' } });
    await expect(page.locator('.sc-key[data-action="newTab"]')).toHaveText(/Y$/, { timeout: 10000 });
    await openTab(page, 'presets');
    const preset = (name: string) => ({ name, layout: { type: 'pane', tabCount: 1 } });
    await patch(request, { layoutPresets: [preset('uqf-a')] });
    await expect(page.locator('.preset-name')).toHaveText(['uqf-a'], { timeout: 10000 });
  });

  test('프리셋 이름을 고치는 중에 온 변경은 입력을 지우지 않고, 녹음 중에 온 변경은 녹음을 끊지 않는다', async ({ page, request }) => {
    const preset = (name: string) => ({ name, layout: { type: 'pane', tabCount: 1 } });
    await patch(request, { layoutPresets: [preset('uqf-a')] });
    await waitForInit(page);
    await openTab(page, 'presets');
    await page.locator('.preset-name').dblclick();
    const inp = page.locator('.preset-rename-input');
    await inp.fill('uqf-b');
    await patch(request, { confirmLeave: true });
    await expect.poll(() => page.evaluate('confirmLeave'), { timeout: 10000 }).toBe(true);
    await expect(inp).toHaveValue('uqf-b');
    await inp.press('Enter');
    await expect(page.locator('.preset-name')).toHaveText(['uqf-b']);
    await expect.poll(async () => (await settings(request)).layoutPresets[0].name, { timeout: 10000 }).toBe('uqf-b');
    await openTab(page, 'shortcuts');
    const key = page.locator('.sc-key[data-action="attnNext"]');
    await key.click();
    await patch(request, { confirmLeave: false });
    await expect.poll(() => page.evaluate('confirmLeave'), { timeout: 10000 }).toBe(false);
    await expect(key).toHaveClass(/recording/);
    await page.keyboard.press('Escape');
  });
});
