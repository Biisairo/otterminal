import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

import { APIRequestContext, Page } from '@playwright/test';

import {
  test, expect, rmTree, switchToEditorRoot, openExplorerSide, nextFrames, gotoWithEditors, waitForInit, openGit, gitFixture, cleanGitFixture, makeCopyFx,
} from './fixtures';
import { ED_SEL } from './editor';
import { TMP, realPath, cssPath, tmpPath } from './osenv';

// REPO_TAB_UNIFY_SRS §4 — 통합 창의 검증 V-RTU-10~35.
//
// 저장소 하나가 창 하나다. 좌측 사이드는 `Explorer` 와 `Changes` 를 갈아 끼우고,
// diff·history 는 **오른쪽에 편집기 탭과 같은 자격으로** 뜬다.

let BASE = '';
let REPO = '';
let CONFLICT = '';

const j = (...p: string[]) => path.join(...p);
const w = (p: string, s: string) => fs.writeFileSync(p, s);
const git = (d: string, ...a: string[]) =>
  execFileSync('git', ['-C', d, ...a], { stdio: 'ignore' });

function makeRepo(base: string) {
  const d = j(base, 'repo');
  fs.mkdirSync(d, { recursive: true });
  git(d, 'init', '-q', '-b', 'main', '.');
  git(d, 'config', 'user.name', 'Fixture');
  git(d, 'config', 'user.email', 'fixture@example.invalid');
  git(d, 'config', 'commit.gpgsign', 'false');
  fs.mkdirSync(j(d, 'src'));
  w(j(d, 'src', 'a.ts'), 'export const a = 1\n');
  w(j(d, 'README.md'), '# fixture\n');
  git(d, 'add', '-A');
  git(d, 'commit', '-qm', 'init');
  // 변경 하나 — Changes 사이드가 보일 것이 있어야 한다.
  fs.appendFileSync(j(d, 'src', 'a.ts'), 'export const b = 2\n');
  return realPath(d);
}

// 묶음 N — `conflicts` 그룹은 행 버튼이 **넷**(`↗`·`Ours`·`Theirs`·`+`)이라
// 기본 220px 에서도 이름 60px 을 남기지 못한다. 그 폭이 규칙의 시험대다.
function makeConflict(base: string) {
  const d = j(base, 'conflict');
  fs.mkdirSync(d, { recursive: true });
  git(d, 'init', '-q', '-b', 'main', '.');
  git(d, 'config', 'user.name', 'Fixture');
  git(d, 'config', 'user.email', 'fixture@example.invalid');
  git(d, 'config', 'commit.gpgsign', 'false');
  w(j(d, 'c.txt'), 'base\n');
  git(d, 'add', '-A');
  git(d, 'commit', '-qm', 'base');
  git(d, 'checkout', '-q', '-b', 'other');
  w(j(d, 'c.txt'), 'other\n');
  git(d, 'commit', '-qam', 'other');
  git(d, 'checkout', '-q', 'main');
  w(j(d, 'c.txt'), 'main\n');
  git(d, 'commit', '-qam', 'main');
  // 충돌이므로 실패로 끝난다 — 그것이 이 픽스처의 목적이다.
  try { git(d, 'merge', 'other') } catch { /* 충돌 */ }
  return realPath(d);
}

test.beforeAll(() => {
  BASE = realPath(fs.mkdtempSync(j(TMP, 'otter-rtu-')));
  REPO = makeRepo(BASE);
  CONFLICT = makeConflict(BASE);
});
test.afterAll(() => {
  rmTree(BASE);
});

async function addEditor(request: APIRequestContext, p: string) {
  const r = await request.post('/api/editors/add', { data: { path: p } });
  expect(r.ok(), `editors/add 실패: ${await r.text()}`).toBeTruthy();
}

async function openRepo(page: Page, root: string) {
  await switchToEditorRoot(page, root);
  await page.waitForSelector('#sidebar .ed-side:visible', { timeout: 10000 });
}

async function enter(page: Page, request: APIRequestContext, root: string) {
  await addEditor(request, root);
  await gotoWithEditors(page);
  await openRepo(page, root);
}


