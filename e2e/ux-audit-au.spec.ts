import { mkdirSync } from 'fs';
import { join } from 'path';

import { test, expect, waitForInit, gitFixture, cleanGitFixture, makeCopyFx, openGit, clickGitView, openExplorerSide } from './fixtures';
import { tmpPath } from './osenv';

const AU_FX = tmpPath('otter-git-fx-au-' + process.pid);
test.beforeAll(() => gitFixture(AU_FX));
test.afterAll(() => cleanGitFixture(AU_FX));

/**
 * UX_AUDIT_2026-12-13 — 전수 감사 발견(AU-nn)을 고친 것을 화면에서 잰다.
 */

test('AU-01: 채널이 닫히면 상태바는 끊김을 보이고, 덮개의 지금 다시 연결이 되살린다', async ({ page }) => {
  await waitForInit(page);
  const dot = page.locator('#sb-items .sb-dot');
  await expect(dot).toHaveClass(/\bok\b/);
  await page.evaluate(() => (window as any).app.testing.channel.close());
  await expect(dot).toHaveClass(/\berr\b/);
  const retry = page.locator('#area .tp-overlay.visible .tp-ov-retry').first();
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(dot).toHaveClass(/\bok\b/);
  await expect(page.locator('#area .tp-overlay.visible')).toHaveCount(0);
});

test('AU-02: 활성 탭이 줄 밖이면 줄이 그 탭으로 가고, 넘치면 ⌄ n 목록 단추가 모든 탭을 보인다', async ({ page }) => {
  await waitForInit(page);
  const pid = await page.evaluate(() => (window as any).app.focused);
  await page.evaluate(async (p) => {
    const a = (window as any).app;
    for (let i = 0; i < 29; i++) await a.layout.tabAdd.addTab(p, 'terminal');
  }, pid);
  const tabs = page.locator('#area .pn.focused .pn-tab');
  await expect(tabs).toHaveCount(30);
  const inView = (i: number) => page.evaluate((k) => {
    const pn = document.querySelector('#area .pn.focused')!;
    const s = pn.querySelector('.pn-tabs-scroll')!.getBoundingClientRect();
    const r = pn.querySelectorAll('.pn-tab')[k].getBoundingClientRect();
    return r.left >= s.left - 1 && r.right <= s.right + 1;
  }, i);
  const switchTo = (i: number) => page.evaluate(([p, k]) => {
    const a = (window as any).app;
    const id = (document.querySelectorAll('#area .pn.focused .pn-tab')[k as number] as HTMLElement).dataset.tabId;
    a.layout.tabOps.switchTab(p, id, 0);
  }, [pid, i]);
  await switchTo(29);
  await expect.poll(() => inView(29)).toBe(true);
  await switchTo(0);
  await expect.poll(() => inView(0)).toBe(true);
  await switchTo(29);
  await expect.poll(() => inView(29)).toBe(true);
  const more = page.locator('#area .pn.focused .pn-tab-more');
  await expect(more).toBeVisible();
  const hidden = await page.evaluate(() => {
    const pn = document.querySelector('#area .pn.focused')!;
    const s = pn.querySelector('.pn-tabs-scroll')!.getBoundingClientRect();
    return [...pn.querySelectorAll('.pn-tab')].filter((t) => { const r = t.getBoundingClientRect(); return r.left < s.left - 1 || r.right > s.right + 1 }).length;
  });
  await expect(more).toHaveText(String(hidden));
  await more.click();
  const items = page.locator('.ui-menu.tab-menu [role="menuitem"]');
  await expect(items).toHaveCount(30);
  await page.evaluate(() => document.querySelector('#area .pn.focused .pn-tabs-scroll')!.dispatchEvent(new Event('scroll')));
  await expect(items).toHaveCount(30);
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await expect(items).toHaveCount(0);
  await more.click();
  await items.first().click();
  await expect(tabs.first()).toHaveClass(/\bactive\b/);
  await expect.poll(() => inView(0)).toBe(true);
});

