import { Page } from '@playwright/test';

import { test, expect, waitForInit, stubTopic, JSON_HDR } from './fixtures';

// PERF 3.4.9 — 채팅 화면 묶음 (D-30·D-31, perf/M3_DESIGN.md §3.4).
//
// 부팅은 chat 묶음(서버 경로 /b/<이름>.js)을 싣지 않는다. 그 탭을 처음 그릴 때 렌더러가 자리표시를 두고 묶음을 싣는다.
// 부팅 때 복원된 탭의 묶음은 바로 싣는다(D-31).

/** 페이지가 요청한 `b/<이름>.<확장자>` 를 모은다. 이동 전에 건다. */
function bundleRequests(page: Page) {
  const seen: string[] = [];
  page.on('request', (r) => {
    const m = /\/b\/([\w-]+\.(?:js|css))\?/.exec(r.url());
    if (m) seen.push(m[1]);
  });
  return seen;
}

async function mockChat(page: Page) {
  const st = {
    me: { id: 'me', label: 'mac/User' }, helper: false,
    rooms: [{ id: 'r1', kind: 'group', name: 'ops', purpose: '', joined: true, members: 2, people: [] }],
    online: { nodes: [], participants: [] },
  };
  await stubTopic(page, 'chat', () => st);
  await page.route('**/api/chat**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(route.request().method() === 'GET' ? st : {}) }));
}

test('TC-LZ9-1·2: 부팅은 chat 묶음을 싣지 않고, 채팅 목록을 처음 그릴 때 b/chat.js 가 한 번 실리고, 방을 열면 대화 화면이 그려진다', async ({ page }) => {
  const seen = bundleRequests(page);
  await mockChat(page);
  await waitForInit(page);
  expect(seen.filter((n) => n.startsWith('chat.'))).toEqual([]);
  expect(await page.evaluate(() => Screens.ready('chat'))).toBe(false);
  await page.locator('#sb-tabs .sb-tab[data-panel="chat"]').click();
  await expect(page.locator('#sb-panel-chat .chat-room:not(.chat-mine)[data-room="r1"]')).toBeVisible();
  // PERF 3.4.12.10: 사람 명령(`ChatHuman`)이 chat 묶음으로 옮겨 가 목록을 처음 그릴 때 묶음이 실린다.
  // ISSUE_TREE_CHAT_SRS §3.2: 채팅 탭의 CSS 도 그 묶음이다.
  expect(seen.filter((n) => n.startsWith('chat.')).sort()).toEqual(['chat.css', 'chat.js']);
  await page.locator('#sb-panel-chat .chat-room:not(.chat-mine)[data-room="r1"]').click();
  await expect(page.locator('#area .chat-view .chat-title')).toHaveText('#ops');
  expect(seen.filter((n) => n.startsWith('chat.')).sort()).toEqual(['chat.css', 'chat.js']);
});

test('TC-LZ9-3: 부팅 때 복원된 대화 탭은 그 묶음을 바로 싣고 그린다', async ({ page, request }) => {
  const made = await request.post('/api/chat/create', { headers: JSON_HDR, data: { name: 'restored', purpose: '' } });
  expect(made.status(), await made.text()).toBe(200);
  const id = (await made.json()).room.id as string;
  try {
    await waitForInit(page);
    await page.locator('#sb-tabs .sb-tab[data-panel="chat"]').click();
    await page.locator(`#sb-panel-chat .chat-room:not(.chat-mine)[data-room="${id}"]`).click();
    await expect(page.locator('#area .chat-view .chat-title')).toHaveText('#restored');
    await page.evaluate(() => (window as any).app.wsSave.save());
    const seen = bundleRequests(page);
    await waitForInit(page, { readyFor: { selector: '#area .chat-view .chat-title' } });
    expect(seen).toContain('chat.js');
    await expect(page.locator('#area .chat-view .chat-title')).toHaveText('#restored');
  } finally {
    await request.post('/api/chat/leave', { headers: JSON_HDR, data: { room: id } });
  }
});
