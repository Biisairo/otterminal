import { existsSync, mkdtempSync, readFileSync } from 'fs';
import { join } from 'path';

import { Page } from '@playwright/test';

import { test, expect, enterDocRoot, makeDocDirty, openDocFile, plainWindows, rmTree, waitForInit, waitSettled, waitShellReady, JSON_HDR } from './fixtures';
import { TMP, isWin, numberedLinesCmd, realPath, ptyRecordsRawOutput } from './osenv';
import { BTN, MARK, activeOf, connected, mockChat, popupFrom, popupReady, popups } from './popout-fx';
import { BACK, OUT, OUT_TAB, POP, RAISE, focusedOf, paneOf, panesIn, popPane, popTab, splitTwo, threeTabs, waitClosed } from './popout-pane-fx';

let BASE = '';
test.beforeAll(() => { BASE = realPath(mkdtempSync(join(TMP, 'otter-ppu-'))) });
test.afterAll(() => { rmTree(BASE) });

const popTerm = '#area .pn .tp.vis .xterm-rows';
const typeLine = async (p: Page, s: string) => {
  await p.locator('#area .pn.focused .tp.vis').click();
  await p.keyboard.type(s);
  await p.keyboard.press('Enter');
};
let seq = 0;
async function ask(p: Page, cmd: string): Promise<string> {
  const f = join(BASE, 'out' + (++seq));
  await typeLine(p, cmd + " > '" + f + "'");
  await expect.poll(() => (existsSync(f) ? readFileSync(f, 'utf8').trim() : ''), { timeout: 15000 }).not.toBe('');
  return readFileSync(f, 'utf8').trim();
}
const twoBeats = (page: Page) => page.evaluate(() => new Promise((done) => {
  let n = 0;
  window.addEventListener('message', (e) => { if (e.data?.t === 'hello' && ++n === 2) done(null) });
}));
const history = (p: Page, id: string) => p.evaluate((t) => {
  const b = (window as any).app.toolAny(t)?.term?.buffer.active;
  return b ? Array.from({ length: b.length }, (_, i) => b.getLine(i)?.translateToString(true) || '').join('\n') : '';
}, id);
const dims = (p: Page, id: string) => p.evaluate((t) => {
  const x = (window as any).app.toolAny(t);
  return x?.term ? x.term.rows + ' ' + x.term.cols : '';
}, id);

test.describe('pane 팝업 — 여는 자리', () => {
  test('TC-PPU-1: 터미널·저장소·채팅 pane 에 단추가 있고 모바일과 팝업 안에는 없다', async ({ page, request }) => {
    await mockChat(page.context());
    const root = await enterDocRoot(page, request, BASE, 'ppu1');
    await openDocFile(page, root);
    await expect(page.locator('#area .pn ' + POP)).toBeVisible();
    await expect(page.locator('#area .pn ' + POP)).toHaveAttribute('aria-label', /.+/);
    await page.evaluate(async () => { const a = (window as any).app; await a.loadScreen('chat'); a.chat._chatOpenRoom('r1') });
    await expect(page.locator('#area .pn ' + POP)).toBeVisible();
    const w = (await plainWindows(page))[0].id;
    await page.evaluate((id) => (window as any).app.layout.switchWindow(id), w);
    await expect(page.locator('#area .pn ' + POP)).toBeVisible();
    const p = await popPane(page, (await panesIn(page))[0].id);
    await expect(p.locator('#area .pn')).toHaveCount(1);
    await expect(p.locator(POP)).toHaveCount(0);
  });

  test('TC-PPU-1: 모바일에는 단추가 없다', async ({ page }) => {
    await waitForInit(page, { mode: 'mobile' });
    await expect(page.locator('#area .pn')).toBeVisible();
    await expect(page.locator(POP)).toHaveCount(0);
  });

  test('TC-PPU-2: 막히면 배치가 그대로이고, 같은 pane 의 팝업은 하나다', async ({ page }) => {
    await waitForInit(page);
    const [a, b] = await splitTwo(page);
    await page.evaluate(() => { const w = window as any; w.__open = w.open; w.open = () => null });
    await page.locator(paneOf(b.id) + ' ' + POP).click();
    await expect(page.locator('.toast')).toContainText('팝업');
    await expect(page.locator('#area .pn')).toHaveCount(2);
    await page.evaluate(() => { const w = window as any; w.open = w.__open });
    await popPane(page, b.id);
    await connected(page);
    await page.evaluate((id) => (window as any).app.popout.openPane(id), b.id);
    await waitSettled(page);
    expect(popups(page)).toHaveLength(1);
    await popPane(page, a.id);
    await connected(page, 2);
    await expect(page.locator(OUT)).toHaveCount(2);
  });

  test('TC-PPU-2: pane 이 빠진 저장소는 통째로 열리지 않는다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'ppu2');
    await openDocFile(page, root);
    await waitSettled(page);
    const p = await popPane(page, (await panesIn(page))[0].id);
    await expect(p.locator('#area .cm-line').first()).toBeVisible({ timeout: 20000 });
    await expect(p.locator('.ed-side')).toHaveCount(0);
    await connected(page);
    await page.locator(BTN).click();
    await expect(page.locator('.toast').filter({ hasText: '다시 넣' })).toBeVisible();
    expect(popups(page)).toHaveLength(1);
  });
});

