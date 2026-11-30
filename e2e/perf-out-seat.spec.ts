import { Page } from '@playwright/test';

import { test, expect, waitForInit, waitShellReady, waitSettled, JSON_HDR } from './fixtures';
import { nodeScriptCmd } from './osenv';

/**
 * PERF M6 FR-OUT (D-71) — 데몬은 좌석을 쥔(보이는) 도구의 출력만 서버로 민다.
 *
 * 서버는 숨은 도구의 출력을 받지 않으므로 마지막 출력 시각을 데몬에 묻는다. 숨은 도구가 출력하는 동안
 * `wait --for ready` 의 정지 판정(quiescence, 3초)이 서버의 낡은 거울 값으로 준비라고 하면 안 된다.
 * 숨은 동안 난 출력은 다시 보일 때 스냅숏으로 화면에 온다(FR-TRM-4).
 */

const onPane = (page: Page, id: string, slot: number, fn: string) => page.evaluate(`(() => {
  const a = window.app;
  const p = a.tools.get(a.slot.slotKey(${JSON.stringify(id)}, ${slot}));
  if (!p) return null;
  return (${fn})(p);
})()`);

const asleep = `p => !!p.term && !p._sock.live && !p._sock.want`;

const hasText = (s: string) => `p => {
  if (!p.term) return false;
  const b = p.term.buffer.active;
  for (let i = 0; i < b.length; i++) if ((b.getLine(i)?.translateToString(true) || '').includes(${JSON.stringify(s)})) return true;
  return false;
}`;

async function twoTabs(page: Page) {
  await waitForInit(page, { clearLocalStorage: true });
  await waitShellReady(page);
  const first = await page.evaluate(() => {
    const a = (window as any).app;
    return { pane: a.focused, tool: a.testing.focusedTerminal().id };
  });
  await page.evaluate(async (pn) => (window as any).app.layout.tabAdd.addTab(pn, 'terminal'), first.pane);
  await waitSettled(page);
  await waitShellReady(page);
  return page.evaluate((f) => {
    const a = (window as any).app;
    const loc = a.tool.life.findToolLocation(f.tool);
    return { pane: f.pane, x: f.tool, xTab: loc.tab.id };
  }, first);
}

test('TC-OUT-1: 숨은 도구가 출력하는 동안 wait --for ready 는 준비가 아니고, 다시 보이면 숨은 동안의 출력이 있다', async ({ page, request }) => {
  const t = await twoTabs(page);
  await expect.poll(() => onPane(page, t.x, 0, asleep), { timeout: 10000 }).toBe(true);

  const res = await request.post('/api/tools/input', {
    headers: JSON_HDR,
    data: { id: t.x, text: nodeScriptCmd("let i = 0; const t = setInterval(() => { console.log('otter-out-' + (++i)); if (i >= 25) clearInterval(t); }, 300);"), execute: true },
  });
  expect(res.ok()).toBe(true);

  const busy = await (await request.get(`/api/tools/activity/wait?id=${t.x}&for=ready&timeoutMs=4000`)).json();
  expect(busy.status, JSON.stringify(busy)).toBe('timeout');
  expect(busy.quietMs, JSON.stringify(busy)).toBeLessThan(3000);

  const ready = await (await request.get(`/api/tools/activity/wait?id=${t.x}&for=ready&timeoutMs=12000`)).json();
  expect([ready.status, ready.reason], JSON.stringify(ready)).toEqual(['ready', 'quiescence']);

  await page.evaluate(({ pn, tab }) => (window as any).app.layout.tabOps.switchTab(pn, tab, 0), { pn: t.pane, tab: t.xTab });
  await expect.poll(() => onPane(page, t.x, 0, hasText('otter-out-25')), { timeout: 10000 }).toBe(true);
});
