import { execFileSync, spawnSync } from 'child_process';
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

  test('UQF-100: 되살릴 명령은 주소의 셸 문법을 실행하지 않는다', async ({ page }) => {
    const repo = repoOnly('100c');
    git(repo, 'remote', 'add', 'odd', 'https://example.invalid/$(id);x');
    await open(page, repo, 'branches');
    await view(page, 'branches').locator('.git-rm-row[data-remote="odd"] .git-rm-del').click({ timeout: 20000 });
    await expect(confirmBox(page).locator('.gc-hint-cmd')).toContainText("remote add odd 'https://example.invalid/$(id);x'");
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

test.describe('FR-UQF-105·120 — 콘솔의 기록', () => {
  test('UQF-105: 밀려난 뒤에는 실행한 적이 없다고 하지 않는다', async ({ page }) => {
    const repo = repoOnly('105');
    const other = repoOnly('105o');
    await open(page, repo, 'console');
    const note = view(page, 'console').locator('.git-con-note');
    await expect(note).toBeVisible({ timeout: 20000 });
    await page.evaluate(async (r: string) => {
      const one = () => fetch('/api/git/log?limit=1&repo=' + encodeURIComponent(r)).then((x) => x.text());
      for (let i = 0; i < 65; i++) await Promise.all(Array.from({ length: 8 }, one));
    }, other);
    await page.evaluate(() => (window as any).app.gitPanel._consoleView.reload());
    await expect(note).toContainText('오래된 기록은 지워', { timeout: 20000 });
    await expect(note).not.toContainText('아직');
  });

  test('UQF-120: 서브모듈 Sync 가 기본 목록에 나온다', async ({ page }) => {
    const { repo } = withSubmodule('120');
    await open(page, repo, 'submodules');
    await view(page, 'submodules').locator('.git-sub-row .git-sub-act[data-act="sync"]').click({ timeout: 20000 });
    await confirmBox(page).locator('.gc-go').click();
    await expect(page.locator('#git-confirm')).toHaveCount(0, { timeout: 20000 });
    await clickGitView(page, 'console');
    await expect(view(page, 'console')).toContainText('submodule sync', { timeout: 20000 });
  });
});

function withSubmodule(tag: string) {
  const child = repoOnly(tag + 'c');
  const repo = repoOnly(tag);
  git(repo, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', child, 'sub');
  git(repo, 'commit', '-qam', 'sub');
  const inner = join(repo, 'sub');
  setUser(inner);
  return { repo, inner };
}

function manyCommits(tag: string, n: number) {
  const dir = repoOnly(tag);
  const lines: string[] = [];
  for (let i = 1; i <= n; i++) {
    const msg = 'commit ' + i;
    lines.push('commit refs/heads/main', 'committer F <f@example.invalid> ' + (1700000000 + i * 60) + ' +0000',
      'data ' + msg.length, msg);
    if (i === 1) lines.push('from refs/heads/main^0');
  }
  execFileSync('git', ['-C', dir, 'fast-import', '--quiet'], { input: lines.join('\n') + '\n' });
  git(dir, 'reset', '-q', '--hard');
  return dir;
}

test.describe('FR-UQF-106·107 — 리비전 검색', () => {
  const hist = (page: Page) => view(page, 'history');
  const rev = (page: Page) => hist(page).locator('.git-hist-rev');
  const find = (page: Page, q: string) => hist(page).locator('.git-hist-search').fill(q);

  test('UQF-106: 불러온 범위의 태그로 간다', async ({ page }) => {
    const repo = manyCommits('106a', 120);
    git(repo, 'tag', 'v2.0', 'main~60');
    await open(page, repo, 'history');
    await expect(hist(page).locator('.git-hist-loaded')).not.toHaveAttribute('data-n', '0', { timeout: 20000 });
    await find(page, 'v2.0');
    await expect(rev(page)).toContainText('commit 60', { timeout: 15000 });
    await rev(page).click();
    await expect(hist(page).locator('.git-hist-list')).toContainText('commit 60', { timeout: 15000 });
    await expect(hist(page).locator('.git-hist-list')).toContainText('commit 61');
    await expect(hist(page).locator('.git-hist-note')).not.toHaveClass(/vis/);
  });

  test('UQF-106: 먼 커밋은 그 커밋부터 보이고 전체로 돌아올 수 있다', async ({ page }) => {
    const repo = manyCommits('106b', 4000);
    const oid = git(repo, 'rev-parse', 'main~3500').trim();
    await open(page, repo, 'history');
    await expect(hist(page).locator('.git-hist-loaded')).not.toHaveAttribute('data-n', '0', { timeout: 20000 });
    await find(page, oid);
    await expect(rev(page)).toContainText('commit 500', { timeout: 15000 });
    await rev(page).click();
    await expect(hist(page).locator('.git-hist-list')).toContainText('commit 500', { timeout: 60000 });
    const note = hist(page).locator('.git-hist-note');
    await expect(note).toContainText('이 커밋부터');
    await note.locator('.git-hist-retry').click();
    await expect(hist(page).locator('.git-hist-list')).toContainText('commit 4000', { timeout: 20000 });
    await expect(note).not.toHaveClass(/vis/);
  });

  test('UQF-107: 같은 리비전을 다시 찾아도 결과 줄이 그대로 나온다', async ({ page }) => {
    const repo = repoOnly('107');
    git(repo, 'tag', 'v1');
    await open(page, repo, 'history');
    for (let i = 0; i < 2; i++) {
      await find(page, 'v1');
      await expect(rev(page)).toContainText('init', { timeout: 15000 });
      await find(page, '');
      await expect(rev(page)).not.toHaveClass(/vis/, { timeout: 15000 });
    }
  });
});

test.describe('FR-UQF-108·112 — 워크트리 행', () => {
  test('UQF-108: 기존 브랜치로 만든 워크트리를 바로 지울 수 있다', async ({ page }) => {
    const repo = repoOnly('108');
    git(repo, 'branch', 'dev');
    await open(page, repo, 'worktrees');
    const wt = view(page, 'worktrees');
    await wt.locator('.git-wt-add').click({ timeout: 20000 });
    await page.locator('.gwc-name').fill('w108');
    await page.locator('.gwc-ref').fill('dev');
    await expect(page.locator('.gwc-go')).toBeEnabled({ timeout: 15000 });
    await page.locator('.gwc-go').click();
    await expect(wt.locator('.git-wt-row')).toHaveCount(2, { timeout: 20000 });
    await expect(wt.locator('.git-wt-act[data-act="remove"]')).toBeEnabled({ timeout: 10000 });
    dirs.push(git(repo, 'worktree', 'list', '--porcelain').match(/worktree (.*w108.*)/)![1]);
  });

  test('UQF-112: 외부 워크트리를 지울 수 없다고 하지 않는다', async ({ page }) => {
    const repo = repoOnly('112');
    git(repo, 'worktree', 'add', '-q', '-b', 'ext', join(tmpDir('112w'), 'ext'));
    await open(page, repo, 'worktrees');
    const own = view(page, 'worktrees').locator('.git-wt-own[data-own="outside"]:not(:empty)');
    await expect(own).toHaveAttribute('title', /otterminal 밖/, { timeout: 20000 });
    await expect(own).not.toHaveAttribute('title', /지울 수 없/);
  });
});

test('UQF-117: 원격 경로가 틀리면 자격증명이 아니라 주소를 말한다', async ({ page }) => {
  const { repo } = pair('117');
  git(repo, 'remote', 'set-url', 'origin', join(tmpDir('117x'), 'none.git'));
  await open(page, repo);
  await remoteBtn(page, 'pull');
  await expect(job(page).locator('.git-job-reason')).toContainText('원격 저장소를 찾지 못했습니다', { timeout: 20000 });
  await expect(job(page).locator('.git-job-auth')).toBeHidden();
});

test('UQF-126: 서브모듈 Update 를 막은 파일을 말한다', async ({ page }) => {
  const { repo, inner } = withSubmodule('126');
  commit(inner, 'f.txt', 'inner\n');
  put(inner, 'f.txt', 'dirty\n');
  await open(page, repo, 'submodules');
  const sub = view(page, 'submodules');
  await sub.locator('.git-sub-row .git-sub-act[data-act="update"]').click({ timeout: 20000 });
  await confirmBox(page).locator('.gc-go').click();
  await expect(sub.locator('.git-sub-note')).toContainText('f.txt', { timeout: 20000 });
  expect(text(inner, 'f.txt')).toBe('dirty\n');
});

const hint = (page: Page) => confirmBox(page).locator('.gc-hint');
const targets = (page: Page) => confirmBox(page).locator('.gc-target');

function outsideWorktree(tag: string) {
  const repo = repoOnly(tag);
  commit(repo, '.gitignore', '.env\n');
  const wt = join(tmpDir(tag + 'w'), 'ext');
  git(repo, 'worktree', 'add', '-q', '-b', 'ext', wt);
  return { repo, wt };
}

async function removeWorktree(page: Page) {
  await view(page, 'worktrees').locator('.git-wt-row:not(.main) .git-wt-act[data-act="remove"]').click({ timeout: 20000 });
}

test.describe('FR-UQF-110·111·113 — 확인창이 잃을 것을 말한다', () => {
  test('UQF-110: 강제 checkout 은 사라질 파일을 세고 위험하다고 표시한다', async ({ page }) => {
    const repo = repoOnly('110a');
    commit(repo, 'g.txt', 'g\n');
    git(repo, 'branch', 'dev');
    put(repo, 'f.txt', 'edited\n');
    put(repo, 'g.txt', 'staged\n');
    git(repo, 'add', 'g.txt');
    put(repo, 'new.txt', 'new\n');
    await open(page, repo, 'branches');
    await expect(side(page).locator('.git-file')).toHaveCount(3, { timeout: 20000 });
    await page.evaluate(() => { void (window as any).GitBranches.checkout((window as any).app.gitPanel, 'dev') });
    await choice(page).locator('.gch-opt[data-opt="force"]').click();
    await expect(confirmBox(page)).not.toHaveClass(/soft/);
    await expect(targets(page)).toHaveText(['f.txt', 'g.txt']);
    await expect(confirmBox(page).locator('.gc-head')).toContainText('dev');
    await expect(hint(page)).toContainText('추적되지 않는 파일');
    await confirmBox(page).locator('.gc-go').click();
    await expect.poll(() => git(repo, 'branch', '--show-current').trim(), { timeout: 20000 }).toBe('dev');
    expect(text(repo, 'f.txt')).toBe('base\n');
    expect(existsSync(join(repo, 'new.txt'))).toBe(true);
  });

  test('UQF-110: reset --hard 는 사라질 파일과 빠질 커밋 수를 보인다', async ({ page }) => {
    const repo = repoOnly('110b');
    commit(repo, 'g.txt', 'g\n');
    const oid = git(repo, 'rev-parse', 'HEAD~1').trim();
    put(repo, 'f.txt', 'edited\n');
    await open(page, repo, 'history');
    await expect(side(page).locator('.git-file')).toHaveCount(1, { timeout: 20000 });
    await page.evaluate((o) => { void (window as any).GitCommitOps.reset((window as any).app.gitPanel, { oid: o, subject: 'init' }) }, oid);
    await page.locator('#git-reset input[value="hard"]').check();
    await page.locator('#git-reset .gco-go').click();
    await expect(targets(page)).toHaveText(['f.txt']);
    await expect(confirmBox(page).locator('.gc-head')).toContainText('init');
    await expect(hint(page)).toContainText('커밋 1개');
    await confirmBox(page).locator('.gc-cancel').click();
    expect(text(repo, 'f.txt')).toBe('edited\n');
  });

  test('UQF-113·110·111: 워크트리 제거는 무시된 파일과 저장하지 않은 변경을 보인다', async ({ page }) => {
    const { repo, wt } = outsideWorktree('113a');
    put(wt, '.env', 'SECRET=1\n');
    put(wt, 'f.txt', 'edited\n');
    put(wt, 'new.txt', 'new\n');
    await open(page, repo, 'worktrees');
    await removeWorktree(page);
    await expect(targets(page).filter({ hasText: '.env' })).toHaveCount(1, { timeout: 10000 });
    await expect(hint(page).locator('.gc-hint-label')).toHaveText('실행할 명령');
    await expect(hint(page).locator('.gc-hint-cmd')).toContainText('git worktree remove');
    await confirmBox(page).locator('.gc-go').click();
    await expect(confirmBox(page)).toHaveAttribute('data-action', 'worktree_remove_force', { timeout: 20000 });
    await expect(confirmBox(page)).not.toHaveClass(/soft/);
    for (const n of ['f.txt', 'new.txt', '.env']) await expect(targets(page).filter({ hasText: n })).toHaveCount(1);
    await confirmBox(page).locator('.gc-go').click();
    await expect.poll(() => existsSync(wt), { timeout: 20000 }).toBe(false);
  });

  test('UQF-113: 무시된 파일이 없으면 폴더만 보인다', async ({ page }) => {
    const { repo, wt } = outsideWorktree('113b');
    await open(page, repo, 'worktrees');
    await removeWorktree(page);
    await expect(confirmBox(page).locator('.gc-go')).toBeEnabled({ timeout: 10000 });
    await expect(targets(page)).toHaveText([wt]);
    await expect(confirmBox(page).locator('.gc-target-sect')).toHaveCount(0);
  });

  test('UQF-111: 되돌리는 명령이 있는 확인창은 그대로 복구 수단이라 한다', async ({ page }) => {
    const repo = repoOnly('111');
    git(repo, 'tag', 'v1');
    await open(page, repo, 'history');
    await page.evaluate(() => {
      const w = window as any;
      const it = w.GIT_MENUS.tag.find((x: any) => x.id === 'delete');
      void w.GitMenu._pick(it, { kind: 'tag', short: 'v1', name: 'refs/tags/v1', oid: 'x' });
    });
    await expect(hint(page).locator('.gc-hint-label')).toHaveText('복구 수단');
  });
});

test.describe('FR-UQF-114 — 진행 중 작업의 Skip·Abort', () => {
  function stoppedRebase(tag: string) {
    const repo = repoOnly(tag);
    git(repo, 'checkout', '-q', '-b', 'feat');
    commit(repo, 'f.txt', 'mine\n', 'my work');
    const mine = git(repo, 'rev-parse', 'HEAD').trim();
    git(repo, 'checkout', '-q', 'main');
    commit(repo, 'f.txt', 'theirs\n', 'their work');
    git(repo, 'checkout', '-q', 'feat');
    spawnSync('git', ['-C', repo, 'rebase', 'main']);
    return { repo, mine };
  }
  const act = (page: Page, a: string) => side(page).locator('.git-op-act[data-act="' + a + '"]');

  test('UQF-114: 빠질 커밋과 되살릴 명령을 보이고 묻는다', async ({ page }) => {
    const { repo, mine } = stoppedRebase('114a');
    await open(page, repo);
    await act(page, 'skip').click({ timeout: 20000 });
    await expect(targets(page)).toContainText(['my work']);
    await expect(hint(page).locator('.gc-hint-label')).toHaveText('복구 수단');
    const cmd = (await hint(page).locator('.gc-hint-cmd').textContent()) || '';
    expect(cmd).toBe('git cherry-pick ' + mine);
    await confirmBox(page).locator('.gc-cancel').click();
    expect(existsSync(join(repo, '.git', 'rebase-merge'))).toBe(true);
    await act(page, 'skip').click();
    await confirmBox(page).locator('.gc-go').click();
    await expect.poll(() => existsSync(join(repo, '.git', 'rebase-merge')), { timeout: 20000 }).toBe(false);
    expect(git(repo, 'log', '-1', '--pretty=%s').trim()).toBe('their work');
  });

  test('UQF-111: Abort 의 명령은 실행할 명령이다', async ({ page }) => {
    const { repo } = stoppedRebase('114b');
    await open(page, repo);
    await act(page, 'abort').click({ timeout: 20000 });
    await expect(hint(page).locator('.gc-hint-label')).toHaveText('실행할 명령');
    await expect(hint(page).locator('.gc-hint-cmd')).toHaveText('git rebase --abort');
  });
});

test.describe('FR-UQF-109 — 강제 push 의 확인창', () => {
  async function force(page: Page) {
    await remoteBtn(page, 'push');
    await job(page).locator('.git-job-opt[data-fix="force_with_lease"]').click({ timeout: 20000 });
  }

  test('UQF-109: 가져온 적 없는 원격 커밋의 실제 해시를 보인다', async ({ page }) => {
    const { repo, bare } = diverged('109a');
    const real = git(bare, 'rev-parse', 'main').trim();
    await open(page, repo);
    await force(page);
    await expect(hint(page).locator('.gc-hint-cmd')).toContainText(real, { timeout: 20000 });
    await expect(hint(page).locator('.gc-hint-cmd')).toContainText('fetch origin');
    await expect(hint(page).locator('.gc-hint-note')).toContainText('가져온 적이 없');
  });

  test('UQF-109: 아는 커밋이면 덮이는 수를 세고, 명령이 원격을 되살린다', async ({ page }) => {
    const { repo, bare } = diverged('109b');
    git(repo, 'fetch', '-q', 'origin');
    const real = git(bare, 'rev-parse', 'main').trim();
    await open(page, repo);
    await force(page);
    await expect(hint(page).locator('.gc-hint-note')).toContainText('커밋 1개', { timeout: 20000 });
    const cmd = (await hint(page).locator('.gc-hint-cmd').textContent()) || '';
    await confirmBox(page).locator('.gc-go').click();
    const mine = git(repo, 'rev-parse', 'HEAD').trim();
    await expect.poll(() => git(bare, 'rev-parse', 'main').trim(), { timeout: 20000 }).toBe(mine);
    execFileSync('sh', ['-c', cmd], { cwd: repo, stdio: 'pipe' });
    expect(git(bare, 'rev-parse', 'main').trim()).toBe(real);
  });

  test('UQF-109: 원격을 읽지 못하면 그 사실을 말하고 막지 않는다', async ({ page }) => {
    const { repo } = diverged('109c');
    await open(page, repo);
    await remoteBtn(page, 'push');
    const opt = job(page).locator('.git-job-opt[data-fix="force_with_lease"]');
    await expect(opt).toBeVisible({ timeout: 20000 });
    git(repo, 'remote', 'set-url', 'origin', join(tmpDir('109x'), 'none.git'));
    await opt.click();
    await expect(hint(page).locator('.gc-hint-note')).toContainText('읽지 못했습니다', { timeout: 20000 });
    await expect(confirmBox(page).locator('.gc-go')).toBeEnabled();
  });
});

test.describe('FR-UQF-115·116 — 충돌의 안내', () => {
  function clashing(tag: string) {
    const repo = repoOnly(tag);
    git(repo, 'checkout', '-q', '-b', 'feat');
    commit(repo, 'f.txt', 'mine\n', 'my work');
    git(repo, 'checkout', '-q', 'main');
    commit(repo, 'f.txt', 'theirs\n', 'their work');
    return repo;
  }
  const notes = (page: Page) => side(page).locator('.git-job-note.vis, .git-partial-note.vis').filter({ visible: true });
  const conflictRow = (page: Page) => side(page).locator('.git-group[data-group="conflicts"] .git-file');
  async function merge(page: Page) {
    await page.evaluate(() => { void (window as any).GitBranches._run((window as any).app.gitPanel, '/api/git/branch/merge', { ref: 'feat', mode: '' }) });
    await expect(conflictRow(page)).toHaveCount(1, { timeout: 20000 });
  }

  test('UQF-115: 터미널에서 병합을 그만두면 안내와 작업 칸이 걷힌다', async ({ page }) => {
    const repo = clashing('115a');
    await open(page, repo);
    await merge(page);
    await expect(notes(page)).toHaveCount(1);
    await expect(notes(page)).toContainText('Continue');
    git(repo, 'merge', '--abort');
    await expect(conflictRow(page)).toHaveCount(0, { timeout: 20000 });
    await expect(notes(page)).toHaveCount(0);
    await expect(job(page)).toHaveCount(0);
  });

  test('UQF-115: 충돌을 모두 스테이지하면 남았다고 하지 않는다', async ({ page }) => {
    const repo = clashing('115b');
    await open(page, repo);
    await merge(page);
    put(repo, 'f.txt', 'both\n');
    git(repo, 'add', 'f.txt');
    await expect(conflictRow(page)).toHaveCount(0, { timeout: 20000 });
    await expect(notes(page)).toHaveCount(0);
    await expect(side(page).locator('.git-op-act[data-act="continue"]')).toBeEnabled();
  });

  test('UQF-116: 체리픽 충돌은 원문을 되풀이하지 않고 충돌 파일을 화면에 둔다', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 700 });
    const repo = clashing('116');
    const oid = git(repo, 'rev-parse', 'feat').trim();
    await open(page, repo);
    await page.evaluate((o) => { void (window as any).GitCommitOps._send((window as any).app.gitPanel, '/api/git/cherry-pick', { oid: o }) }, oid);
    await expect(conflictRow(page)).toHaveCount(1, { timeout: 20000 });
    await expect(notes(page)).toHaveCount(1);
    await expect(side(page).getByText(/could not apply/).filter({ visible: true })).toHaveCount(0);
    await expect(conflictRow(page)).toBeInViewport({ ratio: 1 });
    await job(page).locator('.git-job-fold').click();
    await expect(job(page).locator('.git-job-log')).toContainText('could not apply');
  });
});