test('AU-03: 창 닫기 되돌리기 토스트는 긴 이름을 줄이고 단추를 다 보이며, 작업 패널을 덮지 않는다', async ({ page }) => {
  await waitForInit(page, { clearLocalStorage: true });
  const sid = await page.evaluate(async () => {
    const a = (window as any).app;
    const before = new Set(a.ws.windows.map((w: any) => w.id));
    await a.layout.addWindow();
    const w = a.ws.windows.find((x: any) => !before.has(x.id));
    w.name = 'very-long-window-name-'.repeat(8);
    if (!document.getElementById('agents-panel')!.classList.contains('open')) a.testing.agentsToggle();
    a.render();
    return w.id;
  });
  await expect(page.locator('#agents-panel')).toHaveClass(/\bopen\b/);
  await page.locator(`#windows .si[data-sid="${sid}"] .si-x`).click();
  const toast = page.locator('#win-undo');
  await expect(toast).toBeVisible();
  const g = await page.evaluate(() => {
    const t = document.getElementById('win-undo')!.getBoundingClientRect();
    const b = document.querySelector('#win-undo .toast-act')!.getBoundingClientRect();
    const p = document.getElementById('agents-panel')!.getBoundingClientRect();
    const txt = document.querySelector('#win-undo .toast-text') as HTMLElement;
    return { tl: t.left, tr: t.right, bl: b.left, br: b.right, pl: p.left, vw: innerWidth, clipped: txt.scrollWidth > txt.clientWidth, title: txt.title };
  });
  expect(g.br).toBeLessThanOrEqual(g.tr);
  expect(g.bl).toBeGreaterThanOrEqual(g.tl);
  expect(g.tr).toBeLessThanOrEqual(g.pl);
  expect(g.clipped).toBe(true);
  expect(g.title).toContain('very-long-window-name-');
});

test('AU-04: 레일에서 상태 아이콘이 창 이름 칸을 좁히지 않는다', async ({ page }) => {
  await waitForInit(page, { mode: 'desktop' });
  const rows = page.locator('#sidebar .sbl-item.si');
  const n = await rows.count();
  await page.evaluate(() => (window as any).app.testing.loadScreen('remote'));
  await page.evaluate(() => (window as any).app.testing.execRemote('newWindow', {}));
  await expect(rows).toHaveCount(n + 1);
  await page.evaluate(() => {
    const a = (window as any).app;
    const at = a.ws.windows.map((w: any, i: number) => w.type ? -1 : i).filter((i: number) => i >= 0);
    a.testing.execRemote('renameWindow', { location: 'W' + (at[0] + 1) + '.P1.T1', name: 'audit-a' });
    a.testing.execRemote('renameWindow', { location: 'W' + (at[1] + 1) + '.P1.T1', name: 'audit-b' });
  });
  const busy = rows.filter({ hasText: 'audit-a' });
  const idle = rows.filter({ hasText: 'audit-b' });
  await expect(busy).toHaveCount(1);
  await expect(idle).toHaveCount(1);
  const mark = () => page.evaluate(() => {
    const a = (window as any).app;
    const w = a.ws.windows.find((x: any) => x.name === 'audit-a');
    const ids: string[] = [];
    const walk = (nd: any) => { if (!nd) return; for (const t of nd.tabs || []) if (t.toolId) ids.push(t.toolId); for (const c of nd.children || []) walk(c) };
    walk(w.layout);
    for (const id of ids) a.testing.onToolActivity({ toolId: id, state: 'working', tool: 'Bash' });
  });
  await expect.poll(async () => { await mark(); return busy.locator('.state-icon').count() }).toBeGreaterThan(0);
  await page.locator('#sidebar .sb-collapse').click();
  await expect(page.locator('#sidebar')).toHaveAttribute('data-rail', /.*/);
  await mark();
  await expect(busy.locator('.state-icon')).toHaveCount(1);
  await expect(busy.locator('.state-icon')).toBeHidden();
  const w = async (row: any) => row.locator('.sbl-name').evaluate((e: HTMLElement) => e.getBoundingClientRect().width);
  expect(Math.abs((await w(busy)) - (await w(idle)))).toBeLessThan(0.5);
  const dot = await busy.evaluate((r: HTMLElement) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--accent2)';
    document.body.appendChild(probe);
    const want = getComputedStyle(probe).color;
    probe.remove();
    return { got: getComputedStyle(r.querySelector('.sbl-dot')!).backgroundColor, want };
  });
  expect(dot.got).toBe(dot.want);
});

