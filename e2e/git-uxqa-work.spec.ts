import { execFileSync, spawnSync } from 'child_process';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { join } from 'path';

import { Page } from '@playwright/test';

import { test, expect, waitForInit, openGit as fxOpenGit, openGitTab, openRowMenu, openSideMenu, clickRowAct, rmTree } from './fixtures';
import { TMP, isWin, realPath, cssPath } from './osenv';

const dirs: string[] = [];
test.afterAll(() => { for (const d of dirs) rmTree(d) });

function git(dir: string, ...args: string[]) {
  return execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe', encoding: 'utf8' });
}

function emptyRepo(tag: string) {
  const dir = realPath(mkdtempSync(join(TMP, 'otter-uqf-' + tag + '-')));
  dirs.push(dir);
  git(dir, 'init', '-q', '-b', 'main', '.');
  git(dir, 'config', 'user.name', 'Fixture');
  git(dir, 'config', 'user.email', 'fixture@example.invalid');
  git(dir, 'config', 'commit.gpgsign', 'false');
  git(dir, 'config', 'protocol.file.allow', 'always');
  return dir;
}

function put(dir: string, name: string, body: string) { writeFileSync(join(dir, name), body) }

function commitAll(dir: string, msg: string) {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', msg);
}

function repoWith(tag: string, body = 'base\n') {
  const dir = emptyRepo(tag);
  put(dir, 'f.txt', body);
  commitAll(dir, 'init');
  return dir;
}

function conflictedMerge(tag: string) {
  const dir = repoWith(tag);
  git(dir, 'checkout', '-q', '-b', 'side');
  put(dir, 'f.txt', 'side\n');
  git(dir, 'commit', '-qam', 'side');
  git(dir, 'checkout', '-q', 'main');
  put(dir, 'f.txt', 'main\n');
  git(dir, 'commit', '-qam', 'main');
  spawnSync('git', ['-C', dir, 'merge', 'side']);
  return dir;
}

const changes = (page: Page) => page.locator('#area .ed-side .git-view.git-changes');
const msg = (page: Page) => changes(page).locator('.git-commit-msg');
const btn = (page: Page) => changes(page).locator('.git-commit-btn');
const row = (page: Page, group: string, path: string) =>
  changes(page).locator(`.git-group[data-group="${group}"] .git-file[data-path="${cssPath(path)}"]`);
const confirmBox = (page: Page) => page.locator('#git-confirm .gc-box');
const head = (dir: string) => git(dir, 'log', '-1', '--pretty=%B').trim();

async function open(page: Page, repo: string) {
  await waitForInit(page);
  await fxOpenGit(page, repo);
  await expect(msg(page)).toBeEnabled({ timeout: 15000 });
}

async function commit(page: Page, text: string) {
  await msg(page).fill(text);
  await expect(btn(page)).toBeEnabled({ timeout: 20000 });
  await btn(page).click();
}

test.describe('FR-UQF-72 — # 으로 시작하는 줄', () => {
  for (const [name, text] of [
    ['제목과 본문', '#44 제목\n\n본문은 남는다\n#45 도 닫는다'],
    ['한 줄', '#42 버그 수정'],
  ]) {
    test(`UQF-72: 쓴 그대로 커밋된다 — ${name}`, async ({ page }) => {
      const repo = repoWith('72');
      put(repo, 'f.txt', 'x\n');
      git(repo, 'add', '-A');
      await open(page, repo);
      await commit(page, text);
      await expect.poll(() => head(repo), { timeout: 15000 }).toBe(text);
    });
  }
});

test.describe('FR-UQF-73 — 해결한 머지의 커밋', () => {
  for (const how of ['commit', 'continue']) {
    test(`UQF-73: ${how} 가 쓴 메시지로 머지를 끝낸다`, async ({ page }) => {
      const repo = conflictedMerge('73' + how);
      put(repo, 'f.txt', 'both\n');
      git(repo, 'add', '-A');
      await open(page, repo);
      const text = '머지한 까닭을 적는다';
      if (how === 'commit') await commit(page, text);
      else {
        await msg(page).fill(text);
        await changes(page).locator('.git-op-act[data-act="continue"]').click();
      }
      await expect.poll(() => head(repo), { timeout: 15000 }).toBe(text);
      expect(git(repo, 'log', '-1', '--pretty=%P').trim().split(' ')).toHaveLength(2);
      await expect(msg(page)).toHaveValue('');
      await expect(page.locator('.toast-host')).toContainText('커밋했습니다');
      await expect(page.locator('.git-undo-btn')).toHaveCount(0);
    });
  }

  test('UQF-73: 메시지가 없으면 Continue 는 git 의 기본 메시지로 끝낸다', async ({ page }) => {
    const repo = conflictedMerge('73d');
    put(repo, 'f.txt', 'both\n');
    git(repo, 'add', '-A');
    await open(page, repo);
    await changes(page).locator('.git-op-act[data-act="continue"]').click();
    await expect.poll(() => head(repo), { timeout: 15000 }).toContain("Merge branch 'side'");
  });
});