test('UQF-118: 앞섬과 뒤처짐이 함께 있어도 원격 단추가 사이드 안에 있다', async ({ page }) => {
  const { repo } = diverged('118');
  git(repo, 'fetch', '-q', 'origin');
  await open(page, repo);
  await expect(side(page).locator('.git-remote-n')).toHaveCount(2, { timeout: 20000 });
  const over = await side(page).evaluate((s) => {
    const right = s.getBoundingClientRect().right;
    return [...s.querySelectorAll('.git-head-remote button')].filter((b) => b.getBoundingClientRect().right > right).length;
  });
  expect(over).toBe(0);
  expect(await side(page).evaluate((s) => s.scrollWidth - s.clientWidth)).toBe(0);
});

test('UQF-119: 서브모듈 목록이 안쪽 커밋을 번번이 따라온다', async ({ page }) => {
  const { repo, inner } = withSubmodule('119');
  await open(page, repo, 'submodules');
  const row = view(page, 'submodules').locator('.git-sub-row');
  await expect(row).toHaveCount(1, { timeout: 20000 });
  for (const n of ['one', 'two']) {
    commit(inner, 'f.txt', n + '\n');
    await expect(row).toContainText(git(inner, 'rev-parse', 'HEAD').trim().slice(0, 7), { timeout: 20000 });
  }
});

