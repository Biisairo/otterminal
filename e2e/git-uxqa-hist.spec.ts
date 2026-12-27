import { execFileSync } from 'child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

import { Page } from '@playwright/test';

import { test, expect, waitForInit, openGit as fxOpenGit, openRowMenu, clickGitView, rmTree } from './fixtures';
import { TMP, realPath } from './osenv';

const dirs: string[] = [];
test.afterAll(() => { for (const d of dirs) rmTree(d) });

function git(dir: string, ...args: string[]) {
  return execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe', encoding: 'utf8' });
}

function tmpDir(tag: string) {
  const dir = realPath(mkdtempSync(join(TMP, 'otter-uqh-' + tag + '-')));
  dirs.push(dir);
  return dir;
}

function setUser(dir: string) {
  git(dir, 'config', 'user.name', 'Fixture');
  git(dir, 'config', 'user.email', 'fixture@example.invalid');
  git(dir, 'config', 'commit.gpgsign', 'false');
}

function put(dir: string, name: string, body: string) { writeFileSync(join(dir, name), body) }

function commit(dir: string, name: string, body: string, msg = 'add ' + name) {
  put(dir, name, body);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', msg);
}

function repoOnly(tag: string) {
  const dir = tmpDir(tag);
  git(dir, 'init', '-q', '-b', 'main', '.');
  setUser(dir);
  commit(dir, 'f.txt', 'base\n', 'init');
  return dir;
}

function pair(tag: string) {
  const repo = repoOnly(tag);
  const bare = join(tmpDir(tag + 'r'), 'origin.git');
  git(repo, 'init', '-q', '--bare', '-b', 'main', bare);
  git(repo, 'remote', 'add', 'origin', bare);
  git(repo, 'push', '-q', '-u', 'origin', 'main');
  const other = join(tmpDir(tag + 'o'), 'other');
  git(repo, 'clone', '-q', bare, other);
  setUser(other);
  return { repo, bare, other };
}

function diverged(tag: string) {
  const p = pair(tag);
  commit(p.other, 'theirs.txt', '1\n');
  git(p.other, 'push', '-q', 'origin', 'main');
  commit(p.repo, 'ours.txt', '1\n');
  return p;
}

const side = (page: Page) => page.locator('#area .ed-side .git-view.git-changes');
const view = (page: Page, name: string) => page.locator('#area .pn-body .git-view.git-' + name);
const confirmBox = (page: Page) => page.locator('#git-confirm .gc-box');
const choice = (page: Page) => page.locator('#git-choice .gch-box');
const item = (page: Page, id: string) => page.locator(`.git-menu .git-menu-item[data-id="${id}"]`);
const job = (page: Page) => side(page).locator('.git-job.vis');
const parents = (dir: string) => git(dir, 'log', '-1', '--pretty=%P').trim().split(' ').length;
const text = (dir: string, name: string) => readFileSync(join(dir, name), 'utf8');

async function open(page: Page, repo: string, name?: string) {
  await waitForInit(page);
  await fxOpenGit(page, repo);
  if (!name) return;
  await clickGitView(page, name);
  await expect(view(page, name)).toBeVisible({ timeout: 10000 });
}

async function remoteBtn(page: Page, kind: string, cls = 'btn') {
  const b = side(page).locator(`.git-remote-${cls}[data-remote="${kind}"]`);
  await expect(b).toBeEnabled({ timeout: 20000 });
  await b.click();
}

