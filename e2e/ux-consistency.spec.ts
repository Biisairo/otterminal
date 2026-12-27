import { mkdirSync, writeFileSync } from 'node:fs';

import { Page } from '@playwright/test';

import { test, expect, waitForInit, openGitTab, JSON_HDR, gotoWithEditors, addEditorRoot, switchToEditorRoot, rmTree } from './fixtures';
import { realPath, tmpPath } from './osenv';

const smallestText = (page: Page) => page.evaluate(() => {
  const out: { px: number; sel: string; text: string }[] = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const t = (n.textContent || '').trim();
    if (!t) continue;
    const el = n.parentElement;
    if (!el || el.closest('.xterm, .cm-editor, svg, script, style, #ui-sprite')) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.opacity === '0') continue;
    out.push({ px: parseFloat(cs.fontSize), sel: el.tagName.toLowerCase() + '.' + [...el.classList].join('.'), text: t.slice(0, 20) });
  }
  out.sort((a, b) => a.px - b.px);
  return out.slice(0, 5);
});

test.describe('UX 일관성 묶음', () => {
  test('TC-UXC-11: 기본 배율에서 화면의 어떤 글자도 11px 보다 작지 않다 (FR-UXC-40)', async ({ page }) => {
    await waitForInit(page);
    await page.locator('#agents-panel .ag-collapse').click();
    await expect(page.locator('#agents-panel.open')).toBeVisible();
    const a = await smallestText(page);
    expect(a[0].px, JSON.stringify(a)).toBeGreaterThanOrEqual(11);
    await openGitTab(page);
    const b = await smallestText(page);
    expect(b[0].px, JSON.stringify(b)).toBeGreaterThanOrEqual(11);
  });
  test('TC-UXC-12: 상태 아이콘과 말이 카드·탭·창 행에서 같다 (FR-UXC-50~55)', async ({ page }) => {
    await waitForInit(page);
    const tab = page.locator('#area .pn.focused .pn-tab.active');
    const pid = await tab.getAttribute('data-toolid');
    const sid = await page.evaluate(() => (window as any).app.testing.aw().id);
    const row = page.locator(`#windows .si[data-sid="${sid}"]`);
    await page.locator('#agents-panel .ag-collapse').click();
    await expect(page.locator('#agents-panel.open')).toBeVisible();
    const set = (state: string) => page.evaluate(async (a) => (await fetch('/api/tools/activity/set', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a),
    })).status, { toolId: pid, state, tool: '', detail: '' });
    for (const [state, icon, word] of [['waiting', 'hourglass', '기다림'], ['done', 'circle-check', '완료']]) {
      expect(await set(state)).toBe(200);
      for (const at of [tab, row]) {
        const mark = at.locator(`.state-icon.${state}`);
        await expect(mark).toHaveCount(1, { timeout: 10000 });
        await expect(mark.locator(`use[href="#i-${icon}"]`)).toHaveCount(1);
        await expect(at).toHaveAttribute('aria-label', new RegExp(word + '$'));
      }
      const card = page.locator('#agents-panel .ag-card').first();
      await expect(card.locator(`.ag-dot use[href="#i-${icon}"]`)).toHaveCount(1, { timeout: 10000 });
      await expect(card.locator('.ag-state')).toContainText(word);
    }
    expect(await set('idle')).toBe(200);
    await expect(tab.locator('.state-icon')).toHaveCount(0, { timeout: 10000 });
    await expect(row.locator('.state-icon')).toHaveCount(0);
  });

  test('TC-UXC-13 (FR-UXC-56): 상태가 있는 쉬는 창 행은 이름이 상태 아이콘 앞까지 쓰고, hover 때만 동작이 자리를 비운다', async ({ page }) => {
    await waitForInit(page, { mode: 'desktop' });
    const pid = await page.locator('#area .pn.focused .pn-tab.active').getAttribute('data-toolid');
    const sid = await page.evaluate(() => (window as any).app.testing.aw().id);
    await page.evaluate(() => (window as any).app.layout.addWindow());
    const row = page.locator(`#windows .si[data-sid="${sid}"]`);
    await expect(row).not.toHaveClass(/\bactive\b/);
    await page.evaluate((t: string | null) => (window as any).app.testing.onToolActivity({ toolId: t, state: 'working', tool: 'claude' }), pid);
    await expect(row.locator('.state-icon.working')).toHaveCount(1);
    await page.mouse.move(0, 0);
    const rest = await row.evaluate((el) => {
      const r = (s: string) => (el.querySelector(s) as HTMLElement).getBoundingClientRect();
      return { row: el.getBoundingClientRect().right, name: r('.sbl-name').right, icon: r('.state-icon') };
    });
    expect(rest.row - rest.icon.right, '상태 아이콘이 행 오른쪽 끝에 서지 않는다').toBeLessThanOrEqual(12);
    expect(rest.icon.left - rest.name, '이름과 아이콘 사이가 비었다').toBeLessThanOrEqual(12);
    await row.hover();
    await expect(row.locator('.sbl-more')).toBeVisible();
    await expect(row.locator('.sbl-x')).toBeVisible();
    const hov = await row.evaluate((el) => {
      const r = (s: string) => (el.querySelector(s) as HTMLElement).getBoundingClientRect();
      return { name: r('.sbl-name').right, icon: r('.state-icon'), more: r('.sbl-more').left, x: r('.sbl-x').left };
    });
    expect(hov.icon.right).toBeLessThanOrEqual(hov.more);
    expect(hov.name).toBeLessThanOrEqual(hov.icon.left);
    expect(hov.more).toBeLessThan(hov.x);
  });

  test('TC-UXC-14 (FR-UXC-57): 탭의 상태 아이콘은 × 와 한 자리를 나눠 이름 폭을 줄이지 않는다', async ({ page }) => {
    await waitForInit(page, { mode: 'desktop' });
    const tab = page.locator('#area .pn.focused .pn-tab.active');
    const pid = await tab.getAttribute('data-toolid');
    await page.mouse.move(0, 0);
    const size = () => tab.evaluate((el) => ({ tab: el.getBoundingClientRect().width, label: (el.querySelector('.pn-tab-label') as HTMLElement).getBoundingClientRect().width }));
    const before = await size();
    await page.evaluate((t: string | null) => (window as any).app.testing.onToolActivity({ toolId: t, state: 'working', tool: 'claude' }), pid);
    await expect(tab.locator('.state-icon.working')).toBeVisible();
    await expect(tab.locator('.pn-tab-x')).toBeHidden();
    expect(await size()).toEqual(before);
    const order = await tab.evaluate((el) => [...el.children].map((c) => c.className.split(' ')[0]));
    expect(order.indexOf('state-icon')).toBeGreaterThan(order.indexOf('pn-tab-label'));
    await tab.hover();
    await expect(tab.locator('.pn-tab-x')).toBeVisible();
    await expect(tab.locator('.state-icon')).toBeHidden();
    expect(await size()).toEqual(before);
  });
});

