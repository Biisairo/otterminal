import { APIRequestContext, Page } from '@playwright/test';

import { test, expect, waitForInit, waitSettled } from './fixtures';

const JSON_HDR = { 'Content-Type': 'application/json' };

async function firstTool(page: Page): Promise<string> {
  const tool = await page.waitForFunction(() => (window as any).app.ws.windows[0]?.layout?.tabs?.[0]?.toolId);
  return tool.jsonValue();
}

async function change(request: APIRequestContext, id: string, body: Record<string, unknown>) {
  const r = await request.post('/api/todos/change', { headers: JSON_HDR, data: { id, from: id, ...body } });
  expect(r.ok()).toBe(true);
  return (await r.json()).items;
}

async function openTodo(page: Page) {
  await page.locator('#area .pn-tab').first().click({ button: 'right' });
  await page.locator('.ui-menu [data-id="todo"]').click();
  await expect(page.locator('.todo-view.vis .todo-add-title')).toBeVisible();
}

const row = (page: Page, title: string) => page.locator('.todo-view.vis .todo-row', { hasText: title });

async function addItem(page: Page, title: string) {
  await page.locator('.todo-view.vis .todo-add-title').fill(title);
  await page.keyboard.press('Enter');
  await expect(row(page, title)).toBeVisible();
}

test('V-TDO-7 (FR-TDO-90~93): 탭 메뉴로 열어 더하고, 상태를 바꾸고, 옮기고, 지운다', async ({ page }) => {
  await waitForInit(page);
  await openTodo(page);
  await expect(page.locator('.todo-note')).toBeVisible();
  await addItem(page, '첫 일');
  await addItem(page, '둘째 일');
  await expect(page.locator('.todo-count')).toContainText('0/2');
  await expect(page.locator('.todo-wait')).toBeVisible();

  await row(page, '첫 일').locator('.todo-more').click();
  await page.locator('.ui-menu [data-id="down"]').click();
  await expect(page.locator('.todo-row .todo-title')).toHaveText(['둘째 일', '첫 일']);
  await row(page, '첫 일').dragTo(row(page, '둘째 일'), { targetPosition: { x: 60, y: 3 } });
  await expect(page.locator('.todo-row .todo-title')).toHaveText(['첫 일', '둘째 일']);

  await row(page, '첫 일').locator('.todo-check').click();
  await expect(page.locator('.todo-count')).toContainText('1/2');
  await expect(row(page, '첫 일')).toHaveCount(0);
  await page.locator('.todo-done-fold').click();
  await expect(row(page, '첫 일')).toHaveClass(/state-done/);
  await row(page, '첫 일').locator('.todo-check').click();
  await expect(page.locator('.todo-count')).toContainText('0/2');
  await expect(row(page, '첫 일')).toHaveClass(/state-todo/);

  await row(page, '첫 일').locator('.todo-more').click();
  await page.locator('.ui-menu [data-id="remove"]').click();
  await page.locator('.confirm-btns .ui-btn-danger').click();
  await expect(page.locator('.todo-row')).toHaveCount(1);

  await openTodo(page);
  await expect(page.locator('#area .pn-tab')).toHaveCount(2);
});

test('V-TDO-7 (FR-TDO-92·94): 에이전트의 변경이 곧바로 보이고, 쓰던 글은 남는다', async ({ page, request }) => {
  await waitForInit(page);
  const tool = await firstTool(page);
  const [item] = await change(request, tool, { op: 'add', title: '에이전트의 일' });
  await openTodo(page);
  await expect(row(page, '에이전트의 일')).toBeVisible();

  await row(page, '에이전트의 일').locator('.todo-title').click();
  await page.locator('.todo-f-memo').fill('내가 쓰던 메모');
  await change(request, tool, { op: 'edit', item: item.id, rev: item.rev, patch: { state: 'doing' } });
  await change(request, tool, { op: 'add', title: '새로 넣은 일' });
  await expect(row(page, '새로 넣은 일')).toBeVisible();
  await expect(page.locator('.todo-f-memo')).toHaveValue('내가 쓰던 메모');

  await page.locator('.todo-save').click();
  await expect(page.locator('.todo-err')).toBeVisible();
  await expect(page.locator('.todo-f-memo')).toHaveValue('내가 쓰던 메모');
  await page.locator('.todo-save').click();
  await expect(row(page, '에이전트의 일').locator('.todo-memo')).toHaveText('내가 쓰던 메모');
  await expect(row(page, '에이전트의 일')).toHaveClass(/state-doing/);
});

