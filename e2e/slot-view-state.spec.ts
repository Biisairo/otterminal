import * as fs from 'fs';
import * as path from 'path';

import { Page } from '@playwright/test';

import { test, expect, waitForInit, waitSettled, GIT_VIEW_TABS, gitFixture, cleanGitFixture, copyDir, rmTree, rmTreeHard, freshDir, clickRowAct, nextFrames, selectTab } from './fixtures';
import { TMP, tmpPath, realPath, cssPath } from './osenv';

// 칸별 시선 — SLOT_VIEW_STATE_SRS §8
//
// M1 은 묶음 T(칸별 활성 탭)와 F(편집기 회수 결함)다. 칸은 클라이언트의 것이므로
// (FR-WSL-2) 검증은 DOM 과 sessionStorage 로 하고, 서버를 보는 것은 FR-SVS-14
// 하나뿐이다 — 포커스 칸의 탭이 워크스페이스에 반영되는지가 `otterctl` 의 활성
// 판정(SRS §2.4)을 지탱하기 때문이다.

const slotAdd = (page: Page) => page.evaluate(() => (window as any).app.slot.ops.slotAdd());
const renderNow = (page: Page) => page.evaluate(() => (window as any).app.render());
const focusSlot = (page: Page, i: number) =>
  page.evaluate((n) => (window as any).app.slot.ops.slotFocusTo(n), i);
const openInSlot = (page: Page, i: number, winId: string) =>
  page.evaluate(([n, id]) => (window as any).app.slot.ops.slotOpen(n, id), [i, winId] as const);
const activeWindowOf = (page: Page) => page.evaluate(() => (window as any).app.ws.activeWindow);
const slotsState = (page: Page) => page.evaluate(() => (window as any).app.slots);

/**
 * **개정 (REPO_TAB_UNIFY_SRS FR-RTU-70·72).** `openGitWindow()` 는 경로 없이는
 * 아무것도 열지 않는다 — 창의 신원이 루트이기 때문이다 (D-RTU-18). 그리고 뷰는
 * 고정 탭이 아니라 **필요할 때 여는 본문 탭**이므로(FR-RTU-30) 이 묶음이 재는
 * "칸마다 다른 탭" 을 위해 여섯을 미리 세운다.
 */
const TOP_FIXTURES = tmpPath('otter-git-fx-svs-top-' + process.pid);
test.beforeAll(() => {
  gitFixture(TOP_FIXTURES);
});
test.afterAll(() => {
  cleanGitFixture(TOP_FIXTURES);
});
const topFx = (name: string) => realPath(path.join(TOP_FIXTURES, name));

const openGitWindow = async (page: Page) => {
  const repo = topFx('basic');
  await page.evaluate((r: string) => (window as any).app.git.openGitWindow(r), repo);
  await page.waitForSelector('#sidebar .ed-side:visible', { timeout: 15000 });
  await page.evaluate(() => {
    const a = (window as any).app;
    a.testing.sbShowTab('git');
    const p = a.gitPanel;
    for (const v of ['diff', 'history', 'branches', 'stash', 'console', 'worktrees', 'submodules']) p.selection.openView(v);
  });
  await expect(page.locator('#area .pn-tab[data-git-view]')).toHaveCount(GIT_VIEW_TABS);
  const id = await page.evaluate(() => (window as any).app.testing.aw().id);
  await page.evaluate(() => (window as any).app.render());
  return id;
};

// 칸 i 의 탭 바. 단일 슬롯 모드에서는 `.slot` 이 없으므로 `#area` 를 딛는다.
const paneOf = (page: Page, slot: number | null) =>
  slot === null
    ? page.locator('#area .pn')
    : page.locator(`#area .slot[data-slot="${slot}"] .pn`);

const activeTabLabel = (page: Page, slot: number | null) =>
  paneOf(page, slot).locator('.pn-tab.active .pn-tab-label').innerText();

// 저장이 조용하고, 들고 있는 판(`wsETag`)이 서버의 마지막 판과 같을 때까지 기다린다 —
// 그때 내는 저장은 `If-Match` 가 맞아 충돌(FR-WSC-1)로 포기되지 않는다.
const wsCaughtUp = async (page: Page) => {
  await expect.poll(() => page.evaluate(async () => {
    const a = (window as any).app;
    if (a.testing.saveInflight || a.testing.savePending || a.testing.wsApplyInflight) return false;
    const r = await fetch('/api/workspace');
    return r.headers.get('ETag') === a.wsETag;
  }), { timeout: 15000 }).toBe(true);
};
const clickTab = async (page: Page, slot: number | null, name: string) => {
  await paneOf(page, slot).locator('.pn-tab', { hasText: name }).first().click();
};

// 터미널 탭은 기본 이름이 모두 같다 — 이름으로 비교하면 어떤 구현에서도 통과한다.
// 그래서 탭의 정체는 **id** 로 본다.
const activeTabId = (page: Page, slot: number | null) =>
  paneOf(page, slot).locator('.pn-tab.active').first().getAttribute('data-tab-id');

const clickTabId = async (page: Page, slot: number | null, tid: string) => {
  await selectTab(paneOf(page, slot).locator(`.pn-tab[data-tab-id="${tid}"]`).first());
};

const tabIdsOf = (page: Page, winId: string) =>
  page.evaluate((id) => {
    const w = (window as any).app.ws.windows.find((s: any) => s.id === id);
    const walk = (n: any): any => (n.type === 'pane' ? n : walk(n.children[0]));
    return walk(w.layout).tabs.map((t: any) => ({ id: t.id, toolId: t.toolId }));
  }, winId);

// 그 칸이 실제로 그린 Git 뷰. 본문에 붙은 `.git-view` 의 클래스가 말한다.
const gitViewIn = (page: Page, slot: number) =>
  page.evaluate((n) => {
    const body = document.querySelector(`#area .slot[data-slot="${n}"] .pn-body`);
    const v = body && body.querySelector('.git-view');
    if (!v) return null;
    return [...v.classList].find((c) => c.startsWith('git-') && c !== 'git-view') || null;
  }, slot);

const addTabTo = (page: Page, paneId: string) =>
  page.evaluate(async (rid) => {
    await (window as any).app.layout.tabAdd.addTab(rid);
    (window as any).app.render();
  }, paneId);

const firstPaneId = (page: Page, winId: string) =>
  page.evaluate((id) => {
    const w = (window as any).app.ws.windows.find((s: any) => s.id === id);
    const walk = (n: any) => (n.type === 'pane' ? n : walk(n.children[0]));
    return walk(w.layout).id;
  }, winId);

