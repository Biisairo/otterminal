import { test, expect, waitForInit } from './fixtures';

const settings = async (request: any) => (await request.get('/api/settings')).json();

async function patch(request: any, over: Record<string, unknown>) {
  await request.put('/api/settings', { data: { ...(await settings(request)), ...over } });
}

async function openTab(page: any, tab: string) {
  if (!(await page.locator('#area #modal').isVisible())) await page.click('#settings-btn');
  await expect(page.locator('#area #modal')).toBeVisible();
  await page.click(`#modal .mtab[data-tab="${tab}"]`);
  await expect(page.locator('#panel-' + tab)).toBeVisible();
}

const DEFAULTS = { termHistoryLines: 20000, uiFontSize: 14, termFontSize: 14, termFontFamily: '', uiFontFamily: '', focusEdgeLevel: 5, attnEdgeLevel: 5 };
const row = (page: any, id: string) => page.locator('.ds-row', { has: page.locator('#' + id) });
const confirmBox = (page: any) => page.locator('.confirm-overlay');
const DEBOUNCE_PASSED_MS = 900;

test.beforeEach(async ({ request }) => { await patch(request, DEFAULTS) });
test.afterEach(async ({ request }) => { await patch(request, DEFAULTS) });

test.describe('숫자 칸 (FR-UQF-129·144)', () => {
  test('서버 기록 줄 수를 치다 쉬어도 중간 값은 저장되지 않는다', async ({ page, request }) => {
    await waitForInit(page);
    await openTab(page, 'terminal');
    const puts: number[] = [];
    page.on('request', (r: any) => {
      if (r.method() === 'PUT' && new URL(r.url()).pathname === '/api/settings') puts.push(r.postDataJSON().termHistoryLines);
    });
    const inp = page.locator('#ds-termhist');
    await inp.click();
    await inp.press('ControlOrMeta+a');
    await inp.pressSequentially('5');
    // TEST-16: 저장이 "일어나지 않음" 을 잰다 — 디바운스(500ms)가 지나야 판정할 수 있다.
    await page.waitForTimeout(DEBOUNCE_PASSED_MS);
    expect((await settings(request)).termHistoryLines).toBe(20000);
    await inp.pressSequentially('0000');
    await inp.press('Enter');
    await expect.poll(async () => (await settings(request)).termHistoryLines, { timeout: 10000 }).toBe(50000);
    await expect(confirmBox(page)).toHaveCount(0);
    expect(new Set(puts)).toEqual(new Set([50000]));
  });

  test('기록을 줄일 때는 묻고, 취소하면 그대로다', async ({ page, request }) => {
    await waitForInit(page);
    await openTab(page, 'terminal');
    const inp = page.locator('#ds-termhist');
    await inp.fill('5000');
    await inp.press('Enter');
    await expect(confirmBox(page)).toContainText('20,000');
    await expect(confirmBox(page)).toContainText('5,000');
    await page.keyboard.press('Escape');
    await expect(confirmBox(page)).toHaveCount(0);
    await expect(inp).toHaveValue('20000');
    // TEST-16: 저장이 "일어나지 않음" 을 잰다 — 디바운스(500ms)가 지나야 판정할 수 있다.
    await page.waitForTimeout(DEBOUNCE_PASSED_MS);
    expect((await settings(request)).termHistoryLines).toBe(20000);

    await inp.fill('10');
    await inp.press('Enter');
    await expect(confirmBox(page)).toContainText('1,000');
    await page.keyboard.press('Enter');
    await expect(confirmBox(page)).toHaveCount(0);
    await expect(inp).toHaveValue('1000');
    await expect(row(page, 'ds-termhist').locator('[role=status]')).toContainText('1000~200000');
    await expect.poll(async () => (await settings(request)).termHistoryLines, { timeout: 10000 }).toBe(1000);
  });

  test('기본값으로 되돌려 기록이 줄 때도 묻는다', async ({ page, request }) => {
    await patch(request, { termHistoryLines: 60000 });
    await waitForInit(page);
    await openTab(page, 'terminal');
    const reset = row(page, 'ds-termhist').locator('.std-reset');
    await reset.click();
    await expect(confirmBox(page)).toContainText('60,000');
    await page.keyboard.press('Escape');
    await expect(page.locator('#ds-termhist')).toHaveValue('60000');
    await reset.click();
    await confirmBox(page).locator('.confirm-ok').click();
    await expect(page.locator('#ds-termhist')).toHaveValue('20000');
    await expect.poll(async () => (await settings(request)).termHistoryLines, { timeout: 10000 }).toBe(20000);
  });

  test('글자 크기는 확정할 때 한 번 바뀌고, 화살표는 곧바로, 범위 밖은 안내한다', async ({ page }) => {
    await waitForInit(page);
    await openTab(page, 'display');
    const inp = page.locator('#ds-uifs');
    const scale = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--fs-scale').trim());
    const before = await scale();
    await inp.click();
    await inp.press('ControlOrMeta+a');
    await inp.pressSequentially('2');
    expect(await scale()).toBe(before);
    await inp.pressSequentially('0');
    expect(await scale()).toBe(before);
    await inp.press('Enter');
    await expect.poll(scale).not.toBe(before);
    await expect(page.locator('#ds-uifont-preview')).toHaveCSS('font-size', '20px');
    const at20 = await scale();
    await inp.press('ArrowUp');
    await expect(inp).toHaveValue('21');
    await expect.poll(scale).not.toBe(at20);
    const note = row(page, 'ds-uifs').locator('[role=status]');
    await expect(note).toHaveText('');
    await inp.fill('99');
    await inp.blur();
    await expect(inp).toHaveValue('32');
    await expect(note).toContainText('8~32');
    await inp.fill('');
    await expect(note).toHaveText('');
    await inp.blur();
    await expect(inp).toHaveValue('14');
    await expect(note).toHaveText('');
    await expect.poll(scale).toBe(before);
  });
});