test.describe('pane 팝업 — 팝업 화면', () => {
  test('TC-PPU-3: 그 pane 만 보이고 새로 고쳐도 같다. 새 탭·이름 바꾸기가 되고 나누기는 없다', async ({ page }) => {
    await waitForInit(page);
    const [, b] = await splitTwo(page);
    const p = await popPane(page, b.id);
    for (let i = 0; i < 2; i++) {
      await expect(p.locator('#area .pn')).toHaveCount(1);
      await expect(p.locator(paneOf(b.id))).toBeVisible();
      for (const id of ['#topbar', '#sidebar', '#sb-handle', '#agents-panel', '#status-bar']) await expect(p.locator(id)).toBeHidden();
      await expect(p.locator('.pn-split')).toHaveCount(0);
      expect(await focusedOf(p)).toBe(b.id);
      if (i === 0) { await p.reload(); await popupReady(p) }
    }
    await p.setViewportSize({ width: 500, height: 500 });
    await expect(p.locator('body')).not.toHaveClass(/mobile/);
    await p.locator('#area .pn-tab-add').click();
    await expect(p.locator('#area .pn-tab')).toHaveCount(2);
    await p.locator('#area .pn-tab-label').first().dblclick();
    await p.locator('.rename-input').fill('이름하나');
    await p.keyboard.press('Enter');
    await p.locator('#area .pn-tab').first().click();
    await expect(p).toHaveTitle(/^이름하나 — /);
    await p.locator('#area .pn-tab').first().click({ button: 'right' });
    await expect(p.locator('.tab-menu .ui-menu-item[data-id="rename"]')).toBeVisible();
    for (const id of ['split-h', 'split-v', 'move']) await expect(p.locator('.tab-menu .ui-menu-item[data-id="' + id + '"]')).toHaveCount(0);
    await p.keyboard.press('Escape');
    await p.evaluate(() => { const a = (window as any).app; for (const k of ['splitH', 'splitV', 'paneLeft', 'paneRight', 'windowNext', 'newWindow']) a.executeAction(k) });
    await waitSettled(p);
    expect(await focusedOf(p)).toBe(b.id);
    await expect.poll(async () => (await panesIn(page)).map((x) => x.tabs.length)).toEqual([1, 2]);
  });

  test('TC-PPU-4: 다른 곳에서 지우면 닫히고, 없는 pane 은 안내를 보인다', async ({ page }) => {
    await waitForInit(page);
    const [, b] = await splitTwo(page);
    const p = await popPane(page, b.id);
    await connected(page);
    await page.evaluate(([r, t]) => {
      const a = (window as any).app;
      a.layout.tabOps.closeTab(r, t, a.ws.activeWindow, { force: true });
    }, [b.id, b.tabs[0].id]);
    await waitClosed(p);
    await expect(page.locator(OUT)).toHaveCount(0);
    const q = await page.context().newPage();
    await q.goto('/?popout=pane&win=nope&pane=nope');
    await expect(q.locator('#area .popout-gone')).toHaveText('이 칸은 닫혔습니다');
  });
});