test.describe('FR-UQF-99 — 갈라진 브랜치의 Pull', () => {
  test('UQF-99: 설정이 없으면 Pull 단추가 merge 로 합친다', async ({ page }) => {
    const { repo } = diverged('99a');
    await open(page, repo);
    await remoteBtn(page, 'pull');
    await expect.poll(() => parents(repo), { timeout: 20000 }).toBe(2);
    expect(existsSync(join(repo, 'theirs.txt'))).toBe(true);
  });

  test('UQF-99: 옵션의 첫 선택지가 이름대로 merge 한다', async ({ page }) => {
    const { repo } = diverged('99b');
    git(repo, 'config', 'pull.rebase', 'true');
    await open(page, repo);
    await remoteBtn(page, 'pull', 'more');
    const box = page.locator('#git-remote-opts .gro-box');
    await expect(box).toContainText('merge (--no-rebase)');
    await box.locator('.gro-go').click();
    await expect.poll(() => parents(repo), { timeout: 20000 }).toBe(2);
  });

  test('UQF-99: 거절된 Push 뒤의 "가져와 merge" 가 합친다', async ({ page }) => {
    const { repo } = diverged('99c');
    await open(page, repo);
    await remoteBtn(page, 'push');
    const opt = job(page).locator('.git-job-opt[data-fix="fetch_merge"]');
    await expect(opt).toBeVisible({ timeout: 20000 });
    await expect(opt).not.toHaveAttribute('title', /[Pp]ush|푸시/);
    await opt.click();
    await expect.poll(() => parents(repo), { timeout: 20000 }).toBe(2);
  });

  test('UQF-99: fast-forward 만 허용한 저장소에서는 rebase·merge 를 고르게 한다', async ({ page }) => {
    const { repo } = diverged('99d');
    git(repo, 'config', 'pull.ff', 'only');
    await open(page, repo);
    await remoteBtn(page, 'pull');
    await expect(job(page).locator('.git-job-opt')).toHaveCount(2, { timeout: 20000 });
    await expect(job(page).locator('.git-job-opts-note')).toContainText('갈라졌습니다');
    await job(page).locator('.git-job-opt[data-fix="fetch_rebase"]').click();
    await expect.poll(() => git(repo, 'log', '--pretty=%s', '-2'), { timeout: 20000 })
      .toBe('add ours.txt\nadd theirs.txt\n');
  });
});

test.describe('FR-UQF-100 — 원격 제거의 확인창', () => {
  test('UQF-100: 잃는 것을 사실대로 세고, 명령이 원래대로 되돌린다', async ({ page }) => {
    const { repo } = pair('100');
    git(repo, 'branch', '-q', 'topic');
    git(repo, 'push', '-q', '-u', 'origin', 'topic');
    git(repo, 'branch', '-q', 'local-only');
    await open(page, repo, 'branches');
    await expect(view(page, 'branches').locator('.git-br-row[data-short="topic"]')).toBeVisible({ timeout: 20000 });
    await view(page, 'branches').locator('.git-rm-row[data-remote="origin"] .git-rm-del').click();
    const note = confirmBox(page).locator('.gc-hint-note');
    await expect(note).not.toContainText('refs/remotes 는 남습니다');
    await expect(note).toContainText('2개');
    const cmd = await confirmBox(page).locator('.gc-hint-cmd').textContent();
    await confirmBox(page).locator('.gc-go').click();
    await expect.poll(() => git(repo, 'remote').trim(), { timeout: 20000 }).toBe('');
    expect(git(repo, 'for-each-ref', 'refs/remotes').trim()).toBe('');
    execFileSync('sh', ['-c', cmd || 'false'], { stdio: 'pipe' });
    for (const b of ['main', 'topic']) {
      expect(git(repo, 'rev-parse', '--abbrev-ref', b + '@{u}').trim()).toBe('origin/' + b);
    }
  });

  test('UQF-100: 가린 자격증명은 직접 채우라고 말한다', async ({ page }) => {
    const repo = repoOnly('100b');
    git(repo, 'remote', 'add', 'creds', 'https://alice:sesame@example.invalid/x.git');
    await open(page, repo, 'branches');
    await view(page, 'branches').locator('.git-rm-row[data-remote="creds"] .git-rm-del').click({ timeout: 20000 });
    await expect(confirmBox(page).locator('.gc-hint-note')).toContainText('***');
    await expect(confirmBox(page)).not.toContainText('sesame');
  });
});