const side = (page: Page) => page.locator('#sidebar .ed-side:visible');
const sideTab = (page: Page, id: string) => page.locator(`#sb-tabs .sb-tab[data-panel="${id === 'changes' ? 'git' : id}"]`);
const mainTabs = (page: Page) => page.locator('#area .pn-tab:not([data-toolid])');

test.describe('묶음 W — 사이드는 Explorer 와 Changes 를 갈아 끼운다', () => {

  test('W4 (V-RTU-23): 진입점 아이콘 줄은 Changes 탭에서만 보인다',
    async ({ page, request }) => {
      await enter(page, request, REPO);
      // 기본이 Changes 이므로(UX_BATCH6_SRS FR-DSP-1) **Explorer 로 가서** 없음을
      // 먼저 확인한다 — 재려는 것은 "Changes 탭에서만" 이라는 배타성이다.
      await sideTab(page, 'explorer').click();
      await expect(side(page).locator('.ed-side-acts')).toHaveCount(0);
      await sideTab(page, 'changes').click();
      await expect(side(page).locator('.ed-side-acts')).toBeVisible();
      // Changes 는 여기 없다 — 그것은 사이드 자신이다 (FR-RTU-32).
      await expect(side(page).locator('.ed-side-act[data-view="changes"]')).toHaveCount(0);
      // UX_BATCH5_SRS FR-SUB-6 으로 Submodules 가 더해져 일곱이 됐다가, Diff 가
      // 빠져 **여섯이 됐다** (FR-RTU-21 개정). 숫자는 `GIT_SIDE_ACTIONS` 의
      // 길이이며, e2e 는 그것을 독립적으로 적는다.
      //
      // `[data-view]` 로 세는 이유가 있다: 같은 줄의 오른쪽 끝에 **새로고침**이
      // 함께 서지만(GIT_CHANGES_CONTROLS_SRS FR-GCC-10) 그것은 진입점이 아니다.
      await expect(side(page).locator('.ed-side-act[data-view]')).toHaveCount(6);
      // Diff 는 이 줄에 없다 — 파일을 누르면 열린다 (FR-RTU-21 개정).
      await expect(side(page).locator('.ed-side-act[data-view="diff"]')).toHaveCount(0);
      // UX_AUDIT_FIX_SRS FR-UXF-27 로 개정: 이전 탭 줄 오른쪽 끝에 새로고침 하나(FR-GCC-10) / 지금 사이드 어디에도 없다
      // / 이유 목록은 자동 관측으로만 바뀐다.
      await expect(side(page).locator('.git-head-refresh')).toHaveCount(0);
    });
});