test.describe('FR-UQF-122·124·125 — 기록의 필터·비교·키보드', () => {
  const hist = (page: Page) => view(page, 'history');
  const rows = (page: Page) => hist(page).locator('.git-hist-row:not(.uncommitted)');
  const filterBox = (page: Page, key: string) => page.locator('.git-hist-optsmenu .git-hist-f[data-f="' + key + '"]');

  test('UQF-122: 날짜만 받고, 빈 결과는 걸린 필터와 지우기를 보인다', async ({ page }) => {
    const repo = repoOnly('122a');
    await open(page, repo, 'history');
    await expect(rows(page)).toHaveCount(1, { timeout: 20000 });
    await hist(page).locator('.git-hist-opts').click();
    await expect(filterBox(page, 'since')).toHaveAttribute('type', 'date');
    await expect(filterBox(page, 'until')).toHaveAttribute('type', 'date');
    await filterBox(page, 'until').fill('2001-02-03');
    await page.locator('.git-hist-apply').click();
    const empty = hist(page).locator('.git-hist-empty');
    await expect(empty).toContainText('2001-02-03', { timeout: 15000 });
    await expect(empty).toContainText('까지');
    await empty.locator('button').click();
    await expect(rows(page)).toHaveCount(1, { timeout: 15000 });
    await expect(hist(page).locator('.git-hist-opts-badge')).toBeHidden();
  });

  test('UQF-122: 고른 날의 커밋은 처음부터 끝까지 든다', async ({ page }) => {
    const repo = repoOnly('122b');
    for (const at of ['00:00:01', '23:59:58'])
      execFileSync('git', ['-C', repo, 'commit', '-q', '--allow-empty', '-m', 'at ' + at],
        { env: { ...process.env, GIT_COMMITTER_DATE: '2031-05-06T' + at, GIT_AUTHOR_DATE: '2031-05-06T' + at } });
    await open(page, repo, 'history');
    await expect(rows(page)).toHaveCount(3, { timeout: 20000 });
    await hist(page).locator('.git-hist-opts').click();
    await filterBox(page, 'since').fill('2031-05-06');
    await filterBox(page, 'until').fill('2031-05-06');
    await page.locator('.git-hist-apply').click();
    await expect(rows(page)).toHaveCount(2, { timeout: 15000 });
  });

  test('UQF-124: 경로를 비우면 바뀐 파일에서 고르고, 머리는 두 커밋 비교라 한다', async ({ page }) => {
    const repo = repoOnly('124');
    commit(repo, 'a.txt', 'a\n');
    commit(repo, 'b.txt', 'b\n');
    const [to, , from] = git(repo, 'log', '--pretty=%H').trim().split('\n');
    await open(page, repo, 'history');
    await expect(rows(page)).toHaveCount(3, { timeout: 20000 });
    await page.evaluate(([f, o]) => {
      const w = window as any, p = w.app.gitPanel;
      w.GitCommitOps.mark(p, { oid: f, subject: 'init' });
      void w.GitCommitOps.compare(p, { oid: o, subject: 'add b.txt' });
    }, [from, to]);
    const go = page.locator('#git-compare .gco-go');
    await expect(go).toBeEnabled({ timeout: 10000 });
    await go.click();
    await expect(choice(page).locator('.gch-opt')).toContainText(['a.txt', 'b.txt']);
    await choice(page).getByText('b.txt').click();
    const diff = page.locator('#area .pn-body .git-view.git-diff.vis, #area .pn-body .git-view.vis:has(.git-diff-axis)').first();
    await expect(diff.locator('.git-diff-axis')).toHaveText('두 커밋 비교', { timeout: 15000 });
    await expect(diff).not.toContainText('부모');
  });

  test('UQF-124: 바뀐 파일이 없으면 그렇다고 한다', async ({ page }) => {
    const repo = repoOnly('124b');
    await open(page, repo, 'history');
    await page.evaluate((o) => { void (window as any).GitCommitOps.compare((window as any).app.gitPanel, { oid: o, subject: 'init' }) }, git(repo, 'rev-parse', 'HEAD').trim());
    await page.locator('#git-compare .gco-rev').fill('HEAD');
    await page.locator('#git-compare .gco-go').click({ timeout: 10000 });
    await expect(page.locator('#git-compare')).toContainText('바뀐 파일이 없습니다', { timeout: 10000 });
  });

  test('UQF-125: 화살표로 커밋을 훑고 Enter 로 펼친다', async ({ page }) => {
    const repo = manyCommits('125', 200);
    await open(page, repo, 'history');
    await expect(rows(page).first()).toContainText('commit 200', { timeout: 20000 });
    const at = () => page.evaluate(() => (document.activeElement?.querySelector('.git-hist-subject') as HTMLElement | null)?.innerText || '');
    await rows(page).first().focus();
    await page.keyboard.press('ArrowDown');
    expect(await at()).toBe('commit 199');
    await page.keyboard.press('Enter');
    await expect(hist(page).locator('.git-hist-detail')).toContainText('commit 199', { timeout: 15000 });
    expect(await at()).toBe('commit 199');
    await page.keyboard.press('Enter');
    await expect(hist(page).locator('.git-hist-detail')).toHaveCount(0);
    for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowDown');
    expect(await at()).toBe('commit 139');
    await expect(page.locator(':focus')).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Home');
    expect(await at()).toBe('commit 200');
    await page.keyboard.press('ArrowUp');
    expect(await at()).toBe('commit 200');
  });

  test('UQF-125: 누른 커밋에서 화살표가 이어진다', async ({ page }) => {
    const repo = manyCommits('125b', 30);
    await open(page, repo, 'history');
    await rows(page).filter({ hasText: 'commit 25' }).click({ timeout: 20000 });
    await expect(hist(page).locator('.git-hist-detail')).toContainText('commit 25', { timeout: 15000 });
    await page.keyboard.press('ArrowDown');
    await expect(page.locator(':focus .git-hist-subject')).toHaveText('commit 24');
  });
});