test('AU-08: 단축키 표기는 macOS 면 기호를 붙여 쓰고, 그 밖은 Ctrl+Shift+, 꼴이다 — 설정·안내문이 같은 표기다', async ({ page }) => {
  await waitForInit(page);
  const mac = await page.evaluate('IS_MAC') as boolean;
  const want = mac ? { back: '⌃⇧,', fwd: '⌃⇧.', up: '⌃⇧↑', pal: '⌘⇧P', slot: '⌃⇧S' }
    : { back: 'Ctrl+Shift+,', fwd: 'Ctrl+Shift+.', up: 'Ctrl+Shift+↑', pal: 'Ctrl+Shift+P', slot: 'Ctrl+Shift+S' };
  const got = await page.evaluate(() => {
    const w = window as any;
    const d = (a: string) => w.displayKey(w.shortcuts[a]);
    return { back: d('focusBack'), fwd: d('focusForward'), up: d('paneUp'), pal: d('commandPalette'), slot: d('slotAdd') };
  });
  expect(got).toEqual(want);
  await expect(page.locator('.ds-hint[data-i18n="html.slot_dir_hint"]')).toContainText(want.slot);
});

test('AU-18: 카드 메뉴의 닫기는 탭 메뉴와 같은 이름이고, 레일 카드는 창 이름을 함께 보인다', async ({ page }) => {
  await waitForInit(page);
  const activeTool = () => page.locator('#area .pn.focused .pn-tab.active').getAttribute('data-toolid');
  const setDone = (toolId: string) => page.evaluate(async (id) => (await fetch('/api/tools/activity/set', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ toolId: id, state: 'done', tool: '', detail: '' }),
  })).status, toolId);
  const pidA = (await activeTool())!;
  await page.locator('#add-window').click();
  await expect(page.locator('#windows .si')).toHaveCount(2, { timeout: 10000 });
  const pidB = (await activeTool())!;
  expect(await setDone(pidA)).toBe(200);
  expect(await setDone(pidB)).toBe(200);
  const cards = page.locator('#agents-panel .ag-card');
  await expect(cards).toHaveCount(2, { timeout: 10000 });
  await expect(page.locator('#agents-panel')).not.toHaveClass(/\bopen\b/);
  const nameOf = (tid: string) => page.evaluate((id) => {
    const a = (window as any).app;
    const has = (nd: any): boolean => !!nd && ((nd.tabs || []).some((t: any) => t.toolId === id) || (nd.children || []).some(has));
    return a.ws.windows.find((w: any) => has(w.layout)).name;
  }, tid);
  for (const [pid, name] of [[pidA, await nameOf(pidA)], [pidB, await nameOf(pidB)]]) {
    const c = page.locator(`#agents-panel .ag-card[data-toolid="${pid}"]`);
    await expect(c.locator('.ag-win')).toBeVisible();
    await expect(c.locator('.ag-win')).toHaveText(name);
    await expect(c.locator('.ag-loc')).not.toContainText(name);
  }
  await page.keyboard.press('Control+Shift+KeyA');
  await expect(page.locator('#agents-panel')).toHaveClass(/\bopen\b/);
  await expect(cards.first().locator('.ag-win')).toBeHidden();
  const labels = await page.evaluate((tid) => {
    const a = (window as any).app;
    const close = a.agents.menu.items(tid).find((x: any) => x.id === 'close');
    return [close.label, (window as any).t('core.tab_menu_close')];
  }, pidA);
  expect(labels[0]).toBe(labels[1]);
});

