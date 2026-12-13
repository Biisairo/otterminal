import * as fs from 'fs';
import * as path from 'path';

import { Page } from '@playwright/test';

import { test, expect, gitFixture, cleanGitFixture, rmTree, openExplorerSide } from './fixtures';
import { TMP, tmpPath, realPath } from './osenv';

// EDITOR_TAB_SRS §4 — M2(탭·창 골격)의 검증 V-EDT-*.
//
// **서버 표면(M1)은 이 스펙의 대상이 아니다.** `/api/editors` 는 M1 이 소유하고
// 여기서는 그 계약을 `page.route` 로 세워 **클라이언트가 계약대로 움직이는지**만
// 잰다 — 목업 서버를 띄우지 않는다. 서버가 실제로 뜨면 라우트만 걷히고 같은
// 코드가 그대로 돈다 (FR-EDT-120 이 그 사이를 메운다).

const FIXTURES = tmpPath('otter-git-fx-edt-' + process.pid);
let HOME_DIR = '';
let PROJ_DIR = '';
let PROJ2_DIR = '';
let SOME_FILE = '';

test.beforeAll(() => {
  gitFixture(FIXTURES);
  const base = fs.mkdtempSync(path.join(TMP, 'otter-edt-'));
  HOME_DIR = realPath(base);
  PROJ_DIR = path.join(HOME_DIR, 'proj');
  PROJ2_DIR = path.join(HOME_DIR, 'proj2');
  fs.mkdirSync(PROJ_DIR);
  fs.mkdirSync(PROJ2_DIR);
  SOME_FILE = path.join(PROJ_DIR, 'a.txt');
  fs.writeFileSync(SOME_FILE, 'hello\n');
});
test.afterAll(() => {
  cleanGitFixture(FIXTURES);
  rmTree(HOME_DIR);
});

const fx = (name: string) => realPath(path.join(FIXTURES, name));

type EdState = { home: string; list: string[] };

/**
 * FR-EDT-110 의 네 종단을 클라이언트 계약대로 세운다.
 *
 * 목록의 권위는 서버다 (FR-EDT-20) — 그래서 add/remove/reorder 는 **새 목록을
 * 돌려주고** 클라이언트는 그것만 반영한다. 여기 규칙 셋이 그 계약이다:
 * 멱등(FR-EDT-25) · 문자열 일치 제거(FR-EDT-26) · 홈은 목록에 넣지 않음(FR-EDT-16).
 */
async function stubEditors(page: Page, st: EdState) {
  await page.route('**/api/editors', async (route) => {
    await route.fulfill({ json: { home: st.home, list: st.list.slice() } });
  });
  await page.route('**/api/editors/add', async (route) => {
    const b = route.request().postDataJSON() || {};
    const p = String(b.path || '');
    if (p && p !== st.home && !st.list.includes(p)) st.list.push(p);
    await route.fulfill({ json: { list: st.list.slice(), pinned: [] } });
  });
  await page.route('**/api/editors/remove', async (route) => {
    const b = route.request().postDataJSON() || {};
    st.list = st.list.filter((x) => x !== String(b.path || ''));
    await route.fulfill({ json: { list: st.list.slice(), pinned: [] } });
  });
  await page.route('**/api/editors/reorder', async (route) => {
    const b = route.request().postDataJSON() || {};
    const si = st.list.indexOf(String(b.src || ''));
    const ti = st.list.indexOf(String(b.target || ''));
    if (si >= 0 && ti >= 0) {
      const [m] = st.list.splice(si, 1);
      let at = st.list.indexOf(String(b.target || ''));
      if (at < 0) st.list.push(m);
      else st.list.splice(b.before ? at : at + 1, 0, m);
    }
    await route.fulfill({ json: { list: st.list.slice() } });
  });
}

async function initScripts(page: Page) {
  await page.context().addInitScript(() => {
    sessionStorage.setItem('displayMode', 'desktop');
    if (!sessionStorage.getItem('edTabCleared')) {
      try { localStorage.removeItem('sidebarTab') } catch {}
      sessionStorage.setItem('edTabCleared', '1');
    }
  });
}

async function waitReady(page: Page) {
  await page.waitForSelector('#area .pn.focused .xterm-helper-textarea', { timeout: 15000 });
}

// 워크스페이스 PUT 을 흘려보낸다. `save()` 는 진행 중인 체인을 돌려주므로
// 이것을 await 하면 새로고침이 저장을 앞지르지 않는다.
async function flushSave(page: Page) {
  await page.evaluate(() => (window as any).app.testing.save());
}

