import { Page } from '@playwright/test';

import { test, expect, waitForInit, stubTopic } from './fixtures';

// UX_RUN_TELEGRAM_SRS V-URT-30 (FR-URT-80·81) — 보내기 단추, 모바일의 Enter, 들어가기 단추.

const ME = 'AAAA-me';
const VIEW = '#area .chat-view.vis';

async function openRoom(page: Page, mobile = false) {
  const me = { id: ME, label: 'mac/User', kind: 'user', node: 'AAAA', online: true };
  const bot = { id: 'AAAA-b', label: 'mac/builder', kind: 'agent', node: 'AAAA', online: true };
  const st: any = {
    me: { id: ME, label: 'mac/User' }, helper: false,
    rooms: [{ id: 'r1', kind: 'group', name: '#ops', purpose: '', joined: true, members: 2, notify: 'called', people: [me, bot] }],
    online: { nodes: [], participants: [] },
  };
  const rig = { st, posts: [] as { op: string; body: any }[], failJoin: false };
  await stubTopic(page, 'chat', () => st);
  await page.route('**/api/chat**', (route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(st) });
    const op = new URL(req.url()).pathname.split('/').pop() || '';
    const body = req.postDataJSON();
    rig.posts.push({ op, body });
    if (op === 'join' && rig.failJoin) {
      return route.fulfill({ status: 409, contentType: 'application/json', headers: { 'X-Error-Code': 'no_such_room' }, body: '{"message":"no_such_room"}' });
    }
    if (op === 'join') st.rooms[0].joined = true;
    const out = op === 'send'
      ? { ok: true, msg: { ...body, id: 's' + rig.posts.length, from: ME, fromLabel: 'mac/User', fromKind: 'user', at: Date.now() } } : { ok: true };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  if (mobile) {
    await waitForInit(page, { mode: 'mobile', viewport: { width: 390, height: 844 } });
    await page.locator('#m-bottom-bar .m-bb-btn[data-m-tab="chat"]').click();
  } else {
    await waitForInit(page);
    await page.locator('#sb-tabs .sb-tab[data-panel="chat"]').click();
  }
  await page.locator('#sb-panel-chat .chat-room:not(.chat-mine)[data-room="r1"]').click();
  await expect(page.locator(VIEW + ' .chat-title')).toHaveText('#ops');
  return rig;
}

const restore = (page: Page) => page.evaluate(() => (window as any).app.chat._chatRestore());
const input = (page: Page) => page.locator(VIEW + ' .chat-input');
const send = (page: Page) => page.locator(VIEW + ' .chat-send');
const join = (page: Page) => page.locator(VIEW + ' .chat-join');

test('V-URT-30 (FR-URT-80): 모바일의 Enter 는 줄을 바꾸고 단추로 보낸다', async ({ page }) => {
  const rig = await openRoom(page, true);
  await expect(input(page)).toHaveAttribute('placeholder', '글을 쓰고 보내기를 누릅니다');
  await input(page).click();
  await page.keyboard.type('첫 줄');
  await page.keyboard.press('Enter');
  await page.keyboard.type('둘째 줄');
  await expect(input(page)).toHaveValue('첫 줄\n둘째 줄');
  expect(rig.posts.filter((p) => p.op === 'send')).toHaveLength(0);

  await expect(send(page)).toHaveText('보내기');
  const g = await send(page).evaluate((el) => {
    const r = el.getBoundingClientRect(), v = el.closest('.chat-view')!.getBoundingClientRect();
    return { h: r.height, inside: r.left >= v.left && r.right <= v.right && r.bottom <= v.bottom,
      min: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--touch-min')) };
  });
  expect(g.inside).toBe(true);
  expect(g.h).toBeGreaterThanOrEqual(g.min);
  await send(page).click();
  await expect.poll(() => rig.posts.filter((p) => p.op === 'send').map((p) => p.body)).toEqual([{ room: 'r1', text: '첫 줄\n둘째 줄' }]);
  await expect(input(page)).toHaveValue('');
  await expect(input(page)).toBeFocused();
});

test('V-URT-30 (FR-URT-80): 모바일에서도 @ 목록의 Enter 는 고르기다', async ({ page }) => {
  const rig = await openRoom(page, true);
  await input(page).click();
  await page.keyboard.type('@bu');
  await expect(page.locator(VIEW + ' .chat-mention')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(input(page)).toHaveValue('@builder ');
  expect(rig.posts.filter((p) => p.op === 'send')).toHaveLength(0);
});

test('V-URT-30 (FR-URT-80): 데스크톱의 Enter · Shift+Enter 는 그대로이고 단추로도 보낸다', async ({ page }) => {
  const rig = await openRoom(page);
  await expect(input(page)).toHaveAttribute('placeholder', 'Enter 로 보내고 Shift+Enter 로 줄을 바꿉니다');
  await input(page).click();
  await page.keyboard.type('a');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('b');
  await page.keyboard.press('Enter');
  await expect(input(page)).toHaveValue('');
  await send(page).click();
  await page.keyboard.type('c');
  await send(page).click();
  await expect.poll(() => rig.posts.filter((p) => p.op === 'send').map((p) => p.body.text)).toEqual(['a\nb', 'c']);
});

for (const mobile of [false, true]) {
  test('V-URT-30 (FR-URT-81): 들어가지 않은 방의 안내 옆 단추로 들어간다 — ' + (mobile ? '모바일' : '데스크톱'), async ({ page }) => {
    const rig = await openRoom(page, mobile);
    await expect(join(page)).toBeHidden();
    rig.st.rooms[0].joined = false;
    await restore(page);
    await expect(page.locator(VIEW + ' .chat-note')).toContainText('이 방에 들어가 있지 않습니다.');
    await expect(join(page)).toHaveText('들어가기');
    await expect(send(page)).toBeDisabled();

    rig.failJoin = true;
    await join(page).click();
    await expect.poll(() => rig.posts.filter((p) => p.op === 'join').length).toBe(1);
    await expect(join(page)).toBeEnabled();
    await expect(input(page)).toBeDisabled();

    rig.failJoin = false;
    await join(page).click();
    await expect(page.locator(VIEW + ' .chat-note')).toBeHidden();
    await expect(input(page)).toBeEnabled();
    await expect(send(page)).toBeEnabled();
    expect(rig.posts.filter((p) => p.op === 'join').map((p) => p.body)).toEqual([{ room: 'r1' }, { room: 'r1' }]);
  });
}

test('V-URT-30 (FR-URT-81): 사라진 방에는 들어가기 단추가 없다', async ({ page }) => {
  const rig = await openRoom(page);
  rig.st.rooms = [];
  await restore(page);
  await expect(page.locator(VIEW + ' .chat-note')).toContainText('방이 사라졌습니다.');
  await expect(join(page)).toBeHidden();
  await expect(send(page)).toBeDisabled();
});