const cmd = (request: any, action: string, args: Record<string, unknown> = {}) =>
  request.post('/api/commands', { headers: JSON_HDR, data: { action, args } });

async function newWindow(request: any) {
  const j = await (await cmd(request, 'newWindow', { keepFocus: true })).json();
  expect(j.newWindows?.[0], JSON.stringify(j)).toBeTruthy();
  return j.newWindows[0] as string;
}

async function newGroup(request: any, name: string) {
  const j = await (await cmd(request, 'newGroup', { name })).json();
  expect(j.newGroups?.[0], JSON.stringify(j)).toBeTruthy();
  return j.newGroups[0] as string;
}

const winOf = (page: Page, id: string) => page.evaluate((i) =>
  ((window as any).app.ws.windows as any[]).map((w) => ({ id: w.id, groupId: w.groupId || null, name: w.name })).find((w) => w.id === i) || null, id);

const ROW_MENU = '.ui-menu.row-menu';
const menuIds = (page: Page) => page.locator(ROW_MENU + ' .ui-menu-item').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id));
const menuItem = (page: Page, id: string) => page.locator(ROW_MENU + ` .ui-menu-item[data-id="${id}"]`);

async function closeMenu(page: Page) {
  await page.keyboard.press('Escape');
  await expect(page.locator(ROW_MENU)).toHaveCount(0);
}