for (const locale of ['ko', 'en']) {
  test(`AU-07 (${locale}): 왼쪽 패널 탭 줄은 잘린 라벨이 없다 — 다 들어가면 라벨, 아니면 아이콘만(D-35)`, async ({ page, request }) => {
    await request.put('/api/settings', { data: { locale } });
    await waitForInit(page);
    await page.evaluate(() => document.fonts.ready);
    const state = () => page.evaluate(() => {
      const labels = [...document.querySelectorAll('#sb-tabs .sb-tab .sb-tab-label')] as HTMLElement[];
      const shown = labels.filter((l) => l.offsetParent);
      return {
        cut: shown.filter((l) => l.scrollWidth > l.clientWidth + 1).map((l) => l.textContent),
        allOrNone: shown.length === 0 || shown.length === labels.length,
      };
    });
    await expect.poll(state).toEqual({ cut: [], allOrNone: true });
    await page.locator('#sb-tabs .sb-tab[data-panel="repo"]').click();
    await expect.poll(state).toEqual({ cut: [], allOrNone: true });
    await request.put('/api/settings', { data: { locale: 'ko' } });
  });
}

test('AU-05 개정(사용자 지시 2026-12-14): 모바일 서랍의 × 가 닫고, 아래 막대를 오가도 서랍·시트가 누른 칸을 따른다', async ({ page }) => {
  await waitForInit(page, { mode: 'mobile', viewport: { width: 412, height: 839 }, clearLocalStorage: true });
  const bb = (tab: string) => page.locator(`#m-bottom-bar .m-bb-btn[data-m-tab="${tab}"]`);
  const state = () => page.evaluate(() => {
    const sb = document.getElementById('sidebar')!.getBoundingClientRect();
    const ag = document.getElementById('agents-panel')!.getBoundingClientRect();
    const on = (r: DOMRect) => r.right > 1 && r.left < innerWidth - 1 && r.width > 0;
    return {
      drawer: document.body.classList.contains('drawer-open'),
      sbShown: on(sb),
      agShown: on(ag) && document.getElementById('agents-panel')!.classList.contains('open'),
      sel: (document.querySelector('#m-bottom-bar .m-bb-btn.active, #m-bottom-bar .m-bb-btn[aria-selected="true"]') as HTMLElement | null)?.dataset.mTab || '',
    };
  });
  const want = (tab: string) => ({ drawer: ['windows', 'repo', 'chat'].includes(tab), sbShown: ['windows', 'repo', 'chat'].includes(tab), agShown: tab === 'agents', sel: tab });
  const seq = ['windows', 'repo', 'chat', 'agents', 'windows', 'windows', 'repo', 'agents', 'chat', 'chat', 'agents', 'agents', 'windows', 'x', 'repo', 'x', 'agents', 'windows', 'x'];
  let cur = '';
  for (const s of seq) {
    if (s === 'x') {
      await page.locator('#drawer-close').click();
      cur = '';
      await expect.poll(state, { message: '× 뒤' }).toEqual(want(''));
    } else {
      await bb(s).click();
      cur = s === cur ? '' : s;
      await expect.poll(state, { message: s + ' 뒤' }).toEqual(want(cur));
    }
  }
});

test('AU-13 (WINDOW_SPLIT_RESTORE §6.3): 모바일 창 화면의 목록은 내용 높이이고, 넘치면 서랍 전체가 스크롤한다', async ({ page }) => {
  await waitForInit(page, { mode: 'mobile', viewport: { width: 412, height: 839 }, clearLocalStorage: true });
  const bb = page.locator('#m-bottom-bar .m-bb-btn[data-m-tab="windows"]');
  await bb.click();
  await expect(page.locator('#sb-bottom')).toBeVisible();
  await bb.click();
  await expect(page.locator('body')).not.toHaveClass(/drawer-open/);
  for (let i = 0; i < 24; i++) await page.evaluate(() => (window as any).app.layout.addWindow());
  await bb.click();
  await expect.poll(() => page.locator('#sb-panel-windows .sbl-item').count()).toBeGreaterThanOrEqual(25);
  const m = await page.evaluate(() => {
    const el = document.querySelector('#sb-panel-windows .sbl-list') as HTMLElement;
    const sb = document.getElementById('sidebar') as HTMLElement;
    return { inner: el.scrollHeight - el.clientHeight, outer: sb.scrollHeight - sb.clientHeight };
  });
  expect(m.inner).toBeLessThanOrEqual(1);
  expect(m.outer).toBeGreaterThan(0);
});