test.describe('묶음 V — git 뷰는 본문 탭이 된다', () => {
  test('V1 (V-RTU-22): 진입점이 본문에 그 뷰의 탭을 연다', async ({ page, request }) => {
    await enter(page, request, REPO);
    await sideTab(page, 'changes').click();
    await side(page).locator('.ed-side-act[data-view="history"]').click();

    // UX_AUDIT_FIX_SRS FR-UXF-41 로 개정: 이전 hasText 'History' / 지금 '기록' / 이유 새로 여는 git 뷰 탭의 이름 (§3.5.2)
    const tab = mainTabs(page).filter({ hasText: '기록' });
    await expect(tab).toHaveCount(1, { timeout: 10000 });
    // 편집기 탭과 같은 자격이다 — 같은 탭 바에 선다 (FR-RTU-33).
    await expect(tab).toHaveAttribute('data-git-view', 'history');
  });

  test('V2 (V-RTU-22·31): 두 번 눌러도 탭이 하나다', async ({ page, request }) => {
    await enter(page, request, REPO);
    await sideTab(page, 'changes').click();
    const act = side(page).locator('.ed-side-act[data-view="branches"]');
    await act.click();
    // UX_AUDIT_FIX_SRS FR-UXF-41 로 개정: 이전 hasText 'Branches' / 지금 '브랜치' / 이유 새로 여는 git 뷰 탭의 이름 (§3.5.2)
    await expect(mainTabs(page).filter({ hasText: '브랜치' })).toHaveCount(1, { timeout: 10000 });
    await act.click();
    await expect(mainTabs(page).filter({ hasText: '브랜치' })).toHaveCount(1);
  });

  test('V3 (FR-WSU-3): 본문에 터미널 탭도 선다',
    async ({ page, request }) => {
      await enter(page, request, REPO);
      const all = page.locator('#area .pn-tab');
      const before = await all.count();
      await page.evaluate(async () => {
        const a = (window as any).app;
        const w = a.testing.aw();
        await a.layout.tabAdd.addTab(a.testing.edEnsurePane(w), 'terminal', { windowId: w.id });
      });
      await expect.poll(() => all.count()).toBe(before + 1);
    });

  test('V4 (V-RTU-31 / FR-WSU-12): 저장소가 다르면 History 탭도 따로 선다',
    async ({ page, request }) => {
      const other = makeRepo(fs.mkdtempSync(j(BASE, 'other-')));
      await addEditor(request, REPO);
      await addEditor(request, other);
      await gotoWithEditors(page);

      await openRepo(page, REPO);
      await sideTab(page, 'changes').click();
      await side(page).locator('.ed-side-act[data-view="history"]').click();
      // UX_AUDIT_FIX_SRS FR-UXF-41 로 개정: 이전 hasText 'History' / 지금 '기록' / 이유 새로 여는 git 뷰 탭의 이름 (§3.5.2)
      await expect(mainTabs(page).filter({ hasText: '기록' })).toHaveCount(1, { timeout: 10000 });

      await openRepo(page, other);
      await expect(mainTabs(page).filter({ hasText: '기록' })).toHaveCount(1);
      await sideTab(page, 'changes').click();
      await side(page).locator('.ed-side-act[data-view="history"]').click();
      await expect(mainTabs(page).filter({ hasText: '기록' })).toHaveCount(2, { timeout: 10000 });
    });
});

// ── 묶음 C — 저장소가 아닌 자리 (FR-RTU-20·25~28) ────

test.describe('묶음 C — Changes 사이드', () => {
  test('C1 (V-RTU-20): 커밋 입력이 브랜치 줄보다 위다', async ({ page, request }) => {
    await enter(page, request, REPO);
    await sideTab(page, 'changes').click();
    await expect(side(page).locator('.git-commit')).toBeVisible({ timeout: 10000 });
    // 세로 순서는 DOM 순서다 — 커밋이 머리(브랜치 줄)보다 앞에 온다 (D-RTU-4).
    const order = await page.evaluate(() => {
      const v = document.querySelector('#sidebar .ed-side .git-view.git-changes')!;
      return [...v.children].map((e) => e.className.split(' ')[0]);
    });
    expect(order.indexOf('git-commit')).toBeLessThan(order.indexOf('git-head'));
  });

  test('C2 (V-RTU-24·25): 저장소가 아니면 사유와 git init 버튼이 나온다',
    async ({ page, request }) => {
      const plain = realPath(fs.mkdtempSync(j(BASE, 'plain-')));
      w(j(plain, 'note.md'), 'x\n');
      await enter(page, request, plain);
      await sideTab(page, 'changes').click();

      const box = side(page).locator('.git-init');
      await expect(box).toBeVisible({ timeout: 10000 });
      await expect(box.locator('.git-init-msg')).toContainText('git 저장소가 아닙니다');
      // 어느 폴더인지 화면이 밝힌다 — 모른 채 누르는 일이 없어야 한다.
      await expect(box.locator('.git-init-path')).toHaveText(plain);
      await expect(box.locator('.git-init-btn')).toHaveText('git init');
    });

  test('C3 (V-RTU-26): git init 이 확인을 거쳐 저장소를 만들고 곧바로 반영된다',
    async ({ page, request }) => {
      const fresh = realPath(fs.mkdtempSync(j(BASE, 'fresh-')));
      w(j(fresh, 'a.txt'), 'x\n');
      await enter(page, request, fresh);
      await sideTab(page, 'changes').click();
      await side(page).locator('.git-init-btn').click();

      // FR-RTU-26: 확인창이 대상 경로를 밝힌다. 확인은 GitConfirm 한 자리를
      // 지나므로(CONFIRM_ONE_STAGE_SRS) 그 골격(`#git-confirm`)을 딛는다.
      const confirm = page.locator('#git-confirm');
      await expect(confirm).toBeVisible({ timeout: 10000 });
      await expect(confirm.locator('.gc-target')).toHaveText(fresh);
      await confirm.locator('.gc-go').click();

      // FR-RTU-28: 서버가 캐시를 지웠으므로 **곧바로** 목록이 선다 — 2초를
      // 기다리지 않는다. 새 파일은 미추적으로 뜬다.
      await expect(side(page).locator('.git-file[data-path="a.txt"]'))
        .toBeVisible({ timeout: 10000 });
      await expect(side(page).locator('.git-init')).toHaveCount(0);

      // FR-RTU-27: 핀에도 더해졌다.
      const state = await (await request.get('/api/state')).json();
      expect(state?.workspace?.git?.pinned || []).toContain(fresh);
    });
});