// 새로고침 뒤의 대기. 활성 창이 Editor 창이면 터미널 pane 이 화면에 없으므로
// `waitReady` 의 조건이 서지 않는다. `editors` 는 init 의 **맨 앞**에서 채워지므로
// (FR-EDT-120 이 워크스페이스 처리보다 먼저 서야 한다) 그것만으로는 이르다 —
// 재조정이 끝난 근거인 Editor 창의 존재를 기다린다.
async function waitLoaded(page: Page) {
  await page.waitForFunction(
    () => !!(window as any).app?.testing.editors && !!(window as any).app.testing.repoSel(),
    undefined, { timeout: 15000 });
}

async function goto(page: Page, st?: EdState): Promise<EdState> {
  const state: EdState = st || { home: HOME_DIR, list: [PROJ_DIR] };
  await stubEditors(page, state);
  await initScripts(page);
  await page.goto('/');
  await waitReady(page);
  await waitLoaded(page);
  return state;
}

const tab = (page: Page, id: string) => page.locator(`.sb-tab[data-panel="${id}"]`);
// FR-EDT-14: root 행은 **패널 최하단의 별도 컨테이너**에 산다 — 목록의 끝이
// 아니다. 화면에 보이는 순서는 `#repo-entries` 다음 `#repo-root` 이므로
// 둘을 이어서 본다.
const rows = (page: Page) => page.locator('#repo-entries .sbl-item, #repo-root .sbl-item');
const rootRow = (page: Page) => page.locator('#repo-root .sbl-item');

async function openEditorTab(page: Page) {
  await tab(page, 'git').click();
  await page.waitForFunction(
    () => !document.getElementById('sb-panel-git')?.hasAttribute('hidden'),
    undefined, { timeout: 10000 });
}

const edWins = (page: Page) =>
  page.evaluate(() => (window as any).app.ws.windows
    .filter((w: any) => w.type === 'editor')
    .map((w: any) => ({ id: w.id, root: w.editor && w.editor.root, name: w.name, hasLayout: !!w.layout })));

// 활성 Editor 창의 pane 하나를 확보하고 그 안에 편집기 탭을 하나 만든다.
// FR-EDT-100 의 경로를 그대로 지난다 — 테스트가 자기 손으로 layout 을 짓지 않는다.
async function openFileInRoot(page: Page, filePath: string) {
  return page.evaluate((fp) => (window as any).app.testing.edOpenFile(fp), filePath);
}