test('UQF-78: 저장소의 첫 커밋을 되돌리면 스테이지와 메시지가 돌아온다', async ({ page }) => {
  const repo = emptyRepo('78');
  put(repo, 'a.txt', 'a\n');
  git(repo, 'add', '-A');
  await open(page, repo);
  await commit(page, '첫 커밋');
  await page.locator('.git-undo-btn').click({ timeout: 15000 });
  await expect(msg(page)).toHaveValue('첫 커밋', { timeout: 10000 });
  expect(git(repo, 'status', '--porcelain').trim()).toBe('A  a.txt');
  expect(() => git(repo, 'rev-parse', '--verify', '-q', 'HEAD')).toThrow();
});

test.describe('FR-UQF-83 — 서브모듈 되돌리기', () => {
  function parent(tag: string) {
    const child = repoWith(tag + 'c');
    const dir = repoWith(tag);
    git(dir, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', child, 'sub');
    commitAll(dir, 'sub');
    appendFileSync(join(dir, 'sub', 'f.txt'), 'more\n');
    return dir;
  }

  test('UQF-83: 행의 되돌리기가 꺼지고 이유를 말한다', async ({ page }) => {
    const repo = parent('83');
    await open(page, repo);
    const b = row(page, 'working', 'sub').locator('.git-file-act[data-act="discard"]');
    await expect(b).toBeDisabled({ timeout: 15000 });
    await expect(b).toHaveAttribute('title', /submodule/);
  });

  test('UQF-83: 일괄 되돌리기는 서브모듈을 빼고 그 사실을 말한다', async ({ page }) => {
    const repo = parent('83b');
    put(repo, 'f.txt', 'x\n');
    await open(page, repo);
    await expect(row(page, 'working', 'sub')).toBeVisible({ timeout: 15000 });
    await changes(page).locator('.git-group[data-group="working"] .git-group-bulk[data-act="discard"]').click();
    await expect(confirmBox(page).locator('.gc-target')).toHaveText(['f.txt']);
    await expect(confirmBox(page).locator('.gc-hint-note')).toContainText('sub');
    await confirmBox(page).locator('.gc-go').click();
    await expect.poll(() => readFileSync(join(repo, 'f.txt'), 'utf8'), { timeout: 10000 }).toBe('base\n');
    expect(readFileSync(join(repo, 'sub', 'f.txt'), 'utf8')).toContain('more');
  });
});

test.describe('FR-UQF-71 — 많은 파일의 되돌리기 확인창', () => {
  async function openDiscard(page: Page, n: number, long: boolean) {
    const repo = repoWith('71');
    const sub = long ? 'packages/some-long-directory-name/src/components/feature' : '.';
    mkdirSync(join(repo, sub), { recursive: true });
    for (let i = 0; i < n; i++) put(repo, join(sub, `generated-file-name-${i}.txt`), 'x\n');
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, repo);
    await changes(page).locator('.git-group[data-group="working"] .git-group-bulk[data-act="discard"]').click();
    await expect(confirmBox(page)).toBeVisible({ timeout: 10000 });
  }

  test('UQF-71: 긴 경로 200개여도 목록과 두 단추가 보이고 명령은 줄어든다', async ({ page }) => {
    await openDiscard(page, 200, true);
    for (const c of ['.gc-go', '.gc-cancel', '.gc-actions']) {
      const b = (await confirmBox(page).locator(c).boundingBox())!;
      expect(b.y + b.height, c).toBeLessThanOrEqual(900);
    }
    expect((await confirmBox(page).locator('.gc-targets').boundingBox())!.height).toBeGreaterThan(150);
    await expect(confirmBox(page).locator('.gc-hint-cmd')).toHaveText('git stash push -u');
    await expect(confirmBox(page).locator('.gc-hint-note')).toContainText('고르지 않은 변경까지');
  });

  test('UQF-71: 적으면 고른 경로를 그대로 적는다', async ({ page }) => {
    await openDiscard(page, 3, false);
    await expect(confirmBox(page).locator('.gc-hint-cmd')).toContainText('git stash push -u -- ');
    await expect(confirmBox(page).locator('.gc-hint-cmd')).toContainText('generated-file-name-2.txt');
  });
});

