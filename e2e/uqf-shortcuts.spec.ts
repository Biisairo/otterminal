import { test, expect, waitForInit, closeSettings } from './fixtures';

const settings = async (request: any) => (await request.get('/api/settings')).json();

async function resetShortcuts(request: any) {
  const cur = await settings(request);
  delete cur.shortcuts;
  await request.put('/api/settings', { data: cur });
}

async function openTab(page: any, tab: string) {
  if (!(await page.locator('#area #modal').isVisible())) await page.click('#settings-btn');
  await expect(page.locator('#area #modal')).toBeVisible();
  await page.click(`#modal .mtab[data-tab="${tab}"]`);
  await expect(page.locator('#panel-' + tab)).toBeVisible();
}

const key = (page: any, action: string) => page.locator(`.sc-key[data-action="${action}"]`);
const rowOf = (page: any, action: string) => page.locator('.sc-row', { has: key(page, action) });
const note = (page: any, action: string) => rowOf(page, action).locator('.sc-note');
const live = (page: any, action: string) => page.evaluate((a: string) => (window as any).shortcuts[a], action);
const box = (page: any) => page.locator('.confirm-overlay');

test.beforeEach(async ({ request, page }) => {
  await resetShortcuts(request);
  await waitForInit(page);
  await openTab(page, 'shortcuts');
});
test.afterEach(async ({ request }) => { await resetShortcuts(request) });

test.describe('녹음의 끝 (FR-UQF-130)', () => {
  test('바깥을 누르거나 갈래를 옮기면 녹음이 끝나고 키가 저장되지 않는다', async ({ page }) => {
    const btn = key(page, 'attnNext');
    await btn.click();
    await expect(btn).toHaveClass(/recording/);
    await page.locator('#panel-shortcuts .ds-hint').click();
    await expect(btn).not.toHaveClass(/recording/);
    await page.keyboard.press('Control+Shift+KeyY');
    expect(await live(page, 'attnNext')).toBe('');

    await btn.click();
    await openTab(page, 'display');
    await page.locator('#ds-uifs').click();
    await page.keyboard.press('Control+Shift+KeyY');
    expect(await live(page, 'attnNext')).toBe('');
  });

  test('녹음을 켠 채 설정을 닫고 터미널에서 친 글자는 터미널로 간다', async ({ page }) => {
    await key(page, 'attnNext').click();
    await closeSettings(page);
    await page.click('#area .pn.focused .xterm-screen');
    await page.keyboard.type('echo uqf-l');
    await page.keyboard.press('Enter');
    await expect(page.locator('#area .pn.focused .xterm-rows')).toContainText('echo uqf-l');
    expect(await live(page, 'attnNext')).toBe('');
  });

  test('Esc 는 녹음만 끝내고 포커스는 단추에 남는다', async ({ page }) => {
    const btn = key(page, 'newTab');
    await btn.click();
    await page.keyboard.press('Escape');
    await expect(btn).not.toHaveClass(/recording/);
    await expect(btn).toBeFocused();
    await expect(page.locator('#area #modal')).toBeVisible();
    expect(await live(page, 'newTab')).toBe('Ctrl+Shift+KeyT');
  });
});