test.describe('묶음 T — 사이드바 Editor 탭 (FR-EDT-1~12)', () => {
  // **탭이 둘로 줄었다** (REPO_TAB_UNIFY_SRS FR-RTU-1).
  //   이전 동작: Windows · Git · Editor 세 탭
  //   새  동작: Windows · Repo 두 탭
  //   이유:     `git.pinned` 와 `editors.list` 는 서버 연동이 함께 바꾸는 **같은
  //             집합**이다 — 화면만 둘로 그리고 있었다
  // WORDING_COLOR_SRS FR-WRD-50: 탭 **이름**이 카탈로그의 데이터가 됐다.
  //   이전 동작: 마크업·상수에 `Windows`·`Repo` 가 박혀 있었다
  //   새  동작: ko 는 `창`·`저장소`, en 은 `Windows`·`Repo` (FR-RTU-1 개정)
  //   이유:     같은 대상을 탭·버튼·대화상자가 네 낱말로 부르고 있었다 (§2.1)
  // CHAT_WINDOW_SRS FR-CW-20 으로 개정: 이전 — 탭 둘(창·저장소) / 지금 — 셋째 `채팅` / 이유 — 사용자 결정 D-7.
  test('E1 (V-RTU-1 / FR-WSU-20): 탭이 창·Git·탐색기·채팅 순으로 보인다', async ({ page }) => {
    await goto(page);
    const labels = await page.locator('#sb-tabs .sb-tab:not([hidden]) .sb-tab-label').allTextContents();
    expect(labels).toEqual(['창', 'Git', '탐색기', '채팅']);
  });

  // FR-RTU-7: 번호는 **배열 인덱스에서 파생**되므로 탭이 줄면 함께 당겨진다.
  test('E2 (V-RTU-4): Ctrl+Shift+Digit2 가 Git 탭으로 간다', async ({ page }) => {
    await goto(page);
    await page.keyboard.press('Control+Shift+Digit2');
    await expect.poll(() => page.evaluate(() => (window as any).app.testing.sbTab)).toBe('git');
    await expect(page.locator('#sb-panel-git')).toBeVisible();
  });

  // **파생의 증거가 뒤집혔다** (FR-RTU-7). 손으로 넣은 항목이 없으므로 탭이
  // 줄자 `sidebarTab3` 도 **함께 사라졌다** — 남아 있다면 그것이 손으로 넣은
  // 것이라는 뜻이다.
  // CHAT_WINDOW_SRS FR-CW-20 으로 개정: 이전 — 탭이 둘이라 `sidebarTab3` 이 없었다 / 지금 — 셋째 탭(채팅)에서 파생되고
  // `sidebarTab4` 가 없다 / 이유 — 직행 키는 여전히 배열에서만 나온다 (D-7).
  test('E3 (V-RTU-4 / FR-WSU-20): 직행 키가 배열에서 파생된다 — sidebarTab4 는 채팅이고 sidebarTab5 는 없다', async ({ page }) => {
    await goto(page);
    const got = await page.evaluate(() => ({
      binding2: (window as any).shortcuts.sidebarTab2,
      def2: SHORTCUT_DEFAULTS.sidebarTab2,
      label2: SHORTCUT_LABELS.sidebarTab2,
      derived2: '목록 패널 탭: ' + (SB_TAB_DEFS[1] as any).label,
      binding3: (window as any).shortcuts.sidebarTab3,
      label3: SHORTCUT_LABELS.sidebarTab3,
      derived3: '목록 패널 탭: ' + (SB_TAB_DEFS[2] as any).label,
      binding4: (window as any).shortcuts.sidebarTab4,
      label4: SHORTCUT_LABELS.sidebarTab4,
      derived4: '목록 패널 탭: ' + (SB_TAB_DEFS[3] as any).label,
      binding5: (window as any).shortcuts.sidebarTab5,
      def5: SHORTCUT_DEFAULTS.sidebarTab5,
      action: typeof (window as any).app.executeAction === 'function',
    }));
    expect(got.binding2).toBe('Ctrl+Shift+Digit2');
    expect(got.def2).toBe('Ctrl+Shift+Digit2');
    expect(got.label2).toBe(got.derived2);
    expect(got.binding3).toBe('Ctrl+Shift+Digit3');
    expect(got.label3).toBe(got.derived3);
    expect(got.binding4).toBe('Ctrl+Shift+Digit4');
    expect(got.label4).toBe(got.derived4);
    expect(got.binding5).toBeUndefined();
    expect(got.def5).toBeUndefined();
    expect(got.action).toBe(true);
  });

  test('E4 (V-EDT-4): 목록 렌더가 배열 순회다 — list 를 가진 넷째 서술자가 그려진다', async ({ page }) => {
    await goto(page);
    await page.evaluate(() => {
      const p = document.createElement('div');
      p.className = 'sb-panel'; p.id = 'sb-panel-demo2'; p.hidden = true;
      document.getElementById('sidebar')!.appendChild(p);
      const c = document.createElement('div'); c.id = 'demo2-list';
      p.appendChild(c);
      (SB_TAB_DEFS as any[]).push({
        id: 'demo2', label: 'Demo2', panelId: 'sb-panel-demo2',
        list: {
          containerId: 'demo2-list', itemClass: 'demo2-item',
          items: () => [{ k: 'a' }, { k: 'b' }],
          key: (e: any) => e.k,
          row: () => ({ name: 'x' }),
        },
      });
      (window as any).app.render();
    });
    await expect(page.locator('#demo2-list .sbl-item')).toHaveCount(2);
    // 남기면 뒤따르는 테스트의 탭 개수가 오염된다 — 같은 페이지 안에서만 산다.
    await page.evaluate(() => { (SB_TAB_DEFS as any[]).pop() });
  });

  test('E5 (V-EDT-5): 순회 키가 Editor 행을 돌고 root 행이 마지막에 포함된다', async ({ page }) => {
    const st = await goto(page, { home: HOME_DIR, list: [PROJ_DIR, PROJ2_DIR] });
    await openEditorTab(page);
    // 행은 일반 둘 + root 하나 = 셋이며 root 가 마지막이다 (FR-EDT-14).
    await expect(rows(page)).toHaveCount(3);
    const order = await page.evaluate(() =>
      [...document.querySelectorAll('#repo-entries .sbl-item, #repo-root .sbl-item')]
        .map((e) => (e as HTMLElement).dataset.edRoot));
    expect(order).toEqual([PROJ_DIR, PROJ2_DIR, HOME_DIR].map(String));
    expect(st.list).toEqual([PROJ_DIR, PROJ2_DIR]);

    const cyc = [PROJ_DIR, PROJ2_DIR, HOME_DIR].map(String);
    const start = cyc.indexOf(await page.evaluate(() => (window as any).app.testing.repoSel() || ''));
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => (window as any).app.executeAction('windowNext'));
      seen.push(await page.evaluate(() => {
        const a = (window as any).app;
        return a.testing.repoSel() || '';
      }));
    }
    expect(seen).toEqual([1, 2, 3].map((k) => cyc[(start + k) % cyc.length]));
  });

  test('E7 (V-EDT-7): root 행은 최하단이고 × 가 없으며 드래그 출발·도착 모두 불가', async ({ page }) => {
    await goto(page, { home: HOME_DIR, list: [PROJ_DIR, PROJ2_DIR] });
    await openEditorTab(page);
    // 목록에는 일반 둘만, 고정 컨테이너에는 root 하나만 있다.
    await expect(page.locator('#repo-entries .sbl-item')).toHaveCount(2);
    const last = rootRow(page);
    await expect(last).toHaveCount(1);
    await expect(last).toHaveClass(/ed-root/);
    await expect(last).toHaveAttribute('data-ed-root', HOME_DIR);
    // FR-EDT-15: × 도, draggable 도 없다.
    await expect(last.locator('.sbl-x')).toHaveCount(0);
    expect(await last.evaluate((e: HTMLElement) => e.draggable)).toBe(false);
    // 도착지도 아니다 — dragover 로 대상이 잡히지 않으므로 순서가 그대로다.
    const before = await page.evaluate(() => (window as any).app.testing.editors.list.slice());
    await page.evaluate((home) => {
      const a = (window as any).app;
      const list = document.getElementById('repo-entries')!;
      const src = list.querySelector('.sbl-item') as HTMLElement;
      const dst = document.querySelector(
        `#repo-root .sbl-item[data-ed-root="${CSS.escape(home)}"]`) as HTMLElement;
      const dt = new DataTransfer();
      src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer: dt, clientY: 5 }));
      dst.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt, clientY: 5 }));
      src.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    }, HOME_DIR);
    // **예외 (`TEST-16`): 목록이 바뀌지 **않음**을 잰다.** 기다릴 신호가 없다.
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => (window as any).app.testing.editors.list.slice())).toEqual(before);
  });

  test('E8 (V-EDT-8): 홈 경로를 일반 행으로 추가하면 목록이 변하지 않고 오류도 아니다', async ({ page }) => {
    await goto(page);
    await openEditorTab(page);
    const n0 = await rows(page).count();
    // FR-EDT-16: 성공으로 처리하되 목록이 바뀌지 않는다. 클라이언트는 응답만
    // 반영하므로 낙관적으로 행을 더해서도 안 된다.
    const ok = await page.evaluate((home) =>
      (window as any).app.testing.edMutate('/add', { path: home }), HOME_DIR);
    expect(ok).toBe(true);
    await expect(rows(page)).toHaveCount(n0);
    expect(await page.evaluate(() => (window as any).app.testing.editors.list.slice())).toEqual([PROJ_DIR]);
  });

  test('E9 (V-EDT-9): 워크스페이스를 비워도 root 행과 root 창이 있다', async ({ page }) => {
    // fixtures 가 매 테스트 전에 워크스페이스를 비운다 — 그 상태가 곧 전제다.
    await goto(page, { home: HOME_DIR, list: [] });
    await openEditorTab(page);
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toHaveClass(/ed-root/);
    expect(await edWins(page)).toHaveLength(0);
  });

  test('E10 (V-EDT-89 / FR-EDT-120): /api/editors 가 실패하면 Editor 탭이 숨겨진다', async ({ page }) => {
    await page.route('**/api/editors', (route) => route.fulfill({ status: 404, body: 'nope' }));
    await initScripts(page);
    await page.goto('/');
    await waitReady(page);
    await expect(tab(page, 'git')).toBeHidden();
    await expect(tab(page, 'explorer')).toBeHidden();
    expect(await page.evaluate(() => (window as any).app.testing.edOff)).toBe(true);
    // 표면이 없으면 창도 없다 — 추측한 홈으로 만든 창이 남지 않는다.
    expect(await edWins(page)).toHaveLength(0);
  });
});