test.describe('FR-UQF-121 — 변경을 가진 채 브랜치를 옮긴다', () => {
  const toast = (page: Page) => page.locator('.toast').filter({ hasText: 'stash' });

  async function dirty(page: Page, tag: string, other: string) {
    const repo = repoOnly(tag);
    git(repo, 'checkout', '-q', '-b', 'dev');
    commit(repo, other, 'dev\n');
    git(repo, 'checkout', '-q', 'main');
    put(repo, 'f.txt', 'edited\n');
    await open(page, repo, 'branches');
    await expect(side(page).locator('.git-file')).toHaveCount(1, { timeout: 20000 });
    await page.evaluate(() => { void (window as any).GitBranches.checkout((window as any).app.gitPanel, 'dev') });
    await expect(choice(page)).toBeVisible({ timeout: 15000 });
    return repo;
  }
  const at = (repo: string) => git(repo, 'branch', '--show-current').trim();
  const opt = (page: Page, id: string) => choice(page).locator(`.gch-opt[data-opt="${id}"]`);

  test('UQF-121: 겹치지 않는 변경은 가지고 옮긴다', async ({ page }) => {
    const repo = await dirty(page, '121a', 'g.txt');
    await expect(opt(page, 'cancel')).toBeFocused();
    await opt(page, 'carry').click();
    await expect.poll(() => at(repo), { timeout: 20000 }).toBe('dev');
    expect(text(repo, 'f.txt')).toBe('edited\n');
    expect(git(repo, 'stash', 'list')).toBe('');
  });

  test('UQF-121: 덮일 변경이면 옮기지 않고 막은 파일을 말한다', async ({ page }) => {
    const repo = await dirty(page, '121b', 'f.txt');
    await opt(page, 'carry').click();
    await expect(job(page).locator('.git-job-fail')).toContainText('f.txt', { timeout: 20000 });
    expect(at(repo)).toBe('main');
    expect(text(repo, 'f.txt')).toBe('edited\n');
  });

  test('UQF-121: stash 에 넣고 옮겼다고 말하고 그 자리에서 꺼낸다', async ({ page }) => {
    const repo = await dirty(page, '121c', 'g.txt');
    await opt(page, 'stash').click();
    await expect(toast(page)).toBeVisible({ timeout: 20000 });
    expect(at(repo)).toBe('dev');
    expect(text(repo, 'f.txt')).toBe('base\n');
    await toast(page).getByRole('button', { name: '꺼내기' }).click();
    await expect.poll(() => text(repo, 'f.txt'), { timeout: 20000 }).toBe('edited\n');
    await expect.poll(() => spawnSync('git', ['-C', repo, 'rev-parse', '-q', '--verify', 'refs/stash']).status, { timeout: 20000 }).toBe(1);
    await expect(toast(page)).toHaveCount(0);
  });

  test('UQF-121: 꺼내다 부딪치면 stash 가 남았다고 말한다', async ({ page }) => {
    const repo = await dirty(page, '121d', 'f.txt');
    await opt(page, 'stash').click();
    await toast(page).getByRole('button', { name: '꺼내기' }).click({ timeout: 20000 });
    await expect(view(page, 'stash').locator('.git-stash-note')).toContainText('stash 를 남겨 두었습니다', { timeout: 20000 });
    expect(git(repo, 'stash', 'list')).not.toBe('');
  });

  test('UQF-121: 이름이 겹쳐 기존 브랜치로 옮겨도 옮겼다고 말한다', async ({ page }) => {
    const { repo } = pair('121e');
    git(repo, 'branch', 'dev');
    git(repo, 'push', '-q', 'origin', 'dev');
    put(repo, 'f.txt', 'edited\n');
    await open(page, repo, 'branches');
    await expect(side(page).locator('.git-file')).toHaveCount(1, { timeout: 20000 });
    await page.evaluate(() => { void (window as any).GitBranches.checkoutRemote((window as any).app.gitPanel, 'origin/dev') });
    await opt(page, 'stash').click({ timeout: 15000 });
    await expect(opt(page, 'checkout_existing')).toBeVisible({ timeout: 20000 });
    await expect(opt(page, 'checkout_existing')).not.toHaveClass(/danger/);
    await opt(page, 'checkout_existing').click();
    await expect.poll(() => at(repo), { timeout: 20000 }).toBe('dev');
    await expect(toast(page)).toContainText('옮겼습니다', { timeout: 20000 });
  });
});

