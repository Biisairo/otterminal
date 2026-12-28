import { APIRequestContext, Page } from '@playwright/test';

import { test, expect, waitForInit, waitShellReady, closeSettings, JSON_HDR } from './fixtures';

test.skip(process.platform === 'win32', '셸 훅은 zsh · bash 에만 있다');

const PIN = '#area .pn.focused .cmdpin';
const MOBILE = { width: 390, height: 844 };

async function run(page: Page, cmd: string) {
  await page.keyboard.type(cmd);
  await page.keyboard.press('Enter');
}

const focused = (page: Page, fn: string) => page.evaluate(`(() => { const p = app.testing.focusedTerminal(); return (${fn})(p) })()`);
const atBottom = `p => { const b = p.term.buffer.active; return b.viewportY === b.baseY }`;
const tail = `p => { const b = p.term.buffer.active; return Array.from({ length: p.term.rows }, (_, i) => b.getLine(b.viewportY + i)?.translateToString(true) || '').filter(Boolean) }`;
const doneCount = `p => [...(p.marks.items || [])].filter(i => i.mark && i.mark.state === 'done').length`;

async function resetPin(request: APIRequestContext) {
  const cur = await (await request.get('/api/settings')).json();
  delete cur.cmdPin;
  await request.put('/api/settings', { headers: JSON_HDR, data: cur });
}

test.describe('명령 고정 (COMMAND_PIN_SRS)', () => {
  test.beforeEach(async ({ page, request }) => {
    await resetPin(request);
    await waitForInit(page);
    await waitShellReady(page);
    await page.click('#area .pn.focused .xterm-screen');
  });

  test.afterAll(({ request }) => resetPin(request));

  test('V-CPN-1: 도는 동안 보이고, 끝나면 숨고, 올려 보면 보이고, 누르면 시작 줄로 간다', async ({ page }) => {
    await run(page, 'seq 1 200; sleep 4');
    await expect(page.locator(PIN)).toBeVisible();
    await expect(page.locator(PIN)).toContainText('seq 1 200; sleep 4');
    expect(await focused(page, atBottom)).toBe(true);
    await expect(page.locator(PIN)).toBeHidden({ timeout: 10_000 });
    expect(await focused(page, atBottom)).toBe(true);
    await focused(page, 'p => p.term.scrollLines(-20)');
    await expect(page.locator(PIN)).toBeVisible();
    await expect(page.locator(PIN)).toHaveAttribute('role', 'button');
    await page.locator(PIN).click();
    await expect.poll(() => focused(page, `p => p.term.buffer.active.getLine(p.term.buffer.active.viewportY).translateToString(true)`)).toContain('seq 1 200; sleep 4');
    await expect(page.locator(PIN)).toBeHidden();
  });

  test('V-CPN-2: 대체 화면과 보통 화면의 TUI 에서 숨는다', async ({ page }) => {
    await run(page, "printf '\\033[?2004h'; seq 1 200; sleep 3");
    await expect.poll(async () => (await focused(page, tail) as string[]).at(-1)).toBe('200');
    await expect(page.locator(PIN)).toBeHidden();
    await expect.poll(() => focused(page, doneCount), { timeout: 10_000 }).toBe(1);
    await focused(page, 'p => p.term.scrollLines(-20)');
    await expect(page.locator(PIN)).toBeVisible();
    await focused(page, 'p => p.term.scrollToBottom()');
    await run(page, 'seq 1 200 | less');
    await expect.poll(() => focused(page, 'p => p.term.buffer.active.type')).toBe('alternate');
    await expect(page.locator(PIN)).toBeHidden();
    await page.keyboard.press('q');
  });

  test('V-CPN-3: 시작 줄이 버퍼에서 밀려나거나 잠들었다 깨어도 같은 글이 보인다', async ({ page }) => {
    await focused(page, 'p => { p.term.options.scrollback = 100 }');
    await run(page, 'echo ready');
    await expect.poll(() => focused(page, doneCount)).toBe(1);
    await run(page, 'seq 1 400; sleep 8');
    await expect.poll(async () => (await focused(page, tail) as string[]).at(-1)).toBe('400');
    await expect(page.locator(PIN)).toContainText('seq 1 400; sleep 8');
    await focused(page, 'p => { p.sleep(); p.wake() }');
    await expect.poll(async () => (await focused(page, tail) as string[]).at(-1)).toBe('400');
    await expect(page.locator(PIN)).toContainText('seq 1 400; sleep 8');
  });

  test('V-CPN-4: 행 수를 바꾸지 않고, 고정 줄 위의 휠이 터미널을 굴린다', async ({ page }) => {
    const rows = await focused(page, 'p => p.term.rows');
    await run(page, 'seq 1 200; sleep 6');
    await expect(page.locator(PIN)).toBeVisible();
    expect(await focused(page, 'p => p.term.rows')).toBe(rows);
    const box = (await page.locator(PIN).boundingBox())!;
    const cell = await focused(page, `p => p.el.querySelector('.xterm-screen').getBoundingClientRect().height / p.term.rows`) as number;
    expect(Math.abs(box.height - cell)).toBeLessThan(2);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -300);
    await expect.poll(() => focused(page, atBottom)).toBe(false);
  });

  test('V-CPN-5: 설정을 끄면 곧바로 사라지고 켜면 보인다', async ({ page, request }) => {
    await run(page, 'seq 1 200');
    await expect.poll(() => focused(page, doneCount)).toBe(1);
    await focused(page, 'p => p.term.scrollLines(-20)');
    await expect(page.locator(PIN)).toBeVisible();
    await page.evaluate(() => (window as any).app.settings._openSettings('terminal'));
    const cb = page.locator('#ds-cmdpin');
    await expect(cb).toBeChecked();
    await cb.uncheck();
    await expect.poll(async () => (await (await request.get('/api/settings')).json()).cmdPin).toBe(false);
    await closeSettings(page);
    const look = 'p => p.marks.pin.look()?.lines.length || 0';
    await expect(page.locator('#area .pn.focused .xterm-screen')).toBeVisible();
    await focused(page, 'p => p.term.scrollLines(-1)');
    await expect.poll(() => focused(page, look)).toBe(0);
    await expect(page.locator(PIN)).toBeHidden();
    await page.evaluate(() => (window as any).app.settings._openSettings('terminal'));
    await cb.check();
    await closeSettings(page);
    await expect(page.locator('#area .pn.focused .xterm-screen')).toBeVisible();
    await focused(page, 'p => { p.term.scrollToBottom(); p.term.scrollLines(-20) }');
    await expect(page.locator(PIN)).toBeVisible();
  });

  test('V-CPN-6: 여러 줄 명령을 이어 보이고, 모바일에서는 마지막 한 줄이다', async ({ page }) => {
    await run(page, 'seq 1 200 |');
    await run(page, 'cat; sleep 30');
    await expect(page.locator(PIN + ' .cmdpin-line')).toHaveCount(2);
    await expect(page.locator(PIN)).toContainText('seq 1 200 |');
    await page.addInitScript(() => sessionStorage.setItem('displayMode', 'mobile'));
    await page.setViewportSize(MOBILE);
    await page.goto('/');
    await page.waitForSelector('body.mobile');
    await expect(page.locator('.cmdpin:visible .cmdpin-line')).toHaveCount(1);
    await expect(page.locator('.cmdpin:visible')).toContainText('cat; sleep 30');
  });
});