test.describe('행 메뉴 (FR-UXC-10~17)', () => {
  test('TC-UXC-1: 창 행의 우클릭·⋯·Shift+F10 이 같은 메뉴를 열고, 창 닫기가 창을 닫는다', async ({ page, request }) => {
    await waitForInit(page);
    const w2 = await newWindow(request);
    const row = page.locator(`#windows .si[data-sid="${w2}"]`);
    await expect(row).toBeVisible({ timeout: 15000 });
    const want = ['open', 'rename', 'move-group', 'close'];

    await row.click({ button: 'right' });
    await expect(page.locator(ROW_MENU)).toBeVisible();
    expect(await menuIds(page)).toEqual(want);
    await expect(menuItem(page, 'close')).toHaveClass(/danger/);
    await expect(menuItem(page, 'close').locator('.ui-menu-key')).toHaveCount(1);
    await closeMenu(page);

    await row.hover();
    await row.locator('.sbl-more').click();
    await expect(page.locator(ROW_MENU)).toBeVisible();
    expect(await menuIds(page)).toEqual(want);
    await closeMenu(page);

    await row.focus();
    await page.keyboard.press('Shift+F10');
    await expect(page.locator(ROW_MENU)).toBeVisible();
    expect(await menuIds(page)).toEqual(want);
    await menuItem(page, 'close').click();
    await expect.poll(() => winOf(page, w2)).toBeNull();
  });

  test('TC-UXC-2: ⋯ 는 hover 한 행에서만 보인다 — 선택된 행이라도 hover 가 아니면 숨고 자리도 비우지 않는다 (FR-UXC-56 개정)', async ({ page, request }) => {
    await waitForInit(page);
    const w2 = await newWindow(request);
    const row = page.locator(`#windows .si[data-sid="${w2}"]`);
    await expect(row).toBeVisible({ timeout: 15000 });
    const active = page.locator('#windows .si.active');
    await page.mouse.move(0, 0);
    await expect(row.locator('.sbl-more')).toHaveCSS('opacity', '0');
    await expect(row.locator('.sbl-more')).toHaveAttribute('aria-hidden', 'true');
    await expect(active.locator('.sbl-more')).toHaveCSS('opacity', '0');
    expect(await active.evaluate((e) => getComputedStyle(e).paddingRight)).toBe(await row.evaluate((e) => getComputedStyle(e).paddingRight));
    await row.hover();
    await expect(row.locator('.sbl-more')).toHaveCSS('opacity', '1');
    await expect(row.locator('.sbl-more ~ .sbl-x')).toHaveCount(1);
  });

  test('TC-UXC-3: 창 행에서 F2 가 이름 바꾸기를 연다', async ({ page, request }) => {
    await waitForInit(page);
    const w2 = await newWindow(request);
    const row = page.locator(`#windows .si[data-sid="${w2}"]`);
    await expect(row).toBeVisible({ timeout: 15000 });
    await row.focus();
    await page.keyboard.press('F2');
    const input = page.locator('#windows .rename-input');
    await expect(input).toBeFocused();
    await input.fill('UXC3');
    await input.press('Enter');
    await expect.poll(async () => (await winOf(page, w2))?.name).toBe('UXC3');
  });

  test('TC-UXC-4: 그룹으로 옮기기·그룹에서 빼기, 그룹 행 메뉴', async ({ page, request }) => {
    await waitForInit(page);
    const w2 = await newWindow(request);
    const g = await newGroup(request, 'G-UXC4');
    const row = page.locator(`#windows .si[data-sid="${w2}"]`);
    await expect(row).toBeVisible({ timeout: 15000 });

    await row.click({ button: 'right' });
    await menuItem(page, 'move-group').click();
    await expect(page.locator(ROW_MENU)).toBeVisible();
    expect(await menuIds(page)).toEqual(['group:' + g, 'new-group']);
    await menuItem(page, 'group:' + g).click();
    await expect.poll(async () => (await winOf(page, w2))?.groupId).toBe(g);

    await row.click({ button: 'right' });
    expect(await menuIds(page)).toEqual(['open', 'rename', 'move-group', 'ungroup', 'close']);
    await menuItem(page, 'ungroup').click();
    await expect.poll(async () => (await winOf(page, w2))?.groupId).toBeNull();

    await row.click({ button: 'right' });
    await menuItem(page, 'move-group').click();
    await menuItem(page, 'new-group').click();
    await expect(page.locator('#windows .rename-input')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(async () => {
      const w = await winOf(page, w2);
      return !!w?.groupId && w.groupId !== g;
    }).toBe(true);

    const grow = page.locator(`#windows .si-group[data-group-id="${g}"]`);
    await grow.click({ button: 'right' });
    expect(await menuIds(page)).toEqual(['fold', 'rename', 'delete']);
    await expect(menuItem(page, 'delete')).toHaveClass(/danger/);
    await menuItem(page, 'fold').click();
    await expect(grow).toHaveClass(/folded/);
    await grow.click({ button: 'right' });
    await menuItem(page, 'delete').click();
    await expect(grow).toHaveCount(0);
  });

  test('TC-UXC-5: 저장소 행 메뉴 — 고정 행의 목록에서 제거는 사유와 함께 비활성', async ({ page }) => {
    await gotoWithEditors(page);
    await page.locator('.sb-tab[data-panel="repo"]').click();
    const fixed = page.locator('#repo-root .sbl-item').first();
    await expect(fixed).toBeVisible({ timeout: 15000 });
    await fixed.click({ button: 'right' });
    await expect(page.locator(ROW_MENU)).toBeVisible();
    expect(await menuIds(page)).toEqual(['open', 'popout', 'copy-path', 'remove']);
    const rm = menuItem(page, 'remove');
    await expect(rm).toHaveClass(/disabled/);
    await expect(rm).toHaveAttribute('title', /.+/);
    await expect(rm).toHaveClass(/danger/);
  });

  test('TC-UXC-6: 카드 메뉴 — 알람 지우기·그 탭으로 가기', async ({ page, request }) => {
    await waitForInit(page);
    const w2 = await newWindow(request);
    const toolId = await page.evaluate(async (i) => {
      const a = (window as any).app;
      for (let n = 0; n < 100; n++) {
        const w = a.ws.windows.find((x: any) => x.id === i);
        const ids: string[] = [];
        const walk = (l: any) => { if (!l) return; if (l.tabs) l.tabs.forEach((t: any) => t.toolId && ids.push(t.toolId)); (l.children || []).forEach(walk) };
        if (w) walk(w.layout);
        if (ids.length) return ids[0];
        await new Promise((r) => requestAnimationFrame(r));
      }
      return null;
    }, w2);
    expect(toolId).toBeTruthy();
    await page.locator('#agents-panel .ag-collapse').click();
    await expect(page.locator('#agents-panel.open')).toBeVisible();
    expect((await request.post('/api/tools/activity/set', { headers: JSON_HDR, data: { toolId, state: 'waiting', tool: '', detail: '' } })).status()).toBe(200);
    const card = page.locator(`#agents-panel .ag-card[data-toolid="${toolId}"]`);
    await expect(card).toBeVisible({ timeout: 10000 });
    expect((await request.post('/api/tools/attention/set', { headers: JSON_HDR, data: { toolId, reason: 'signaled' } })).ok()).toBe(true);
    await expect(card).toHaveClass(/attn/, { timeout: 10000 });

    await card.click({ button: 'right' });
    await expect(page.locator(ROW_MENU)).toBeVisible();
    expect(await menuIds(page)).toEqual(['goto', 'attn-clear', 'copy-path', 'todo', 'background', 'close']);
    await expect(menuItem(page, 'close')).toHaveClass(/danger/);
    await menuItem(page, 'attn-clear').click();
    await expect(card).not.toHaveClass(/attn/);

    await card.hover();
    await card.locator('.ag-more').click();
    await expect(menuItem(page, 'attn-clear')).toHaveClass(/disabled/);
    await expect(menuItem(page, 'attn-clear')).toHaveAttribute('title', /.+/);
    await menuItem(page, 'goto').click();
    await expect.poll(() => page.evaluate(() => (window as any).app.testing.aw().id)).toBe(w2);
  });
});

test.describe('모바일 행 메뉴 (FR-UXC-17)', () => {
  test.use({ hasTouch: true });

  test('TC-UXC-7: 선택되지 않은 창 행에는 × 가 없고, 길게 누르면 메뉴가 선다', async ({ page, request }) => {
    await waitForInit(page, { mode: 'mobile', viewport: { width: 412, height: 839 } });
    const w2 = await newWindow(request);
    await page.locator('#m-bottom-bar .m-bb-btn[data-m-tab="windows"]').click();
    await expect(page.locator('body')).toHaveClass(/drawer-open/);
    await expect.poll(() => page.locator('#sidebar').evaluate((el) => Math.round(el.getBoundingClientRect().left))).toBe(0);
    const row = page.locator(`#windows .si[data-sid="${w2}"]`);
    await expect(row).toBeVisible({ timeout: 15000 });
    await expect(page.locator('#windows .si.active .sbl-x')).toBeVisible();
    await expect(row.locator('.sbl-x')).toBeHidden();
    const b = (await row.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + 40, y: b.y + b.height / 2 }] } as any);
    await expect(page.locator(ROW_MENU)).toBeVisible();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] } as any);
    await expect(menuItem(page, 'close')).toBeVisible();
  });
});

