import { Page } from '@playwright/test';

import { test, expect } from './fixtures';
import { LIST, ME, VIEW, USER, BOT, openChat, enterRoom, room, post, arrive } from './chat-room-fx';

// UX_RUN_TELEGRAM_SRS V-URT-31 (FR-URT-88) — id 조각, 표, 키보드, role="log", 노드 상태의 말, 복사.

const BUILDER = 'AAAA-abcdef123';
const ONLINE = {
  nodes: [{ fp: 'AAAA', name: 'mac', online: true }, { fp: 'BBBB', name: 'linux', online: false }],
  participants: [USER, { ...BOT, id: BUILDER }],
};
const TABLE = '| 이름 | 실패율 |\n|---|---|\n| a | 2.1% |\n| b | 0.3% |';

const openAll = (page: Page) => openChat(page, {
  rooms: [room('r1', 'ops'), room('r2', 'dev')], online: ONLINE,
  history: { r1: [post('m1', TABLE, { at: Date.now() - 3000 }), post('m2', '내 **글**', { from: ME, fromLabel: 'mac/User', fromKind: 'user', at: Date.now() - 2000 })] },
});
const row = (page: Page, id: string) => page.locator(`${LIST} .chat-room:not(.chat-mine)[data-room="${id}"]`);
const person = (page: Page, text: string) => page.locator(LIST + ' .chat-person').filter({ hasText: text });

test('V-URT-31 (FR-URT-88): id 조각은 툴팁에만 있고 노드 상태는 화면 언어다', async ({ page }) => {
  await openAll(page);
  await expect(person(page, 'builder')).toHaveAttribute('title', 'mac/builder · abcdef');
  await expect(person(page, 'builder')).not.toContainText('abcdef');
  await expect(person(page, '사람')).not.toContainText('me');
  await expect(page.locator(LIST + ' .chat-node').first()).toHaveAttribute('title', '온라인 · AAAA');
  await expect(page.locator(LIST + ' .chat-node').last()).toHaveAttribute('title', '연결 끊김 · BBBB');
});

test('V-URT-31 (FR-URT-88): 방과 참가자 행을 키보드로 열고, 새 글이 와도 포커스를 지킨다', async ({ page }) => {
  const rig = await openAll(page);
  await row(page, 'r2').focus();
  await arrive(page, post('n1', '새 글', { room: 'r2' }));
  await expect(row(page, 'r2').locator('.chat-row-last-text')).toHaveText('새 글');
  await expect(row(page, 'r2')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator(VIEW + ' .chat-title')).toHaveText('#dev');

  await person(page, 'builder').focus();
  await page.keyboard.press('Space');
  await expect.poll(() => rig.posts.filter((p) => p.op === 'direct').map((p) => p.body.participant)).toEqual([BUILDER]);
  await expect(page.locator('.chat-menu')).toHaveCount(0);
  await expect(person(page, '사람')).not.toHaveAttribute('role', 'button');

  const inRoom = page.locator(VIEW + ' .chat-people .chat-person').filter({ hasText: 'builder' });
  await inRoom.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.chat-menu')).toBeVisible();
});

test('V-URT-31 (FR-URT-88): 대화칸은 log 이고 표에 테두리와 여백이 있다', async ({ page }) => {
  await openAll(page);
  await enterRoom(page);
  await expect(page.locator(VIEW).getByRole('log', { name: '#ops' })).toBeVisible();
  const cell = await page.locator(VIEW + ' .chat-md td').first().evaluate((e) => {
    const c = getComputedStyle(e);
    return { line: parseFloat(c.borderTopWidth) > 0 && c.borderTopStyle === 'solid', x: parseFloat(c.paddingLeft), y: parseFloat(c.paddingTop), collapse: c.borderCollapse };
  });
  expect(cell.line).toBe(true);
  expect(cell.collapse).toBe('collapse');
  expect(Math.min(cell.x, cell.y)).toBeGreaterThan(0);
});

test('V-URT-31 (FR-URT-88): 짧은 글의 단추는 본문을 덮지 않고, 칸을 꽉 채운 글의 단추도 대화칸 안에 선다', async ({ page }) => {
  await openChat(page, { history: { r1: [post('m1', '짧음', { at: Date.now() - 3000 }), post('m2', '긴 글입니다. '.repeat(60), { at: Date.now() - 2000 }), post('m3', '짧음', { at: Date.now() - 1000 })] } });
  await enterRoom(page);
  const at = (i: number) => page.locator(VIEW + ' .chat-msg').nth(i).evaluate((el) => {
    const r = (e: Element) => e.getBoundingClientRect();
    const a = r(el.querySelector('.chat-msg-acts')!), t = r(el.querySelector('.chat-msg-text')!), m = r(el), l = el.closest('.chat-log')!;
    return { over: a.left < t.right && t.left < a.right && a.top < t.bottom && t.top < a.bottom, touch: a.left <= m.right, inside: a.right <= r(l).right, bar: l.scrollWidth > l.clientWidth };
  });
  for (const i of [0, 2]) expect(await at(i)).toEqual({ over: false, touch: true, inside: true, bar: false });
  expect(await at(1)).toMatchObject({ touch: true, inside: true, bar: false });
});

test('V-URT-31 (FR-URT-88): 글의 복사는 쓴 그대로를 넣고, 단추가 시각을 가리지 않는다', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openAll(page);
  await enterRoom(page);
  const msgs = page.locator(VIEW + ' .chat-msg');
  for (const [i, text] of [TABLE, '내 **글**'].entries()) {
    await msgs.nth(i).hover();
    const over = await msgs.nth(i).evaluate((el) => {
      const a = el.querySelector('.chat-msg-acts')!.getBoundingClientRect(), t = el.querySelector('.chat-msg-meta')!.getBoundingClientRect();
      const log = el.closest('.chat-log')!.getBoundingClientRect();
      return { time: a.left < t.right && t.left < a.right && a.top < t.bottom && t.top < a.bottom, out: a.left < log.left || a.right > log.right };
    });
    expect(over).toEqual({ time: false, out: false });
    await msgs.nth(i).locator('.chat-msg-copy').click();
    await expect.poll(() => page.evaluate(async () => (await navigator.clipboard.readText()).replaceAll('\r\n', '\n'))).toBe(text);
  }
  await expect(msgs.nth(1).locator('.chat-msg-reply')).toHaveCount(0);
});