test.describe('FR-UQF-101 — 로컬과 원격 삭제', () => {
  test('UQF-101: 합쳐지지 않은 커밋 수를 말하고 다시 묻는다', async ({ page }) => {
    const { repo, bare } = pair('101');
    git(repo, 'checkout', '-q', '-b', 'topic');
    commit(repo, 'a.txt', '1\n');
    commit(repo, 'b.txt', '1\n');
    git(repo, 'push', '-q', '-u', 'origin', 'topic');
    git(repo, 'checkout', '-q', 'main');
    await open(page, repo, 'branches');
    const row = view(page, 'branches').locator('.git-br-row[data-short="topic"]');
    const ask = async () => {
      await openRowMenu(page, row);
      await item(page, 'delete-both').click();
      await confirmBox(page).locator('.gc-go').click();
      await expect(choice(page)).toContainText('2개', { timeout: 15000 });
    };
    await ask();
    await page.keyboard.press('Escape');
    await expect(choice(page)).toHaveCount(0);
    expect(git(repo, 'branch', '--list', 'topic').trim()).toBe('topic');
    expect(git(bare, 'branch', '--list', 'topic').trim()).toBe('topic');
    await ask();
    await choice(page).getByText('그래도 삭제 (-D)').click();
    await expect.poll(() => git(bare, 'branch', '--list', 'topic').trim(), { timeout: 20000 }).toBe('');
    expect(git(repo, 'branch', '--list', 'topic').trim()).toBe('');
  });
});

test.describe('FR-UQF-102 — Stash 미리보기', () => {
  test('UQF-102: 추적되지 않던 파일을 새 파일로 보이고 그 내용이 열린다', async ({ page }) => {
    const repo = repoOnly('102');
    put(repo, 'only.txt', 'only\n');
    git(repo, 'stash', 'push', '-q', '-u');
    put(repo, 'f.txt', 'changed\n');
    put(repo, 'new.txt', '새 파일의 내용\n');
    git(repo, 'stash', 'push', '-q', '-u');
    await open(page, repo, 'stash');
    const st = view(page, 'stash');
    await st.locator('.git-stash-row[data-index="1"]').click({ timeout: 20000 });
    await expect(st.locator('.git-stash-file')).toHaveCount(1, { timeout: 10000 });
    await expect(st.locator('.git-stash-file')).toHaveAttribute('data-path', 'only.txt');
    await st.locator('.git-stash-row[data-index="0"]').click();
    await expect(st.locator('.git-stash-file')).toHaveCount(2, { timeout: 10000 });
    const added = st.locator('.git-stash-file[data-path="new.txt"]');
    await expect(added.locator('.git-stash-file-st')).toHaveText('A');
    await added.click();
    await expect(view(page, 'diff')).toContainText('새 파일의 내용', { timeout: 20000 });
  });
});

test.describe('FR-UQF-103 — 시작하지 못한 Pop', () => {
  async function pop(page: Page, repo: string) {
    await open(page, repo, 'stash');
    const st = view(page, 'stash');
    await openRowMenu(page, st.locator('.git-stash-row[data-index="0"]'), { kind: 'stash' });
    await page.locator('.git-menu .git-menu-item').filter({ hasText: /^Pop$/ }).click();
    const note = st.locator('.git-stash-note-msg');
    await expect(note).not.toHaveText('', { timeout: 20000 });
    return note;
  }

  test('UQF-103: 덮일 변경이 막으면 그 파일을 말하고 충돌이라 하지 않는다', async ({ page }) => {
    const repo = repoOnly('103a');
    put(repo, 'f.txt', 'stashed\n');
    git(repo, 'stash', 'push', '-q');
    put(repo, 'f.txt', 'mine\n');
    const note = await pop(page, repo);
    await expect(note).toContainText('f.txt');
    await expect(note).not.toContainText('충돌');
    await expect(note).not.toContainText('drop');
    expect(text(repo, 'f.txt')).toBe('mine\n');
    expect(git(repo, 'stash', 'list').trim()).not.toBe('');
  });

  test('UQF-103: 새 파일이 막으면 반만 돌아온 것을 말한다', async ({ page }) => {
    const repo = repoOnly('103b');
    put(repo, 'f.txt', 'stashed\n');
    put(repo, 'new.txt', 'stashed\n');
    git(repo, 'stash', 'push', '-q', '-u');
    put(repo, 'new.txt', 'mine\n');
    const note = await pop(page, repo);
    await expect(note).toContainText('new.txt');
    await expect(note).toContainText('일부만');
    await expect(note).not.toContainText('충돌');
  });

  test('UQF-103: 진짜 충돌은 충돌이라 하고 drop 을 권하지 않는다', async ({ page }) => {
    const repo = repoOnly('103c');
    put(repo, 'f.txt', 'stashed\n');
    git(repo, 'stash', 'push', '-q');
    commit(repo, 'f.txt', 'mine\n');
    const note = await pop(page, repo);
    await expect(note).toContainText('충돌');
    await expect(note).not.toContainText('drop');
  });
});