const TAB_MENU = '.ui-menu.tab-menu';
const tabMenuIds = (page: Page) => page.locator(TAB_MENU + ' .ui-menu-item').evaluateAll((els) =>
  els.map((e) => (e as HTMLElement).dataset.id).filter((id) => id !== 'claudeAccount'));
const tabItem = (page: Page, id: string) => page.locator(TAB_MENU + ` .ui-menu-item[data-id="${id}"]`);

const paneTabs = (page: Page) => page.evaluate(() => {
  const a = (window as any).app;
  const pn = a.testing.flattenPanes(a.testing.aw().layout).find((p: any) => p.id === a.focused);
  return pn.tabs.map((t: any) => ({ id: t.id, name: t.name, toolId: t.toolId }));
});

async function addTabs(page: Page, names: string[]) {
  const before = (await paneTabs(page)).length;
  await page.evaluate(async (ns) => {
    const a = (window as any).app;
    for (const name of ns) await a.layout.tabAdd.addTab(a.focused, 'terminal', { name });
  }, names);
  await expect.poll(async () => (await paneTabs(page)).length).toBe(before + names.length);
}

const tabEl = (page: Page, id: string) => page.locator(`#area .pn-tab[data-tab-id="${id}"]`);

test.describe('탭 메뉴 (FR-UXC-20~23)', () => {
  test('TC-UXC-8: 항목·순서·단축키, 다른 탭 닫기·오른쪽 탭 모두 닫기', async ({ page }) => {
    await waitForInit(page);
    const [a] = await paneTabs(page);
    await tabEl(page, a.id).click({ button: 'right' });
    await expect(page.locator(TAB_MENU)).toBeVisible();
    await expect.poll(() => tabMenuIds(page)).toEqual(['new', 'rename', 'split-h', 'split-v', 'move', 'popout', 'background', 'copy-path', 'todo',
      'resume-session', 'close', 'close-others', 'close-right']);
    for (const id of ['new', 'split-h', 'split-v', 'close']) await expect(tabItem(page, id).locator('.ui-menu-key')).toHaveCount(1);
    for (const id of ['move', 'close-others', 'close-right']) {
      await expect(tabItem(page, id)).toHaveClass(/disabled/);
      await expect(tabItem(page, id)).toHaveAttribute('title', /.+/);
    }
    await page.keyboard.press('Escape');

    await addTabs(page, ['X', 'Y']);
    const [, x] = await paneTabs(page);
    await tabEl(page, x.id).click({ button: 'right' });
    await tabItem(page, 'close-right').click();
    await expect.poll(async () => (await paneTabs(page)).map((t) => t.id)).toEqual([a.id, x.id]);

    await addTabs(page, ['X', 'Z']);
    await tabEl(page, a.id).click({ button: 'right' });
    await tabItem(page, 'close-others').click();
    await expect.poll(async () => (await paneTabs(page)).map((t) => t.id)).toEqual([a.id]);
  });

  test('TC-UXC-8: 다른 창으로 옮기기·백그라운드로 보내기·분할', async ({ page, request }) => {
    await waitForInit(page);
    const w2 = await newWindow(request);
    await addTabs(page, ['M', 'B']);
    const [a, m, b] = await paneTabs(page);

    await tabEl(page, b.id).click({ button: 'right' });
    await tabItem(page, 'background').click();
    await expect.poll(async () => (await paneTabs(page)).map((t) => t.id)).toEqual([a.id, m.id]);
    await expect.poll(async () => (await (await request.get('/api/tools/background')).text()).includes(b.toolId)).toBe(true);

    const panes = () => page.evaluate(() => (window as any).app.testing.flattenPanes((window as any).app.testing.aw().layout).length);
    expect(await panes()).toBe(1);
    await tabEl(page, a.id).click({ button: 'right' });
    await tabItem(page, 'split-h').click();
    await expect.poll(panes).toBe(2);
    expect(await page.evaluate(() => (window as any).app.testing.aw().layout.direction)).toBe('horizontal');

    await tabEl(page, m.id).click({ button: 'right' });
    await tabItem(page, 'move').click();
    await expect(tabItem(page, 'win:' + w2)).toBeVisible();
    await tabItem(page, 'win:' + w2).click();
    await expect.poll(() => page.evaluate(([wid, tid]) => {
      const w = (window as any).app.ws.windows.find((x: any) => x.id === wid);
      return JSON.stringify(w.layout).includes(tid);
    }, [w2, m.toolId])).toBe(true);
  });

  test('TC-UXC-8: Repo 창의 분할·새 탭은 사유와 함께 비활성', async ({ page, request }) => {
    const made = tmpPath('otter-uxc8-' + process.pid);
    mkdirSync(made, { recursive: true });
    const root = realPath(made);
    writeFileSync(root + '/a.txt', 'a\n');
    const r = await addEditorRoot(request, root);
    await waitForInit(page);
    await switchToEditorRoot(page, r);
    await page.evaluate((p) => (window as any).app.testing.edOpenFile(p, { pin: true }), r + '/a.txt');
    const tab = page.locator('#area .pn.focused .pn-tab').first();
    await expect(tab).toBeVisible({ timeout: 15000 });
    await tab.click({ button: 'right' });
    await expect(page.locator(TAB_MENU)).toBeVisible();
    for (const id of ['new', 'split-h', 'split-v', 'move', 'background', 'copy-path']) {
      await expect(tabItem(page, id)).toHaveClass(/disabled/);
      await expect(tabItem(page, id)).toHaveAttribute('title', /.+/);
    }
    rmTree(made);
  });
});

