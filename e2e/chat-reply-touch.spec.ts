import { test, expect } from './fixtures';
import { VIEW, openChat, enterRoom, post } from './chat-room-fx';

// UX_RUN_TELEGRAM_SRS V-URT-30 (FR-URT-82·83) — 마우스가 없는 기기의 답장 단추와 입력칸 글자.

test('V-URT-30 (FR-URT-82): 마우스가 없으면 답장 단추가 늘 보이고 글을 가리지 않는다', async ({ page }) => {
  await openChat(page, { mobile: true, history: { r1: [post('m1', '짧은 글', { at: Date.now() - 2000 }), post('m2', '오른쪽 끝까지 가는 긴 글입니다. '.repeat(8), { at: Date.now() - 1000 })] } });
  await enterRoom(page);
  const msgs = page.locator(VIEW + ' .chat-msg');
  await expect(msgs).toHaveCount(2);
  for (const i of [0, 1]) {
    const g = await msgs.nth(i).evaluate((el) => {
      const b = el.querySelector('.chat-msg-reply')!, r = b.getBoundingClientRect(), t = el.querySelector('.chat-msg-text')!.getBoundingClientRect(), m = el.getBoundingClientRect();
      let opacity = 1;
      for (let e: Element | null = b; e; e = e.parentElement) opacity *= parseFloat(getComputedStyle(e).opacity);
      return { opacity, over: !(r.left >= t.right || r.top >= t.bottom || r.right <= t.left || r.bottom <= t.top),
        inside: r.left >= m.left && r.right <= m.right + 1 && r.top >= m.top && r.bottom <= m.bottom + 1, w: r.width, h: r.height,
        min: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--touch-min')) };
    });
    expect(g.opacity).toBe(1);
    expect(g.over).toBe(false);
    expect(g.inside).toBe(true);
    expect(Math.min(g.w, g.h)).toBeGreaterThanOrEqual(g.min);
  }
  await msgs.first().locator('.chat-msg-reply').tap();
  await expect(page.locator(VIEW + ' .chat-reply-bar')).toContainText('짧은 글');
});

test('V-URT-30 (FR-URT-83): 모바일 입력칸 글자는 16px 이상이고 채팅 글자 크기가 더 크면 그 값이다', async ({ page }) => {
  await openChat(page, { mobile: true });
  await enterRoom(page);
  const size = (scale: number) => page.evaluate(([sel, s]) => {
    document.documentElement.style.setProperty('--chat-fs-scale', String(s));
    return parseFloat(getComputedStyle(document.querySelector(sel as string)!).fontSize);
  }, [VIEW + ' .chat-input', scale] as const);
  expect(await size(0.6)).toBe(16);
  expect(await size(1)).toBe(16);
  expect(await size(2)).toBe(28);
});