test.describe('글꼴 (FR-UQF-155·156)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      (window as any).queryLocalFonts = () => Promise.resolve(['Arial', 'Consolas', 'Courier New', 'Menlo'].map((family) => ({ family })));
    });
  });

  test('목록 단추는 전체를 열고 지금 값을 표시하며, 단추에서 키를 받는다', async ({ page, request }) => {
    await patch(request, { termFontFamily: 'Menlo' });
    await waitForInit(page);
    await openTab(page, 'terminal');
    const btn = page.locator('#ds-termfont-list'), pop = page.locator('#ds-termfont-pop');
    await btn.click();
    await expect(pop.locator('.fnt-item')).toHaveCount(4);
    await expect(pop.locator('.fnt-item[aria-selected=true]')).toHaveText(/Menlo/);
    await page.keyboard.press('Escape');
    await expect(pop).toHaveCount(0);
    await expect(page.locator('#area #modal')).toBeVisible();
    await btn.click();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await expect(pop).toHaveCount(0);
    await expect(page.locator('#ds-termfont')).toHaveValue('Courier New');
    await btn.click();
    await page.locator('#ds-termfont').fill('co');
    await expect(pop.locator('.fnt-item')).toHaveCount(2);
    await page.locator('#ds-termfont').press('Escape');
    await expect(pop).toHaveCount(0);
  });

  test('쓸 수 없는 이름은 이유를 말한다', async ({ page }) => {
    await waitForInit(page);
    await openTab(page, 'terminal');
    const inp = page.locator('#ds-termfont'), msg = page.locator('#ds-termfont-missing');
    await inp.fill('"Menlo"');
    await expect(msg).toBeVisible();
    await expect(msg).toContainText('따옴표');
    await inp.blur();
    await expect(inp).toHaveValue('');
    await expect(msg).toContainText('따옴표');
    await inp.fill('Menlo');
    await expect(msg).not.toContainText('따옴표');
  });
});

test.describe('가장자리 (FR-UQF-153)', () => {
  test('설명은 자기 항목 아래에 있고 기본값으로 되돌릴 수 있다', async ({ page, request }) => {
    await waitForInit(page);
    await openTab(page, 'display');
    for (const [id, words, key] of [['ds-focusedge', '키를 받지 않는 동안', 'focusEdgeLevel'], ['ds-attnedge', '주의가 필요한 도구', 'attnEdgeLevel']]) {
      await expect(page.locator(`.ds-row:has(#${id}) + .ds-hint`)).toContainText(words);
      const reset = row(page, id).locator('.std-reset');
      await expect(reset).toBeHidden();
      await page.locator('#' + id).fill('8');
      await expect(reset).toBeVisible();
      await expect.poll(async () => (await settings(request))[key], { timeout: 10000 }).toBe(8);
      await reset.click();
      await expect(page.locator('#' + id)).toHaveValue('5');
      await expect(reset).toBeHidden();
      await expect.poll(async () => (await settings(request))[key], { timeout: 10000 }).toBe(5);
    }
  });
});
