import { mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { join } from 'path';

import { Page } from '@playwright/test';

import {
  test, expect, waitForInit, waitSettled, addEditorRoot, enterDocRoot, makeDocDirty, openDocFile, plainWindows, rmTree, switchToEditorRoot, JSON_HDR,
} from './fixtures';
import { TMP, appJoin, realPath } from './osenv';
import { BTN, MARK, OPEN_ITEM, activeOf, activeRoot, activeType, connected, popupFrom, popupReady, popups, repoRow, sbTab } from './popout-fx';

let BASE = '';
test.beforeAll(() => { BASE = realPath(mkdtempSync(join(TMP, 'otter-spu-'))) });
test.afterAll(() => { rmTree(BASE) });

const LINES = Array.from({ length: 400 }, (_, i) => 'line ' + (i + 1)).join('\n');

async function addRoot(request: any, name: string) {
  const root = join(BASE, name);
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'long.txt'), LINES);
  return addEditorRoot(request, root);
}

const openByButton = (page: Page) => popupFrom(page, () => page.locator(BTN).click());
const dirtyCount = (page: Page) => page.evaluate(() => [...(window as any).app.fileEditors.values()].filter((e: any) => e._dirty).length);
const guardFires = (page: Page) => page.evaluate(() => {
  const ev = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(ev);
  return ev.defaultPrevented;
});
const toolTotal = async (request: any) => ((await (await request.get('/api/state')).json()).tools || []).length;
const openMenu = async (page: Page, root: string) => {
  await sbTab(page, 'repo').click();
  await expect(async () => {
    await repoRow(page, root).click({ button: 'right', timeout: 5000 });
    await expect(page.locator(OPEN_ITEM)).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20000 });
};

test.describe('화면 팝업 — 여는 자리', () => {
  test('TC-SPU-1: 저장소 창에서만 단추가 보이고 행 메뉴에 항목이 있다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'tc1');
    await expect(page.locator(BTN)).toBeVisible();
    await openMenu(page, root);
    await page.keyboard.press('Escape');
    await sbTab(page, 'windows').click();
    await expect.poll(() => activeType(page)).not.toBe('editor');
    await expect(page.locator(BTN)).toBeHidden();
  });

  test('TC-SPU-1: 모바일에서는 단추와 메뉴 항목이 보이지 않는다', async ({ page, request }) => {
    const root = await addRoot(request, 'tc1m');
    await waitForInit(page, { mode: 'mobile' });
    await switchToEditorRoot(page, root);
    await expect(page.locator(BTN)).toBeHidden();
    const ids = await page.evaluate((r) => {
      const app = (window as any).app;
      const def = (window as any).eval('SB_TAB_DEFS').find((d: any) => d.id === 'repo');
      return def.list.row(app, { path: r }).menu(app, { open() {} }).map((x: any) => x.id);
    }, root);
    expect(ids).not.toContain('popout');
  });

  test('TC-SPU-2: 같은 저장소의 팝업은 하나이고 다른 저장소는 따로 뜬다', async ({ page, request }) => {
    const b = await addRoot(request, 'tc2b');
    const a = await enterDocRoot(page, request, BASE, 'tc2a');
    await openByButton(page);
    await connected(page);
    await openMenu(page, a);
    await page.locator(OPEN_ITEM).click();
    await waitSettled(page);
    expect(popups(page)).toHaveLength(1);
    await openMenu(page, b);
    await popupFrom(page, () => page.locator(OPEN_ITEM).click());
    await connected(page, 2);
    expect(popups(page)).toHaveLength(2);
  });

  test('TC-SPU-3: 브라우저가 막으면 화면은 그대로고 안내가 보인다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'tc3');
    await page.evaluate(() => { window.open = () => null });
    await page.locator(BTN).click();
    await expect(page.locator('.toast')).toContainText('팝업');
    expect(await activeRoot(page)).toBe(root);
  });
});