test.describe('pane 팝업 — 메인의 빈자리', () => {
  test('TC-PPU-5: 빈자리는 탭 이름과 단추를 보이고 포커스는 남은 pane 으로 간다', async ({ page }) => {
    await waitForInit(page);
    const [a, b] = await splitTwo(page);
    await expect.poll(() => focusedOf(page)).toBe(b.id);
    const box = (await page.locator(paneOf(b.id)).boundingBox())!;
    await popPane(page, b.id);
    const out = page.locator(OUT);
    await expect(out).toHaveCount(1);
    await expect(out).toContainText('팝업에 떠 있음');
    await expect(out.locator('.pn-out-tabs')).not.toHaveText('');
    await expect(out.locator(BACK)).toHaveText('다시 넣기');
    await expect(out.locator(RAISE)).toHaveText('앞으로 가져오기');
    const now = (await out.boundingBox())!;
    expect(Math.abs(now.width - box.width)).toBeLessThan(3);
    expect(await focusedOf(page)).toBe(a.id);
    expect(await out.evaluate((el, d) => {
      const app = (window as any).app;
      app.drag = { type: 'tab', srcPaneId: d.id, tabId: d.tabs[0].id };
      const ev = new Event('dragover', { bubbles: true, cancelable: true });
      el.dispatchEvent(ev);
      app.drag = null;
      return ev.defaultPrevented;
    }, a)).toBe(false);
    await page.evaluate(() => (window as any).app.executeAction('paneRight'));
    expect(await focusedOf(page)).toBe(a.id);
    await page.evaluate((id) => (window as any).app.layout.tabOps.split('horizontal', { targetPane: id }), b.id);
    await waitSettled(page);
    expect(await panesIn(page)).toHaveLength(2);
  });

  test('TC-PPU-5: pane 이 하나뿐이어도 창은 그대로고 단추가 포커스를 받는다. 두 칸이면 둘 다 빈자리다', async ({ page }) => {
    await waitForInit(page);
    await waitSettled(page);
    const at = await activeOf(page);
    const [a] = await panesIn(page);
    await page.locator('#slot-add').click();
    await expect(page.locator(paneOf(a.id))).toHaveCount(2);
    await popupFrom(page, () => page.locator('#area .slot-focused ' + POP).click());
    await expect(page.locator(OUT)).toHaveCount(2);
    expect(await activeOf(page)).toBe(at);
    expect(await focusedOf(page)).toBe(null);
    await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains('pn-out-raise'))).toBe(true);
  });

  test('TC-PPU-6: 빠진 pane 의 탭으로 가면 팝업이 그 탭을 보이고 메인은 그대로다', async ({ page, request }) => {
    await waitForInit(page);
    const [a, b] = await splitTwo(page);
    const p = await popPane(page, b.id);
    await connected(page);
    const r = await request.post('/api/commands', { headers: JSON_HDR, data: { action: 'newTab', args: { location: b.tabs[0].id, keepFocus: true } } });
    expect(r.ok()).toBeTruthy();
    await expect(p.locator('#area .pn-tab')).toHaveCount(2);
    const tabs = (await panesIn(page))[1].tabs;
    expect(tabs).toHaveLength(2);
    const active = () => p.locator('#area .pn-tab.active').getAttribute('data-tab-id');
    expect(await active()).toBe(tabs[0].id);
    await page.evaluate((id) => (window as any).app.attn.jumpToTool(id), tabs[1].toolId);
    await expect.poll(active).toBe(tabs[1].id);
    await page.evaluate(([r2, t]) => (window as any).app.layout.tabOps.switchTab(r2, t), [b.id, tabs[0].id]);
    await expect.poll(active).toBe(tabs[0].id);
    expect(await focusedOf(page)).toBe(a.id);
    await expect(page.locator(OUT)).toHaveCount(1);
    const c = await request.post('/api/commands', { headers: JSON_HDR, data: { action: 'closeTab', args: { location: tabs[1].id, force: true } } });
    expect(c.ok()).toBeTruthy();
    await expect(p.locator('#area .pn-tab')).toHaveCount(1);
  });
});

