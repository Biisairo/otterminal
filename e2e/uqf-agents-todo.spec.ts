import { APIRequestContext, Page } from '@playwright/test';

import { test, expect, waitForInit } from './fixtures';
import { holdCmd } from './osenv';

const JSON_HDR = { 'Content-Type': 'application/json' };
const SESSION = '22222222-2222-4222-8222-222222222222';
const view = '.todo-view.vis';

const firstTool = (page: Page): Promise<string> => page.evaluate(() => (window as any).app.ws.windows[0].layout.tabs[0].toolId);

async function change(request: APIRequestContext, id: string, body: Record<string, unknown>) {
  const r = await request.post('/api/todos/change', { headers: JSON_HDR, data: { id, from: id, ...body } });
  expect(r.ok()).toBe(true);
  return (await r.json()).items;
}

const items = async (request: APIRequestContext, id: string) => (await (await request.get('/api/todos?id=' + id)).json()).items;

async function openTodo(page: Page) {
  await page.locator('#area .pn-tab').first().click({ button: 'right' });
  await page.locator('.ui-menu [data-id="todo"]').click();
  await expect(page.locator(view + ' .todo-add-title')).toBeVisible();
}

async function pasteInto(page: Page, sel: string, text: string) {
  await page.locator(sel).evaluate((el, s) => {
    const data = new DataTransfer();
    data.setData('text/plain', s);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
}

test('FR-UQF-168: 고치던 글은 Esc 나 탭 닫기 뒤에도 되돌릴 수 있다', async ({ page, request }) => {
  await waitForInit(page);
  const tool = await firstTool(page);
  await change(request, tool, { op: 'add', title: '고칠 일' });
  await openTodo(page);
  const title = page.locator(view + ' .todo-title', { hasText: '고칠 일' });
  const memo = page.locator(view + ' .todo-f-memo');
  const back = page.locator('#todo-undo .toast-act');

  await title.click();
  await page.keyboard.press('Escape');
  await expect(memo).toHaveCount(0);
  await expect(back).toHaveCount(0);

  await title.click();
  await memo.fill('길게 적은 지시');
  await page.keyboard.press('Escape');
  await expect(memo).toHaveCount(0);
  await back.click();
  await expect(memo).toHaveValue('길게 적은 지시');
  await expect(back).toHaveCount(0);

  await page.locator('#area .pn-tab.active .pn-tab-x').click();
  await expect(page.locator('#area .pn-tab')).toHaveCount(1);
  await back.click();
  await expect(memo).toHaveValue('길게 적은 지시');
  await page.locator(view + ' .todo-save').click();
  await expect.poll(async () => (await items(request, tool))[0].memo).toBe('길게 적은 지시');
  await expect(back).toHaveCount(0);
});

test('FR-UQF-168: 모아 보기에서 들어간 목록도 나온 뒤에 고치던 글을 되돌린다', async ({ page, request }) => {
  await waitForInit(page);
  const tool = await firstTool(page);
  await change(request, tool, { op: 'add', title: '패널의 일' });
  await page.evaluate(() => (window as any).app.agents.setAgentsPanelOpen(true));
  await page.locator('.ag-tab[data-sec="todo"]').click();
  const panel = page.locator('#agents-body .todo-all');
  await panel.locator('.todo-card').click();
  await panel.locator('.todo-title').click();
  await panel.locator('.todo-f-memo').fill('패널에서 적은 글');
  await panel.locator('.todo-all-back').click();
  await expect(panel.locator('.todo-f-memo')).toHaveCount(0);
  await page.locator('#todo-undo .toast-act').click();
  await expect(panel.locator('.todo-f-memo')).toHaveValue('패널에서 적은 글');
  await expect(page.locator('#area .pn-tab')).toHaveCount(1);
});

test('FR-UQF-169: 에이전트가 끝나 지워진 목록은 까닭을 말하고 복사할 수 있다', async ({ page, request, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await waitForInit(page);
  const tool = await firstTool(page);
  await page.locator('#area .xterm-helper-textarea').first().focus();
  await page.keyboard.type(holdCmd(300) + '\n');
  await expect.poll(async () => (await (await request.get('/api/tools/' + tool + '/busy')).json()).busy, { timeout: 15000 }).toBe(true);
  const said = async (path: string, data: Record<string, unknown>) =>
    expect((await request.post(path, { headers: JSON_HDR, data })).ok()).toBe(true);
  await said('/api/tools/session', { toolId: tool, sessionId: SESSION, agent: 'claude' });
  await said('/api/tools/activity/set', { toolId: tool, state: 'done', tool: '', detail: '', agent: 'claude' });
  await change(request, tool, { op: 'add', title: '남은 일', memo: '자세한 지시' });
  await openTodo(page);
  await expect(page.locator(view + ' .todo-row')).toHaveCount(1);
  await expect(page.locator(view + ' .todo-left')).toBeHidden();
  await page.locator('#area .pn-tab').first().click();
  await page.locator('#area .xterm-helper-textarea').first().focus();
  await page.keyboard.press('Control+c');
  await page.locator('#area .pn-tab').nth(1).click();
  await expect(page.locator(view + ' .todo-note')).toContainText('에이전트가 끝나', { timeout: 20000 });
  await page.locator(view + ' .todo-left').click();
  await expect.poll(() => page.evaluate(async () => (await navigator.clipboard.readText()).replaceAll('\r\n', '\n'))).toBe('- [ ] 남은 일\n  자세한 지시');
  await page.locator(view + ' .todo-add-title').fill('새 일');
  await page.keyboard.press('Enter');
  await expect(page.locator(view + ' .todo-row')).toHaveCount(1);
  await expect(page.locator(view + ' .todo-left')).toBeHidden();
});

test('FR-UQF-177: 할 일이 많아도 추가 칸이 보이고, 열면 거기에 포커스가 있다', async ({ page, request }) => {
  await waitForInit(page);
  const tool = await firstTool(page);
  for (let i = 1; i <= 60; i++) await change(request, tool, { op: 'add', title: '일 ' + i });
  await openTodo(page);
  await expect(page.locator(view + ' .todo-row')).toHaveCount(60);
  const add = page.locator(view + ' .todo-add-title');
  await expect(add).toBeFocused();
  await expect(add).toBeInViewport({ ratio: 1 });
  await page.keyboard.type('바로 적은 일');
  await page.keyboard.press('Enter');
  await expect(page.locator(view + ' .todo-row')).toHaveCount(61);
  await expect(add).toBeInViewport({ ratio: 1 });

  await page.evaluate(() => (window as any).app.agents.setAgentsPanelOpen(true));
  await page.locator('.ag-tab[data-sec="todo"]').click();
  await page.locator('#agents-body .todo-card').click();
  await expect(page.locator('#agents-body .todo-row')).toHaveCount(61);
  const inPanel = page.locator('#agents-body .todo-add');
  await expect(inPanel).toBeInViewport({ ratio: 1 });
  expect(await inPanel.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
});

test('FR-UQF-178: 긴 제목과 여러 줄은 메모로 옮기고 그 사실을 알린다', async ({ page, request }) => {
  await waitForInit(page);
  const tool = await firstTool(page);
  await openTodo(page);
  const add = view + ' .todo-add-title';
  const rest = page.locator(view + ' .todo-add-rest');
  await expect(rest).toBeHidden();
  await page.locator(add).fill('가'.repeat(260));
  await expect(rest).toBeVisible();
  await page.locator(add).press('Enter');
  await expect(rest).toBeHidden();
  await pasteInto(page, add, '첫 줄\n둘째 줄\n셋째 줄');
  await expect(page.locator(add)).toHaveValue('첫 줄');
  await expect(rest).toContainText('둘째 줄');
  await page.locator(add).press('Enter');
  await expect(page.locator(add)).toHaveValue('');
  const [long, lines] = await items(request, tool);
  expect([...long.title]).toHaveLength(200);
  expect(long.memo).toBe('가'.repeat(260));
  expect([lines.title, lines.memo]).toEqual(['첫 줄', '둘째 줄\n셋째 줄']);

  await page.locator(view + ' .todo-title', { hasText: '첫 줄' }).click();
  await page.locator(view + ' .todo-f-title').fill('');
  await pasteInto(page, view + ' .todo-f-title', '새 제목\n덧붙인 글');
  await expect(page.locator(view + ' .todo-f-title')).toHaveValue('새 제목');
  await expect(page.locator(view + ' .todo-f-memo')).toHaveValue('덧붙인 글\n둘째 줄\n셋째 줄');
  await page.locator(view + ' .todo-save').click();
  await expect.poll(async () => (await items(request, tool))[1].title).toBe('새 제목');
});

test('FR-UQF-179: 진행 중의 몫은 빗금이고 막대에 툴팁이 있다', async ({ page, request }) => {
  await waitForInit(page);
  const tool = await firstTool(page);
  const [a] = await change(request, tool, { op: 'add', title: '하는 일' });
  await change(request, tool, { op: 'add', title: '남은 일' });
  await change(request, tool, { op: 'edit', item: a.id, rev: a.rev, patch: { state: 'doing' } });
  await openTodo(page);
  const bar = page.locator(view + ' .todo-bar');
  await expect(bar).toHaveAttribute('title', '완료 0 · 진행 중 1');
  const fill = (cls: string) => bar.locator(cls).evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(await fill('.todo-bar-doing')).toContain('repeating-linear-gradient');
  expect(await fill('.todo-bar-done')).toBe('none');
});