test('V-TDO-7 (FR-TDO-10·77): 막힘은 이유를 받고, 자동 진행을 끈다', async ({ page, request }) => {
  await waitForInit(page);
  const tool = await firstTool(page);
  await openTodo(page);
  await addItem(page, '막힐 일');
  await row(page, '막힐 일').locator('.todo-more').click();
  await page.locator('.ui-menu [data-id="blocked"]').click();
  await expect(page.locator('.todo-f-reason')).toBeFocused();
  await page.locator('.todo-save').click();
  await expect(page.locator('.todo-err')).toBeVisible();
  await page.locator('.todo-f-reason').fill('답을 기다림');
  await page.locator('.todo-save').click();
  await expect(row(page, '막힐 일').locator('.todo-reason')).toHaveText('답을 기다림');
  await expect(page.locator('.todo-group').first()).toHaveClass(/group-ask/);

  await row(page, '막힐 일').locator('.todo-title').click();
  await page.locator('.todo-f-wait').selectOption('other');
  await page.locator('.todo-save').click();
  await expect(page.locator('.todo-group').first()).toHaveClass(/group-wait/);
  await expect(page.locator('.group-ask')).toHaveCount(0);

  await page.locator('.todo-auto-on').click();
  await expect(async () => {
    expect((await (await request.get('/api/todos?id=' + tool)).json()).auto).toBe(false);
  }).toPass();
  await expect(page.locator('.todo-auto-on')).not.toBeChecked();
});

test('V-TDO-7 (FR-TDO-93): 모바일에서 넘치지 않고, 누를 자리가 충분하다', async ({ page }) => {
  await page.context().addInitScript(() => { sessionStorage.setItem('displayMode', 'mobile') });
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await page.waitForSelector('body.mobile');
  await waitSettled(page);
  const tool = await firstTool(page);
  await page.evaluate((id) => (window as any).app.todos.open(id), tool);
  await expect(page.locator('.todo-view.vis .todo-add-title')).toBeVisible();
  await addItem(page, '휴대전화에서 넣은 조금 긴 제목의 할 일');
  const box = await page.locator('.todo-view.vis').evaluate((el) => [el.scrollWidth, el.clientWidth]);
  expect(box[0]).toBeLessThanOrEqual(box[1]);
  for (const sel of ['.todo-check', '.todo-more', '.todo-add-go']) {
    expect((await page.locator('.todo-view.vis ' + sel).first().boundingBox())!.height).toBeGreaterThanOrEqual(40);
  }
});

test('V-TDO-7 (FR-TDO-90): 새로고침해도 탭이 남고, 닫아도 도구는 산다', async ({ page }) => {
  await waitForInit(page);
  const tool = await firstTool(page);
  await openTodo(page);
  await addItem(page, '남을 일');
  await page.evaluate(() => (window as any).app.wsSave.save());
  await page.reload();
  await expect(row(page, '남을 일')).toBeVisible();
  await page.locator('#area .pn-tab.active .pn-tab-x').click();
  await expect(page.locator('#area .pn-tab')).toHaveCount(1);
  expect(await firstTool(page)).toBe(tool);
});

test('V-TDO-8 (FR-TDO-100·103): 답이 필요한 일이 맨 위이고, 먼저 끝나야 하는 일이 남으면 완료할 수 없다', async ({ page, request }) => {
  await waitForInit(page);
  const tool = await firstTool(page);
  const [a] = await change(request, tool, { op: 'add', title: '앞 일' });
  await change(request, tool, { op: 'add', title: '뒤 일', after: [a.id] });
  const c = (await change(request, tool, { op: 'add', title: '물을 일' }))[2];
  await change(request, tool, { op: 'edit', item: c.id, rev: c.rev, patch: { state: 'blocked', reason: '답을 기다림' } });
  await openTodo(page);
  await expect(page.locator('.todo-row .todo-title')).toHaveText(['물을 일', '앞 일', '뒤 일']);
  await expect(page.locator('.todo-group').first()).toHaveClass(/group-ask/);
  await expect(row(page, '뒤 일').locator('.todo-check')).toHaveAttribute('aria-disabled', 'true');
  await page.locator('.todo-row', { has: page.getByRole('button', { name: '앞 일', exact: true }) }).locator('.todo-check').click();
  await expect(row(page, '뒤 일').locator('.todo-check')).not.toHaveAttribute('aria-disabled', 'true');
});