test.describe('pane 팝업 — 다시 넣기와 지우기', () => {
  test.skip(isWin, 'POSIX 셸을 쓴다');

  test('TC-PPU-7: 단추와 창 닫기 두 길로 다시 넣는다. 셸은 같다', async ({ page }) => {
    await waitForInit(page);
    const [, b] = await splitTwo(page);
    await waitShellReady(page);
    const pid = await ask(page, 'echo $$');
    for (const how of ['button', 'close']) {
      const p = await popPane(page, b.id);
      await connected(page);
      await waitShellReady(p, popTerm);
      expect(await ask(p, 'echo $$')).toBe(pid);
      if (how === 'button') { await page.locator(BACK).click(); await waitClosed(p) } else await p.close();
      await expect(page.locator(paneOf(b.id))).toBeVisible({ timeout: 2500 });
      await expect(page.locator(OUT)).toHaveCount(0);
    }
    await waitShellReady(page, paneOf(b.id) + ' .xterm-rows');
    await page.locator(paneOf(b.id) + ' .tp.vis').click();
    const f = join(BASE, 'pid-last');
    await page.keyboard.type("echo $$ > '" + f + "'\n");
    await expect.poll(() => (existsSync(f) ? readFileSync(f, 'utf8').trim() : '')).toBe(pid);
  });

  test('TC-PPU-9: 팝업에서 마지막 탭을 닫으면 팝업과 빈자리가 함께 사라진다', async ({ page }) => {
    await waitForInit(page);
    const [a, b] = await splitTwo(page);
    const p = await popPane(page, b.id);
    await connected(page);
    await waitShellReady(p, popTerm);
    await typeLine(p, 'sleep 300');
    await expect(async () => {
      if (!await p.locator('.confirm-overlay').count()) await p.locator('#area .pn-tab-x').click();
      await expect(p.locator('.confirm-overlay')).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 15000 });
    await p.locator('.confirm-overlay .confirm-ok').click();
    await waitClosed(p);
    await expect(page.locator(OUT)).toHaveCount(0);
    await expect.poll(async () => (await panesIn(page)).map((x) => x.id)).toEqual([a.id]);
  });
});

