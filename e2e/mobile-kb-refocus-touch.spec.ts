import { Page } from '@playwright/test';

import { test, expect, waitSettled } from './fixtures';

async function gotoMobile(page: Page) {
  await page.context().addInitScript(() => { sessionStorage.setItem('displayMode', 'mobile') });
  await page.goto('/');
  await page.waitForSelector('body.mobile', { timeout: 15000 });
  await waitSettled(page);
  await page.waitForSelector('#mobile-keybar .mkb-btn[data-act="kb"]', { timeout: 15000 });
  await page.waitForSelector('#area .pn.focused .xterm-helper-textarea', { timeout: 15000 });
  await page.evaluate(() => {
    const w = window as any;
    const p = w.app.testing.focusedTerminal();
    const ta = p.el.querySelector('.xterm-helper-textarea') as HTMLTextAreaElement;
    w.__frame = 0;
    const tick = () => { w.__frame++; requestAnimationFrame(tick) };
    requestAnimationFrame(tick);
    w.__ev = [];
    for (const t of ['blur', 'focus']) {
      ta.addEventListener(t, () => w.__ev.push({ t, f: w.__frame, m: ta.getAttribute('inputmode') }));
    }
  });
}

type Ev = { t: string; f: number; m: string | null };

const kbBtn = (page: Page) => page.locator('#mobile-keybar .mkb-btn[data-act="kb"]');
const events = (page: Page) => page.evaluate(() => (window as any).__ev as Ev[]);
const resetEvents = (page: Page) => page.evaluate(() => { (window as any).__ev = [] });
const taState = (page: Page) => page.evaluate(() => {
  const p = (window as any).app.testing.focusedTerminal();
  const ta = p.el.querySelector('.xterm-helper-textarea') as HTMLTextAreaElement;
  return { focused: document.activeElement === ta, mode: ta.getAttribute('inputmode') };
});
const focusTa = (page: Page) => page.evaluate(() => {
  const p = (window as any).app.testing.focusedTerminal();
  (p.el.querySelector('.xterm-helper-textarea') as HTMLTextAreaElement).focus();
});
const waitFrames = (page: Page, n: number) => page.evaluate((k) => new Promise<void>((res) => {
  let i = 0;
  const step = () => { if (++i >= k) res(); else requestAnimationFrame(step) };
  requestAnimationFrame(step);
}), n);

async function expectRefocusNextFrame(page: Page) {
  await expect.poll(async () => (await events(page)).some((e) => e.t === 'focus'), { timeout: 5000 }).toBe(true);
  const ev = await events(page);
  const blur = ev.find((e) => e.t === 'blur');
  const focus = ev.filter((e) => e.t === 'focus').pop() as Ev;
  expect(blur, '포커스가 있던 입력칸을 놓지 않았다').toBeTruthy();
  expect(focus.f, '같은 프레임에 blur·focus 를 했다').toBeGreaterThan((blur as Ev).f);
  expect(focus.m, 'focus 때 inputmode 가 남아 있었다').toBe(null);
  expect(await taState(page)).toEqual({ focused: true, mode: null });
}

test.describe('V-8a (FR-MKB-4 개정) — ⌨ 는 다음 프레임에 포커스를 다시 준다', () => {
  test('MKB10: 포커스가 있는 입력칸에서 ⌨ 를 누르면 blur 와 focus 가 다른 프레임이다', async ({ page }) => {
    await gotoMobile(page);
    await focusTa(page);
    expect(await taState(page)).toEqual({ focused: true, mode: 'none' });
    await resetEvents(page);

    await kbBtn(page).tap();
    await expectRefocusNextFrame(page);
  });

  test('MKB11: 키보드가 내려간 뒤 ⌨ 를 다시 눌러도 다음 프레임에 포커스를 받는다', async ({ page }) => {
    await gotoMobile(page);
    await focusTa(page);
    await kbBtn(page).tap();
    await expect.poll(async () => (await taState(page)).focused, { timeout: 5000 }).toBe(true);

    await page.evaluate(() => {
      document.body.classList.add('keyboard-up');
      (window as any).app.testing.mKbH = null;
      (window as any).app.testing.mobileVvApply();
    });
    expect(await taState(page)).toEqual({ focused: true, mode: 'none' });
    await resetEvents(page);

    await kbBtn(page).tap();
    await expectRefocusNextFrame(page);
  });

  test('MKB12: 한 프레임 안에 풀고 다시 막으면 포커스를 다시 주지 않는다', async ({ page }) => {
    await gotoMobile(page);
    await focusTa(page);
    await page.evaluate(() => {
      const p = (window as any).app.testing.focusedTerminal();
      p._kbAllow();
      p._kbSuppress();
    });
    await waitFrames(page, 3);
    expect(await taState(page)).toEqual({ focused: false, mode: 'none' });
  });
});
