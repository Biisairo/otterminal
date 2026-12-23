import { test, expect, waitForInit, stubTopic } from './fixtures';

const RUN = '00000009-1111-4111-8111-111111111111';
const REF = 'o/r#1';
const STATES = ['working', 'waiting', 'done', 'failed', 'lost', 'done'];
const now = () => Math.floor(Date.now() / 1000);

function treeNodes(n: number): any[] {
  const out: any[] = [{ id: 'n1', runId: RUN, role: 'pay#1', parent: '', state: 'waiting-children', issue: 'o/r#1', title: '결제 모듈 전면 개편', agent: 'claude', leaf: false, contextRatio: 0.4 }];
  for (let i = 2; i <= n; i++) {
    const parent = i <= 6 ? 'pay#1' : 'pay#1›' + (2 + (i % 5));
    out.push({ id: 'n' + i, runId: RUN, role: parent + '›' + i, parent, state: STATES[i % 6], issue: 'o/r#' + i,
      title: '하위 이슈 ' + i + ' 재시도 정책', agent: 'claude', leaf: i > 6, contextRatio: 0.2 });
  }
  return out;
}

async function openTree(page: any, nodes: any[], init: any = {}) {
  const t = now();
  const actions = { 'run.close': { ok: true }, 'run.delete': { ok: true } };
  const members = nodes.map((x) => ({ ...x, toolId: 'tool-' + x.id, createdAt: t - 900, actions: {} }));
  const graph = { runId: RUN, short: 'a1b9', objective: '이슈 트리', state: 'open', isolation: 'none', createdAt: t - 9000, tree: REF,
    coordinatorToolId: 'tool-c', coordinatorAgent: 'claude', actions, members, edges: [], messages: [], timeline: [{ at: t - 9000, kind: 'run_start', text: 'x' }] };
  const list = [{ id: RUN, short: graph.short, objective: graph.objective, state: 'open', isolation: 'none', createdAt: graph.createdAt, members, actions, messages: [] }];
  const json = (r: any, body: any, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/api/runs', (r: any) => json(r, { runs: list }));
  await page.route('**/api/runs/*/graph', (r: any) => json(r, graph));
  await page.route('**/api/runs/tree?**', (r: any) => json(r, { tree: REF, runs: [], nodes }));
  await page.route('**/api/runs/issue-tree?**', (r: any) => json(r, { code: 'not_found', message: 'x' }, 404));
  await stubTopic(page, 'runs', () => ({ runs: list }));
  await stubTopic(page, 'run:' + RUN, () => graph);
  await waitForInit(page, init);
  if (init.mode === 'mobile') await page.locator('[data-m-tab="agents"], [data-m-tab="act"]').first().click();
  else if (!(await page.locator('#agents-panel.open').count())) await page.keyboard.press('Control+Shift+KeyO');
  await page.locator('#agents-panel .ag-tab[data-sec="runs"]').click();
  await page.evaluate(() => (window as any).app.testing.runsPanel()._runsRefresh());
  await page.locator('#agents-panel .runs-row[data-runid="' + RUN + '"]').click();
  const view = page.locator('#area .run-view.vis');
  await expect(view.locator('.run-tree.vis')).toBeVisible();
  return view;
}

const textPx = (view: any) => view.locator('.run-tree-svg').evaluate((svg: any) => {
  const s = svg.getScreenCTM().a;
  return Math.min(...[...svg.querySelectorAll('text')].map((e: any) => parseFloat(getComputedStyle(e).fontSize) * s));
});

test('V-URT-8: 노드 30개 트리는 글자 11px 이상으로 열리고 사람 차례 노드가 가운데이며, 맞춤은 전체를 보인다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const view = await openTree(page, treeNodes(30));
  const wrap = view.locator('.run-tree-wrap');
  await expect(view.locator('.run-tree-svg .run-tree-node')).toHaveCount(31);
  const offCenter = async () => {
    const a = (await wrap.boundingBox())!;
    const b = (await view.locator('.run-tree-node[data-member="n3"] .run-tree-box').boundingBox())!;
    return Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2);
  };
  await expect.poll(offCenter).toBeLessThanOrEqual(3);
  expect(await textPx(view)).toBeGreaterThanOrEqual(10.99);

  await wrap.locator('.run-tree-fit').click();
  const outside = () => wrap.evaluate((w: any) => {
    const a = w.getBoundingClientRect();
    return [...w.querySelectorAll('.run-tree-svg .run-tree-box')].filter((e: any) => {
      const b = e.getBoundingClientRect();
      return b.left < a.left - 1 || b.right > a.right + 1 || b.top < a.top - 1 || b.bottom > a.bottom + 1;
    }).length;
  });
  await expect.poll(outside).toBe(0);
  expect(await textPx(view)).toBeLessThan(10.99);
});