test.describe('pane 팝업 — 터미널의 크기와 답장', () => {
  test.skip(isWin, 'POSIX 셸을 쓴다');

  test('TC-PPU-11: 크기는 팝업이 정하고 메인은 정하지 않는다. 지난 출력이 남는다', async ({ page }) => {
    await waitForInit(page);
    const [, b] = await splitTwo(page);
    const id = b.tabs[0].toolId;
    await waitShellReady(page);
    await typeLine(page, 'for i in 1 2 3 4 5 6 7 8 9; do echo past-$((40+i)); done');
    await expect(page.locator(paneOf(b.id) + ' .xterm-rows')).toContainText('past-49');
    const p = await popPane(page, b.id);
    await connected(page);
    await expect.poll(() => history(p, id), { timeout: 15000 }).toContain('past-42');
    for (const vp of [{ width: 700, height: 420 }, { width: 1000, height: 640 }]) {
      await p.setViewportSize(vp);
      await waitSettled(p);
      const cols = Number((await dims(p, id)).split(' ')[1]);
      expect(cols).toBeGreaterThan(vp.width / 14);
      expect(await ask(p, 'stty size')).toBe(await dims(p, id));
    }
    const before = await dims(p, id);
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.setViewportSize({ width: 900, height: 500 });
    await waitSettled(page);
    expect(await ask(p, 'stty size')).toBe(before);
    await page.locator(BACK).click();
    await waitClosed(p);
    await expect.poll(() => history(page, id), { timeout: 15000 }).toContain('past-42');
    await page.locator(paneOf(b.id) + ' .tp.vis').click();
    await waitSettled(page);
    const f = join(BASE, 'back-size');
    await page.keyboard.type("stty size > '" + f + "'\n");
    await expect.poll(() => (existsSync(f) ? readFileSync(f, 'utf8').trim() : '')).not.toBe('');
    expect(readFileSync(f, 'utf8').trim()).toBe(await dims(page, id));
    expect(await dims(page, id)).not.toBe(before);
  });

  test('TC-PPU-12: 다른 화면이 가져가면 그 크기를 따르고, 팝업에서 되찾는다', async ({ page, browser, baseURL }) => {
    await waitForInit(page);
    const [a] = await panesIn(page);
    const id = a.tabs[0].toolId;
    await waitShellReady(page);
    const p = await popPane(page, a.id);
    await connected(page);
    await waitShellReady(p, popTerm);
    const mine = await dims(p, id);
    const ctx = await browser.newContext({ baseURL, viewport: { width: 620, height: 380 } });
    const q = await ctx.newPage();
    await waitForInit(q);
    await q.locator('#area .pn .tp.vis').click();
    await expect.poll(() => p.locator('#area .pn').getAttribute('class')).toContain('pn-dimmed');
    await expect.poll(() => dims(p, id)).not.toBe(mine);
    await expect(p.locator('.pn-dim-take')).toBeVisible();
    await p.locator('.pn-dim-take').click();
    await expect(p.locator('#area .pn')).not.toHaveClass(/pn-dimmed/);
    const [rows, cols] = mine.split(' ').map(Number);
    const near = async () => { const [r, c] = (await dims(p, id)).split(' ').map(Number); return r === rows && Math.abs(c - cols) <= 1 };
    await expect.poll(near).toBe(true);
    expect(await ask(p, 'stty size')).toBe(await dims(p, id));
    await ctx.close();
  });

  test('TC-PPU-13: 메인을 닫아도 입력과 크기 바꾸기가 된다', async ({ page }) => {
    await waitForInit(page);
    const [a] = await panesIn(page);
    const p = await popPane(page, a.id);
    await connected(page);
    await waitShellReady(p, popTerm);
    await page.close();
    await p.setViewportSize({ width: 760, height: 460 });
    await waitSettled(p);
    await expect.poll(async () => (await ask(p, 'stty size')) === await dims(p, a.tabs[0].toolId), { timeout: 20000 }).toBe(true);
  });

  test('TC-PPU-14: 빼면 메인은 연결을 놓고 질의의 답은 한 번만 온다', async ({ page }) => {
    await waitForInit(page);
    const [a] = await panesIn(page);
    const id = a.tabs[0].toolId;
    await waitShellReady(page);
    const p = await popPane(page, a.id);
    await connected(page);
    expect(await page.evaluate((t) => !!(window as any).app.toolAny(t), id)).toBe(false);
    await waitShellReady(p, popTerm);
    await expect.poll(() => p.evaluate((t) => (window as any).app.toolAny(t)._replySeat, id)).toBe(true);
    const f = join(BASE, 'osc');
    await typeLine(p, "stty raw -echo min 0 time 10; printf '\\033]11;?\\007'; dd bs=1 count=200 2>/dev/null > '" + f + "'; stty sane");
    await expect.poll(() => (existsSync(f) ? (readFileSync(f, 'utf8').match(/rgb:/g) || []).length : 0), { timeout: 15000 }).toBe(1);
    await waitSettled(p);
    expect((readFileSync(f, 'utf8').match(/rgb:/g) || []).length).toBe(1);
  });
});