test('AU-10 (WINDOW_SPLIT_RESTORE §6.3): 저장소가 없으면 빈 상태가 다음 할 일(추가)을 말한다', async ({ page }) => {
  await waitForInit(page, { mode: 'desktop', viewport: { width: 1280, height: 800 } });
  await page.locator('#sb-tabs .sb-tab[data-panel="repo"]').click();
  const none = page.locator('#repo-entries .ed-entries-none');
  await expect(none).toBeVisible();
  const add = (await page.locator('#repo-add .ui-btn-label, #repo-add').first().innerText()).trim();
  expect(add).not.toBe('');
  await expect(none).toContainText(add);
});

test('AU-16: 설정의 스위치 행은 행 제목과 스위치뿐이다 — 상태와 상관없는 켜기 글자가 없다', async ({ page }) => {
  await waitForInit(page);
  await page.click('#settings-btn');
  await expect(page.locator('#area #modal')).toBeVisible();
  const tabs = await page.locator('#area .mtab[data-tab]:not([hidden])').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.tab));
  const bad: string[] = [];
  for (const tab of tabs) {
    await page.click(`#area .mtab[data-tab="${tab}"]`);
    const rows = await page.evaluate(() => [...document.querySelectorAll('#area #modal .mpanel:not([hidden]) .ds-row')]
      .filter((r) => (r as HTMLElement).offsetParent)
      .flatMap((r) => [...r.querySelectorAll('input.ui-switch')].map((sw) => ({
        title: (r.firstElementChild as HTMLElement).innerText.trim(),
        label: (sw.closest('label') === r ? '' : ((sw.closest('label') as HTMLElement | null)?.innerText || '')).trim(),
      }))));
    for (const r of rows) if (r.label) bad.push(`${tab}: ${JSON.stringify(r)}`);
  }
  expect(bad).toEqual([]);
});

test('AU-17: 설정 설명은 자기 카드 안이고, 저장 단추가 설명에 겹치지 않으며, 절 제목 색이 하나다', async ({ page }) => {
  await waitForInit(page, { viewport: { width: 1440, height: 900 } });
  await page.click('#settings-btn');
  await expect(page.locator('#area #modal')).toBeVisible();
  const open = async (tab: string) => { await page.click(`#area .mtab[data-tab="${tab}"]`); await expect(page.locator(`#panel-${tab}`)).toBeVisible() };
  const bg = (sel: string) => page.locator(sel).evaluate((e) => getComputedStyle(e).backgroundColor);
  await open('terminal');
  const row = await page.locator('#ds-termfont').evaluate((e) => getComputedStyle(e.closest('.ds-row')!).backgroundColor);
  expect(await bg('#ds-termfont-preview')).toBe(row);
  expect(await bg('#ds-termfont-missing + .ds-hint')).toBe(row);
  const glued = await page.evaluate(() => {
    const r = document.getElementById('ds-termfont')!.closest('.ds-row')!.getBoundingClientRect();
    const p = document.getElementById('ds-termfont-preview')!.getBoundingClientRect();
    return Math.abs(p.top - r.bottom);
  });
  expect(glued).toBeLessThan(1);
  await open('polling');
  await expect(page.locator('#poll-settings .ds-row').first()).toBeVisible();
  const order = await page.evaluate(() => {
    const h = document.querySelector('#panel-polling > .ds-hint')!.getBoundingClientRect();
    const r = document.querySelector('#poll-settings .ds-row')!.getBoundingClientRect();
    return h.bottom <= r.top;
  });
  expect(order).toBe(true);
  await open('sandbox');
  const ov = await page.evaluate(() => {
    const b = document.getElementById('sbx-save')!.getBoundingClientRect();
    const h = (document.getElementById('sbx-save')!.closest('.ds-row')!.nextElementSibling as HTMLElement).getBoundingClientRect();
    return b.bottom <= h.top;
  });
  expect(ov).toBe(true);
  const secColor = await page.evaluate(() => {
    const s = document.querySelector('#area #modal .ds-sec') as HTMLElement;
    return getComputedStyle(s).color;
  });
  await open('shortcuts');
  const titles = await page.locator('#area .sc-group-title').evaluateAll((els) => [...new Set(els.map((e) => getComputedStyle(e).color))]);
  expect(titles).toEqual([secColor]);
});

