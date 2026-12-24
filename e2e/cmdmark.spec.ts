import { APIRequestContext, Page } from '@playwright/test';

import { test, expect, waitForInit, waitShellReady, closeSettings, JSON_HDR } from './fixtures';

test.skip(process.platform === 'win32', '셸 훅은 zsh · bash 에만 있다');

const MARK = '#area .pn.focused .xterm-decoration.cmdmark';

async function run(page: Page, cmd: string) {
  await page.keyboard.type(cmd);
  await page.keyboard.press('Enter');
}

async function states(page: Page) {
  return page.locator(MARK).evaluateAll((els) => els
    .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
    .map((e) => (e as HTMLElement).dataset.state));
}

const focused = (page: Page, fn: string) => page.evaluate(`(() => { const p = app.tool.search.focusedTerminal(); return (${fn})(p) })()`);

test.describe('명령 표식 (COMMAND_MARKS_SRS V-CMK-7)', () => {
  test.beforeEach(async ({ page }) => {
    await waitForInit(page);
    await waitShellReady(page);
    await page.click('#area .pn.focused .xterm-screen');
  });

  test('상태가 명령 줄에 서고 툴팁이 결과를 말한다 (FR-CMK-31)', async ({ page }) => {
    await run(page, 'echo one');
    await run(page, 'sh -c "exit 3"');
    await expect.poll(() => states(page)).toEqual(['done', 'failed']);
    await expect(page.locator(MARK + '[data-state="failed"]')).toHaveAttribute('title', /3/);
    const text = await focused(page, `p => [...p.marks.items].sort((a, b) => a.at.line - b.at.line).map(i => p.term.buffer.active.getLine(i.at.line).translateToString(true))`) as string[];
    expect(text[0]).toContain('echo one');
    expect(text[1]).toContain('exit 3');
    const cell = await page.locator('#area .pn.focused .xterm-screen').boundingBox();
    const box = await page.locator(MARK).first().boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(cell!.x + 0.5);
  });

  test('메뉴로 그 명령의 출력만 복사한다 (FR-CMK-32)', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await run(page, 'printf "aa\\nbb\\n"');
    await run(page, 'sh -c "exit 1"');
    await expect.poll(() => states(page)).toEqual(['done', 'failed']);
    await page.locator(MARK + '[data-state="done"]').click();
    await page.locator('.ui-menu.cmdmark-menu .ui-menu-item[data-id="copyOutput"]').click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('aa\nbb\n');
  });

  test('다시 그린 뒤에도 표식이 같은 줄에 서고 이동이 된다 (FR-CMK-21·28·30)', async ({ page }) => {
    await run(page, 'echo first');
    await run(page, 'seq 1 200');
    await run(page, 'printf tail');
    await run(page, 'echo last');
    await expect.poll(() => focused(page, `p => [...(p.marks.items || [])].filter(i => i.mark && i.mark.state === 'done').length`)).toBe(4);
    await focused(page, `p => { p.sleep(); p.wake() }`);
    const lines = `p => [...p.marks.items].sort((a, b) => a.at.line - b.at.line).map(i => p.term.buffer.active.getLine(i.at.line)?.translateToString(true)).join('|')`;
    await expect.poll(() => focused(page, lines)).toMatch(/echo first.*\|.*seq 1 200.*\|.*[%$] printf tail.*\|.*[%$] echo last/);
    const top = `p => p.term.buffer.active.getLine(p.term.buffer.active.viewportY).translateToString(true)`;
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+Shift+PageUp');
    await expect.poll(() => focused(page, top)).toContain('seq 1 200');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+Shift+PageDown');
    await expect.poll(() => focused(page, 'p => p.term.buffer.active.viewportY === p.term.buffer.active.baseY')).toBe(true);
  });
});

async function resetAlarm(request: APIRequestContext) {
  const cur = await (await request.get('/api/settings')).json();
  delete cur.cmdAlarmSec;
  await request.put('/api/settings', { headers: JSON_HDR, data: cur });
}

test.afterAll(({ request }) => resetAlarm(request));

test('오래 걸린 명령이 끝나면 다른 탭에 있어도 알린다 (FR-CMK-40·42·43)', async ({ page, request }) => {
  await resetAlarm(request);
  await waitForInit(page);
  await waitShellReady(page);
  await page.evaluate(() => (window as any).app.settings._openSettings('notify'));
  const input = page.locator('#ds-cmdalarm');
  await expect(input).toHaveValue('10');
  await input.fill('1');
  await input.blur();
  const saved = async () => (await (await request.get('/api/settings')).json()).cmdAlarmSec;
  await expect.poll(saved).toBe(1);
  await closeSettings(page);
  await page.click('#area .pn.focused .xterm-screen');
  await run(page, 'sleep 2; false');
  await page.evaluate(() => (window as any).app.layout.tabOps.addTabFocused());
  await expect(page.locator('#attn-badge')).toBeVisible({ timeout: 10_000 });
  await page.click('#attn-badge');
  await expect(page.locator('#attn-center .attn-reason')).toHaveText('명령이 실패했습니다 (2초)');
});