test.describe('화면 팝업 — 팝업 화면', () => {
  test('TC-SPU-4: 빈칸과 한글이 든 경로도 그 창만 보이고 새로 고쳐도 같다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, '한글 폴더 & 4');
    const p = await openByButton(page);
    for (let i = 0; i < 2; i++) {
      await expect.poll(() => activeRoot(p)).toBe(root);
      await expect(p.locator('#area .ed-win')).toBeVisible();
      for (const id of ['#topbar', '#sidebar', '#sb-handle', '#agents-panel', '#agents-handle', '#status-bar']) await expect(p.locator(id)).toBeHidden();
      await expect(p).toHaveTitle(/^한글 폴더 & 4 — /);
      if (i === 0) { await p.reload(); await popupReady(p) }
    }
  });

  test('TC-SPU-6: 좁은 팝업도 데스크톱 화면이다', async ({ page, request }) => {
    await enterDocRoot(page, request, BASE, 'tc6');
    const p = await openByButton(page);
    await p.evaluate(() => sessionStorage.setItem('displayMode', 'auto'));
    await p.setViewportSize({ width: 500, height: 700 });
    await p.evaluate(() => (window as any).app.render());
    await expect(p.locator('body')).not.toHaveClass(/mobile/);
    await expect(p.locator('#area .ed-win .ed-side')).toBeVisible();
  });

  test('TC-SPU-7: 메인의 칸 배치를 따르지 않고 창 전환 키도 듣지 않는다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'tc7');
    await page.locator('#slot-add').click();
    await expect(page.locator('#area .slot')).toHaveCount(2);
    const p = await openByButton(page);
    await expect(p.locator('#area .slot')).toHaveCount(0);
    const tab = await page.evaluate(() => localStorage.getItem('sidebarTab'));
    const wins = (await plainWindows(page)).length;
    await p.evaluate(() => {
      const a = (window as any).app;
      for (const k of ['windowNext', 'windowPrev', 'newWindow', 'newTab', 'closeWindow', 'slotAdd', 'sidebarToggle', 'agentsToggle', 'sidebarTab1']) a.executeAction(k);
    });
    await waitSettled(p);
    await expect.poll(() => activeRoot(p)).toBe(root);
    await expect(p.locator('#area .slot')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('sidebarTab'))).toBe(tab);
    expect((await plainWindows(page)).length).toBe(wins);
  });

  test('TC-SPU-8: 목록에 없는 저장소는 안내를 보이고 다른 화면으로 넘어가지 않는다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'tc8');
    const p = await openByButton(page);
    await expect(p.locator('#area .ed-win')).toBeVisible();
    expect((await request.post('/api/editors/remove', { data: { path: root } })).ok()).toBeTruthy();
    await expect(p.locator('#area .popout-gone')).toHaveText('이 저장소는 목록에 없습니다');
    await expect(p.locator('#area .ed-win')).toHaveCount(0);
    const q = await page.context().newPage();
    await q.goto('/?popout=repo&root=' + encodeURIComponent('/no/such/root'));
    await expect(q.locator('#area .popout-gone')).toBeVisible();
    await addEditorRoot(request, root);
    await expect.poll(() => activeRoot(p)).toBe(root);
  });
});