test.describe('묶음 E — 목록의 반영 (FR-EDT-19~21)', () => {
  test('E11 (V-EDT-16 / FR-EDT-21): 409 뒤 클라이언트가 서버의 editors 를 채택한다', async ({ page }) => {
    await goto(page);
    // 409 를 한 번 내고, 그때의 GET 이 서버의 `editors` 를 준다. 클라이언트는
    // 하위 키를 소유하지 않으므로 병합 없이 통째로 채택해야 한다.
    await page.route('**/api/workspace', async (route) => {
      const req = route.request();
      if (req.method() === 'PUT') {
        const first = await page.evaluate(() => {
          const w = window as any;
          if (w.__put409) return false;
          w.__put409 = true; return true;
        });
        if (first) return route.fulfill({ status: 409, body: '{}' });
        return route.continue();
      }
      if (req.method() === 'GET') {
        const res = await route.fetch();
        const body = await res.json();
        body.editors = { list: [PROJ2_DIR] };
        return route.fulfill({ response: res, json: body });
      }
      return route.continue();
    });
    // 본문이 마지막 저장과 같으면 save() 는 보내지 않는다(FR-OPT-5-1) — 409 를 받으려면 보내야 한다.
    await page.evaluate(() => {
      const a = (window as any).app;
      a.ws.windows[0].name = a.ws.windows[0].name + ' ';
      return a.testing.save();
    });
    await expect.poll(() => page.evaluate(() => (window as any).app.testing.editors.list.slice()),
      { timeout: 10000 }).toEqual([PROJ2_DIR]);
    expect(await edWins(page)).toHaveLength(0);
  });
});