for (const locale of ['ko', 'en']) {
  test(`AU-20 (${locale}): 브랜치 뷰의 원격 저장소 목록은 원격 브랜치 묶음과 이름이 다르다`, async ({ page, request }) => {
    await request.put('/api/settings', { data: { locale } });
    await waitForInit(page);
    const repo = makeCopyFx(AU_FX)('basic', 'au20-' + locale);
    await openGit(page, repo);
    await clickGitView(page, 'branches');
    const groups = page.locator('#area .git-br-group-name');
    await expect(groups.first()).toBeVisible();
    const title = page.locator('#area .git-rm-title');
    await expect(title).toBeVisible();
    const norm = (s: string) => s.trim().toLowerCase().replace(/s$/, '');
    const names = (await groups.allInnerTexts()).map(norm);
    expect(names).not.toContain(norm(await title.innerText()));
    await request.put('/api/settings', { data: { locale: 'ko' } });
  });
}

test('AU-23: 서브모듈이 없으면 일괄 단추(모두 Update·Sync)를 보이지 않는다', async ({ page }) => {
  await waitForInit(page);
  await openGit(page, makeCopyFx(AU_FX)('basic', 'au23'));
  await clickGitView(page, 'submodules');
  await expect(page.locator('#area .git-sub-empty, #area .git-sub .git-list-empty, #area [class*="git-sub"] [class*="empty"]').first()).toBeVisible();
  await expect(page.locator('#area .git-sub-bulk:visible')).toHaveCount(0);
});

test('AU-24: 주 worktree 행은 브랜치 이름을 되풀이하지 않고, 소유 표식(외부)을 보이지 않는다', async ({ page }) => {
  await waitForInit(page);
  await openGit(page, makeCopyFx(AU_FX)('basic', 'au24'));
  await clickGitView(page, 'worktrees');
  const row = page.locator('#area .git-wt-row.main');
  await expect(row).toHaveCount(1);
  const branch = (await row.locator('.git-wt-branch').innerText()).trim();
  expect(branch).not.toBe('');
  await expect(row.locator('.git-wt-main')).not.toHaveText(branch);
  await expect(row.locator('.git-wt-own')).toHaveText('');
});

test('AU-25: 탐색기는 .git 을 보이지 않고, 펼친 빈 폴더에는 빈 폴더라고 한 줄 적는다', async ({ page }) => {
  await waitForInit(page);
  const repo = makeCopyFx(AU_FX)('basic', 'au25');
  mkdirSync(join(repo, 'au25-empty'));
  await openGit(page, repo);
  await openExplorerSide(page);
  const rows = page.locator('#area .ed-explorer .ed-row');
  const dir = rows.filter({ hasText: 'au25-empty' });
  await expect(dir).toHaveCount(1);
  expect(await rows.evaluateAll((els) => els.map((e) => (e.textContent || '').trim()))).not.toContain('.git');
  await dir.click();
  const empty = page.locator('#area .ed-explorer .ed-tree-empty');
  await expect(empty).toHaveCount(1);
  await expect(empty).toHaveText(await page.evaluate(() => (window as any).t('editor.tree_empty')));
});

test('AU-26: 빈 창 그룹은 창을 넣는 길을 말하고, 창이 들면 수로 돌아간다', async ({ page }) => {
  await waitForInit(page, { mode: 'desktop' });
  const gid = await page.evaluate(() => (window as any).app.layout.groups.newGroup('au26').id);
  const head = page.locator(`#windows [data-group-id="${gid}"]`);
  const badge = head.locator('.si-group-count');
  const hint = await page.evaluate(() => (window as any).t('sidebar.group_empty'));
  await expect(badge).toHaveText(hint);
  expect(await head.getAttribute('title')).toContain(await page.evaluate(() => (window as any).t('sidebar.menu_move_group')));
  await page.evaluate((g) => {
    const a = (window as any).app;
    a.layout.groups.moveWindowTo(a.ws.activeWindow, { to: g, index: 1 });
    a.render();
  }, gid);
  await expect(badge).toHaveText('1');
  await page.evaluate(() => { const a = (window as any).app; a.layout.groups.newGroup('au26-empty-with-a-longer-name'); a.render(); });
  const other = page.locator('#windows .si-group', { hasText: 'au26-empty' });
  await other.hover();
  expect(await other.locator('.sbl-name').evaluate((e) => e.getBoundingClientRect().width)).toBeGreaterThan(40);
});