test('UQF-95: 관측이 없는 저장소는 변경 수 대신 – 를 보인다', async ({ page, request }) => {
  const repo = repoWith('95');
  put(repo, 'f.txt', 'x\n');
  const r = await request.post('/api/git/repos/pin', { data: { path: repo } });
  expect(r.ok()).toBeTruthy();
  await page.route(/\/api\/git\/repos(\?|$)/, async (route) => {
    const response = await route.fetch();
    const { pinned } = await response.json();
    await route.fulfill({ response, json: { pinned: pinned.map((e: any) => ({ ...e, badge: null })) } });
  });
  await waitForInit(page);
  await openGitTab(page);
  const badge = page.locator(`#repo-entries .ed-entry[data-git-repo="${cssPath(repo)}"] .git-badge`);
  await expect(badge).toHaveText('–', { timeout: 15000 });
  await expect(badge).toHaveAttribute('title', '변경 수를 아직 모릅니다');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

const note = (page: Page) => changes(page).locator('.git-partial-note');
const jobCard = (page: Page) => changes(page).locator('.git-job[data-slot="index"]');
const opAct = (page: Page, a: string) => changes(page).locator(`.git-op-act[data-act="${a}"]`);

test('UQF-74: 충돌이 남으면 Continue 가 꺼지고 이유를 말하며, 해결하면 켜진다', async ({ page }) => {
  const repo = conflictedMerge('74');
  await open(page, repo);
  await expect(opAct(page, 'continue')).toBeDisabled({ timeout: 15000 });
  await expect(opAct(page, 'continue')).toHaveAttribute('title', /conflicted/);
  put(repo, 'f.txt', 'both\n');
  git(repo, 'add', '-A');
  await expect(opAct(page, 'continue')).toBeEnabled({ timeout: 20000 });
});

function hook(repo: string, body: string) {
  writeFileSync(join(repo, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\n' + body, { mode: 0o755 });
}

test('UQF-76·77: 커밋 실패는 한 번만 말하고, 다시 커밋해 성공하면 사라진다', async ({ page }) => {
  const repo = repoWith('76');
  put(repo, 'f.txt', 'x\n');
  git(repo, 'add', '-A');
  hook(repo, 'for i in 1 2 3 4 5 6 7 8 9 10 11 12; do echo "훅이 막았다 $i" >&2; done\nexit 1\n');
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, repo);
  await commit(page, '막히는 커밋');
  await expect(jobCard(page)).toContainText('훅이 막았다 12', { timeout: 15000 });
  await expect(changes(page).locator('.git-commit-why.err')).toBeVisible();
  await expect(changes(page).locator('.git-commit-why')).not.toContainText('훅이 막았다');
  await expect(note(page)).toBeHidden();
  await expect(jobCard(page).getByText('훅이 막았다 12').locator('visible=true')).toHaveCount(1);
  expect((await changes(page).locator('.git-files').boundingBox())!.height).toBeGreaterThanOrEqual(100);
  hook(repo, 'exit 0\n');
  await commit(page, '되는 커밋');
  await expect.poll(() => head(repo), { timeout: 15000 }).toBe('되는 커밋');
  await expect(changes(page).locator('.git-commit-why.err')).toHaveCount(0);
  await expect(note(page)).toBeHidden();
});

test('UQF-79: amend 를 되돌리면 amend 로 돌아가고 쓰던 초안이 남는다', async ({ page }) => {
  const repo = repoWith('79');
  await open(page, repo);
  await msg(page).fill('내가 쓰던 초안');
  const amend = changes(page).locator('.git-commit-amend input');
  await amend.check();
  await expect(msg(page)).toHaveValue('init', { timeout: 10000 });
  await commit(page, 'amend 제목');
  await page.locator('.git-undo-btn').click({ timeout: 15000 });
  await expect.poll(() => head(repo), { timeout: 10000 }).toBe('init');
  await expect(amend).toBeChecked();
  await expect(msg(page)).toHaveValue('amend 제목');
  await amend.uncheck();
  await expect(msg(page)).toHaveValue('내가 쓰던 초안');
});

test('UQF-86: 커밋 옵션 상자는 Esc 와 바깥 누르기로 닫히고 사이드 안에 든다', async ({ page }) => {
  await open(page, repoWith('86'));
  const more = changes(page).locator('.git-commit-more');
  const menu = changes(page).locator('.git-commit-menu');
  await expect(btn(page)).toBeDisabled();
  await expect(more).toHaveCSS('opacity', '1');
  await more.click();
  await expect(menu).toBeVisible();
  const [m, s] = [(await menu.boundingBox())!, (await changes(page).boundingBox())!];
  expect(m.x + m.width).toBeLessThanOrEqual(s.x + s.width);
  expect(m.x).toBeGreaterThanOrEqual(s.x);
  await menu.locator('input').first().check();
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(more).toBeFocused();
  await more.click();
  await expect(menu).toBeVisible();
  await changes(page).locator('.git-group[data-group="staged"] .git-group-head').click();
  await expect(menu).toBeHidden();
});

test('UQF-87: 추적 중인 파일을 .gitignore 에 넣으면 남는 까닭과 명령을 말한다', async ({ page }) => {
  const repo = repoWith('87');
  put(repo, 'f.txt', 'x\n');
  put(repo, 'new.log', 'x\n');
  await open(page, repo);
  const file = join(repo, '.gitignore');
  const ignore = async (p: string) => {
    await row(page, 'working', p).click({ button: 'right' });
    await page.locator('.git-menu').getByText('.gitignore 에 추가').click();
    await expect.poll(() => (existsSync(file) ? readFileSync(file, 'utf8') : ''), { timeout: 10000 }).toContain('/' + p);
  };
  await ignore('new.log');
  await expect(row(page, 'working', 'new.log')).toHaveCount(0, { timeout: 10000 });
  await expect(note(page)).toBeHidden();
  await ignore('f.txt');
  await expect(note(page)).toContainText('git rm --cached -- f.txt');
});

test('UQF-89: 일괄 언스테이지 직후의 확인창은 대상이 바뀌었다고 말하지 않는다', async ({ page }) => {
  const repo = repoWith('89');
  put(repo, 'f.txt', 'x\n');
  git(repo, 'add', '-A');
  await open(page, repo);
  await changes(page).locator('.git-group[data-group="staged"] .git-group-bulk').click();
  await expect(row(page, 'working', 'f.txt')).toBeVisible({ timeout: 10000 });
  await changes(page).locator('.git-group[data-group="working"] .git-group-bulk[data-act="discard"]').click();
  await expect(confirmBox(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!(window as any).app.gitPanel._lastSig), { timeout: 15000 }).toBe(true);
  await expect(page.locator('#git-confirm .gc-changed')).toBeHidden();
  git(repo, 'add', '-A');
  await expect(page.locator('#git-confirm .gc-changed')).toBeVisible({ timeout: 15000 });
});

test('UQF-92: 되돌리기 전에 다른 커밋이 생기면 그 사실을 말한다', async ({ page }) => {
  const repo = repoWith('92');
  put(repo, 'f.txt', 'x\n');
  git(repo, 'add', '-A');
  await open(page, repo);
  await commit(page, '화면 커밋');
  await expect(page.locator('.git-undo-btn')).toBeVisible({ timeout: 15000 });
  git(repo, 'commit', '-q', '--allow-empty', '-m', '터미널 커밋');
  await page.locator('.git-undo-btn').click();
  await expect(changes(page).locator('.git-commit-why')).toHaveText('그 사이 다른 커밋이 생겨 되돌리지 않았습니다', { timeout: 10000 });
  expect(head(repo)).toBe('터미널 커밋');
});

test('UQF-93: 리베이스 Skip 뒤 다음 충돌은 단계와 남은 수로 말한다', async ({ page }) => {
  const repo = repoWith('93');
  git(repo, 'checkout', '-q', '-b', 'feat');
  for (const n of ['one', 'two', 'three']) { put(repo, 'f.txt', n + '\n'); git(repo, 'commit', '-qam', n) }
  git(repo, 'checkout', '-q', 'main');
  put(repo, 'f.txt', 'main\n');
  git(repo, 'commit', '-qam', 'main');
  git(repo, 'checkout', '-q', 'feat');
  spawnSync('git', ['-C', repo, 'rebase', 'main']);
  await open(page, repo);
  await opAct(page, 'skip').click({ timeout: 15000 });
  await confirmBox(page).locator('.gc-go').click();
  await expect(note(page)).toContainText('(2/3)', { timeout: 20000 });
  await expect(note(page)).toContainText('남은 충돌 1개');
  await expect(note(page)).not.toContainText('실패');
  await expect(jobCard(page).locator('.git-job-state')).toHaveText('충돌로 멈춤');
  await expect(jobCard(page).locator('.git-job-fail')).toBeHidden();
  await expect(row(page, 'conflicts', 'f.txt')).toBeVisible();
});

test('UQF-94·97: 커밋에 성공하면 카드가 남지 않고 깨끗하다고 말한다', async ({ page }) => {
  const repo = repoWith('94');
  const clean = changes(page).locator('.git-clean-note');
  put(repo, 'f.txt', 'x\n');
  git(repo, 'add', '-A');
  await open(page, repo);
  await expect(row(page, 'staged', 'f.txt')).toBeVisible({ timeout: 10000 });
  await expect(clean).toBeHidden();
  await commit(page, '커밋');
  await expect(page.locator('.git-undo-btn')).toBeVisible({ timeout: 15000 });
  await expect(jobCard(page)).toBeHidden();
  await expect(clean).toHaveText('작업 트리가 깨끗합니다');
});

test('UQF-96: 서명자 칸에 쓴 값이 복사할 명령에 들어간다', async ({ page }) => {
  const repo = repoWith('96');
  git(repo, 'config', 'user.name', '');
  git(repo, 'config', 'user.email', '');
  put(repo, 'f.txt', 'x\n');
  git(repo, 'add', '-A');
  await open(page, repo);
  await msg(page).fill('m');
  const block = changes(page).locator('.git-preflight-block[data-code="identity_missing"]');
  await expect(block.locator('.git-preflight-copy')).toBeDisabled({ timeout: 15000 });
  await block.locator('input[data-key="user.name"]').fill("O'Neil 김");
  await block.locator('input[data-key="user.email"]').fill('me@example.invalid');
  await expect(block.locator('.git-preflight-copy')).toBeEnabled();
  const cmd = (await block.locator('.git-preflight-cmd').textContent())!;
  const home = mkdtempSync(join(TMP, 'otter-uqf-home-'));
  dirs.push(home);
  const env = { ...process.env, HOME: home, GIT_CONFIG_GLOBAL: join(home, '.gitconfig') };
  execFileSync('sh', ['-c', cmd], { env });
  expect(execFileSync('git', ['config', '--global', 'user.name'], { env, encoding: 'utf8' }).trim()).toBe("O'Neil 김");
  expect(execFileSync('git', ['config', '--global', 'user.email'], { env, encoding: 'utf8' }).trim()).toBe('me@example.invalid');
});

test('UQF-96: 명령이 없는 확인창에는 복구 수단 칸과 복사 단추가 없다', async ({ page }) => {
  const dir = realPath(mkdtempSync(join(TMP, 'otter-uqf-init-')));
  dirs.push(dir);
  await waitForInit(page);
  await page.evaluate((r) => (window as any).app.git.openGitWindow(r), dir);
  await page.locator('.git-init-btn').click({ timeout: 15000 });
  await expect(confirmBox(page)).toBeVisible();
  await expect(confirmBox(page).locator('.gc-copy-hint')).toBeHidden();
  await expect(confirmBox(page).locator('.gc-hint-label')).toBeHidden();
  await expect(confirmBox(page).locator('.gc-hint-cmd')).toBeHidden();
});

const diffEl = (page: Page, sel: string) => page.locator(`#area .ed-area .git-view.git-diff ${sel}`);

async function openRow(page: Page, group: string, path: string) {
  await row(page, group, path).click({ timeout: 15000 });
  await expect(diffEl(page, '.git-diff-path')).toHaveText(path, { timeout: 15000 });
}

async function bulk(page: Page, group: string, act: string) {
  const head = changes(page).locator(`.git-group[data-group="${group}"]`);
  await head.locator(`.git-group-bulk[data-act="${act}"]`).click({ timeout: 15000 });
}

test.describe('FR-UQF-75 — 충돌 행', () => {
  test('UQF-75: 기본 폭에서 이름이 보이고 행 가운데를 누르면 Diff 가 열린다', async ({ page }) => {
    const repo = conflictedMerge('75');
    await open(page, repo);
    const r = row(page, 'conflicts', 'f.txt');
    await expect(r).toBeVisible({ timeout: 15000 });
    await r.hover();
    const box = (await r.boundingBox())!;
    const name = (await r.locator('.git-file-path-name').boundingBox())!;
    const acts = (await r.locator('.git-file-act').first().boundingBox())!;
    expect(name.width).toBeGreaterThan(20);
    expect(name.x + name.width).toBeLessThanOrEqual(acts.x);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(diffEl(page, '.git-diff-path')).toHaveText('f.txt', { timeout: 15000 });
    await expect(confirmBox(page)).toHaveCount(0);
  });

  test('UQF-75: Ours·Theirs 는 … 메뉴에 있고 뜻을 말한다', async ({ page }) => {
    const repo = conflictedMerge('75m');
    await open(page, repo);
    await openSideMenu(page, row(page, 'conflicts', 'f.txt'));
    const item = (id: string) => page.locator(`.git-side-menu .ui-menu-item[data-id="${id}"]`);
    await expect(item('ours')).toHaveAttribute('title', /ours/);
    await expect(item('theirs')).toHaveAttribute('title', /theirs/);
    await item('theirs').click();
    await confirmBox(page).locator('.gc-go').click();
    await expect.poll(() => readFileSync(join(repo, 'f.txt'), 'utf8'), { timeout: 15000 }).toBe('side\n');
  });
});

test.describe('FR-UQF-80 — 돌아온 경로의 Diff', () => {
  test('UQF-80: 이름 변경을 스테이지했다 풀면 원본의 Diff 가 다시 보인다', async ({ page }) => {
    const repo = repoWith('80', Array.from({ length: 20 }, (_, i) => 'line ' + i).join('\n') + '\n');
    renameSync(join(repo, 'f.txt'), join(repo, 'g.txt'));
    await open(page, repo);
    await openRow(page, 'working', 'f.txt');
    await expect(diffEl(page, '.git-diff-cm')).toBeVisible({ timeout: 15000 });
    await bulk(page, 'working', 'stage');
    await expect(row(page, 'staged', 'g.txt')).toBeVisible({ timeout: 15000 });
    await expect(diffEl(page, '.git-diff-note')).toContainText('파일을 찾을 수 없습니다', { timeout: 15000 });
    await bulk(page, 'staged', 'unstage');
    await expect(row(page, 'working', 'f.txt')).toBeVisible({ timeout: 15000 });
    await expect(diffEl(page, '.git-diff-cm')).toBeVisible({ timeout: 10000 });
    await expect(diffEl(page, '.git-diff-note')).not.toContainText('파일을 찾을 수 없습니다');
  });

  test('UQF-80: 거부된 Diff 의 행을 다시 누르면 다시 받는다', async ({ page }) => {
    const repo = repoWith('80r');
    writeFileSync(join(repo, 'f.txt'), Buffer.from([0, 1, 2, 0, 3]));
    await open(page, repo);
    await openRow(page, 'working', 'f.txt');
    await expect(diffEl(page, '.git-diff-note')).toContainText('바이너리', { timeout: 15000 });
    put(repo, 'f.txt', 'y\n');
    await row(page, 'working', 'f.txt').click();
    await expect(diffEl(page, '.git-diff-cm')).toBeVisible({ timeout: 10000 });
  });
});

test.describe('FR-UQF-81 — 스테이지한 파일의 Diff', () => {
  test('UQF-81: 스테이지됐다고 말하고 그 Diff 로 간다', async ({ page }) => {
    const repo = repoWith('81');
    put(repo, 'f.txt', 'x\n');
    await open(page, repo);
    await openRow(page, 'working', 'f.txt');
    await expect(diffEl(page, '.git-diff-staged-go')).toBeHidden();
    await bulk(page, 'working', 'stage');
    await expect(diffEl(page, '.git-diff-gone')).toHaveText('스테이지됐습니다', { timeout: 15000 });
    const before = await diffEl(page, '.git-diff-axis').textContent();
    await diffEl(page, '.git-diff-staged-go').click();
    await expect(diffEl(page, '.git-diff-axis')).not.toHaveText(before!, { timeout: 10000 });
    await expect(diffEl(page, '.git-diff-gone')).not.toHaveClass(/vis/);
    await expect(diffEl(page, '.git-diff-path')).toHaveText('f.txt');
    git(repo, 'commit', '-qm', 'c');
    await expect(diffEl(page, '.git-diff-gone')).toHaveText('변경이 없습니다 — 커밋됐거나 되돌려졌습니다', { timeout: 15000 });
    await expect(diffEl(page, '.git-diff-staged-go')).toBeHidden();
  });
});

test.describe('FR-UQF-82 — 글이 같은 변경', () => {
  for (const [name, from, to, text] of [
    ['CRLF 로', 'a\nb\n', 'a\r\nb\r\n', '줄 끝이 바뀌었습니다 — LF → CRLF'],
    ['LF 로', 'a\r\nb\r\n', 'a\nb\n', '줄 끝이 바뀌었습니다 — CRLF → LF'],
    ['섞이게', 'a\nb\n', 'a\r\nb\n', '줄 끝이 바뀌었습니다 — LF → LF·CRLF 섞임'],
  ]) {
    test(`UQF-82: 줄 끝이 바뀌면 말한다 — ${name}`, async ({ page }) => {
      const repo = repoWith('82', from);
      git(repo, 'config', 'core.autocrlf', 'false');
      put(repo, 'f.txt', to);
      await open(page, repo);
      await openRow(page, 'working', 'f.txt');
      await expect(diffEl(page, '.git-diff-note')).toContainText(text, { timeout: 15000 });
    });
  }

  test('UQF-82: 줄 끝이 그대로면 말하지 않는다', async ({ page }) => {
    const repo = repoWith('82n', 'a\r\nb\r\n');
    git(repo, 'config', 'core.autocrlf', 'false');
    put(repo, 'f.txt', 'a\r\nc\r\n');
    await open(page, repo);
    await openRow(page, 'working', 'f.txt');
    await expect(diffEl(page, '.git-diff-side-mod .cm-changedLine').first()).toBeVisible({ timeout: 15000 });
    await expect(diffEl(page, '.git-diff-note')).not.toContainText('줄 끝');
  });

  test('UQF-82: 실행 권한만 바뀌면 모드를 말한다', async ({ page }) => {
    test.skip(isWin, 'Windows 의 파일에는 실행 권한이 없다');
    const repo = repoWith('82x');
    git(repo, 'config', 'core.fileMode', 'true');
    chmodSync(join(repo, 'f.txt'), 0o755);
    await open(page, repo);
    await openRow(page, 'working', 'f.txt');
    await expect(diffEl(page, '.git-diff-hunk-note')).toHaveText('파일 모드가 바뀌었습니다 — 100644 → 100755', { timeout: 15000 });
  });
});

test.describe('FR-UQF-84 — 충돌 표식', () => {
  async function resolve(page: Page, path: string) {
    const r = row(page, 'conflicts', path);
    await r.hover();
    await r.locator('.git-file-act[data-act="stage"]').click();
    await expect(confirmBox(page)).toBeVisible({ timeout: 10000 });
  }

  test('UQF-84: 표식이 남은 파일은 줄 번호와 함께 경고한다', async ({ page }) => {
    const repo = conflictedMerge('84');
    await open(page, repo);
    await expect(row(page, 'conflicts', 'f.txt')).toBeVisible({ timeout: 15000 });
    await resolve(page, 'f.txt');
    await expect(confirmBox(page)).toContainText('충돌 표식이 남아 있습니다');
    await expect(confirmBox(page).locator('.gc-target')).toHaveText('f.txt — 1, 5번째 줄');
  });

  test('UQF-84: 표식을 지운 파일은 경고하지 않는다', async ({ page }) => {
    const repo = conflictedMerge('84c');
    put(repo, 'f.txt', '제목\n=======\n본문\n');
    await open(page, repo);
    await expect(row(page, 'conflicts', 'f.txt')).toBeVisible({ timeout: 15000 });
    await resolve(page, 'f.txt');
    await expect(confirmBox(page)).not.toContainText('충돌 표식이 남아 있습니다');
    await expect(confirmBox(page).locator('.gc-target')).toHaveText('f.txt');
  });
});

test.describe('FR-UQF-85 — 변경 목록의 키보드', () => {
  async function three(page: Page, tag: string) {
    const repo = repoWith(tag);
    for (const n of ['a.txt', 'b.txt', 'c.txt']) put(repo, n, 'base\n');
    commitAll(repo, 'files');
    for (const n of ['a.txt', 'b.txt', 'c.txt']) put(repo, n, 'x\n');
    await open(page, repo);
    await expect(row(page, 'working', 'c.txt')).toBeVisible({ timeout: 15000 });
    await changes(page).locator('.git-group[data-group="working"] .git-group-bulk[data-act="discard"]').focus();
    await page.keyboard.press('Tab');
    return repo;
  }

  test('UQF-85: Tab 으로 들어가 화살표로 옮기고 Enter 로 연다', async ({ page }) => {
    await three(page, '85');
    await expect(row(page, 'working', 'a.txt')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(row(page, 'working', 'b.txt')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(diffEl(page, '.git-diff-path')).toHaveText('b.txt', { timeout: 15000 });
    await expect(row(page, 'working', 'b.txt')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space');
    await expect(row(page, 'working', 'c.txt')).toHaveClass(/\bsel\b/);
    await expect(row(page, 'working', 'b.txt')).toHaveClass(/\bsel\b/);
    await expect(row(page, 'working', 'c.txt')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(row(page, 'working', 'c.txt')).not.toHaveClass(/\bsel\b/);
  });

  test('UQF-85: 목록은 Tab 한 자리이고 단추에는 → 로 들어간다', async ({ page }) => {
    const repo = await three(page, '85b');
    await page.keyboard.press('Tab');
    await expect(changes(page).locator('.git-group-rows :focus')).toHaveCount(0);
    await page.keyboard.press('Shift+Tab');
    const a = row(page, 'working', 'a.txt');
    await expect(a).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(a.locator('.git-file-act[data-act="stage"]')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(a).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(row(page, 'staged', 'a.txt')).toBeVisible({ timeout: 15000 });
    expect(git(repo, 'diff', '--cached', '--name-only').trim()).toBe('a.txt');
    await expect(row(page, 'working', 'b.txt')).toBeFocused();
  });

  test('UQF-85: 관측이 행을 다시 그려도 포커스가 남는다', async ({ page }) => {
    const repo = await three(page, '85p');
    await page.keyboard.press('ArrowDown');
    const b = row(page, 'working', 'b.txt');
    await expect(b).toBeFocused();
    git(repo, 'add', 'b.txt');
    put(repo, 'b.txt', 'y\n');
    await expect(b).toHaveClass(/\bpartial\b/, { timeout: 15000 });
    await expect(b).toBeFocused();
  });

  test('UQF-85: 폴더는 → 로 펴고 ← 로 접는다', async ({ page }) => {
    const repo = repoWith('85t');
    mkdirSync(join(repo, 'dir'));
    for (const n of ['dir/a.txt', 'dir/b.txt']) put(repo, n, 'base\n');
    commitAll(repo, 'files');
    for (const n of ['dir/a.txt', 'dir/b.txt']) put(repo, n, 'x\n');
    await open(page, repo);
    await changes(page).locator('.git-files-mode[data-mode="tree"]').click();
    const d = changes(page).locator('.git-dir[data-dir="dir"]');
    await expect(d).toBeVisible({ timeout: 15000 });
    await changes(page).locator('.git-group[data-group="working"] .git-group-bulk[data-act="discard"]').focus();
    await page.keyboard.press('Tab');
    await expect(row(page, 'working', 'dir/a.txt')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(d).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(row(page, 'working', 'dir/a.txt')).toHaveCount(0);
    await expect(d).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(row(page, 'working', 'dir/a.txt')).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await expect(row(page, 'working', 'dir/a.txt')).toBeFocused();
  });
});

test.describe('FR-UQF-88 — 그림 겹쳐 보기', () => {
  const svg = (w: number, h: number, c: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${c}"/></svg>\n`;

  async function over(page: Page, tag: string) {
    const repo = repoWith(tag);
    put(repo, 'p.svg', svg(300, 200, 'red'));
    commitAll(repo, 'pic');
    put(repo, 'p.svg', svg(200, 100, 'blue'));
    put(repo, 'f.txt', 'x\n');
    await open(page, repo);
    await openRow(page, 'working', 'p.svg');
    await expect(diffEl(page, '.git-diff-mode')).toBeVisible();
    await diffEl(page, '.git-diff-note-act').click({ timeout: 15000 });
    await diffEl(page, '.git-img-mode[data-mode="over"]').click();
    await expect(diffEl(page, '.git-img-diff.mode-over')).toBeVisible();
    return repo;
  }
  const cap = (page: Page, side: string) => diffEl(page, `.git-img-cap[data-side="${side}"]`);
  const img = (page: Page, side: string) => diffEl(page, `.git-img-pane[data-side="${side}"] .git-img`);

  test('UQF-88: 두 이름과 크기가 한 줄에 서고 그림은 왼쪽 위로 맞는다', async ({ page }) => {
    await over(page, '88');
    await expect(cap(page, 'original')).toContainText('이전');
    await expect(cap(page, 'original')).toContainText('300×200');
    await expect(cap(page, 'modified')).toContainText('현재');
    await expect(cap(page, 'modified')).toContainText('200×100');
    const [c1, c2] = [(await cap(page, 'original').boundingBox())!, (await cap(page, 'modified').boundingBox())!];
    expect(c1.x + c1.width).toBeLessThanOrEqual(c2.x);
    const [a, b] = [(await img(page, 'original').boundingBox())!, (await img(page, 'modified').boundingBox())!];
    expect(Math.abs(a.x - b.x)).toBeLessThan(1);
    expect(Math.abs(a.y - b.y)).toBeLessThan(1);
    expect(a.y).toBeGreaterThanOrEqual(c1.y + c1.height);
    expect(a.width / b.width).toBeCloseTo(1.5, 1);
  });

  test('UQF-88: 투명도를 바꾸고, 다시 받아도 그 값이 남는다', async ({ page }) => {
    const repo = await over(page, '88r');
    const range = diffEl(page, '.git-img-alpha');
    const alpha = () => diffEl(page, '.git-img-pane[data-side="modified"]').evaluate((el) => Number(getComputedStyle(el).opacity));
    expect(await alpha()).toBeCloseTo(0.5, 2);
    await range.focus();
    await page.keyboard.press('End');
    await expect.poll(alpha).toBe(1);
    await page.keyboard.press('Home');
    await expect.poll(alpha).toBe(0);
    put(repo, 'p.svg', svg(240, 100, 'blue'));
    put(repo, 'new.txt', 'x\n');
    await expect(cap(page, 'modified')).toContainText('240×100', { timeout: 15000 });
    expect(await alpha()).toBe(0);
    await expect(range).toBeFocused();
    await expect(diffEl(page, '.git-diff-note')).toBeHidden();
  });

  test('UQF-88: 그림일 때 글 보기 단추를 숨기고, 글로 돌아오면 보인다', async ({ page }) => {
    await over(page, '88h');
    for (const c of ['.git-diff-mode', '.git-diff-ws', '.git-diff-fold']) await expect(diffEl(page, c)).toBeHidden();
    await expect(diffEl(page, '.git-diff-blame')).toBeVisible();
    await diffEl(page, '.git-img-as-text').click();
    for (const c of ['.git-diff-mode', '.git-diff-ws', '.git-diff-fold']) await expect(diffEl(page, c)).toBeVisible();
  });
});

test.describe('FR-UQF-90 — 섞인 영어', () => {
  test('UQF-90: 접힌 줄을 한국어로 말한다', async ({ page }) => {
    const lines = (e = '') => Array.from({ length: 40 }, (_, i) => (i === 20 && e) || 'row ' + i).join('\n') + '\n';
    const repo = repoWith('90', lines());
    put(repo, 'f.txt', lines('바뀜'));
    await open(page, repo);
    await openRow(page, 'working', 'f.txt');
    await diffEl(page, '.git-diff-fold input').check();
    await expect(diffEl(page, '.cm-collapsedLines').first()).toHaveText(/^변경 없는 줄 \d+개$/, { timeout: 15000 });
  });

  test('UQF-90: 한쪽으로 덮는 확인창은 어느 쪽인지 한국어로 말한다', async ({ page }) => {
    const repo = conflictedMerge('90s');
    await open(page, repo);
    const menu = await openSideMenu(page, row(page, 'conflicts', 'f.txt'));
    await menu.locator('.ui-menu-item[data-id="ours"]').click();
    await expect(confirmBox(page)).toContainText('현재 브랜치(ours)의 내용으로 덮습니다');
    await expect(confirmBox(page)).not.toContainText('Take');
  });

  test('UQF-90: 새 파일의 Blame 은 까닭을 말하고 다시 시도를 두지 않는다', async ({ page }) => {
    const repo = repoWith('90b');
    put(repo, 'q.txt', 'x\n');
    await open(page, repo);
    await expect(row(page, 'working', 'q.txt')).toBeVisible({ timeout: 15000 });
    const menu = await openRowMenu(page, row(page, 'working', 'q.txt'));
    await menu.locator('.ui-menu-item[data-id="blame"]').click();
    const n = diffEl(page, '.git-blame-note');
    await expect(n).toHaveText('아직 커밋한 적이 없는 파일이라 blame 을 볼 수 없습니다', { timeout: 15000 });
    await expect(diffEl(page, '.git-blame-retry')).toHaveCount(0);
  });
});

test.describe('FR-UQF-91 — 저장하지 않은 편집이 있는 파일의 되돌리기', () => {
  const state = (page: Page, path: string) => page.evaluate((p) => {
    const d = (window as any).app.editor.doc.edDocAt(p);
    return { dirty: d.dirty, text: d.buf.text(d.buf.doc) };
  }, path);

  async function edited(page: Page, tag: string) {
    const repo = repoWith(tag);
    put(repo, 'f.txt', 'disk\n');
    await open(page, repo);
    await openRow(page, 'working', 'f.txt');
    await diffEl(page, '.git-diff-side-mod .cm-content').click({ timeout: 15000 });
    await page.keyboard.type('EDIT');
    await expect.poll(async () => (await state(page, join(repo, 'f.txt'))).dirty).toBe(true);
    await clickRowAct(page, row(page, 'working', 'f.txt'), 'discard');
    await expect(confirmBox(page)).toBeVisible({ timeout: 10000 });
    return repo;
  }
  const check = (page: Page) => confirmBox(page).locator('.gc-check');

  test('UQF-91: 고르면 편집도 버리고 디스크의 내용이 된다', async ({ page }) => {
    const repo = await edited(page, '91');
    await expect(check(page)).toContainText('저장하지 않은 편집도 버립니다');
    await expect(check(page).locator('input')).not.toBeChecked();
    await check(page).locator('input').check();
    await confirmBox(page).locator('.gc-go').click();
    await expect.poll(() => state(page, join(repo, 'f.txt')), { timeout: 15000 }).toEqual({ dirty: false, text: 'base\n' });
    expect(readFileSync(join(repo, 'f.txt'), 'utf8')).toBe('base\n');
  });

  test('UQF-91: 고르지 않으면 편집이 남는다', async ({ page }) => {
    const repo = await edited(page, '91k');
    await confirmBox(page).locator('.gc-go').click();
    await expect.poll(() => readFileSync(join(repo, 'f.txt'), 'utf8'), { timeout: 15000 }).toBe('base\n');
    await expect(confirmBox(page)).toHaveCount(0);
    const s = await state(page, join(repo, 'f.txt'));
    expect(s.dirty).toBe(true);
    expect(s.text).toContain('EDIT');
  });

  test('UQF-91: 저장하지 않은 편집이 없으면 묻지 않는다', async ({ page }) => {
    const repo = repoWith('91n');
    put(repo, 'f.txt', 'disk\n');
    await open(page, repo);
    await expect(row(page, 'working', 'f.txt')).toBeVisible({ timeout: 15000 });
    await clickRowAct(page, row(page, 'working', 'f.txt'), 'discard');
    await expect(confirmBox(page)).toBeVisible({ timeout: 10000 });
    await expect(check(page)).toHaveCount(0);
  });
});