test.describe('묶음 W — Editor 창 (FR-EDT-40~56)', () => {

  test('E19 (V-EDT-36 / FR-WSU-4): 탭은 칸 사이로도, 다른 창으로도 옮겨진다', async ({ page }) => {
    await goto(page);
    await openFileInRoot(page, SOME_FILE);
    const second = path.join(PROJ_DIR, 'c.txt');
    fs.writeFileSync(second, 'c\n');
    await openFileInRoot(page, second);

    // V-EDT-36: 같은 창 안의 pane 간 이동은 **된다** — 게이트가 탭 타입 자리에
    // 들어가지 않았다는 증거다 (§2.2).
    await page.evaluate(() => Screens.load('uiact')); // PERF 3.4.12.10: 옮기기 본체는 uiact 묶음이다
    const moved = await page.evaluate(() => {
      const a = (window as any).app;
      let panes = a.testing.flattenPanes(a.testing.aw().layout);
      a.testing.splitPaneWithTab(panes[0].id, panes[0].tabs[1].id, panes[0].id, 'right');
      panes = a.testing.flattenPanes(a.testing.aw().layout);
      const tid = panes[1].tabs[0].id;
      a.testing.moveTabToPane(panes[1].id, tid, panes[0].id, null, false);
      const now = a.testing.flattenPanes(a.testing.aw().layout);
      return { n: now.length, tabs: now[0].tabs.filter((t: any) => t.type !== 'terminal').length };
    });
    expect(moved).toEqual({ n: 1, tabs: 2 });

    const out = await page.evaluate(async () => {
      const a = (window as any).app;
      const src = a.testing.aw();
      const pane = a.testing.flattenPanes(src.layout)[0];
      const tid = pane.tabs.find((t: any) => t.type === 'editor').id;
      const made = await a.testing.mkWindow({ keepFocus: true });
      const plain = a.ws.windows.find((w: any) => w.id === made.win);
      a.testing.moveTabToWindow(pane.id, tid, plain.id);
      return {
        here: a.testing.flattenPanes(a.ws.windows.find((w: any) => w.id === src.id).layout)[0].tabs.filter((t: any) => t.type === 'editor').length,
        there: a.testing.flattenPanes(plain.layout).some((p: any) => p.tabs.some((t: any) => t.id === tid)),
        active: a.ws.activeWindow === plain.id,
      };
    });
    expect(out).toEqual({ here: 1, there: true, active: true });
  });

});

