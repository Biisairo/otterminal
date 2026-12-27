import { Page } from '@playwright/test';

import { test, expect, waitForInit } from './fixtures';
import { leave, realRoom, ROW, terminalWindow } from './chat-real-fx';
import { BOT, LIST, ME, USER, VIEW, arrive, enterRoom, openChat, person, post, room } from './chat-room-fx';

const input = (page: Page) => page.locator(VIEW + ' .chat-input');
const row = (page: Page, id: string) => page.locator(`${LIST} .chat-room:not(.chat-mine)[data-room="${id}"]`);
const tab = (page: Page, text: string) => page.locator('#area .pn-tab').filter({ hasText: text });
const ops = (rig: any, op: string) => rig.posts.filter((p: any) => p.op === op);
const two = { rooms: [room('r1', '#ops'), room('r2', '#dev')] };

async function closeTab(page: Page, text: string) {
  await tab(page, text).hover();
  await tab(page, text).locator('.pn-tab-x').click();
  await expect(tab(page, text)).toHaveCount(0);
}

async function reply(page: Page, i = 0) {
  const msg = page.locator(VIEW + ' .chat-msg').nth(i);
  await msg.hover();
  await msg.locator('.chat-msg-reply').click();
}

test('FR-UQF-196 방을 누르거나 키보드로 열거나 만들면 바로 쓸 수 있다', async ({ page }) => {
  const rig = await openChat(page, two);
  await row(page, 'r1').click();
  await expect(input(page)).toBeFocused();
  await page.keyboard.type('바로 쓴 글');
  await expect(input(page)).toHaveValue('바로 쓴 글');
  await row(page, 'r2').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator(VIEW + ' .chat-title')).toHaveText('#dev');
  await expect(input(page)).toBeFocused();
  await expect(input(page)).toHaveValue('');

  await page.locator(LIST + ' .chat-new').click();
  await page.locator('.chat-create-name').fill('new');
  rig.st.rooms.push(room('r3', 'new'));
  rig.reply.create = { body: { room: { id: 'r3' } } };
  await page.locator('.chat-create-name').press('Enter');
  await expect(page.locator(VIEW + ' .chat-title')).toHaveText('#new');
  await expect(input(page)).toBeFocused();
});

test('FR-UQF-196 모바일에서는 키보드를 부르지 않는다', async ({ page }) => {
  await openChat(page, { mobile: true });
  await row(page, 'r1').click();
  await expect(input(page)).toBeVisible();
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect(input(page)).not.toBeFocused();
});

test('FR-UQF-197 쓰던 글이 탭을 닫거나 새로고침해도 남고, 보내면 사라진다 (실제 데몬)', async ({ page, request }) => {
  const id = await realRoom(page, request, 'draft-real');
  try {
    await input(page).fill('첫 줄\n둘째 줄\n셋째 줄\n넷째 줄');
    const tall = (await input(page).boundingBox())!.height;
    await closeTab(page, '#draft-real');
    await page.locator(`${ROW}[data-room="${id}"]`).click();
    await expect(input(page)).toHaveValue('첫 줄\n둘째 줄\n셋째 줄\n넷째 줄');
    await expect.poll(async () => (await input(page).boundingBox())!.height).toBe(tall);
    await terminalWindow(page);
    await waitForInit(page);
    await page.locator('#sb-tabs .sb-tab[data-panel="chat"]').click();
    await page.locator(`${ROW}[data-room="${id}"]`).click();
    await expect(input(page)).toHaveValue('첫 줄\n둘째 줄\n셋째 줄\n넷째 줄');
    await input(page).press('Enter');
    await expect(page.locator(VIEW + ' .chat-msg')).toHaveCount(1);
    await expect(input(page)).toHaveValue('');
    await closeTab(page, '#draft-real');
    await page.locator(`${ROW}[data-room="${id}"]`).click();
    await expect(input(page)).toHaveValue('');
  } finally {
    await leave(request, id);
  }
});

