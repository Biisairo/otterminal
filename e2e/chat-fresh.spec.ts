import { Page } from '@playwright/test';

import { test, expect } from './fixtures';
import { ME, VIEW, openChat, enterRoom, room, post, arrive } from './chat-room-fx';

// UX_RUN_TELEGRAM_SRS V-URT-31 (FR-URT-87) — 위쪽을 읽는 동안 온 새 글의 단추. 읽던 자리는 그대로다.

const LOG = VIEW + ' .chat-log';
const fresh = (page: Page) => page.locator(VIEW + ' .chat-fresh');
const lines = (id: string, n: number, r = 'r1') => Array.from({ length: n }, (_, i) => post(id + i, '지난 글 ' + i, { room: r, at: Date.now() - (n - i) * 1000 - 5000 }));
const top = (page: Page) => page.locator(LOG).evaluate((e) => e.scrollTop);
const atEnd = (page: Page) => page.locator(LOG).evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight < 4);
const scrollTo = (page: Page, y: number) => page.locator(LOG).evaluate((e, v) => new Promise<void>((done) => { e.addEventListener('scroll', () => done(), { once: true }); e.scrollTop = v }), y);

async function openLong(page: Page, mobile = false) {
  const rig = await openChat(page, { mobile, rooms: [room('r1', 'ops'), room('r2', 'dev')], history: { r1: lines('m', 60) } });
  await enterRoom(page);
  await expect(page.locator(LOG + ' .chat-msg')).toHaveCount(60);
  await expect.poll(() => atEnd(page)).toBe(true);
  return rig;
}

for (const mobile of [false, true]) {
  test('V-URT-31 (FR-URT-87): 위쪽을 읽는 동안 온 글을 세고, 누르면 맨 아래로 간다 — ' + (mobile ? '모바일' : '데스크톱'), async ({ page }) => {
    await openLong(page, mobile);
    await expect(fresh(page)).toBeHidden();
    await arrive(page, post('n0', '맨 아래에서 받은 글'));
    await expect.poll(() => atEnd(page)).toBe(true);
    await expect(fresh(page)).toBeHidden();

    await scrollTo(page, 300);
    const y = await top(page);
    await arrive(page, post('n1', '새 글 하나'));
    await expect(fresh(page)).toHaveText('새 글 1개');
    await arrive(page, post('n2', '내가 다른 곳에서 쓴 글', { from: ME, fromLabel: 'mac/User', fromKind: 'user' }));
    await arrive(page, post('n3', '새 글 둘'));
    await expect(fresh(page)).toHaveText('새 글 2개');
    expect(await top(page)).toBe(y);

    const g = await fresh(page).evaluate((b, sel) => {
      const r = b.getBoundingClientRect(), l = document.querySelector(sel)!.getBoundingClientRect();
      return { inside: r.left >= l.left && r.right <= l.right && r.top >= l.top && r.bottom <= l.bottom, low: r.top > (l.top + l.bottom) / 2, mid: Math.abs((r.left + r.right) / 2 - (l.left + l.right) / 2) < 12 };
    }, LOG);
    expect(g).toEqual({ inside: true, low: true, mid: true });

    await fresh(page).click();
    await expect.poll(() => atEnd(page)).toBe(true);
    await expect(fresh(page)).toBeHidden();
  });
}

test('V-URT-31 (FR-URT-87): 손으로 맨 아래까지 내려가도 단추가 사라진다', async ({ page }) => {
  await openLong(page);
  await scrollTo(page, 300);
  await arrive(page, post('n1', '새 글'));
  await expect(fresh(page)).toBeVisible();
  await scrollTo(page, 1_000_000);
  await expect(fresh(page)).toBeHidden();
});

test('V-URT-31 (FR-URT-87): 다른 방을 보는 동안 온 글도 돌아오면 센다', async ({ page }) => {
  await openLong(page);
  await scrollTo(page, 300);
  const y = await top(page);
  await enterRoom(page, 'r2');
  await expect(page.locator(VIEW + ' .chat-title')).toHaveText('#dev');
  await arrive(page, post('n1', '새 글'));
  await enterRoom(page, 'r1');
  await expect(page.locator(VIEW + ' .chat-title')).toHaveText('#ops');
  await expect(fresh(page)).toHaveText('새 글 1개');
  expect(Math.abs((await top(page)) - y)).toBeLessThanOrEqual(1);
});

test('V-URT-31 (FR-URT-87): 글 수가 상한에 닿아 앞이 잘려도 읽던 글이 그대로다', async ({ page }) => {
  await openLong(page);
  await page.evaluate(() => { (window as any).app.chat._chatS().keep = 60 });
  await scrollTo(page, 900);
  const seen = () => page.locator(LOG).evaluate((l) => {
    const t = l.getBoundingClientRect().top;
    const el = [...l.querySelectorAll('.chat-msg')].find((m) => m.getBoundingClientRect().bottom > t)!;
    return { text: el.querySelector('.chat-msg-text')!.textContent!.trim(), off: Math.round(el.getBoundingClientRect().top - t) };
  });
  const before = await seen();
  await arrive(page, post('n1', '새 글'));
  await expect(fresh(page)).toHaveText('새 글 1개');
  const after = await seen();
  expect(after.text).toBe(before.text);
  expect(Math.abs(after.off - before.off)).toBeLessThanOrEqual(1);
});