test.describe('FR-UQF-123 — 원격이 없는 저장소', () => {
  const none = (page: Page) => side(page).locator('.git-remote-none');
  const btn = (page: Page, kind: string) => side(page).locator(`.git-remote-btn[data-remote="${kind}"]`);

  test('UQF-123: 원격 단추가 꺼지고, 이유를 말하고, 거기서 원격을 더한다', async ({ page }) => {
    const repo = repoOnly('123a');
    const bare = join(tmpDir('123ar'), 'origin.git');
    git(repo, 'init', '-q', '--bare', '-b', 'main', bare);
    await open(page, repo);
    await expect(none(page)).toBeVisible({ timeout: 20000 });
    for (const kind of ['fetch', 'pull', 'push']) {
      await expect(btn(page, kind)).toBeDisabled();
      await expect(btn(page, kind)).toHaveAttribute('title', /원격이 없습니다/);
    }
    await none(page).click();
    const box = page.locator('#git-remote-add .gra-box');
    await box.locator('.gra-name').fill('origin');
    await box.locator('.gra-url').fill(bare);
    await box.locator('.gra-go').click({ timeout: 15000 });
    await expect(btn(page, 'fetch')).toBeEnabled({ timeout: 20000 });
    await expect(none(page)).toHaveCount(0);
    expect(git(repo, 'remote').trim()).toBe('origin');
  });

  test('UQF-123: 터미널에서 원격을 더하고 지우면 단추가 따라온다', async ({ page }) => {
    const repo = repoOnly('123b');
    await open(page, repo);
    await expect(none(page)).toBeVisible({ timeout: 20000 });
    git(repo, 'remote', 'add', 'up', '/nowhere');
    await expect(btn(page, 'fetch')).toBeEnabled({ timeout: 20000 });
    await expect(none(page)).toHaveCount(0);
    git(repo, 'remote', 'remove', 'up');
    await expect(btn(page, 'fetch')).toBeDisabled({ timeout: 20000 });
  });

  test('UQF-123: 원격이 있으면 추가 단추가 없다', async ({ page }) => {
    const { repo } = pair('123c');
    await open(page, repo);
    await expect(btn(page, 'fetch')).toBeEnabled({ timeout: 20000 });
    await expect(none(page)).toHaveCount(0);
  });
});