test.describe('화면 팝업 — 메인 화면', () => {
  test('TC-SPU-9: 단일 칸은 마지막으로 쓴 일반 창으로 돌아간다', async ({ page, request }) => {
    await waitForInit(page);
    await page.click('#add-window');
    await expect.poll(async () => (await plainWindows(page)).length).toBe(2);
    await waitSettled(page);
    const last = await activeOf(page);
    const root = await addRoot(request, 'tc9a');
    await switchToEditorRoot(page, root);
    await openByButton(page);
    await expect.poll(() => activeOf(page)).toBe(last);
  });

  test('TC-SPU-9: 두 칸이면 대상 칸만 비고, 두 칸 모두 대상이면 일반 창이 열린다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'tc9b');
    const slots = () => page.evaluate(() => (window as any).app.testing.slots?.windows);
    await page.locator('#slot-add').click();
    await expect(page.locator('#area .slot')).toHaveCount(2);
    const plain = (await plainWindows(page))[0].id;
    await page.evaluate((id) => (window as any).app.layout.switchWindow(id), plain);
    await page.locator('#area .slot[data-slot="0"] .slot-head').click();
    await expect.poll(() => activeRoot(page)).toBe(root);
    const p = await openByButton(page);
    await expect.poll(slots).toEqual([null, plain]);
    await expect.poll(() => activeOf(page)).toBe(plain);
    await p.close();
    await connected(page, 0);
    await page.evaluate((r) => {
      const a = (window as any).app;
      const id = a.testing.edWindowFor(r).id;
      a.layout.switchWindow(id);
      a.slot.ops.slotOpen(0, id);
    }, root);
    await expect.poll(async () => new Set(await slots()).size).toBe(1);
    await openByButton(page);
    await expect.poll(async () => (await slots()).filter(Boolean)).toEqual([plain]);
    await expect.poll(() => activeOf(page)).toBe(plain);
  });

  test('TC-SPU-10: 빠진 저장소를 골라도 중앙은 그대로고 표식이 보인다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'tc10');
    await openByButton(page);
    await connected(page);
    await expect.poll(() => activeType(page)).not.toBe('editor');
    const at = await activeOf(page);
    await sbTab(page, 'repo').click();
    await expect(sbTab(page, 'repo')).toHaveClass(/active/);
    await page.evaluate(() => { const a = (window as any).app; a.render(); a.render() });
    await expect(sbTab(page, 'repo')).toHaveClass(/active/);
    await expect(repoRow(page, root).locator(MARK)).toBeVisible();
    await expect(repoRow(page, root).locator(MARK)).toHaveAttribute('title', /.+/);
    await repoRow(page, root).click();
    expect(await activeOf(page)).toBe(at);
    await page.locator('#palette-btn').click();
    await expect(page.locator('.cpl.vis .cpl-q')).toBeFocused();
    await page.keyboard.type('tc10');
    await page.locator('.cpl.vis .cpl-row[data-sec="tab"]').filter({ hasText: 'tc10' }).first().click();
    await expect(page.locator('.cpl.vis')).toHaveCount(0);
    await waitSettled(page);
    expect(await activeOf(page)).toBe(at);
    expect(popups(page)).toHaveLength(1);
    await sbTab(page, 'windows').click();
    await expect(sbTab(page, 'windows')).toHaveClass(/active/);
  });

  test('TC-SPU-11: 팝업을 닫으면 표식이 사라지고 고르면 중앙에 열린다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'tc11');
    await openDocFile(page, root);
    await waitSettled(page);
    const tabs = () => page.evaluate((r) => {
      const t = (window as any).app.testing;
      return t.flattenPanes(t.edWindowFor(r).layout).flatMap((p: any) => p.tabs).length;
    }, root);
    const before = await tabs();
    const p = await openByButton(page);
    await connected(page);
    await sbTab(page, 'repo').click();
    await expect(repoRow(page, root).locator(MARK)).toBeVisible();
    const at = await activeOf(page);
    await p.close();
    await expect(repoRow(page, root).locator(MARK)).toHaveCount(0, { timeout: 2500 });
    expect(await activeOf(page)).toBe(at);
    expect(await tabs()).toBe(before);
    await repoRow(page, root).click();
    await expect.poll(() => activeRoot(page)).toBe(root);
  });

  test('TC-SPU-12: 메인을 새로 고쳐도 연결이 되살아난다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'tc12');
    await openByButton(page);
    await connected(page);
    await waitSettled(page);
    await page.reload();
    await page.waitForSelector('#boot', { state: 'detached' });
    await connected(page);
    const at = await activeOf(page);
    await sbTab(page, 'repo').click();
    await repoRow(page, root).click();
    expect(await activeOf(page)).toBe(at);
    expect(popups(page)).toHaveLength(1);
  });
});

test.describe('화면 팝업 — 요청 전달', () => {
  test('TC-SPU-14: 메인에서 연 파일이 팝업의 그 줄에 열린다', async ({ page, request }) => {
    const root = await addRoot(request, 'tc14');
    await waitForInit(page);
    await switchToEditorRoot(page, root);
    const p = await openByButton(page);
    await connected(page);
    const at = await activeOf(page);
    await page.evaluate((f) => (window as any).app.testing.edOpenFile(f, { line: 300, col: 1 }), appJoin(root, 'long.txt'));
    await expect(p.locator('.cm-line').filter({ hasText: /^line 300$/ })).toBeVisible({ timeout: 20000 });
    expect(await activeOf(page)).toBe(at);
    await expect(page.locator('.toast')).toBeVisible();
  });

  test('TC-SPU-15: 팝업에서 연 터미널은 메인에 하나 생기고, 메인이 없으면 안내만 보인다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'tc15');
    const p = await openByButton(page);
    await connected(page);
    const before = await toolTotal(request);
    await p.evaluate((r) => (window as any).app.git.gitOpenTerminal(r), root);
    await expect.poll(() => toolTotal(request)).toBe(before + 1);
    await expect.poll(() => activeRoot(p)).toBe(root);
    await expect(page.locator('#area .pn-tab').filter({ hasText: 'tc15' })).toHaveCount(1);
    await waitSettled(page);
    await page.close();
    await p.evaluate((r) => (window as any).app.git.gitOpenTerminal(r), root);
    await expect(p.locator('.toast')).toContainText('메인 창');
    expect(await toolTotal(request)).toBe(before + 1);
    await expect(p.locator('#area .ed-win')).toBeVisible();
  });

  test('TC-SPU-15: 팝업에서 다른 저장소의 파일을 열면 메인에 열린다', async ({ page, request }) => {
    const other = await addRoot(request, 'tc15b');
    const root = await enterDocRoot(page, request, BASE, 'tc15a');
    const p = await openByButton(page);
    await connected(page);
    await p.evaluate((f) => (window as any).app.testing.edOpenFile(f, {}), appJoin(other, 'long.txt'));
    await expect.poll(() => activeRoot(page)).toBe(other);
    await expect(page.locator('#area .pn-tab').filter({ hasText: 'long.txt' })).toHaveCount(1);
    expect(await activeRoot(p)).toBe(root);
  });
});