const stateActiveTab = async (request: any, winId: string) => {
  const r = await request.get('/api/state');
  expect(r.ok()).toBeTruthy();
  const st = await r.json();
  const w = (st.workspace?.windows || []).find((s: any) => s.id === winId);
  // **첫 칸까지 내려간다 — 못 내려가면 멈춘다.** 종전에는 재귀였고 종료 조건이
  // `n?.type === 'pane'` 하나였다: `n` 이 `undefined` 면 그 조건은 거짓이고
  // 다음 인자도 `undefined` 이므로 `walk(undefined)` 를 영원히 부른다
  // (`RangeError: Maximum call stack size exceeded`). 한 번만 부르던 때에는
  // 드러나지 않았다 — 되풀이해 물으면 아직 서지 않은 레이아웃을 만난다.
  let n: any = w?.layout;
  for (let i = 0; n && n.type !== 'pane' && i < 50; i++) n = (n.children || [])[0];
  return (n && n.type === 'pane' && n.activeTab) || null;
};

test.describe('묶음 T — 칸별 활성 탭 (FR-SVS-1~14)', () => {
  test('TC-SVS-1: 두 칸이 같은 창의 서로 다른 탭을 본다 (FR-SVS-1·4·9)', async ({ page }) => {
    await waitForInit(page);
    const git = await openGitWindow(page);
    await slotAdd(page);
    await openInSlot(page, 0, git);
    await openInSlot(page, 1, git);

    /**
     * 두 칸이 **각자** 탭을 고른다.
     *
     * **개정 (FR-RTU-30·32).** 옛 Git 창은 고정 탭 일곱으로 열리고 첫 탭이
     * `Changes` 였다. 지금 본문의 뷰 탭은 필요할 때 열리고 `Changes` 는 사이드에
     * 있으므로(FR-RTU-32) "칸 0 은 Changes 를 그대로 본다" 라는 기준점이 없다 —
     * 양쪽을 명시적으로 고른다. 재는 것은 그대로다: 칸마다 활성 탭이 다르다.
     */
    await focusSlot(page, 0);
    await clickTab(page, 0, 'Diff');
    await focusSlot(page, 1);
    // UX_AUDIT_FIX_SRS FR-UXF-41 로 개정: 이전 'History' / 지금 '기록' / 이유 새로 여는 git 뷰 탭의 이름 (§3.5.2)
    await clickTab(page, 1, '기록');

    expect(await activeTabLabel(page, 0)).toBe('Diff');
    expect(await activeTabLabel(page, 1)).toBe('기록');

    // 양쪽 모두 자기 뷰를 실제로 그렸다 — 한쪽이 빈 것이 접수된 결함이었다.
    expect(await gitViewIn(page, 0)).toBe('git-diff');
    expect(await gitViewIn(page, 1)).toBe('git-history');
  });

  test('TC-SVS-2: 새로고침 후 각 칸이 보던 탭으로 돌아온다 (FR-SVS-6)', async ({ page }) => {
    await waitForInit(page);
    const git = await openGitWindow(page);
    await slotAdd(page);
    await openInSlot(page, 0, git);
    await openInSlot(page, 1, git);
    await focusSlot(page, 1);
    // UX_AUDIT_FIX_SRS FR-UXF-41 로 개정: 이전 'Branches' / 지금 '브랜치' / 이유 새로 여는 git 뷰 탭의 이름 (§3.5.2)
    await clickTab(page, 1, '브랜치');
    await focusSlot(page, 0);
    await clickTab(page, 0, 'Stash');

    // FR-EQS-7: 칸별 시선도 워크스페이스 저장을 타고 남는다.
    await waitSettled(page);
    await page.reload();
    await page.waitForSelector('#area .slot[data-slot="1"]', { timeout: 15000 });

    expect(await activeTabLabel(page, 0)).toBe('Stash');
    expect(await activeTabLabel(page, 1)).toBe('브랜치');
  });

  test('TC-SVS-3: 한 칸이 보던 탭을 닫으면 그 칸만 움직인다 (FR-SVS-5·10)', async ({ page }) => {
    await waitForInit(page);
    const win = await activeWindowOf(page);
    const rid = await firstPaneId(page, win);
    await addTabTo(page, rid);
    await addTabTo(page, rid);
    const tabs = await tabIdsOf(page, win);
    expect(tabs.length).toBe(3);

    await slotAdd(page);
    await openInSlot(page, 0, win);
    await openInSlot(page, 1, win);

    // 칸 0 은 첫 탭, 칸 1 은 마지막 탭을 본다.
    await focusSlot(page, 0);
    await clickTabId(page, 0, tabs[0].id);
    await focusSlot(page, 1);
    await clickTabId(page, 1, tabs[2].id);
    expect(await activeTabId(page, 0)).toBe(tabs[0].id);
    expect(await activeTabId(page, 1)).toBe(tabs[2].id);

    // 칸 1 이 보던 탭을 닫는다 → 칸 1 만 이웃으로 가고 칸 0 은 그대로다.
    await page.locator(`#area .slot[data-slot="1"] .pn-tab[data-tab-id="${tabs[2].id}"] .pn-tab-x`)
      .first().click();
    await page.waitForFunction(
      (n) => document.querySelectorAll('#area .slot[data-slot="1"] .pn-tab').length === n,
      2, { timeout: 10000 });

    expect(await activeTabId(page, 0)).toBe(tabs[0].id);
    expect(await activeTabId(page, 1)).toBe(tabs[1].id);
  });

  test('TC-SVS-4: 단일 슬롯 모드는 오버라이드를 두지 않는다 (FR-SVS-2·72)', async ({ page }) => {
    await waitForInit(page);
    const git = await openGitWindow(page);
    // UX_AUDIT_FIX_SRS FR-UXF-41 로 개정: 이전 'History' / 지금 '기록' / 이유 새로 여는 git 뷰 탭의 이름 (§3.5.2)
    await clickTab(page, null, '기록');

    // 슬롯 상태 자체가 없다 — 단일 슬롯 모드의 표현은 `slots === null` 이다.
    expect(await slotsState(page)).toBeNull();
    expect(await activeTabLabel(page, null)).toBe('기록');

    // 워크스페이스의 activeTab 이 그 탭이다 — 본 SRS 이전과 같은 동작이다.
    const shown = await page.evaluate((id) => {
      const w = (window as any).app.ws.windows.find((s: any) => s.id === id);
      const walk = (n: any): any => (n.type === 'pane' ? n : walk(n.children[0]));
      const pn = walk(w.layout);
      return pn.tabs.find((t: any) => t.id === pn.activeTab)?.name || null;
    }, git);
    expect(shown).toBe('기록');
  });

  test('TC-SVS-5: 포커스 칸의 탭이 워크스페이스에 반영된다 (FR-SVS-14)', async ({ page, request }) => {
    await waitForInit(page);
    const git = await openGitWindow(page);
    await slotAdd(page);
    await openInSlot(page, 0, git);
    await openInSlot(page, 1, git);

    // 비포커스 칸(1)이 Console 로 가도 워크스페이스는 움직이지 않는다.
    // `Changes` 는 사이드에 있으므로(FR-RTU-32) 본문의 기준 탭은 `Diff` 다.
    await focusSlot(page, 0);
    await clickTab(page, 0, 'Diff');
    await focusSlot(page, 1);
    // UX_AUDIT_FIX_SRS FR-UXF-41 로 개정: 이전 'Console' / 지금 '콘솔' / 이유 새로 여는 git 뷰 탭의 이름 (§3.5.2)
    await clickTab(page, 1, '콘솔');
    /**
     * 워크스페이스가 말하는 활성 탭의 **이름**.
     *
     * 고정 300ms 로 기다렸더니 전량(16 병렬)에서 한 번 `Submodules` 를 읽었다 —
     * `openGit` 이 마지막으로 여는 뷰이자 이 칸의 **초기** 활성 탭이다. 저장이
     * 아직 날고 있었던 것이고, 300ms 는 그 사실을 재지 못한다. 재는 것은
     * "반영되는가" 이지 "300ms 안에 반영되는가" 가 아니다.
     */
    const activeTabName = async () => {
      const at = await stateActiveTab(request, git);
      return await page.evaluate(([id, tid]) => {
        const w = (window as any).app.ws.windows.find((s: any) => s.id === id);
        // **되풀이해 읽으므로 첫 칸 찾기가 아직 서지 않은 레이아웃도 만난다.**
        // 종전의 재귀 `walk` 은 "안정된 시점에 한 번" 을 전제했고, 갱신 중인
        // 구조에서 `RangeError` 로 터졌다. 못 찾으면 `null` 을 돌려 poll 이
        // 다시 묻게 한다.
        let n: any = w?.layout;
        for (let i = 0; n && n.type !== 'pane' && i < 50; i++) n = (n.children || [])[0];
        if (!n || n.type !== 'pane') return null;
        return (n.tabs || []).find((t: any) => t.id === tid)?.name || null;
      }, [git, at] as const);
    };

    // 포커스는 칸 1 이므로 이제 워크스페이스가 Console 을 말해야 한다.
    await expect.poll(activeTabName, { timeout: 10000 }).toBe('콘솔');

    // 포커스를 칸 0 으로 옮기면 워크스페이스는 칸 0 이 보는 것을 말한다.
    await focusSlot(page, 0);
    await expect.poll(activeTabName, { timeout: 10000 }).toBe('Diff');
  });

  test('TC-SVS-13: 알람 판정은 어느 칸에서든 보이면 보인다 (FR-SVS-13)', async ({ page }) => {
    await waitForInit(page);
    const win = await activeWindowOf(page);
    const rid = await firstPaneId(page, win);
    await addTabTo(page, rid);
    await addTabTo(page, rid);
    const tabs = await tabIdsOf(page, win);
    expect(tabs.length).toBe(3);

    await slotAdd(page);
    await openInSlot(page, 0, win);
    await openInSlot(page, 1, win);
    // 칸 0 은 탭 A, 칸 1 은 탭 B. 탭 C 는 어느 칸에도 보이지 않는다.
    await focusSlot(page, 1);
    await clickTabId(page, 1, tabs[1].id);
    await focusSlot(page, 0);
    await clickTabId(page, 0, tabs[0].id);

    const seen = async (toolId: string) =>
      page.evaluate((t) => (window as any).app.testing.isToolFocusedActive(t), toolId);

    expect(await seen(tabs[0].toolId)).toBe(true);   // 포커스 칸이 본다
    expect(await seen(tabs[1].toolId)).toBe(true);   // 다른 칸이 본다 — FR-SVS-13
    expect(await seen(tabs[2].toolId)).toBe(false);  // 아무 칸도 보지 않는다
  });

  test('TC-SVS-50: 원격 워크스페이스 변경이 와도 칸별 탭이 살아남는다 (FR-SVS-7)', async ({ browser }) => {
    // 구조 변경은 받아들이면서 **보는 자리는 로컬이 이긴다** — `activeWindow`·
    // `focusedPane` 과 같은 범주다 (`ws-sync-controller.js` 의 보존 블록). SSE 는 실제로 다른
    // 클라이언트에서 와야 하므로 컨텍스트를 둘 띄운다 (sync.spec.ts 의 선례).
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    try {
      for (const c of [ctxA, ctxB]) {
        await c.addInitScript(() => sessionStorage.setItem('displayMode', 'desktop'));
      }
      const pageA = await ctxA.newPage();
      const pageB = await ctxB.newPage();
      for (const pg of [pageA, pageB]) {
        await pg.goto('/');
        await pg.waitForSelector('#area .pn.focused .xterm-helper-textarea', { timeout: 15000 });
      }

      // B 가 칸 둘에 같은 창을 두고 각자 다른 탭을 본다.
      const win = await activeWindowOf(pageB);
      const rid = await firstPaneId(pageB, win);
      await addTabTo(pageB, rid);
      const tabs = await tabIdsOf(pageB, win);
      await slotAdd(pageB);
      await openInSlot(pageB, 0, win);
      await openInSlot(pageB, 1, win);
      await focusSlot(pageB, 0);
      await clickTabId(pageB, 0, tabs[0].id);
      await focusSlot(pageB, 1);
      await clickTabId(pageB, 1, tabs[1].id);
      expect(await activeTabId(pageB, 0)).toBe(tabs[0].id);
      expect(await activeTabId(pageB, 1)).toBe(tabs[1].id);

      // A 가 창을 하나 더 만든다 → B 에 workspace_changed 가 온다.
      const beforeB = await pageB.locator('#windows .si').count();
      // A 의 저장이 방금 B 가 낸 저장들과 겹치면 **A 의 저장이 포기된다**
      // (WORKSPACE_SAVE_CONFLICT_SRS FR-WSC-1) — 서버에 창이 늘지 않으니 B 에는
      // 아무것도 오지 않는다. 종전에는 다시 눌러(`toPass`) 넘겼고 겹칠 때마다 6초를
      // 버렸다. 이제 누르기 **전에** 겹침을 없앤다: B 의 저장이 다 끝나고 두 쪽이
      // 서버의 마지막 판(ETag)을 들고 있으면 A 의 저장은 충돌하지 않는다.
      await waitSettled(pageB);
      await wsCaughtUp(pageB);
      await wsCaughtUp(pageA);
      await pageA.click('#add-window');
      await expect(pageB.locator('#windows .si')).not.toHaveCount(beforeB, { timeout: 15000 });

      // 구조는 따라왔지만 각 칸이 보던 탭은 그대로다.
      expect(await activeTabId(pageB, 0)).toBe(tabs[0].id);
      expect(await activeTabId(pageB, 1)).toBe(tabs[1].id);
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });

  test('TC-SVS-54: 탭을 다른 분할 칸으로 옮기면 그 시선이 따라간다 (FR-SVS-11)', async ({ page }) => {
    await waitForInit(page);
    const win = await activeWindowOf(page);
    const rid0 = await firstPaneId(page, win);
    await addTabTo(page, rid0);
    const tabs = await tabIdsOf(page, win);

    // 분할로 pane 을 둘 만든다 — 탭 이동은 pane 사이의 일이다.
    await page.evaluate(() => (window as any).app.layout.tabOps.split('horizontal'));
    await page.waitForFunction(
      () => document.querySelectorAll('#area .pn').length >= 2, undefined, { timeout: 10000 });
    const panes = await page.evaluate((id) => {
      const w = (window as any).app.ws.windows.find((s: any) => s.id === id);
      const out: string[] = [];
      const walk = (n: any) => {
        if (!n) return;
        if (n.type === 'pane') { out.push(n.id); return }
        (n.children || []).forEach(walk);
      };
      walk(w.layout);
      return out;
    }, win);
    expect(panes.length).toBeGreaterThanOrEqual(2);
    const dst = panes.find((x: string) => x !== rid0);

    await slotAdd(page);
    await openInSlot(page, 0, win);
    await openInSlot(page, 1, win);

    // 도착 pane 에는 분할이 만든 탭이 이미 있다. **칸 1 이 그것을 보게** 두어야
    // 이 검사가 오버라이드를 실제로 잰다 — 그러지 않으면 폴백(`pn.activeTab`)만으로
    // 통과해 버린다.
    const dstTabs = await page.evaluate(([id, d]) => {
      const w = (window as any).app.ws.windows.find((s: any) => s.id === id);
      const find = (n: any): any => {
        if (!n) return null;
        if (n.type === 'pane') return n.id === d ? n : null;
        for (const c of (n.children || [])) { const r = find(c); if (r) return r }
        return null;
      };
      return find(w.layout).tabs.map((t: any) => t.id);
    }, [win, dst] as const);
    expect(dstTabs.length).toBe(1);
    await focusSlot(page, 1);
    await clickTabId(page, 1, dstTabs[0]);
    await focusSlot(page, 0);

    // 탭을 다른 pane 으로 옮긴다 (드롭 핸들러가 지나는 단일 통로).
    await page.evaluate(() => Screens.load('uiact')); // PERF 3.4.12.10: 옮기기 본체는 uiact 묶음이다
    await page.evaluate(([src, tid, d]) =>
      (window as any).app.testing.moveTabToPane(src, tid, d, null, false),
      [rid0, tabs[1].id, dst] as const);
    await renderNow(page);

    // 옮긴 칸의 시선이 그 탭을 **도착한 pane 에서** 가리킨다.
    const shown = await page.evaluate(([id, d]) => {
      const a = (window as any).app;
      const w = a.ws.windows.find((s: any) => s.id === id);
      const find = (n: any): any => {
        if (!n) return null;
        if (n.type === 'pane') return n.id === d ? n : null;
        for (const c of (n.children || [])) { const r = find(c); if (r) return r }
        return null;
      };
      const pn = find(w.layout);
      return pn ? [a.slot.paneTab(pn, 0), a.slot.paneTab(pn, 1)] : null;
    }, [win, dst] as const);
    // 옮긴 칸은 그 탭을, 다른 칸은 자기가 보던 탭을 그대로 본다.
    expect(shown[0]).toBe(tabs[1].id);
    expect(shown[1]).toBe(dstTabs[0]);
  });

  test('TC-SVS-55: pane·칸 이동은 시선을 건드리지 않는다 (FR-SVS-8)', async ({ page }) => {
    await waitForInit(page);
    const win = await activeWindowOf(page);
    const rid = await firstPaneId(page, win);
    await addTabTo(page, rid);
    const tabs = await tabIdsOf(page, win);

    await slotAdd(page);
    await openInSlot(page, 0, win);
    await openInSlot(page, 1, win);
    await focusSlot(page, 0);
    await clickTabId(page, 0, tabs[0].id);
    await focusSlot(page, 1);
    await clickTabId(page, 1, tabs[1].id);

    // 칸 사이를 오간다 — 포커스가 움직이는 것과 보는 탭이 바뀌는 것은 다른 사건이다.
    await page.evaluate(() => (window as any).app.layout.tabOps.paneNavigate('left'));
    await page.evaluate(() => (window as any).app.layout.tabOps.paneNavigate('right'));
    await renderNow(page);

    expect(await activeTabId(page, 0)).toBe(tabs[0].id);
    expect(await activeTabId(page, 1)).toBe(tabs[1].id);
  });

  test('TC-SVS-56: 알람이 부른 탭은 포커스 칸에 뜬다 (FR-SVS-12)', async ({ page }) => {
    await waitForInit(page);
    const win = await activeWindowOf(page);
    const rid = await firstPaneId(page, win);
    await addTabTo(page, rid);
    const tabs = await tabIdsOf(page, win);

    await slotAdd(page);
    await openInSlot(page, 0, win);
    await openInSlot(page, 1, win);
    // 두 칸 모두 첫 탭을 보게 두고 포커스는 칸 1 에 둔다.
    await focusSlot(page, 0);
    await clickTabId(page, 0, tabs[0].id);
    await focusSlot(page, 1);
    await clickTabId(page, 1, tabs[0].id);

    // 알람이 둘째 탭의 도구를 부른다 — 사용자는 포커스 칸에 있다.
    await page.evaluate((t) => (window as any).app.testing.jumpToTool(t), tabs[1].toolId);
    await renderNow(page);

    expect(await activeTabId(page, 1)).toBe(tabs[1].id);
    // 다른 칸은 끌려가지 않는다.
    expect(await activeTabId(page, 0)).toBe(tabs[0].id);
  });

  test('TC-SVS-58: 형식이 어긋난 슬롯 키는 버려지고 단일 슬롯으로 떨어진다 (FR-SVS-71)', async ({ page }) => {
    // `tabs` 만 망가진 것이 아니라 배치 자체가 어긋난 값이다 — 그때는 키를 지우고
    // 단일 슬롯 모드로 간다 (FR-WSL-72 의 규약 그대로).
    await page.context().addInitScript(() => {
      sessionStorage.setItem('displayMode', 'desktop');
      sessionStorage.setItem('slots', JSON.stringify({ windows: ['x'], sizes: [1, 2], focused: 9 }));
    });
    await page.goto('/');
    await page.waitForSelector('#area .pn.focused .xterm-helper-textarea', { timeout: 15000 });

    expect(await slotsState(page)).toBeNull();
    expect(await page.evaluate(() => sessionStorage.getItem('slots'))).toBeNull();
  });
});

test.describe('묶음 F — 함께 고치는 결함 (FR-SVS-60)', () => {
  // Editor 표면은 `/api/editors` 의 `home` 이 있어야 켜진다 (FR-EDT-120). 서버
  // 표면은 이 스펙의 대상이 아니므로 계약만 세운다 — editor-tab.spec.ts 와 같은
  // 방식이다. root Editor 창은 `_edReconcile` 이 그 home 으로 만든다 (FR-EDT-42).
  let HOME_DIR = '';
  let SOME_FILE = '';

  test.beforeAll(() => {
    HOME_DIR = realPath(fs.mkdtempSync(path.join(TMP, 'otter-svs-')));
    SOME_FILE = path.join(HOME_DIR, 'm1.txt');
    fs.writeFileSync(SOME_FILE, 'hello\n');
  });
  test.afterAll(() => {
    rmTree(HOME_DIR);
  });

  test('TC-SVS-6: 칸 2·3 의 편집기가 render 로 파괴되지 않는다', async ({ page }) => {
    await page.route('**/api/editors', async (route) => {
      await route.fulfill({ json: { home: HOME_DIR, list: [] } });
    });
    await waitForInit(page);

    await page.waitForFunction(() => !!(window as any).app.testing.repoSel(), undefined, { timeout: 10000 });
    const edWin = await page.evaluate(() => (window as any).app.testing.aw().id);

    const opened = await page.evaluate((fp) => (window as any).app.testing.edOpenFile(fp), SOME_FILE);
    expect(opened).not.toBeNull();
    await renderNow(page);

    // 칸 넷 모두 같은 Editor 창을 본다 → 편집기 인스턴스가 칸마다 선다.
    await slotAdd(page);
    await slotAdd(page);
    await slotAdd(page);
    for (let i = 0; i < 4; i++) await openInSlot(page, i, edWin);
    await renderNow(page);
    // 칸마다 편집기가 **선 뒤에** 센다 — 넷을 기대하는 아래 단정이 그 전에
    // 읽으면 아직 둘뿐인 화면을 본다.
    await expect
      .poll(() => page.evaluate(() => [...(window as any).app.fileEditors.keys()].length),
        { timeout: 10000 })
      .toBeGreaterThanOrEqual(4);

    const before = await page.evaluate(() => [...(window as any).app.fileEditors.keys()]);
    expect(before.filter((k: string) => k.endsWith('@2')).length).toBe(1);
    expect(before.filter((k: string) => k.endsWith('@3')).length).toBe(1);

    // 렌더를 여러 번 돌려도 살아 있는 편집기는 회수되지 않는다.
    await page.evaluate(() => { for (let i = 0; i < 3; i++) (window as any).app.render() });
    // 회수되지 **않음**을 재므로 조건을 되풀이해 읽을 수 없다 — 그림이 한 바퀴
    // 돈 뒤에 견준다.
    await nextFrames(page);

    const after = await page.evaluate(() => [...(window as any).app.fileEditors.keys()]);
    expect(after.sort()).toEqual(before.sort());
  });
});

test.describe('묶음 F — 누른 한 번이 듣는다 (FR-SVS-61)', () => {
  test('TC-SVS-40: 비포커스 칸의 탭을 한 번 눌러 그 탭이 열린다', async ({ page }) => {
    await waitForInit(page);
    const git = await openGitWindow(page);
    await slotAdd(page);
    await openInSlot(page, 0, git);
    await openInSlot(page, 1, git);

    // 포커스를 칸 0 에 두고 **칸 1** 의 History 를 한 번만 누른다.
    // 기준 탭은 `Diff` 다 — `Changes` 는 사이드로 갔다 (FR-RTU-32).
    await focusSlot(page, 0);
    await clickTab(page, 0, 'Diff');
    await focusSlot(page, 1);
    await clickTab(page, 1, 'Diff');
    await focusSlot(page, 0);
    expect(await activeTabLabel(page, 1)).toBe('Diff');
    // UX_AUDIT_FIX_SRS FR-UXF-41 로 개정: 이전 'History' / 지금 '기록' / 이유 새로 여는 git 뷰 탭의 이름 (§3.5.2)
    await clickTab(page, 1, '기록');

    // 그 한 번으로 칸 1 이 포커스가 되고 그 탭이 열린다 — 두 번 누를 필요가 없다.
    expect(await page.evaluate(() => (window as any).app.slots.focused)).toBe(1);
    expect(await activeTabLabel(page, 1)).toBe('기록');
    // 칸 0 은 자기 탭을 그대로 본다.
    expect(await activeTabLabel(page, 0)).toBe('Diff');
  });

  /**
   * TC-SVS-42 (FR-SVS-62): **click 은 오지 않을 수 있는 신호다** (§2.11.1).
   *
   * xterm 은 자기 출력을 갱신할 때 문자 `SPAN` 을 교체한다. mousedown 을 받은 그
   * span 이 사라지면 브라우저는 click 을 발생시키지 않으므로, click 하나에 걸린
   * 미룬 그리기는 **영영 돌지 않는다.** 접수된 증상은 그 유실이 사이드바 탭에서
   * 보인 것이다 — 무관한 git 폴링이 우연히 정정할 때까지 걸린 딜레이.
   *
   * 원인을 그대로 세운다: 이 누름의 mousedown 대상을 **그것이 무엇이든** 제거한다.
   * 지우는 자리가 **document 의 버블**이므로 pane·칸의 mousedown 리스너는 이미
   * 돌았고, 남은 것은 click 이 서지 않는다는 사실뿐이다.
   *
   * 검사가 놓은 요소를 대상으로 삼지 않는 이유는 그것이 **다시 그리기에 지워질 수
   * 있기 때문이다** — `_place` 가 칸의 자식을 머리글·본문으로 맞추고
   * `_mountTabBody` 가 본문을 갈아 끼운다. 부하가 높을 때 무관한 그리기가 끼어들면
   * 그 요소가 사라져 누름이 빗나갔다 (실측: flaky).
   */
  test('TC-SVS-42: click 이 소실돼도 미룬 그리기가 돈다 (FR-SVS-62)', async ({ page }) => {
    await waitForInit(page);
    const term = await activeWindowOf(page);
    await page.evaluate(() => (window as any).app.layout.addWindow());
    const repo = await openGitWindow(page);
    await slotAdd(page);
    await openInSlot(page, 0, term);
    await openInSlot(page, 1, repo);
    await focusSlot(page, 1);
    await expect.poll(() => page.evaluate(() => (window as any).app.testing.sbTab)).toBe('git');
    expect(await page.evaluate(() => (window as any).app.testing.slotRenderPending)).toBeFalsy();

    await page.evaluate(() => {
      const w = window as any;
      const app = w.app;
      w.__clicks = 0;
      w.__flush = [];
      const fl = app.testing.slotRenderFlush.bind(app);
      app.testing.slotRenderFlush = () => { w.__flush.push(!!app.testing.slotRenderPending); return fl() };
      document.addEventListener('click', () => w.__clicks++, true);
      // 이 한 번의 누름만 대상으로 한다 — 뒤따르는 조작까지 먹으면 검사가 앱을
      // 망가뜨린다.
      w.__armed = true;
      document.addEventListener('mousedown', (e: any) => {
        if (!w.__armed) return;
        w.__armed = false;
        w.__removed = e.target && (e.target.tagName + '.' + String(e.target.className)).slice(0, 40);
        if (e.target && e.target.remove) e.target.remove();
      }, false);
    });

    const box = await page.locator('#area .slot[data-slot="0"] .pn-body').first().boundingBox();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    // 전제: 대상을 실제로 제거했다.
    expect(await page.evaluate(() => (window as any).__removed)).toBeTruthy();

    // 전제: 이 누름의 click 은 실제로 발생하지 않았다.
    expect(await page.evaluate(() => (window as any).__clicks)).toBe(0);
    // 그런데도 포커스는 옮겨졌고 미룬 그리기가 돈다.
    expect(await page.evaluate(() => (window as any).app.slots.focused)).toBe(0);
    await expect.poll(() => page.evaluate(() => (window as any).__flush.length), { timeout: 2000 })
      .toBeGreaterThan(0);
    expect(await page.evaluate(() => (window as any).app.testing.slotRenderPending)).toBeFalsy();
    expect(await page.evaluate(() => (window as any).app.testing.sbTab)).toBe('git');
  });

  /**
   * TC-SVS-43 (FR-SVS-63): **칸이 먼저, pane 이 그 다음이다** (§2.13).
   *
   * pane 의 mousedown 이 칸의 것보다 먼저 도는데(버블은 안에서 밖으로), 그 순간
   * `ws.activeWindow` 는 아직 이전 포커스 칸의 창이다. `setFocus` 는 창을 인자로
   * 받지 않으므로 그 창이 **누른 칸의 pane id** 를 자기 `focusedPane` 으로 받았고,
   * 돌아갈 때 보던 분할 칸을 잃었다.
   */
  test('TC-SVS-43: 다른 칸을 눌러도 그 칸 창의 포커스 자리가 남는다 (FR-SVS-63)', async ({ page }) => {
    await waitForInit(page);
    const winA = await activeWindowOf(page);
    // 창 B 를 만들고 분할해 pane 둘로 만든다.
    const winB = await page.evaluate(async () => {
      const a = (window as any).app;
      const r = await a.testing.mkWindow();
      a.layout.switchWindow(r.win);
      await a.executeAction('splitH');
      a.render();
      return r.win;
    });
    const bPanes: string[] = await page.evaluate((id: string) => {
      const a = (window as any).app;
      const w = a.ws.windows.find((x: any) => x.id === id);
      const out: any[] = []; a.testing.collectPanes(w.layout, out);
      return out.map((p: any) => p.id);
    }, winB);
    expect(bPanes.length).toBe(2);

    await slotAdd(page);
    await openInSlot(page, 0, winA);
    await openInSlot(page, 1, winB);
    await focusSlot(page, 1);
    // 칸 1 에서 **둘째** pane 에 선다.
    await page.evaluate((pid: string) => (window as any).app.focus.setFocus(pid), bPanes[1]);
    expect(await page.evaluate((id: string) =>
      (window as any).app.ws.windows.find((x: any) => x.id === id).focusedPane, winB))
      .toBe(bPanes[1]);

    // 칸 0 의 pane 을 실제로 누른다.
    const box = await page.locator('#area .slot[data-slot="0"] .pn').first().boundingBox();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    expect(await page.evaluate(() => (window as any).app.slots.focused)).toBe(0);

    // 창 B 가 보던 자리를 그대로 들고 있다 — 세션 보관물도 같다.
    expect(await page.evaluate((id: string) =>
      (window as any).app.ws.windows.find((x: any) => x.id === id).focusedPane, winB))
      .toBe(bPanes[1]);
    expect(await page.evaluate((id: string) => {
      try { return JSON.parse(sessionStorage.getItem('focusedPanes') || '{}')[id] } catch { return 'ERR' }
    }, winB)).toBe(bPanes[1]);

    // 그래서 칸 1 로 돌아가면 그 자리를 되찾는다.
    await focusSlot(page, 1);
    expect(await page.evaluate(() => (window as any).app.focused)).toBe(bPanes[1]);
  });
});

test.describe('묶음 E — 편집기 문서 (FR-SVS-50~55)', () => {
  // 루트는 서버에 실제로 등록한다 — 묶음 X 와 같은 이유다.
  let BASE = '';
  let ROOT = '';
  let FILE = '';

  test.beforeAll(() => {
    BASE = realPath(fs.mkdtempSync(path.join(TMP, 'otter-svs-e-')));
    ROOT = path.join(BASE, 'proj');
    fs.mkdirSync(ROOT);
    FILE = path.join(ROOT, 'doc.txt');
    fs.writeFileSync(FILE, 'hello\n');
  });
  test.afterAll(() => {
    rmTree(BASE);
  });

  // 같은 파일 탭을 두 칸에서 보게 만든다. 편집기 인스턴스는 이미 칸마다 서므로
  // (FR-WSL-20) 이 검사가 재는 것은 **그 둘이 같은 문서를 보는지**다.
  async function sameFileInTwoSlots(page: Page, request: any) {
    const r = await request.post('/api/editors/add', { data: { path: ROOT } });
    expect(r.ok(), `editors/add 실패: ${await r.text()}`).toBeTruthy();
    await waitForInit(page);
    await page.waitForFunction(
      () => !!(window as any).app?.testing.editors && !!(window as any).app.testing.repoSel(),
      undefined, { timeout: 15000 });
    const edWin = await page.evaluate((root) => {
      const a = (window as any).app;
      a.testing.repoPick(root);
      return a.testing.aw().id;
    }, ROOT);
    await page.evaluate((fp) => (window as any).app.testing.edOpenFile(fp), FILE);
    await slotAdd(page);
    await openInSlot(page, 0, edWin);
    await openInSlot(page, 1, edWin);
    await renderNow(page);

    // 두 칸의 편집기가 모두 설 때까지 기다린다.
    await page.waitForFunction(() => {
      const es = [...(window as any).app.fileEditors.values()];
      return es.length === 2 && es.every((e: any) => edT.has(e));
    }, undefined, { timeout: 20000 });

    return page.evaluate(() => [...(window as any).app.fileEditors.keys()].sort());
  }

  const valueIn = (page: Page, key: string) =>
    page.evaluate((k) => edT.text(edT.of((window as any).app.fileEditors.get(k))), key);

  test('TC-SVS-30: 한 칸의 타이핑이 다른 칸에 즉시 보인다 (FR-SVS-50·51)', async ({ page, request }) => {
    const keys = await sameFileInTwoSlots(page, request);
    expect(keys.length).toBe(2);

    // 문서는 하나다 — 두 에디터가 같은 문서를 편집한다.
    expect(await page.evaluate((ks) => {
      const a = (window as any).app;
      return edT.sameDoc(edT.of(a.fileEditors.get(ks[0])), edT.of(a.fileEditors.get(ks[1])));
    }, keys)).toBe(true);

    // 칸 0 의 에디터에 입력한다.
    await page.evaluate((k) => {
      const e = edT.of((window as any).app.fileEditors.get(k));
      edT.focus(e);
      edT.setCursor(e, 1, 1);
      edT.type(e, 'XY');
    }, keys[0]);

    // 다른 칸이 그것을 그대로 본다.
    expect(await valueIn(page, keys[1])).toContain('XY');
    expect(await valueIn(page, keys[0])).toBe(await valueIn(page, keys[1]));
  });

  test('TC-SVS-31: 커서는 칸마다 남는다 (FR-SVS-52)', async ({ page, request }) => {
    const keys = await sameFileInTwoSlots(page, request);
    // 내용을 두 줄로 만든 뒤 각 칸의 커서를 다른 줄에 둔다.
    await page.evaluate((k) => {
      edT.setText(edT.of((window as any).app.fileEditors.get(k)), 'one\ntwo\n');
    }, keys[0]);
    await page.evaluate((ks) => {
      const a = (window as any).app;
      edT.setCursor(edT.of(a.fileEditors.get(ks[0])), 1, 1);
      edT.setCursor(edT.of(a.fileEditors.get(ks[1])), 2, 2);
    }, keys);

    const pos = await page.evaluate((ks) => {
      const a = (window as any).app;
      return ks.map((k: string) => {
        const p = edT.cursor(edT.of(a.fileEditors.get(k)));
        return p.line + ':' + p.col;
      });
    }, keys);
    // 내용은 하나여도 보는 자리는 각자다.
    expect(pos[0]).toBe('1:1');
    expect(pos[1]).toBe('2:2');
  });

  test('TC-SVS-32: 저장은 문서 하나에 한 번이고 dirty 는 함께 사라진다 (FR-SVS-53·54)', async ({ page, request }) => {
    const keys = await sameFileInTwoSlots(page, request);

    // 칸 0 에서 편집한다 → dirty 는 문서의 것이므로 양쪽이 함께 참이다.
    await page.evaluate((k) => {
      edT.setText(edT.of((window as any).app.fileEditors.get(k)), 'saved by slot 0\n');
    }, keys[0]);
    await expect.poll(() => page.evaluate((ks) => {
      const a = (window as any).app;
      return ks.map((k: string) => a.fileEditors.get(k)._dirty);
    }, keys)).toEqual([true, true]);

    // 칸 0 에서 저장한다.
    await page.evaluate((k) => (window as any).app.fileEditors.get(k).save(), keys[0]);
    await expect.poll(() => page.evaluate((ks) => {
      const a = (window as any).app;
      return ks.map((k: string) => a.fileEditors.get(k)._dirty);
    }, keys)).toEqual([false, false]);

    // 디스크에 그 내용이 있고, 칸 1 에서 다시 저장해도 되돌아가지 않는다.
    expect(fs.readFileSync(FILE, 'utf8')).toBe('saved by slot 0\n');
    await page.evaluate((k) => (window as any).app.fileEditors.get(k).save(), keys[1]);
    expect(fs.readFileSync(FILE, 'utf8')).toBe('saved by slot 0\n');
  });

  // WORKBENCH_REVIEW_SRS 묶음 R — FR-WBR-90·91·92 (검증 V-WBR-90·91).
  //
  // `saving`·`dirty` 는 **문서의 것**인데 `save()` 가 그것을 뷰의 참조(`this._doc`)로
  // 만졌다. 저장이 날아가 있는 동안 그 뷰가 파괴되면 `destroy()` 가 `_doc` 을 끊어
  // `finally` 가 `saving` 을 못 내리고, 다른 칸이 문서를 붙들고 있으면 그 기록이
  // 살아남아 **그 파일의 모든 저장이 조용히 건너뛰어진다.**
  test('TC-SVS-53 (V-WBR-90·91): 저장 중에 그 칸이 사라져도 다른 칸의 저장이 계속 듣는다',
    async ({ page, request }) => {
      const keys = await sameFileInTwoSlots(page, request);

      // 쓰기를 붙잡아 둔다 — 파괴가 **저장이 날아가 있는 동안** 와야 한다.
      // 라우팅이 아니라 페이지 안에서 잡는다: 붙잡힌 요청을 두고 라우팅을 걷으면
      // 그 핸들러가 매달린 채 남아 컨텍스트가 먼저 닫힌다 (실측).
      await page.evaluate(() => {
        const w = window as any;
        const orig = w.fetch.bind(w);
        w.__seen = 0;
        w.__held = new Promise((res) => { w.__release = res });
        w.__restore = () => { w.fetch = orig };
        w.fetch = async (u: any, o: any) => {
          if (String(u).includes('/api/file/write')) { w.__seen++; await w.__held }
          return orig(u, o);
        };
      });

      await page.evaluate((k) => {
        edT.setText(edT.of((window as any).app.fileEditors.get(k)), 'written while dying\n');
      }, keys[1]);
      // 저장을 **기다리지 않는다** — 날아가 있는 상태를 만들어야 한다.
      await page.evaluate((k) => { (window as any).app.fileEditors.get(k).save() }, keys[1]);
      await expect.poll(() => page.evaluate(() => (window as any).__seen), { timeout: 10000 }).toBe(1);
      // REPO_FIX 03 §3A-8: 진행 중 저장은 문서의 `savePromise` 다(겹친 저장이 기다린다).
      await expect.poll(() => page.evaluate(
        () => !![...(window as any).app.testing.edDocs.values()][0].savePromise)).toBe(true);

      // 그 칸을 없앤다 → 그 뷰의 `destroy()` 가 저장 도중에 온다.
      await page.evaluate(() => {
        (window as any).app.slot.ops.slotFocusTo(1);
        (window as any).app.slot.ops.slotRemove();
      });
      await renderNow(page);
      await page.waitForFunction(
        () => [...(window as any).app.testing.edDocs.values()][0].views.size === 1,
        undefined, { timeout: 15000 });

      await page.evaluate(() => { const w = window as any; w.__release(); w.__restore() });

      // FR-WBR-90: 기록이 남지 않는다. FR-WBR-91: 쓰기가 성공했으므로 dirty 도 없다.
      await expect.poll(() => page.evaluate(() => {
        const d = [...(window as any).app.testing.edDocs.values()][0];
        return { saving: !!d.savePromise, dirty: d.dirty };
      }), { timeout: 10000 }).toEqual({ saving: false, dirty: false });
      expect(fs.readFileSync(FILE, 'utf8')).toBe('written while dying\n');

      // 그리고 남은 칸의 저장이 **실제로 듣는다** — 이것이 사용자가 겪던 증상이다.
      await page.evaluate((k) => {
        edT.setText(edT.of((window as any).app.fileEditors.get(k)), 'after the fix\n');
      }, keys[0]);
      await page.evaluate((k) => (window as any).app.fileEditors.get(k).save(), keys[0]);
      await expect.poll(() => fs.readFileSync(FILE, 'utf8'), { timeout: 10000 })
        .toBe('after the fix\n');
    });

  // REPO_FIX 03 E-9.1: 같은 파일을 보는 칸 하나를 닫아도 다른 칸의 LSP 진단이 남는다 —
  // 진단 지우기는 문서의 마지막 뷰가 떠날 때(edDocDrop)만 한다.
  test('REPO_FIX 03 E-9.1: 칸 하나를 닫아도 다른 칸의 진단이 남는다', async ({ page, request }) => {
    await sameFileInTwoSlots(page, request);
    const markers = () => page.evaluate(() => {
      const d = [...(window as any).app.testing.edDocs.values()][0];
      return edT.docDiagnostics(d).length;
    });
    await page.evaluate(() => {
      const d = [...(window as any).app.testing.edDocs.values()][0];
      edT.docSetDiagnostic(d, 1, 'x');
    });
    expect(await markers()).toBe(1);
    await page.evaluate(() => { (window as any).app.slot.ops.slotFocusTo(1); (window as any).app.slot.ops.slotRemove() });
    await renderNow(page);
    await page.waitForFunction(() => [...(window as any).app.testing.edDocs.values()][0].views.size === 1,
      undefined, { timeout: 15000 });
    expect(await markers()).toBe(1);
  });

  test('TC-SVS-52: 문서는 마지막 칸이 떠날 때 거둬진다 (FR-SVS-55)', async ({ page, request }) => {
    const keys = await sameFileInTwoSlots(page, request);
    expect(await page.evaluate(() => (window as any).app.testing.edDocs.size)).toBe(1);
    expect(await page.evaluate(() => {
      const d = [...(window as any).app.testing.edDocs.values()][0];
      return d.views.size;
    })).toBe(2);

    // 칸 하나를 없앤다 → 다른 칸이 보고 있으므로 문서는 남는다. 편집 중이던 것이
    // 칸 정리로 사라지면 그것이 결함이다.
    await page.evaluate(() => {
      (window as any).app.slot.ops.slotFocusTo(1);
      (window as any).app.slot.ops.slotRemove();
    });
    await renderNow(page);
    await page.waitForFunction(() => {
      const d = [...(window as any).app.testing.edDocs.values()][0];
      return d && d.views.size === 1;
    }, undefined, { timeout: 15000 });
    expect(await page.evaluate(() => (window as any).app.testing.edDocs.size)).toBe(1);
    expect(await page.evaluate(() => {
      const d = [...(window as any).app.testing.edDocs.values()][0];
      return edT.docLive(d);
    })).toBe(true);

    // 탭까지 닫으면 보는 칸이 하나도 없다 → 문서와 모델이 거둬진다.
    await page.evaluate(() => {
      const a = (window as any).app;
      const w = a.testing.aw();
      const pn = a.testing.flattenPanes(w.layout).find((p: any) => p.tabs.some((t: any) => t.type === 'editor'));
      const tab = pn.tabs.find((t: any) => t.type === 'editor');
      return a.layout.tabOps.closeTab(pn.id, tab.id, w.id);
    });
    await renderNow(page);
    await page.waitForFunction(
      () => (window as any).app.testing.edDocs.size === 0, undefined, { timeout: 15000 });
  });
});