test.describe('FR-UQF-127 — 문구와 표시', () => {
  const create = (page: Page) => page.locator('#git-br-create');
  const openCreate = (page: Page) => page.evaluate(() => { void (window as any).GitBranches.create((window as any).app.gitPanel) });

  test('UQF-127: 사유에 내부 코드가 없고, 빈 이름이면 단추가 이유를 말한다', async ({ page }) => {
    await open(page, repoOnly('127a'), 'branches');
    await openCreate(page);
    await expect(create(page).locator('.gbc-go')).toBeDisabled();
    await expect(create(page).locator('.gbc-go')).toHaveAttribute('title', '이름을 입력하세요');
    await create(page).locator('.gbc-name').fill('bad name');
    await expect(create(page).locator('.gbc-why')).toContainText('브랜치 이름으로 쓸 수 없습니다', { timeout: 15000 });
    await expect(create(page).locator('.gbc-why')).not.toContainText('ref_name_invalid');
  });

  test('UQF-127: 비어 있는 upstream 칸도 단추가 이유를 말한다', async ({ page }) => {
    await open(page, pair('127u').repo, 'branches');
    await page.evaluate(() => {
      const w = window as any;
      void new w.GitBranchUpstream(w.app.gitPanel, { short: 'main' })._show();
    });
    await expect(page.locator('#git-br-upstream .gbu-go')).toHaveAttribute('title', '대상 ref 를 적으세요', { timeout: 15000 });
    await expect(page.locator('#git-br-upstream .gbu-go')).toBeDisabled();
  });

  test('UQF-127: 이름 바꾸기는 열자마자 겹친다고 하지 않는다', async ({ page }) => {
    const repo = repoOnly('127b');
    git(repo, 'branch', 'dev');
    await open(page, repo, 'branches');
    await page.evaluate(() => { (window as any).GitBranches.rename((window as any).app.gitPanel, { short: 'dev' }) });
    const box = page.locator('#git-br-rename');
    await expect(box.locator('.gbr-go')).toHaveAttribute('title', /지금 이름/, { timeout: 15000 });
    await expect(box.locator('.gbr-go')).toBeDisabled();
    await expect(box.locator('.gbr-why')).toBeHidden();
    await box.locator('.gbr-name').fill('main');
    await expect(box.locator('.gbr-why')).toContainText('같은 이름이 이미 있습니다', { timeout: 15000 });
    await box.locator('.gbr-name').fill('dev2');
    await expect(box.locator('.gbr-go')).toBeEnabled({ timeout: 15000 });
  });

  test('UQF-127: 자기 동작 직후에 연 창은 대상이 바뀌었다고 하지 않는다', async ({ page }) => {
    const repo = repoOnly('127c');
    await open(page, repo, 'branches');
    await openCreate(page);
    await create(page).locator('.gbc-name').fill('dev');
    await create(page).locator('.gbc-go').click({ timeout: 15000 });
    await expect(create(page)).toHaveCount(0, { timeout: 15000 });
    await openCreate(page);
    await expect.poll(() => page.evaluate(() => !!(window as any).app.gitPanel._lastSig), { timeout: 15000 }).toBe(true);
    await expect(create(page).locator('.git-dialog-changed')).toBeHidden();
    git(repo, 'commit', '-q', '--allow-empty', '-m', 'outside');
    await expect(create(page).locator('.git-dialog-changed')).toBeVisible({ timeout: 15000 });
  });

  test('UQF-127: 만들었다는 안내는 경고색이 아니다', async ({ page }) => {
    const repo = repoOnly('127d');
    await open(page, repo, 'worktrees');
    await view(page, 'worktrees').locator('.git-wt-add').click({ timeout: 20000 });
    const box = page.locator('.git-dialog').filter({ has: page.locator('input[data-key="ref"]') });
    await box.locator('input[data-key="name"]').fill('wt1');
    await box.locator('input[data-key="ref"]').fill('main');
    await box.locator('input[data-key="newBranch"]').check();
    await box.locator('.git-dialog-go').click({ timeout: 15000 });
    const note = view(page, 'worktrees').locator('.git-wt-note');
    await expect(note).toContainText('만들었습니다', { timeout: 20000 });
    await expect(note).not.toHaveClass(/ui-notice-attn/);
  });

  test('UQF-127: 성공으로 끝난 작업 칸은 한 줄이다', async ({ page }) => {
    await open(page, pair('127e').repo);
    await remoteBtn(page, 'fetch');
    await expect(job(page).locator('.git-job-close')).toBeVisible({ timeout: 20000 });
    await expect(job(page)).toHaveClass(/log-collapsed/);
    const [bar, fold] = [(await job(page).boundingBox())!, (await job(page).locator('.git-job-fold').boundingBox())!];
    expect(bar.height).toBeLessThan(fold.height * 1.6);
    await job(page).locator('.git-job-fold').click();
    await expect(job(page).locator('.git-job-copy')).toBeVisible();
  });

  test('UQF-127: 커밋이 없는 저장소의 브랜치 뷰는 이름 탓을 하지 않는다', async ({ page }) => {
    const repo = tmpDir('127f');
    git(repo, 'init', '-q', '-b', 'main', '.');
    await open(page, repo, 'branches');
    await expect(view(page, 'branches').locator('.git-br-empty')).toContainText('첫 커밋', { timeout: 20000 });
    await view(page, 'branches').locator('input').first().fill('zzz');
    await expect(view(page, 'branches').locator('.git-br-empty')).toContainText('첫 커밋');
  });

  test('UQF-127: detached HEAD 의 커밋에 HEAD 표식이 있다', async ({ page }) => {
    const repo = repoOnly('127g');
    commit(repo, 'g.txt', 'g\n');
    git(repo, 'checkout', '-q', '--detach', 'HEAD~1');
    await open(page, repo, 'history');
    const mark = view(page, 'history').locator('.git-hist-row .git-hist-badge.detached');
    await expect(mark).toHaveText('HEAD', { timeout: 20000 });
    await expect(view(page, 'history').locator('.git-hist-row').filter({ has: page.locator('.git-hist-badge.detached') })).toContainText('init');
    git(repo, 'checkout', '-q', 'main');
    await expect(mark).toHaveCount(0, { timeout: 20000 });
  });
});