// ── 묶음 P — 미리보기 탭 (FR-RTU-40~45) ─────────────

test.describe('묶음 P — 미리보기 탭', () => {
  test('P1 (V-RTU-40·41): 한 번 클릭은 탭 하나를 재사용하고 기울임으로 보인다',
    async ({ page, request }) => {
      await enter(page, request, REPO);
      await openExplorerSide(page);
      const tree = page.locator('#sidebar .ed-side .ed-tree');
      await expect(tree.locator('.ed-row').first()).toBeVisible({ timeout: 10000 });

      await tree.locator(`.ed-row[data-path="${cssPath(j(REPO, 'README.md'))}"]`).click();
      await expect(mainTabs(page)).toHaveCount(1, { timeout: 10000 });
      await expect(mainTabs(page).first()).toHaveClass(/pn-tab-preview/);

      // 다른 파일을 누르면 **같은 탭이 대상을 갈아탄다** — 탭이 쌓이지 않는다.
      await tree.locator(`.ed-row[data-path="${cssPath(j(REPO, 'src'))}"]`).click();
      await tree.locator(`.ed-row[data-path="${cssPath(j(REPO, 'src', 'a.ts'))}"]`).click();
      await expect(mainTabs(page)).toHaveCount(1);
      await expect(mainTabs(page).first()).toContainText('a.ts');
    });

  test('P2 (V-RTU-42·43): 더블클릭이 고정하고 다음 미리보기는 새 탭이 된다',
    async ({ page, request }) => {
      await enter(page, request, REPO);
      await openExplorerSide(page);
      const tree = page.locator('#sidebar .ed-side .ed-tree');
      await expect(tree.locator('.ed-row').first()).toBeVisible({ timeout: 10000 });

      await tree.locator(`.ed-row[data-path="${cssPath(j(REPO, 'README.md'))}"]`).click();
      await expect(mainTabs(page)).toHaveCount(1, { timeout: 10000 });
      await mainTabs(page).first().dblclick();
      await expect(mainTabs(page).first()).not.toHaveClass(/pn-tab-preview/);

      await tree.locator(`.ed-row[data-path="${cssPath(j(REPO, 'src'))}"]`).click();
      await tree.locator(`.ed-row[data-path="${cssPath(j(REPO, 'src', 'a.ts'))}"]`).click();
      // 고정된 탭은 남고 미리보기가 하나 더 선다 — 창에 미리보기는 하나뿐이다.
      await expect(mainTabs(page)).toHaveCount(2);
      await expect(mainTabs(page).locator('.pn-tab-preview')).toHaveCount(0);
      await expect(page.locator('#area .pn-tab.pn-tab-preview')).toHaveCount(1);
    });

  test('P3 (V-RTU-44): 미리보기 상태가 새로고침을 넘는다', async ({ page, request }) => {
    await enter(page, request, REPO);
    await openExplorerSide(page);
    const tree = page.locator('#sidebar .ed-side .ed-tree');
    await expect(tree.locator('.ed-row').first()).toBeVisible({ timeout: 10000 });
    await tree.locator(`.ed-row[data-path="${cssPath(j(REPO, 'README.md'))}"]`).click();
    await expect(mainTabs(page).first()).toHaveClass(/pn-tab-preview/, { timeout: 10000 });

    await page.evaluate(() => (window as any).app.testing.save());
    await page.reload();
    await page.waitForSelector('#sidebar .ed-side:visible', { timeout: 15000 });
    // 저장하지 않으면 모든 탭이 고정으로 되살아나 사용자가 정리해야 한다.
    await expect(page.locator('#area .pn-tab.pn-tab-preview')).toHaveCount(1);
  });
});