test.describe('pane 팝업 — 탭 하나 빼기', () => {
  test('TC-PPU-1: 탭 메뉴에 항목이 있고, 탭이 하나면 그 pane 을 그대로 뺀다', async ({ page }) => {
    await waitForInit(page);
    const [a] = await panesIn(page);
    const p = await popTab(page, a.tabs[0].id);
    expect((await panesIn(page)).map((x) => x.id)).toEqual([a.id]);
    await p.locator('#area .pn-tab').click({ button: 'right' });
    await expect(p.locator('.tab-menu .ui-menu-item[data-id="rename"]')).toBeVisible();
    await expect(p.locator(OUT_TAB)).toHaveCount(0);
  });

  test('TC-PPU-2: 막히면 탭을 나누지 않는다', async ({ page }) => {
    await waitForInit(page);
    const a = await threeTabs(page);
    await page.evaluate(() => { window.open = () => null });
    await page.locator('#area .pn-tab').nth(1).click({ button: 'right' });
    await page.locator(OUT_TAB).click();
    await expect(page.locator('.toast')).toContainText('팝업');
    expect(await panesIn(page)).toEqual([a]);
  });

  test('TC-PPU-8: 가운데 탭을 빼고 다시 넣으면 순서가 같다', async ({ page }) => {
    await waitForInit(page);
    const a = await threeTabs(page);
    const ids = a.tabs.map((x) => x.id);
    const p = await popTab(page, ids[1]);
    await connected(page);
    await expect(p.locator('#area .pn-tab')).toHaveCount(1);
    expect((await panesIn(page)).map((x) => x.tabs.map((y) => y.id))).toEqual([[ids[0], ids[2]], [ids[1]]]);
    await page.locator(BACK).click();
    await waitClosed(p);
    await expect.poll(async () => (await panesIn(page)).map((x) => x.tabs.map((y) => y.id))).toEqual([ids]);
    await expect(page.locator('#area .pn')).toHaveCount(1);
  });

  test('TC-PPU-8: 원래 pane 이 없거나, 탭이 늘었거나, 메인을 새로 고쳤으면 나눈 자리에 남는다', async ({ page }) => {
    test.setTimeout(120000);
    await waitForInit(page);
    const a = await threeTabs(page);
    const ids = a.tabs.map((x) => x.id);
    let p = await popTab(page, ids[1]);
    await connected(page);
    await p.locator('#area .pn-tab-add').click();
    await expect(p.locator('#area .pn-tab')).toHaveCount(2);
    await expect.poll(async () => (await panesIn(page)).map((x) => x.tabs.length)).toEqual([2, 2]);
    await p.close();
    await expect(page.locator('#area .pn')).toHaveCount(2);
    expect((await panesIn(page)).map((x) => x.tabs.length)).toEqual([2, 2]);

    p = await popTab(page, ids[2]);
    await connected(page);
    await waitSettled(page);
    await page.reload();
    await page.waitForSelector('#boot', { state: 'detached' });
    await connected(page);
    await p.close();
    await expect(page.locator(OUT)).toHaveCount(0, { timeout: 5000 });
    expect((await panesIn(page)).map((x) => x.tabs.length).sort()).toEqual([1, 1, 2]);

    const two = (await panesIn(page)).find((x) => x.tabs.length === 2)!;
    p = await popTab(page, two.tabs[0].id);
    await connected(page);
    await page.evaluate(([r, t]) => { const x = (window as any).app; return x.layout.tabOps.closeTab(r, t, x.ws.activeWindow, { force: true }) }, [two.id, two.tabs[1].id]);
    await p.close();
    await expect(page.locator(OUT)).toHaveCount(0, { timeout: 5000 });
    expect((await panesIn(page)).map((x) => x.tabs.length)).toEqual([1, 1, 1]);
  });
});