test('FR-UQF-197 보내지 못한 글과 고른 상대와 답장이 함께 남고, 방에서 나가면 지운다', async ({ page }) => {
  const A = person('AAAA-aaaaaa1', 'mac/Shell'), B = person('AAAA-bbbbbb2', 'mac/Shell');
  const r1 = room('r1', '#ops', { members: 4, people: [USER, A, B, BOT] });
  const rig = await openChat(page, { rooms: [r1, room('r2', '#dev')], history: { r1: [post('m1', '둘째의 글', { from: B.id, fromLabel: B.label })] } });
  await enterRoom(page);
  await reply(page);
  await input(page).pressSequentially('네');
  rig.reply.send = { status: 502, code: 'chat_unreachable', body: { code: 'chat_unreachable' } };
  await input(page).press('Enter');
  await expect(page.locator('.toast.err')).toHaveCount(1);
  const kept = await input(page).inputValue();
  expect(kept).toMatch(/^@Shell \(bbbbbb\) 네$/);
  await closeTab(page, '#ops');
  await enterRoom(page);
  await expect(input(page)).toHaveValue(kept);
  await expect(page.locator(VIEW + ' .chat-reply-bar')).toContainText('둘째의 글');
  rig.reply.send = { body: { ok: true } };
  await input(page).press('Enter');
  await expect.poll(() => ops(rig, 'send').length).toBe(2);
  expect(ops(rig, 'send')[1].body).toMatchObject({ call: [B.id], reply: 'm1' });

  await input(page).fill('나가면 버릴 글');
  await row(page, 'r1').hover();
  await row(page, 'r1').locator('.chat-row-more').click();
  await page.locator('.chat-menu .ui-menu-item[data-id="leave"]').click();
  await expect(tab(page, '#ops')).toHaveCount(0);
  await enterRoom(page);
  await expect(input(page)).toHaveValue('');
});

test('FR-UQF-198 답장을 × 나 Esc 로 그만두면 답장이 넣은 이름만 사라진다', async ({ page }) => {
  const rig = await openChat(page, { history: { r1: [post('m1', '물음')] } });
  rig.reply.send = { body: { ok: true } };
  await enterRoom(page);
  const bar = page.locator(VIEW + ' .chat-reply-bar'), list = page.locator(VIEW + ' .chat-mention');
  await input(page).fill('쓰던 글');
  await reply(page);
  await expect(input(page)).toHaveValue('@builder 쓰던 글');
  await bar.locator('.chat-reply-cancel').click();
  await expect(bar).toBeHidden();
  await expect(input(page)).toHaveValue('쓰던 글');

  await reply(page);
  await input(page).press('End');
  await input(page).pressSequentially(' @bui');
  await expect(list).toBeVisible();
  await input(page).press('Escape');
  await expect(list).toBeHidden();
  await expect(bar).toBeVisible();
  await input(page).press('Escape');
  await expect(bar).toBeHidden();
  await expect(input(page)).toHaveValue('쓰던 글 @bui');

  await input(page).fill('@builder 내가 친 이름');
  await reply(page);
  await input(page).press('Escape');
  await expect(input(page)).toHaveValue('@builder 내가 친 이름');

  await input(page).fill('');
  await reply(page);
  await input(page).press('Escape');
  await input(page).pressSequentially('혼잣말');
  await input(page).press('Enter');
  await expect.poll(() => ops(rig, 'send').map((p: any) => p.body)).toEqual([{ room: 'r1', text: '혼잣말' }]);
});

test('FR-UQF-200 사라진 방의 탭은 흐리고, 안내 옆의 탭 닫기로 닫는다 (실제 데몬)', async ({ page, request }) => {
  const id = await realRoom(page, request, 'gone-real');
  const label = tab(page, '#gone-real').locator('.pn-tab-label');
  await expect(label).toHaveCSS('opacity', '1');
  await expect(page.locator(VIEW + ' .chat-meta-text')).toContainText('참가자 1');
  await leave(request, id);
  await expect(label).toHaveCSS('opacity', '0.5');
  await expect(page.locator(VIEW + ' .chat-note')).toContainText('방이 사라졌습니다');
  await expect(page.locator(VIEW + ' .chat-meta-text')).toHaveText('');
  await page.locator(VIEW + ' .chat-note').getByRole('button', { name: '탭 닫기' }).click();
  await expect(tab(page, '#gone-real')).toHaveCount(0);
});