test.describe('묶음 V — git 뷰 탭의 자격 (FR-RTU-33·34)', () => {
  const viewTab = (page: Page, v: string) =>
    page.locator(`#area .pn-tab[data-git-view="${v}"]`);

  // 여섯 진입점 중 둘을 연다 — 하나로는 "닫아도 남는 탭" 을 구별할 수 없다.
  async function openTwoViews(page: Page) {
    await sideTab(page, 'changes').click();
    await side(page).locator('.ed-side-act[data-view="history"]').click();
    await side(page).locator('.ed-side-act[data-view="branches"]').click();
    await expect(viewTab(page, 'history')).toHaveCount(1, { timeout: 10000 });
    await expect(viewTab(page, 'branches')).toHaveCount(1);
  }

  test('X1 (V-RTU-31 / FR-RTU-33): git 뷰 탭에 닫기가 서고 끌 수 있다',
    async ({ page, request }) => {
      await enter(page, request, REPO);
      await openTwoViews(page);
      // 편집기 탭과 **같은 자격**이다 — `×` 가 있고 draggable 이다.
      await expect(viewTab(page, 'history').locator('.pn-tab-x')).toHaveCount(1);
      expect(await viewTab(page, 'history').evaluate((t) => (t as HTMLElement).draggable))
        .toBe(true);
    });

  test('X2 (V-RTU-31·34 / FR-RTU-34): 닫으면 사라지고 다시 열면 새로 선다',
    async ({ page, request }) => {
      await enter(page, request, REPO);
      await openTwoViews(page);
      await viewTab(page, 'history').locator('.pn-tab-x').click();
      await expect(viewTab(page, 'history')).toHaveCount(0, { timeout: 10000 });
      // 다른 뷰 탭은 그대로다 — 닫은 것만 사라진다.
      await expect(viewTab(page, 'branches')).toHaveCount(1);

      // FR-RTU-34: 다시 열면 새로 만들어진다.
      await side(page).locator('.ed-side-act[data-view="history"]').click();
      await expect(viewTab(page, 'history')).toHaveCount(1, { timeout: 10000 });
    });

  /**
   * NFR-RTU-3: 편집기 인스턴스는 **열린 diff/편집기 탭 수 + 창당 미리보기 1** 을
   * 넘지 않는다. 뷰 DOM 을 탭이 있을 때만 만드는 것이 그 근거이므로, 닫으면
   * 인스턴스도 함께 놓아야 한다.
   */
  test('X4 (V-RTU-91 / NFR-RTU-3): Diff 탭을 닫으면 Diff 편집기 인스턴스도 놓는다',
    async ({ page, request }) => {
      await enter(page, request, REPO);
      const count = () => page.evaluate(() => edT.counts().diffs);
      await sideTab(page, 'changes').click();
      await side(page).locator(`.git-file[data-path="src/a.ts"]`).click();
      await expect(viewTab(page, 'diff')).toHaveCount(1, { timeout: 10000 });
      await expect(page.locator(`#area ${ED_SEL.diffSurface}`))
        .toBeVisible({ timeout: 30000 });
      expect(await count(), 'diff 인스턴스가 만들어지지 않았다').toBeGreaterThan(0);

      await viewTab(page, 'diff').locator('.pn-tab-x').click();
      await expect(viewTab(page, 'diff')).toHaveCount(0, { timeout: 10000 });
      // 탭이 없으면 인스턴스도 없다 — DOM 을 떼는 것으로는 풀리지 않는다.
      await expect.poll(count, { timeout: 15000 }).toBe(0);
    });
});