test.describe('툴팁 (FR-UXC-30~33)', () => {
  test('TC-UXC-9: 300ms 뒤에 서고, 사라지면 title 이 돌아오고, 포커스에도 서고, 단축키를 보인다', async ({ page }) => {
    await waitForInit(page);
    const tip = page.locator('.ui-tip');
    const btn = page.locator('#add-group');
    const title = (await btn.getAttribute('title'))!;
    expect(title).toBeTruthy();
    await btn.hover();
    const t0 = Date.now();
    await expect(tip).toHaveText(title);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(250);
    await expect(tip).toHaveAttribute('role', 'tooltip');
    expect(await btn.getAttribute('title')).toBeNull();
    expect(await btn.getAttribute('aria-label')).toBeNull();
    await page.locator('#area').hover();
    await expect(tip).toHaveCount(0);
    await expect(btn).toHaveAttribute('title', title);

    await page.evaluate(() => {
      const b = document.createElement('button');
      b.id = 'tip-probe';
      b.title = 'probe';
      b.style.cssText = 'position:fixed;left:200px;top:200px;width:30px;height:30px';
      document.body.appendChild(b);
    });
    const probe = page.locator('#tip-probe');
    await probe.hover();
    await expect(tip).toHaveText('probe');
    await expect(probe).toHaveAttribute('aria-label', 'probe');
    await page.locator('#area').hover();
    await expect(tip).toHaveCount(0);
    expect(await probe.getAttribute('aria-label')).toBeNull();
    await expect(probe).toHaveAttribute('title', 'probe');

    await page.evaluate(() => {
      const a = document.createElement('button');
      a.id = 'tip-from';
      a.textContent = 'from';
      a.style.cssText = 'position:fixed;left:200px;top:260px';
      const b = document.createElement('button');
      b.id = 'tip-edge';
      b.title = 'edge probe';
      b.dataset.i18nShortcut = 'slotAdd';
      b.style.cssText = 'position:fixed;right:0;bottom:0;width:20px;height:20px';
      document.body.append(a, b);
    });
    const key = await page.evaluate(() => (window as any).displayKey((window as any).shortcuts.slotAdd));
    await page.locator('#tip-from').focus();
    await expect(tip).toHaveCount(0);
    await page.keyboard.press('Tab');
    await expect(page.locator('#tip-edge')).toBeFocused();
    await expect(tip).toHaveText('edge probe (' + key + ')');
    const [tr, br, vw] = await Promise.all([tip.boundingBox(), page.locator('#tip-edge').boundingBox(), page.evaluate(() => innerWidth)]);
    expect(tr!.x).toBeGreaterThanOrEqual(0);
    expect(tr!.x + tr!.width).toBeLessThanOrEqual(vw);
    expect(tr!.y + tr!.height).toBeLessThanOrEqual(br!.y);
    await page.keyboard.press('Escape');
    await expect(tip).toHaveCount(0);
    await expect(page.locator('#tip-edge')).toHaveAttribute('title', 'edge probe');
  });

  test('TC-UXC-9: 모바일에서는 툴팁이 서지 않는다', async ({ page }) => {
    await waitForInit(page, { mode: 'mobile', viewport: { width: 412, height: 839 } });
    const el = page.locator('#m-search-btn');
    await expect(el).toHaveAttribute('title', /.+/);
    await el.hover();
    // **예외 (`TEST-16`)**: 재는 것이 "툴팁이 서지 않음" 이다 — 기다릴 신호가 없으므로 지연(300ms)보다 넉넉히 준다.
    await page.waitForTimeout(600);
    await expect(page.locator('.ui-tip')).toHaveCount(0);
    await expect(el).toHaveAttribute('title', /.+/);
  });
});

test.describe('툴팁 문구 (FR-UXC-34)', () => {
  test('TC-UXC-10: ko 화면의 고정 툴팁과 TIP_* 툴팁이 한국어다', async ({ page }) => {
    await waitForInit(page);
    await expect(page.locator('#add-group')).toHaveAttribute('title', '새 창 그룹');
    await expect(page.locator('#settings-btn')).toHaveAttribute('title', '설정');
    expect(await page.evaluate('TIP_SLOT_COUNT')).toBe('창 칸: ');
  });
});