test.describe('화면 팝업 — 편집 내용', () => {
  test('TC-SPU-16: 취소하면 그대로, 저장에 실패해도 그대로, 저장하면 열린다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'tc16');
    await openDocFile(page, root);
    await makeDocDirty(page);
    const box = page.locator('.confirm-overlay');
    await page.locator(BTN).click();
    await expect(box.getByRole('button')).toHaveText(['저장하고 열기', '취소']);
    await box.getByRole('button', { name: '취소' }).click();
    await expect(box).toHaveCount(0);
    expect(await dirtyCount(page)).toBe(1);
    expect(await activeRoot(page)).toBe(root);

    await page.route('**/api/file/write', (r) => r.fulfill({ status: 500, body: 'no' }));
    await page.locator(BTN).click();
    await box.getByRole('button', { name: '저장하고 열기' }).click();
    await expect(page.locator('.toast').filter({ hasText: '팝업' })).toBeVisible();
    await expect.poll(() => page.context().pages().length).toBe(1);
    expect(await dirtyCount(page)).toBe(1);
    expect(await activeRoot(page)).toBe(root);
    await page.unroute('**/api/file/write');

    await page.locator(BTN).click();
    const p = await popupFrom(page, () => box.getByRole('button', { name: '저장하고 열기' }).click());
    await expect(p.locator('.cm-line').first()).toContainText('ZZ', { timeout: 20000 });
    expect(await dirtyCount(page)).toBe(0);
    await expect.poll(() => activeType(page)).not.toBe('editor');
  });

  test('TC-SPU-17: 편집 중인 팝업은 설정과 무관하게 묻고, 저장했으면 묻지 않는다', async ({ page, request }) => {
    const root = await enterDocRoot(page, request, BASE, 'tc17');
    await openDocFile(page, root);
    await waitSettled(page);
    const p = await openByButton(page);
    await openDocFile(p, root);
    expect(await guardFires(p)).toBe(false);
    await makeDocDirty(p);
    expect(await guardFires(p)).toBe(true);
    expect(await guardFires(page)).toBe(false);
    await p.evaluate(() => [...(window as any).app.fileEditors.values()].find((e: any) => e._dirty).save());
    await expect.poll(() => dirtyCount(p)).toBe(0);
    expect(await guardFires(p)).toBe(false);
  });
});

test('TC-SPU-20: 팝업을 마지막에 눌러도 새 탭 명령은 메인에서 한 번 수행된다', async ({ page, request }) => {
  await enterDocRoot(page, request, BASE, 'tc20');
  const p = await openByButton(page);
  await connected(page);
  await page.locator('#area .pn.focused').click();
  const id = await page.evaluate(() => (window as any).app.clientId);
  await expect.poll(async () => Object.values((await (await request.get('/api/focus')).json()).owners || {})).toContain(id);
  await p.bringToFront();
  await p.locator('#area .ed-win').click();
  await p.evaluate(() => window.dispatchEvent(new Event('focus')));
  await waitSettled(p);
  const mine = await p.evaluate(() => (window as any).app.clientId);
  expect(Object.values((await (await request.get('/api/focus')).json()).owners || {})).not.toContain(mine);
  const at = await activeRoot(p);
  const before = await toolTotal(request);
  const r = await request.post('/api/commands', { headers: JSON_HDR, data: { action: 'newTab', args: {} } });
  expect(r.ok()).toBeTruthy();
  expect((await r.json()).newTabs).toHaveLength(1);
  await expect.poll(() => toolTotal(request)).toBe(before + 1);
  expect(await activeRoot(p)).toBe(at);
});