test.describe('배정할 수 있는 키 (FR-UQF-133)', () => {
  test('수식키 없는 키와 Shift 만 있는 키는 이유를 보이고 녹음을 잇는다. F키는 받는다', async ({ page }) => {
    const btn = key(page, 'attnNext');
    await btn.click();
    for (const k of ['a', 'Backspace', 'Shift+KeyA', 'Enter']) {
      await page.keyboard.press(k);
      await expect(note(page, 'attnNext')).toContainText('Ctrl');
      await expect(btn).toHaveClass(/recording/);
      expect(await live(page, 'attnNext')).toBe('');
    }
    await page.keyboard.press('F8');
    await expect.poll(() => live(page, 'attnNext')).toBe('F8');
    await expect(note(page, 'attnNext')).toHaveText('');
  });

  test('해제하면 없음이 되고 새로고침 뒤에도 남으며, 그 키는 동작하지 않는다', async ({ page, request }) => {
    const clear = rowOf(page, 'sidebarToggle').locator('.sc-clear');
    await expect(rowOf(page, 'attnNext').locator('.sc-clear')).toBeDisabled();
    await clear.click();
    await expect(key(page, 'sidebarToggle')).toHaveText('없음');
    await expect(clear).toBeDisabled();
    await expect(rowOf(page, 'sidebarToggle').locator('.sc-reset')).toBeEnabled();
    await expect.poll(async () => (await settings(request)).shortcuts?.sidebarToggle, { timeout: 10000 }).toBe('');
    await waitForInit(page, { readyFor: { selector: '#area #modal' } });
    expect(await live(page, 'sidebarToggle')).toBe('');
    const collapsed = () => page.evaluate(() => (window as any).app.layout.tabOps.sidebarCollapsed());
    const before = await collapsed();
    await page.keyboard.press('Control+Shift+KeyE');
    expect(await collapsed()).toBe(before);
  });

  test('터미널이 쓰는 키와 브라우저가 막는 키는 배정하기 전에 묻는다', async ({ page }) => {
    const btn = key(page, 'attnNext');
    await btn.click();
    await page.keyboard.press('Control+KeyC');
    await expect(box(page)).toContainText('터미널');
    await page.keyboard.press('Escape');
    await expect(box(page)).toHaveCount(0);
    expect(await live(page, 'attnNext')).toBe('');
    await expect(btn).toBeFocused();
    await btn.click();
    await page.keyboard.press('Meta+KeyT');
    await expect(box(page)).toContainText('브라우저');
    await page.keyboard.press('Enter');
    await expect.poll(() => live(page, 'attnNext')).toBe('Meta+KeyT');
    await expect(btn).not.toHaveClass(/recording/);
  });
});

test.describe('겹침 (FR-UQF-134)', () => {
  test('이미 쓰는 키면 그 동작을 말하고, 취소하면 그대로, 바꾸면 상대가 해제된다', async ({ page, request }) => {
    const btn = key(page, 'newTab');
    await btn.click();
    await page.keyboard.press('Control+Shift+KeyW');
    await expect(box(page)).toContainText('탭 닫기');
    await box(page).locator('.confirm-cancel').click();
    expect(await live(page, 'newTab')).toBe('Ctrl+Shift+KeyT');
    expect(await live(page, 'closeTab')).toBe('Ctrl+Shift+KeyW');

    await btn.click();
    await page.keyboard.press('Control+Shift+KeyW');
    await box(page).locator('.confirm-ok').click();
    await expect.poll(async () => { const s = (await settings(request)).shortcuts; return [s?.newTab, s?.closeTab] }, { timeout: 10000 })
      .toEqual(['Ctrl+Shift+KeyW', '']);
    await expect(key(page, 'closeTab')).toHaveText('없음');

    await rowOf(page, 'closeTab').locator('.sc-reset').click();
    await expect(box(page)).toContainText('새 탭');
    await box(page).locator('.confirm-ok').click();
    await expect.poll(() => live(page, 'closeTab')).toBe('Ctrl+Shift+KeyW');
    expect(await live(page, 'newTab')).toBe('');
  });

  test('Mod 로 적힌 기본값과의 겹침도 찾는다', async ({ page }) => {
    await key(page, 'attnNext').click();
    await page.keyboard.press('Meta+Shift+KeyP');
    await expect(box(page)).toContainText('명령 팔레트');
  });

  test('이미 겹쳐 저장된 키는 두 행에 표시한다', async ({ page, request }) => {
    const cur = await settings(request);
    await request.put('/api/settings', { data: { ...cur, shortcuts: { newTab: 'Ctrl+Shift+KeyW' } } });
    await expect(note(page, 'newTab')).toContainText('탭 닫기', { timeout: 10000 });
    await expect(note(page, 'closeTab')).toContainText('새 탭');
    await expect(rowOf(page, 'splitH').locator('.sc-note')).toHaveText('');
  });
});
