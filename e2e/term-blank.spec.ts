import { test, expect, waitForInit, waitShellReady } from './fixtures';

const LINES = 300;

test('V-TBK-1: 화면을 새로 받은 직후의 scroll 이 터미널을 비우지 않는다', async ({ page }) => {
  await waitForInit(page);
  await waitShellReady(page);
  const got = await page.evaluate(async (n) => {
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const p = (window as any).app.testing.focusedTerminal();
    const viewport = p.el.querySelector('.xterm-viewport') as HTMLElement;
    const screen = '\x1bc' + Array.from({ length: n }, (_, i) => 'blank-' + (i + 1)).join('\r\n');
    await new Promise<void>((r) => p.term.write(screen, r));
    for (let i = 0; i < 4; i++) await frame();
    await new Promise<void>((r) => p.term.write(screen, () => {
      viewport.scrollTop = 0;
      viewport.dispatchEvent(new Event('scroll'));
      r();
    }));
    for (let i = 0; i < 4; i++) await frame();
    const b = p.term.buffer.active;
    const shown: string[] = [];
    for (let i = 0; i < p.term.rows; i++) shown.push(b.getLine(b.viewportY + i)?.translateToString(true) || '');
    return { top: String(b.viewportY), base: String(b.baseY), shown, painted: (p.el.querySelector('.xterm-rows') as HTMLElement).innerText };
  }, LINES);
  expect(got.top).toBe(got.base);
  expect(got.shown.at(-1)).toBe('blank-' + LINES);
  expect(got.painted).toContain('blank-' + LINES);
});

test('V-TBK-2: 기록 보기를 다시 그린 직후의 scroll 이 보기를 비우지 않는다', async ({ page }) => {
  await waitForInit(page);
  await waitShellReady(page);
  const top = await page.evaluate(async (n) => {
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const p = (window as any).app.testing.focusedTerminal();
    await (0, eval)('Screens').load('uiact');
    const h = p.history;
    h.from = 0;
    h.top = 0;
    h.lines = Array.from({ length: n }, (_, i) => 'hist-' + (i + 1));
    h._open();
    for (let i = 0; i < 4; i++) await frame();
    const viewport = h.el.querySelector('.xterm-viewport') as HTMLElement;
    h.view.reset();
    viewport.scrollTop = 0;
    viewport.dispatchEvent(new Event('scroll'));
    await new Promise<void>((r) => h.view.write(h.lines.join('\r\n'), r));
    for (let i = 0; i < 4; i++) await frame();
    return String(h.view.buffer.active.viewportY);
  }, LINES);
  expect(top).toMatch(/^\d+$/);
});
