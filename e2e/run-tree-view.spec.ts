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