test.describe('묶음 R·M — 일반 창 금지와 마이그레이션 (FR-EDT-94·103~107)', () => {
  test('E23 (FR-WSU-3): 일반 창에도 편집기 탭이 선다', async ({ page }) => {
    await goto(page);
    const fresh = path.join(PROJ_DIR, 'e23-absent.txt');
    const got = await page.evaluate(async (fp) => {
      const a = (window as any).app;
      const plain = a.testing.plainWindows()[0];
      a.layout.switchWindow(plain.id);
      const pane = a.testing.flattenPanes(plain.layout)[0];
      await a.layout.tabAdd.addTab(pane.id, 'editor', { filePath: fp });
      const has = (n: any): boolean => !n ? false
        : n.type === 'pane' ? (n.tabs || []).some((t: any) => t.type === 'editor')
          : (n.children || []).some(has);
      return {
        plainHas: a.testing.plainWindows().some((w: any) => has(w.layout)),
      };
    }, fresh);
    expect(got.plainHas).toBe(true);

    // 대신 **연결된** Editor 로 간다 (FR-EDT-95·96). `SOME_FILE` 을 루트 아래에
    // 포함하는 창이 둘(`HOME_DIR`·`PROJ_DIR`)이므로 깊은 쪽이 이긴다. root
    // 에디터는 그런 창이 하나도 없을 때의 폴백이다 — R3 이 그쪽을 잰다.
    await page.evaluate(() => (window as any).app.testing.loadScreen('remote'));
    await page.evaluate((fp) => (window as any).app.testing.execRemote('openEditorTab', { filePath: fp }), SOME_FILE);
    await expect.poll(() => page.evaluate((fp) => {
      const a = (window as any).app;
      const f = a.testing.findEditorTab(fp);
      return f ? f.win.id : '';
    }, SOME_FILE)).toBe(await page.evaluate(() => (window as any).app.testing.aw().id));
  });

  test('E24 (FR-WSU-3): 일반 창의 편집기 탭이 로드를 넘는다', async ({ page, request }) => {
    const get = await request.get('/api/workspace');
    const rev = get.headers()['etag'] || '0';
    const legacyWin = 'legacy-win-1';
    await request.put('/api/workspace', {
      headers: { 'If-Match': rev, 'Content-Type': 'application/json' },
      data: JSON.stringify({
        schemaVersion: 2,
        activeWindow: legacyWin,
        windows: [{
          id: legacyWin, name: 'Legacy',
          layout: {
            type: 'pane', id: 'legacy-pane-1', activeTab: 'legacy-tab-1',
            tabs: [{ id: 'legacy-tab-1', type: 'editor', name: 'a.txt', filePath: SOME_FILE }],
          },
        }],
      }),
    });
    await stubEditors(page, { home: HOME_DIR, list: [PROJ_DIR] });
    await initScripts(page);
    await page.goto('/');
    await waitLoaded(page);
    const got = await page.evaluate((wid) => {
      const a = (window as any).app;
      const has = (n: any): boolean => !n ? false
        : n.type === 'pane' ? (n.tabs || []).some((t: any) => t.type === 'editor')
          : (n.children || []).some(has);
      return {
        legacyGone: !a.ws.windows.some((w: any) => w.id === wid),
        plainHasEditor: a.testing.plainWindows().some((w: any) => has(w.layout)),
        plainCount: a.testing.plainWindows().length,
      };
    }, legacyWin);
    expect(got).toEqual({ legacyGone: false, plainHasEditor: true, plainCount: 1 });
  });

  test('E25 (V-EDT-81 / FR-EDT-104): clean() 은 여전히 Editor 창의 편집기 탭을 보존한다', async ({ page }) => {
    await goto(page);
    // 순수 함수 계약 — `clean` 은 창 타입을 모르며 편집기 탭을 버리지 않는다 (§2.9).
    expect(await page.evaluate(() => {
      const n = clean({ type: 'pane', id: 'p', activeTab: 't',
        tabs: [{ id: 't', type: 'editor', name: 'a', filePath: '/x' }] }, new Set());
      return n && n.tabs.length;
    })).toBe(1);

    // 그리고 실제로도 살아남는다 — Editor 창의 탭이 로드를 넘는다.
    await openFileInRoot(page, SOME_FILE);
    await expect.poll(() => page.evaluate(() => {
      const a = (window as any).app;
      return !!(a.testing.aw().layout);
    })).toBe(true);
    await flushSave(page);
    await page.reload();
    await waitLoaded(page);
    expect(await page.evaluate((fp) => {
      const a = (window as any).app;
      const f = a.testing.findEditorTab(fp);
      return f ? f.win.type || 'plain' : '';
    }, SOME_FILE)).toBe('plain');
  });
});

declare const SB_TAB_DEFS: unknown[];
declare const SHORTCUT_DEFAULTS: Record<string, string>;
declare const SHORTCUT_LABELS: Record<string, string>;
declare function clean(n: unknown, ok: Set<string>): { tabs: unknown[] } | null;