test('FR-UQF-200 상대를 모르고 연 개인채팅 탭은 상대를 알면 이름이 바뀐다. 손으로 지은 이름은 그대로다', async ({ page }) => {
  const direct = room('d1', '', { kind: 'direct', people: [USER] });
  const rig = await openChat(page, { rooms: [room('r1', '#ops'), direct] });
  await page.locator(LIST + ' .chat-mine[data-room="d1"]').click();
  await expect(tab(page, '개인채팅')).toHaveCount(1);
  rig.st.rooms[1] = { ...direct, people: [USER, BOT] };
  await page.evaluate(() => (window as any).app.chat._onChatChanged());
  await expect(tab(page, 'builder')).toHaveCount(1);
  await expect(tab(page, '개인채팅')).toHaveCount(0);

  await tab(page, 'builder').locator('.pn-tab-label').dblclick();
  await page.locator('#area .pn-tab input').fill('개인채팅');
  await page.keyboard.press('Enter');
  await expect(tab(page, '개인채팅')).toHaveCount(1);
  await page.evaluate(() => (window as any).app.chat._onChatChanged());
  await expect(tab(page, '개인채팅')).toHaveCount(1);
});

test('FR-UQF-201 방 행의 툴팁은 만든 이와 목적을 말하고, 지금 보는 방을 강조한다', async ({ page }) => {
  await openChat(page, { rooms: [
    room('r1', '#ops', { purpose: '배포', creator: BOT.id, creatorName: BOT.label }), room('r2', '#ops', { purpose: '점검', creator: ME, creatorName: USER.label }),
  ] });
  await expect(row(page, 'r1')).toHaveAttribute('title', '#ops · 만든 이 builder · 참가자 2\n배포');
  await expect(row(page, 'r2')).toHaveAttribute('title', '#ops · 만든 이 나 · 참가자 2\n점검');
  const now = page.locator(LIST + ' .chat-room:not(.chat-mine)[aria-current="true"]');
  await expect(now).toHaveCount(0);
  await row(page, 'r1').click();
  await expect(now).toHaveCount(1);
  await expect(now).toHaveAttribute('data-room', 'r1');
  await row(page, 'r2').click();
  await expect(now).toHaveAttribute('data-room', 'r2');
  await arrive(page, post('m1', '새 글', { room: 'r1' }));
  await expect(now).toHaveCount(1);
  await expect(now).toHaveAttribute('data-room', 'r2');
  expect(await now.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(await row(page, 'r1').evaluate((el) => getComputedStyle(el).backgroundColor));
  await page.locator('#area .pn-tab.active .pn-tab-x').click();
  await expect(now).toHaveAttribute('data-room', 'r1');
  await page.locator('#area .pn-tab.active .pn-tab-x').click();
  await expect(now).toHaveCount(0);
});

test('FR-UQF-201 있는 이름으로 만들면 알리고, 한 번 더 눌러야 만든다', async ({ page }) => {
  const rig = await openChat(page, two);
  const name = page.locator('.chat-create-name'), note = page.locator('.chat-create-note');
  await page.locator(LIST + ' .chat-new').click();
  await name.fill('ops');
  await name.press('Enter');
  await expect(note).toContainText('같은 이름의 방');
  expect(ops(rig, 'create')).toHaveLength(0);
  await name.fill('dev');
  await name.press('Enter');
  await expect(note).toContainText('같은 이름의 방');
  expect(ops(rig, 'create')).toHaveLength(0);
  rig.st.rooms.push(room('r3', 'dev'));
  rig.reply.create = { body: { room: { id: 'r3' } } };
  await name.press('Enter');
  await expect(page.locator('.chat-create')).toHaveCount(0);
  expect(ops(rig, 'create').map((p: any) => p.body.name)).toEqual(['dev']);
});

test('FR-UQF-204 알림 단계 메뉴는 지금 단계에 체크를 보인다', async ({ page }) => {
  const rig = await openChat(page);
  await enterRoom(page);
  const items = page.locator('.chat-menu').getByRole('menuitemradio');
  const checked = () => items.evaluateAll((els) => els.map((e) => [e.getAttribute('aria-checked'), !!e.querySelector('svg, .ui-icon')]));
  await page.locator(VIEW + ' .chat-notify').click();
  await expect(items).toHaveCount(3);
  expect(await checked()).toEqual([['false', false], ['true', true], ['false', false]]);
  const left = await items.evaluateAll((els) => els.map((e) => Math.round(e.querySelector('span:last-of-type')!.getBoundingClientRect().left)));
  expect(new Set(left).size).toBe(1);
  rig.st.rooms[0].notify = 'all';
  await items.first().click();
  await expect(page.locator(VIEW + ' .chat-notify')).toContainText('모든 글');
  await page.locator(VIEW + ' .chat-notify').click();
  expect(await checked()).toEqual([['true', true], ['false', false], ['false', false]]);
});