test.describe('pane 팝업 — 편집·알람·원격 명령', () => {
  test('TC-PPU-10: 취소와 저장 실패는 그대로, 저장하면 열린다. 편집 중이면 취소로 다시 넣지 않는다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'ppu10');
    await openDocFile(page, root);
    await makeDocDirty(page);
    const id = (await panesIn(page))[0].id;
    const box = page.locator('.confirm-overlay');
    const btn = page.locator(paneOf(id) + ' ' + POP);
    await btn.click();
    await box.getByRole('button', { name: '취소' }).click();
    await expect(box).toHaveCount(0);
    await page.route('**/api/file/write', (r) => r.fulfill({ status: 500, body: 'no' }));
    await btn.click();
    await box.getByRole('button', { name: '저장하고 열기' }).click();
    await expect(page.locator('.toast').filter({ hasText: '팝업' })).toBeVisible();
    await expect.poll(() => page.context().pages().length).toBe(1);
    await expect(page.locator(OUT)).toHaveCount(0);
    await page.unroute('**/api/file/write');
    await btn.click();
    const p = await popupFrom(page, () => box.getByRole('button', { name: '저장하고 열기' }).click());
    await connected(page);
    await expect(p.locator('.cm-line').first()).toContainText('ZZ', { timeout: 20000 });
    await makeDocDirty(p, 'YY');
    const asked = p.waitForEvent('dialog');
    const click = page.locator(BACK).click();
    await (await asked).dismiss();
    await click;
    await twoBeats(page);
    expect(p.isClosed()).toBe(false);
    await expect(page.locator(OUT)).toHaveCount(1);
    await p.evaluate(() => [...(window as any).app.fileEditors.values()].find((e: any) => e._dirty).save());
    await expect.poll(() => p.evaluate(() => [...(window as any).app.fileEditors.values()].some((e: any) => e._dirty))).toBe(false);
    await page.locator(BACK).click();
    await waitClosed(p);
    await expect(page.locator('#area .cm-line').first()).toContainText('YY', { timeout: 15000 });
  });

  test('TC-PPU-15: 팝업에서 보고 있는 탭의 알람은 메인에 남지 않고, 보지 않는 탭의 알람은 남는다', async ({ page, request }) => {
    await waitForInit(page);
    const [a, b] = await splitTwo(page);
    const id = b.tabs[0].toolId;
    const p = await popPane(page, b.id);
    await connected(page);
    await p.bringToFront();
    await expect.poll(() => page.evaluate((t) => (window as any).app.popout.watching(t), id)).toBe(true);
    const has = (w: Page, t: string) => w.evaluate((x) => (window as any).app.attn.attnHas(x), t);
    for (const t of [id, a.tabs[0].toolId]) expect((await request.post('/api/tools/attention/set', { headers: JSON_HDR, data: { toolId: t, reason: 'signaled' } })).ok()).toBeTruthy();
    await expect.poll(() => has(p, id)).toBe(true);
    await expect.poll(() => has(page, a.tabs[0].toolId)).toBe(true);
    await twoBeats(page);
    expect(await has(page, id)).toBe(false);
    await request.post('/api/tools/attention/clear-all', { headers: JSON_HDR });
  });

  test('TC-PPU-15: 원격 새 탭은 메인에서 한 번만 수행되고 팝업의 화면은 그대로다', async ({ page, request }) => {
    await waitForInit(page);
    const [a, b] = await splitTwo(page);
    const p = await popPane(page, b.id);
    await connected(page);
    await p.locator('#area .pn .tp.vis').click();
    await p.evaluate(() => window.dispatchEvent(new Event('focus')));
    await waitSettled(p);
    const r = await request.post('/api/commands', { headers: JSON_HDR, data: { action: 'newTab', args: {} } });
    expect(r.ok()).toBeTruthy();
    expect((await r.json()).newTabs).toHaveLength(1);
    await expect.poll(async () => (await panesIn(page)).map((x) => [x.id, x.tabs.length])).toEqual([[a.id, 2], [b.id, 1]]);
    await expect(p.locator('#area .pn-tab')).toHaveCount(1);
    const s = await request.post('/api/commands', { headers: JSON_HDR, data: { action: 'newTab', args: { location: b.tabs[0].id } } });
    const made = (await s.json()).newTabs[0].uuid;
    await expect.poll(() => p.locator('#area .pn-tab.active').getAttribute('data-tab-id')).toBe(made);
  });

  test('TC-PPU-15: 메인에서 연 파일은 빠진 pane 의 팝업에 열린다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'ppu15');
    await openDocFile(page, root);
    await waitSettled(page);
    const pn = (await panesIn(page))[0];
    const p = await popPane(page, pn.id);
    await connected(page);
    const file = await p.evaluate(() => [...(window as any).app.fileEditors.values()][0].filePath);
    await page.evaluate((f) => (window as any).app.testing.edOpenFile(f, { line: 200, col: 1 }), file);
    await expect.poll(() => p.evaluate(() => [...(window as any).app.fileEditors.values()][0].cursorAt()), { timeout: 15000 }).toBeGreaterThan(0);
    await expect(page.locator(OUT)).toHaveCount(1);
  });
});