test.describe('열어 둔 Diff 가 바깥의 변화를 따라간다', () => {
  const diff = (page: Page, sel: string) => page.locator(`#area .ed-area .git-view.git-diff ${sel}`);
  const svg = (w: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="100"><rect width="${w}" height="100" fill="red"/></svg>\n`;

  async function openRow(page: Page, group: string, name: string) {
    await side(page).locator(`.git-group[data-group="${group}"] .git-file[data-path="${name}"]`).click({ timeout: 20000 });
    await expect(diff(page, '.git-diff-path')).toHaveText(name, { timeout: 15000 });
  }

  test('UQF-81: 언스테이지하면 작업 트리에 있다고 말하고 그 Diff 로 간다', async ({ page }) => {
    const repo = repoOnly('81u');
    put(repo, 'f.txt', 'x\n');
    git(repo, 'add', '-A');
    await open(page, repo);
    await openRow(page, 'staged', 'f.txt');
    const axis = (await diff(page, '.git-diff-axis').textContent())!;
    await side(page).locator('.git-group[data-group="staged"] .git-group-bulk').click();
    await expect(diff(page, '.git-diff-gone')).toContainText('작업 트리에 남아 있습니다', { timeout: 15000 });
    await diff(page, '.git-diff-staged-go').click();
    await expect(diff(page, '.git-diff-axis')).not.toHaveText(axis, { timeout: 15000 });
    await expect(diff(page, '.git-diff-gone')).not.toHaveClass(/vis/);
    git(repo, 'add', '-A');
    await expect(diff(page, '.git-diff-staged-go')).toHaveText('스테이지된 Diff 보기', { timeout: 15000 });
    await diff(page, '.git-diff-staged-go').click();
    await expect(diff(page, '.git-diff-axis')).toHaveText(axis, { timeout: 15000 });
    git(repo, 'commit', '-qm', 'c');
    await expect(diff(page, '.git-diff-gone')).toHaveText('변경이 없습니다 — 커밋됐거나 되돌려졌습니다', { timeout: 15000 });
  });

  test('이미 바뀐 그림이 또 바뀌어도 따라간다', async ({ page }) => {
    const repo = repoOnly('imgagain');
    commit(repo, 'p.svg', svg(300));
    put(repo, 'p.svg', svg(200));
    await open(page, repo);
    await openRow(page, 'working', 'p.svg');
    await diff(page, '.git-diff-note-act').click({ timeout: 15000 });
    const now = diff(page, '.git-img-pane[data-side="modified"] .git-img-meta');
    await expect(now).toContainText('200×100', { timeout: 15000 });
    put(repo, 'p.svg', svg(240));
    await expect(now).toContainText('240×100', { timeout: 20000 });
    put(repo, 'p.svg', svg(260));
    await expect(now).toContainText('260×100', { timeout: 20000 });
  });

  test('이미 바뀐 글 파일이 또 바뀌어도 따라간다', async ({ page }) => {
    const repo = repoOnly('txtagain');
    put(repo, 'f.txt', 'first\n');
    await open(page, repo);
    await openRow(page, 'working', 'f.txt');
    await expect(diff(page, '.git-diff-body')).toContainText('first', { timeout: 15000 });
    put(repo, 'f.txt', 'second\n');
    await expect(diff(page, '.git-diff-body')).toContainText('second', { timeout: 20000 });
  });
});