test.describe('묶음 P — 미리보기의 경계 (FR-RTU-45)', () => {
  test('X5 (V-RTU-45): 고정 탭이 있는 대상은 미리보기를 만들지 않는다',
    async ({ page, request }) => {
      await enter(page, request, REPO);
      await openExplorerSide(page);
      const tree = page.locator('#sidebar .ed-side .ed-tree');
      const row = (p: string) => tree.locator(`.ed-row[data-path="${cssPath(p)}"]`);
      await expect(tree.locator('.ed-row').first()).toBeVisible({ timeout: 10000 });

      // README 를 고정한다 (FR-RTU-42 ④ — 탐색기 행의 더블클릭).
      await row(j(REPO, 'README.md')).dblclick();
      await expect(mainTabs(page)).toHaveCount(1, { timeout: 10000 });
      await expect(mainTabs(page).first()).not.toHaveClass(/pn-tab-preview/);

      // 같은 대상을 다시 한 번 클릭한다 — 새 미리보기를 만들지 않고 그 탭으로 간다.
      await row(j(REPO, 'README.md')).click();
      await expect(mainTabs(page)).toHaveCount(1);
      await expect(page.locator('#area .pn-tab.pn-tab-preview')).toHaveCount(0);
    });
});

test.describe('묶음 S — 관측의 경계 (NFR-RTU-1)', () => {
  /**
   * NFR-RTU-1: git 실행 횟수가 저장소 수에 비례해 늘지 않는다.
   *
   * 근거는 FR-RTU-62 다 — 관측은 **그 표면이 화면에 있을 때**만 돈다. 창을 여럿
   * 세우고 그 중 하나에만 서 있으면 관측은 그 하나에만 간다.
   *
   * PERF_OPTIMIZATION_SRS M1 C4 로 개정.
   *   이전: 안전망 주기를 줄여 회차를 만들고, `/api/git/status` 가 보이는 저장소에만 가는지 셌다
   *   지금: 주기 status 는 없다. 모든 저장소에 변화를 만들고, 관측(`/api/git/status`)이 보이는 저장소에만
   *         가는지 센다. 보이는 저장소는 `git:<root>` 토픽을 구독해야 한다(그것이 서버 감시의 임대다)
   *   이유: 경계는 그대로이고, 관측을 부르는 계기가 주기에서 서버 감시의 변화 알림으로 바뀌었다.
   *         Repo 목록이 보이는 동안 핀 저장소 전부가 감시되는 것(배지용, M1 이전에도 목록 요청이 임대했다)은
   *         관측(status)이 아니므로 이 경계에 들지 않는다
   */
  test('X6 (V-RTU-90 / NFR-RTU-1): 창이 여럿이어도 관측은 보이는 표면 것뿐이다',
    async ({ page, request }) => {
      const others: string[] = [];
      for (let i = 0; i < 3; i++) {
        const d = j(BASE, 'more' + i);
        fs.mkdirSync(d, { recursive: true });
        git(d, 'init', '-q', '-b', 'main', '.');
        w(j(d, 'x.txt'), 'x\n');
        others.push(realPath(d));
      }
      // 채널의 `git:` 구독을 따라간다 — 연결이 새로 서면 구독도 처음부터다. 보이는 저장소의 구독이 감시의 임대다.
      const live = new Set<string>();
      page.on('websocket', (ws) => {
        if (new URL(ws.url()).pathname !== '/channel') return;
        live.clear();
        ws.on('framesent', (f) => {
          if (typeof f.payload !== 'string') return;
          let m: any = null;
          try { m = JSON.parse(f.payload) } catch { return }
          if (!m || typeof m.topic !== 'string' || !m.topic.startsWith('git:')) return;
          if (m.t === 'sub') live.add(m.topic.slice(4));
          if (m.t === 'unsub') live.delete(m.topic.slice(4));
        });
      });
      for (const p of others) await addEditor(request, p);
      await enter(page, request, REPO);
      await sideTab(page, 'changes').click();
      await expect(side(page).locator('.git-view.git-changes')).toBeVisible({ timeout: 10000 });

      await expect.poll(() => live.has(REPO), { timeout: 10000, message: '보이는 저장소를 구독하지 않았다' }).toBe(true);

      const hits = new Map<string, number>();
      page.on('request', (r) => {
        const u = decodeURIComponent(r.url());
        if (!u.includes('/api/git/status')) return;
        for (const p of [REPO, ...others]) if (u.includes(p)) hits.set(p, (hits.get(p) || 0) + 1);
      });
      // 보이는 저장소와 숨은 저장소 모두에 변화를 만든다 — 서버 감시가 보는 것은 구독한 쪽뿐이다.
      w(j(REPO, 'x6.txt'), 'x\n');
      git(REPO, 'add', 'x6.txt');
      for (const p of others) { w(j(p, 'y.txt'), 'y\n'); git(p, 'add', 'y.txt') }
      await expect.poll(() => hits.get(REPO) || 0, { timeout: 15000, message: '보이는 저장소의 변화가 관측되지 않았다' })
        .toBeGreaterThan(0);
      await nextFrames(page, 2);
      for (const p of others) {
        expect(hits.get(p) || 0, `보이지 않는 저장소 ${p} 가 관측됐다`).toBe(0);
      }
    });
});