test('AU-27: 알림 센터는 흔한 길이의 탭 이름을 자르지 않고, 이름 전체를 툴팁으로 준다', async ({ page }) => {
  await waitForInit(page, { mode: 'desktop', viewport: { width: 1440, height: 900 } });
  const name = 'claude: 결제 리팩터링 작업';
  const tid = await page.evaluate((nm) => {
    const a = (window as any).app;
    const pn = a.testing.flattenPanes(a.testing.aw().layout)[0];
    const tab = pn.tabs.find((t: any) => t.toolId);
    tab.name = nm;
    a.testing.attn.set(tab.toolId, { reason: 'idle' });
    a.testing.attnRefresh();
    a.render();
    return tab.toolId;
  }, name);
  await page.locator('#attn-badge').click();
  const item = page.locator('#attn-center.open .attn-item');
  await expect(item).toHaveCount(1);
  const nm = item.locator('.attn-name');
  await expect(nm).toHaveText(name);
  await expect(nm).toHaveAttribute('title', name);
  expect(await nm.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  expect(tid).toBeTruthy();
});

test('AU-30: Git 변경 행에 마우스를 올려 동작이 서도 파일 이름을 덮지 않는다 — 이름이 먼저 줄어든다', async ({ page }) => {
  await waitForInit(page, { viewport: { width: 1440, height: 900 } });
  await openGit(page, makeCopyFx(AU_FX)('basic', 'au30'));
  const row = page.locator('#sidebar .git-file, #area .git-file').filter({ hasText: 'renamed' }).first();
  await row.hover();
  const acts = row.locator('.git-file-acts');
  await expect(acts).toHaveCSS('opacity', '1');
  const g = await row.evaluate((r) => {
    const p = r.querySelector('.git-file-path')!.getBoundingClientRect();
    const a = r.querySelector('.git-file-acts')!.getBoundingClientRect();
    return { pr: p.right, al: a.left };
  });
  expect(g.pr).toBeLessThanOrEqual(g.al + 0.5);
});

test('AU-32: 설정 ▸ 코드에서 받지 않은 언어 서버는 경고색이 아니다', async ({ page }) => {
  await waitForInit(page);
  await page.route('**/api/lsp/status*', (r) => r.fulfill({ json: { servers: [{ id: 'au32', pack: 'au32', langs: ['AU'], found: false, canInstall: true }] } }));
  await page.click('#settings-btn');
  await page.click('#area .mtab[data-tab="code"]');
  const st = page.locator('#lsp-list .lsp-row[data-found="false"] .lsp-state').first();
  await expect(st).toBeVisible();
  const c = await st.evaluate((e) => {
    const p = document.createElement('span');
    p.style.color = 'var(--attn-text)';
    document.body.appendChild(p);
    const attn = getComputedStyle(p).color;
    p.remove();
    return { got: getComputedStyle(e).color, attn };
  });
  expect(c.got).not.toBe(c.attn);
});

test('AU-34: 탭 너비 고정이 꺼져 있으면 탭 너비 입력이 흐리고 막힌다', async ({ page }) => {
  await waitForInit(page);
  await page.click('#settings-btn');
  await page.click('#area .mtab[data-tab="display"]');
  const fix = page.locator('#ds-tabfix');
  const w = page.locator('#ds-tabw');
  if (await fix.isChecked()) await fix.click();
  await expect(fix).not.toBeChecked();
  await expect(w).toBeDisabled();
  await fix.click();
  await expect(w).toBeEnabled();
  await fix.click();
  await expect(w).toBeDisabled();
});

test('AU-33: 테마 목록은 남은 높이를 쓰고, 색조 견본의 툴팁은 바탕 색조라고 말한다', async ({ page }) => {
  await waitForInit(page, { viewport: { width: 1440, height: 900 } });
  await page.click('#settings-btn');
  await page.click('#area .mtab[data-tab="theme"]');
  const list = page.locator('#theme-list');
  await expect(list).toBeVisible();
  const g = await page.evaluate(() => {
    const body = document.querySelector('#area #modal .modal-body') as HTMLElement;
    const l = document.getElementById('theme-list')!.getBoundingClientRect();
    const btn = document.getElementById('custom-toggle')!.getBoundingClientRect();
    const b = body.getBoundingClientRect();
    return { h: l.height, gap: b.bottom - btn.bottom, scroll: body.scrollHeight - body.clientHeight };
  });
  expect(g.h).toBeGreaterThan(300);
  expect(g.scroll).toBeLessThanOrEqual(1);
  expect(g.gap).toBeLessThan(80);
  const tip = await page.locator('#theme-color-row .tc-swatch').first().getAttribute('aria-label');
  expect(tip).toBe(await page.evaluate(() => (window as any).t('tip.theme_hue') + '0°'));
  expect(tip).not.toMatch(/^색상 /);
});

test('AU-09: 팔레트 — 빈 입력은 도움말 줄, > 는 명령 전부, 넘친 섞어 찾기는 남은 수를 적은 더 있음 줄', async ({ page }) => {
  await waitForInit(page, { viewport: { width: 1440, height: 900 } });
  await page.locator('#palette-btn').click();
  const q = page.locator('.cpl.vis .cpl-q');
  await expect(q).toBeFocused();
  const ph = await page.evaluate(() => (window as any).t('palette.placeholder'));
  await expect(q).toHaveAttribute('placeholder', ph);
  expect(ph.length).toBeLessThanOrEqual(12);
  await expect(page.locator('.cpl.vis .cpl-help')).toBeVisible();
  await q.fill('>');
  await expect(page.locator('.cpl.vis .cpl-help')).toHaveCount(0);
  const rows = page.locator('.cpl.vis .cpl-row[data-sec="cmd"]');
  const max = await page.evaluate('PALETTE_SECTION_MAX') as number;
  await expect.poll(() => rows.count()).toBeGreaterThan(max);
  await expect(page.locator('.cpl.vis .cpl-more')).toHaveCount(0);
  await q.fill('');
  const more = page.locator('.cpl.vis .cpl-more').first();
  await expect(more).toBeVisible();
  await expect(more).toHaveText(/\d/);
  expect(await more.evaluate((e) => e.classList.contains('cpl-row'))).toBe(false);
});

test('AU-14 (FR-UXC-60 개정): 좁은 창에서도 작업 패널은 작업 영역을 밀고, 손잡이로 폭을 바꾼다', async ({ page }) => {
  const areaW = () => page.evaluate(() => document.getElementById('area')!.getBoundingClientRect().width);
  const toggle = () => page.evaluate(() => (window as any).app.testing.agentsToggle());
  const ag = page.locator('#agents-panel');
  const box = () => ag.evaluate((e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, w: b.width } });
  await page.setViewportSize({ width: 1080, height: 1500 });
  await waitForInit(page, { mode: 'desktop' });
  for (const width of [1080, 900]) {
    await page.setViewportSize({ width, height: 1500 });
    if (await ag.evaluate((e) => e.classList.contains('open'))) await toggle();
    await expect(ag).not.toHaveClass(/\bopen\b/);
    const before = await areaW(), rail = (await box()).w;
    await toggle();
    await expect(ag).toHaveClass(/\bopen\b/);
    const open = await box();
    expect(open.r).toBeLessThanOrEqual(width + 0.5);
    await expect.poll(async () => Math.abs(before - (await areaW()) - (open.w - rail))).toBeLessThan(2);
    const areaR = await page.evaluate(() => document.getElementById('area')!.getBoundingClientRect().right);
    expect(areaR).toBeLessThanOrEqual(open.l + 1);
    const h = (await page.locator('#agents-handle').boundingBox())!;
    const y = 700;
    await page.mouse.move(h.x + h.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(h.x - 60, y, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await box()).w - open.w).toBeGreaterThan(40);
    await page.evaluate((w) => document.documentElement.style.setProperty('--ag-w', w + 'px'), open.w);
  }
});