test('FR-UQF-186: 팝업을 연 메인이 닫혀도 치는 동안 알리지 않고, 내 크기로 단추만 한 번 알린다', async ({ page, context }) => {
  await waitForInit(page);
  await waitShellReady(page);
  const p = await popPane(page, (await panesIn(page))[0].id);
  await page.close();
  const next = await context.newPage();
  await waitForInit(next);
  await next.locator('#area').click();
  await expect(p.locator('.pn-dim-take')).toBeVisible({ timeout: 15000 });
  await p.evaluate(() => {
    const w = window as any;
    w.__errs = 0;
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if ((n as Element).matches?.('.toast.err')) w.__errs++ })
      .observe(document.body, { childList: true, subtree: true });
  });
  const errs = () => p.evaluate(() => (window as any).__errs);
  await p.locator('#area .pn.focused .xterm-helper-textarea').focus();
  await p.keyboard.type('echo hello');
  await p.keyboard.press('Enter');
  await expect(p.locator(popTerm)).toContainText('hello');
  await waitSettled(p);
  expect(await errs()).toBe(0);
  await p.locator('.pn-dim-take').click();
  await p.locator('.pn-dim-take').click();
  await expect.poll(errs).toBe(1);
});

test('FR-UQF-187: 팝업으로 뺀 터미널에 보던 짧은 출력이 그대로 보인다', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 1100 });
  await waitForInit(page);
  await waitShellReady(page);
  await typeLine(page, numberedLinesCmd('row-', 8, '-end'));
  await expect(page.locator(popTerm)).toContainText('row-8-end');
  const p = await popPane(page, (await panesIn(page))[0].id);
  const seen = () => p.evaluate(() => {
    const t = (window as any).app.testing.focusedTerminal().term, b = t.buffer.active;
    const rows = Array.from({ length: t.rows }, (_, i) => b.getLine(b.viewportY + i)?.translateToString(true) || '');
    return { rows: t.rows, base: b.baseY, hit: rows.filter((x: string) => /^row-\d-end$/.test(x)).length };
  });
  await expect.poll(async () => (await seen()).rows, { timeout: 15000 }).toBeLessThan(45);
  await waitSettled(p);
  expect(await seen()).toMatchObject(ptyRecordsRawOutput ? { base: 0, hit: 8 } : { hit: 8 });
});

test('FR-UQF-203: 칸이 빠진 창의 행에만 표식이 있고, 다시 넣으면 사라진다', async ({ page }) => {
  await waitForInit(page);
  await waitShellReady(page);
  const at = await activeOf(page);
  await page.evaluate(() => (window as any).app.layout.addWindow());
  await expect.poll(async () => (await plainWindows(page)).length).toBe(2);
  await page.evaluate((id) => (window as any).app.layout.switchWindow(id), at);
  const [, b] = await splitTwo(page);
  const mark = (id: string) => page.locator('#windows .si[data-sid="' + id + '"] ' + MARK);
  const other = (await plainWindows(page)).map((w: any) => w.id).find((id: string) => id !== at)!;
  await expect(mark(at)).toHaveCount(0);
  const p = await popPane(page, b.id);
  await connected(page);
  await expect(mark(at)).toBeVisible();
  await expect(mark(at)).toHaveAttribute('aria-label', '팝업에 떠 있습니다');
  await expect(mark(other)).toHaveCount(0);
  await page.locator(BACK).click();
  await waitClosed(p);
  await expect(mark(at)).toHaveCount(0);
});