/**
 * 묶음 DSP — **Repo 창 사이드의 기본과 기억** (FR-DSP-1·2·1d).
 *
 * 이 파일이 세운 통합 창의 사이드가 무엇을 처음 보이고 무엇을 기억하는가다.
 *
 * `TEST-7` 로 `ux-batch6` 에서 옮겨 왔다 — 납품 묶음이 아니라 **이 기능**이
 * 주제인 자리다. 단정은 옮기면서 바꾸지 않았다.
 */

const B6FX = tmpPath('otter-b6-repo-tab-' + process.pid);
test.beforeAll(() => { gitFixture(B6FX) });
test.afterAll(() => { cleanGitFixture(B6FX) });
const copyFx = makeCopyFx(B6FX);

// ── 묶음 T — 표시 ────────────────────────────────────

// V-DSP-5 (FR-DSP-1d): **관측이 뷰보다 먼저 와도** History 가 그 관측을 읽는다.
//
// FR-DSP-1 로 사이드 기본이 Changes 가 되면서 관측이 창을 여는 즉시 나가게 됐고,
// 그러면 뒤에 선 History 는 `paintStatus` 를 한 번도 받지 못한다 — 저장소가
// 그대로면 관측도 그대로라 다시 그릴 계기가 오지 않는다. 미커밋 행이 없는 채로
// 굳었다 (ubuntu 러너 실측: git-history H8 · git-menu N8·N11 · git-file-actions
// F10~F12 일곱 건).
test('V-DSP-5 (FR-DSP-1d): 첫 관측이 History 보다 먼저 와도 미커밋 행이 선다',
  async ({ page }) => {
    const repo = copyFx('basic', 'b6-late-view');
    await waitForInit(page);
    await page.evaluate((r: string) => (window as any).app.git.openGitWindow(r), repo);
    await page.waitForSelector('#sidebar .ed-side:visible', { timeout: 15000 });
    // 관측이 뷰보다 먼저 오는 순서를 일부러 만든다 — 사이드 Changes 에 첫 관측의 행이
    // 그려진 것이 "관측이 이미 왔다" 의 신호다 (`basic` 은 변경이 있다).
    await expect(page.locator('#sidebar .ed-side .git-view.git-changes .git-file').first())
      .toBeVisible({ timeout: 20000 });
    await page.evaluate(() => {
      const a = (window as any).app;
      a.testing.sbShowTab('git');
      a.gitPanel.selection.openView('history');
    });
    await expect(page.locator('#area .pn-body .git-view.git-history .git-hist-row.uncommitted'))
      .toHaveCount(1, { timeout: 15000 });
  });