test('V-URT-8: 목록으로 바꾸면 한 줄 행으로 보이고, 접고 펴며, 새로 고쳐도 목록이다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const view = await openTree(page, treeNodes(30));
  const map = view.locator('.run-tree-view [data-view="map"]');
  const list = view.locator('.run-tree-view [data-view="list"]');
  await expect(map).toHaveAttribute('aria-pressed', 'true');
  await list.click();
  await expect(list).toHaveAttribute('aria-pressed', 'true');
  await expect(list).toBeFocused();
  await expect(view.locator('.run-tree-svg')).toHaveCount(0);
  const rows = view.locator('.run-tree-row');
  await expect(rows).toHaveCount(31);
  const row = view.locator('.run-tree-row[data-member="n3"]');
  await expect(row.locator('.run-tree-row-num')).toHaveText('#3');
  await expect(row.locator('.run-tree-row-title')).toHaveText('하위 이슈 3 재시도 정책');
  await expect(row.locator('.run-tree-row-state')).toHaveText('실패');
  await expect(view.locator('.run-tree-row[data-member="n1"] .run-tree-row-ctx')).toHaveText('40%');
  const right = await view.locator('.run-tree-row-state').evaluateAll((els: any[]) => els.map((e) => Math.round(e.getBoundingClientRect().right)));
  expect(new Set(right).size, '상태 열이 어긋났다').toBe(1);
  const heights = await rows.evaluateAll((els: any[]) => els.map((e) => e.getBoundingClientRect().height));
  expect(Math.max(...heights)).toBeLessThanOrEqual(30);

  const fold = row.locator('.run-tree-fold');
  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(fold).toBeFocused();
  expect(await rows.count()).toBeLessThan(31);
  await page.keyboard.press('Enter');
  await expect(rows).toHaveCount(31);

  await page.reload();
  await expect(view.locator('.run-tree-row')).toHaveCount(31);
});

test('V-URT-8: 모바일은 목록으로 열리고, 고른 그림을 기억한다', async ({ page }) => {
  const mobile = { mode: 'mobile', viewport: { width: 375, height: 812 } };
  const view = await openTree(page, treeNodes(30), mobile);
  const rows = view.locator('.run-tree-row');
  await expect(rows).toHaveCount(31);
  const box = await rows.evaluateAll((els: any[]) => els.map((e) => {
    const r = e.getBoundingClientRect();
    return { h: r.height, over: e.scrollWidth - e.clientWidth };
  }));
  expect(Math.min(...box.map((b: any) => b.h))).toBeGreaterThanOrEqual(44);
  expect(Math.max(...box.map((b: any) => b.over))).toBeLessThanOrEqual(0);
  await view.locator('.run-tree-view [data-view="map"]').click();
  await expect(view.locator('.run-tree-svg')).toBeVisible();
  await page.reload();
  await expect(view.locator('.run-tree-svg')).toBeVisible();
});

test.describe('모바일 그림 보기의 터치', () => {
  test.use({ hasTouch: true });

  test('V-URT-8: 미니맵이 없고 배율 단추는 영역 밖이며, 한 손가락은 화면을 스크롤하고 두 손가락은 확대하고 옮긴다', async ({ page }) => {
    const view = await openTree(page, treeNodes(30), { mode: 'mobile', viewport: { width: 375, height: 812 } });
    await view.locator('.run-tree-view [data-view="map"]').click();
    const wrap = view.locator('.run-tree-wrap');
    await expect(wrap).toBeVisible();
    await expect(view.locator('.run-tree-mini')).toBeHidden();
    expect(await textPx(view)).toBeGreaterThanOrEqual(10.99);
    await view.locator('.run-tree').evaluate((e: any) => e.scrollIntoView());
    const area = (await wrap.boundingBox())!;
    const gauge = (await view.locator('.run-tree-gauge').boundingBox())!;
    expect(gauge.y + gauge.height <= area.y || gauge.y >= area.y + area.height, '배율 단추가 트리를 덮는다').toBe(true);

    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, touchPoints: any[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints } as any);
    const viewBox = () => view.locator('.run-tree-svg').getAttribute('viewBox');
    const scrollTop = () => view.evaluate((e: any) => e.scrollTop);
    const cx = area.x + area.width / 2, cy = area.y + area.height / 2;

    const before = await viewBox();
    const top = await scrollTop();
    await touch('touchStart', [{ x: cx, y: cy + 100 }]);
    for (let i = 1; i <= 8; i++) await touch('touchMove', [{ x: cx, y: cy + 100 - i * 20 }]);
    await touch('touchEnd', []);
    await expect.poll(scrollTop).toBeGreaterThan(top + 50);
    expect(await viewBox(), '한 손가락이 트리를 옮겼다').toBe(before);

    let rest = -1;
    await expect.poll(async () => {
      const seen = await scrollTop();
      const still = seen === rest;
      rest = seen;
      return still;
    }, { intervals: [300] }).toBe(true);
    await view.locator('.run-tree').evaluate((e: any) => e.scrollIntoView());
    await expect.poll(async () => Math.abs((await wrap.boundingBox())!.y - area.y)).toBeLessThanOrEqual(1);
    const pct = async () => parseInt((await view.locator('.run-tree-pct').textContent()) || '0', 10);
    const from = await pct();
    const held = await scrollTop();
    const two = (gap: number, dy = 0) => [{ x: cx - gap, y: cy + dy, id: 0 }, { x: cx + gap, y: cy + dy, id: 1 }];
    await touch('touchStart', two(30));
    for (let i = 1; i <= 6; i++) await touch('touchMove', two(30 + i * 5));
    await expect.poll(pct).toBeGreaterThan(from * 1.8);
    const zoomed = await pct();
    const y0 = Number((await viewBox())!.split(' ')[1]);
    for (let i = 1; i <= 6; i++) await touch('touchMove', two(60, i * 10));
    await expect.poll(async () => Number((await viewBox())!.split(' ')[1])).toBeLessThan(y0 - 10);
    await touch('touchEnd', []);
    expect(Math.abs((await pct()) - zoomed)).toBeLessThanOrEqual(1);
    expect(await scrollTop(), '두 손가락이 화면을 스크롤했다').toBe(held);
  });
});