test('V-TDO-9 (FR-TDO-114): 진행 중과 완료에 시간이 보인다', async ({ page, request }) => {
  await waitForInit(page);
  const tool = await firstTool(page);
  const [a] = await change(request, tool, { op: 'add', title: '재는 일' });
  const [b] = await change(request, tool, { op: 'edit', item: a.id, rev: a.rev, patch: { state: 'doing' } });
  expect(b.since).toBeGreaterThan(0);
  await openTodo(page);
  await expect(row(page, '재는 일').locator('.todo-time')).toHaveText('방금');
  await row(page, '재는 일').locator('.todo-check').click();
  await page.locator('.todo-done-fold').click();
  await expect(row(page, '재는 일').locator('.todo-time')).toHaveText('1분 안 걸림');
});

async function openOverview(page: Page) {
  if (!(await page.locator('#agents-panel.open').count())) await page.evaluate(() => (window as any).app.agents.setAgentsPanelOpen(true));
  await page.locator('.ag-tab[data-sec="todo"]').click();
  await expect(page.locator('#agents-body .todo-all')).toBeVisible();
}

test('V-TDO-10 (FR-TDO-120~125·127): 패널에서 모아 보고, 하나로 들어가 고치고, 둘 다 탭으로 꺼낸다', async ({ page, request }) => {
  await waitForInit(page);
  const tool = await firstTool(page);
  await openOverview(page);
  const panel = page.locator('#agents-body .todo-all');
  await expect(panel.locator('.todo-note')).toBeVisible();

  const [a] = await change(request, tool, { op: 'add', title: '물을 일' });
  await change(request, tool, { op: 'edit', item: a.id, rev: a.rev, patch: { state: 'blocked', reason: '답을 기다림' } });
  const b = (await change(request, tool, { op: 'add', title: '하는 일' }))[1];
  await change(request, tool, { op: 'edit', item: b.id, rev: b.rev, patch: { state: 'doing' } });
  await expect(panel.locator('.todo-ask')).toHaveCount(1);
  await expect(panel.locator('.todo-ask .todo-reason')).toHaveText('답을 기다림');
  await expect(panel.locator('.todo-card-title')).toHaveText('하는 일');
  await expect(page.locator('.ag-tab[data-sec="todo"] .ag-tab-n')).toHaveText('1');

  await panel.locator('.todo-card').click();
  await expect(panel.locator('.todo-row')).toHaveCount(2);
  await panel.locator('.todo-row', { hasText: '물을 일' }).locator('.todo-check').click();
  await expect(panel.locator('.todo-view .todo-count')).toContainText('1/2');
  await panel.locator('.todo-all-pop').click();
  await expect(page.locator('#area .todo-view.vis .todo-row')).toHaveCount(1);

  await panel.locator('.todo-all-back').click();
  await expect(panel.locator('.todo-ask')).toHaveCount(0);
  await panel.locator('.todo-all-pop').click();
  const tab = page.locator('#area .todo-all.vis');
  await expect(tab.locator('.todo-card')).toHaveCount(1);
  await expect(tab.locator('.todo-all-pop')).toBeHidden();
  await panel.locator('.todo-card').click();
  await expect(panel.locator('.todo-row')).toHaveCount(1);
  await tab.locator('.todo-card').click();
  await expect(tab.locator('.todo-row')).toHaveCount(1);
  await tab.locator('.todo-all-pop').click();
  await expect(page.locator('#area .todo-view.vis .todo-row')).toHaveCount(1);
  await expect(page.locator('#area .pn-tab')).toHaveCount(3);
});

test('V-TDO-10 (FR-TDO-127): 모아 보기 탭은 새로고침해도 남고, 모바일에서 넘치지 않는다', async ({ page, request }) => {
  await page.context().addInitScript(() => { sessionStorage.setItem('displayMode', 'mobile') });
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await page.waitForSelector('body.mobile');
  await waitSettled(page);
  const tool = await firstTool(page);
  await change(request, tool, { op: 'add', title: '휴대전화에서 보는 조금 긴 제목의 할 일' });
  await page.evaluate(() => (window as any).app.todos.openAll());
  const tab = page.locator('#area .todo-all.vis');
  await expect(tab.locator('.todo-card')).toHaveCount(1);
  await page.evaluate(() => (window as any).app.wsSave.save());
  await page.reload();
  await expect(tab.locator('.todo-card')).toHaveCount(1);
  await tab.locator('.todo-card').click();
  await expect(tab.locator('.todo-row')).toHaveCount(1);
  const box = await tab.evaluate((el) => [el.scrollWidth, el.clientWidth]);
  expect(box[0]).toBeLessThanOrEqual(box[1]);
});
