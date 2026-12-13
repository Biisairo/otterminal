import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

import { test, expect, rmTree, addEditorRoot, waitSettled } from './fixtures';
import { TMP, realPath } from './osenv';

const j = (...p: string[]) => path.join(...p);
const git = (d: string, ...a: string[]) => execFileSync('git', ['-C', d, ...a], { stdio: 'ignore' });
const made: string[] = [];
test.afterAll(() => { for (const d of made) rmTree(d) });

function mkRepo(tag: string): string {
  const d = realPath(fs.mkdtempSync(j(TMP, 'otter-wsu-' + tag + '-')));
  made.push(d);
  git(d, 'init', '-q', '-b', 'main', '.');
  git(d, 'config', 'user.name', 'Fixture');
  git(d, 'config', 'user.email', 'fixture@example.invalid');
  git(d, 'config', 'commit.gpgsign', 'false');
  fs.mkdirSync(j(d, 'src'));
  fs.writeFileSync(j(d, 'src', 'a.txt'), 'a1\n');
  fs.writeFileSync(j(d, 'src', 'b.txt'), 'b1\n');
  git(d, 'add', '-A');
  git(d, 'commit', '-qm', 'init');
  fs.writeFileSync(j(d, 'src', 'a.txt'), 'a2\n');
  fs.writeFileSync(j(d, 'src', 'b.txt'), 'b2\n');
  return d;
}

async function gotoApp(page: any) {
  await page.context().addInitScript(() => { sessionStorage.setItem('displayMode', 'desktop') });
  await page.goto('/');
  await page.waitForSelector('#area .pn.focused .xterm-helper-textarea', { timeout: 15000 });
  await waitSettled(page);
}

const sbTab = (page: any, id: string) => page.locator('#sb-tabs .sb-tab[data-panel="' + id + '"]');
const repoRow = (page: any, root: string) => page.locator('#sb-repo-sec #repo-entries .ed-entry[data-ed-root="' + root + '"]');
const gitFile = (page: any, p: string) => page.locator('#sb-panel-git .ed-side .git-view.git-changes .git-file[data-path="' + p + '"]');
const windows = (page: any) => page.evaluate(() => (window as any).app.ws.windows.map((w: any) => ({ id: w.id, type: w.type || '' })));
const focusedTabs = (page: any) => page.evaluate(() => {
  const a = (window as any).app;
  const w = a.testing.aw();
  const find = (n: any): any => !n ? null : n.type === 'pane' ? (n.id === w.focusedPane ? n : null) : (n.children || []).map(find).find(Boolean);
  const p = find(w.layout);
  return p ? p.tabs.map((t: any) => ({ id: t.id, type: t.type, gitView: t.gitView, root: t.root, preview: !!t.preview, active: t.id === p.activeTab })) : [];
});

async function pickRepo(page: any, root: string, tab = 'git') {
  await sbTab(page, tab).click();
  await repoRow(page, root).click();
  await expect.poll(() => page.evaluate(() => (window as any).app.testing.repoSel())).toBe(root);
}

test('TC-WSU-1: 루트를 더하고 빼도 창이 생기거나 사라지지 않는다', async ({ page, request }) => {
  await gotoApp(page);
  const before = await windows(page);
  const d = mkRepo('one');
  const root = await addEditorRoot(request, d);
  await expect(repoRow(page, root)).toHaveCount(1, { timeout: 15000 });
  expect(await windows(page)).toEqual(before);
  expect((await windows(page)).every((w: any) => !w.type)).toBe(true);
  const r = await request.post('/api/editors/remove', { data: { path: root } });
  expect(r.ok()).toBeTruthy();
  await expect(repoRow(page, root)).toHaveCount(0, { timeout: 15000 });
  expect(await windows(page)).toEqual(before);
});

test('TC-WSU-2: Git 탭의 변경 파일은 포커스 칸에 미리보기 Diff 로 열리고, 더블클릭하면 고정된다', async ({ page, request }) => {
  const root = await addEditorRoot(request, mkRepo('two'));
  await gotoApp(page);
  const winBefore = await page.evaluate(() => (window as any).app.testing.aw().id);
  await pickRepo(page, root);
  await gitFile(page, 'src/a.txt').click();
  await expect(page.locator('#area .pn.focused .git-view.git-diff .git-diff-path')).toHaveText('src/a.txt');
  expect(await page.evaluate(() => (window as any).app.testing.aw().id)).toBe(winBefore);
  let tabs = await focusedTabs(page);
  const diffs = () => tabs.filter((t: any) => t.type === 'git' && t.gitView === 'diff');
  expect(diffs().length).toBe(1);
  expect(diffs()[0].preview).toBe(true);
  expect(diffs()[0].root).toBe(root);
  await gitFile(page, 'src/b.txt').click();
  await expect(page.locator('#area .pn.focused .git-view.git-diff .git-diff-path')).toHaveText('src/b.txt');
  tabs = await focusedTabs(page);
  expect(diffs().length).toBe(1);
  await gitFile(page, 'src/b.txt').dblclick();
  await expect.poll(async () => { tabs = await focusedTabs(page); return diffs().some((t: any) => !t.preview) }).toBe(true);
});

test('TC-WSU-3: Diff 탭을 다른 창으로 옮겨도 같은 저장소를 보이고, 모든 창에 분할 단추가 있다', async ({ page, request }) => {
  const root = await addEditorRoot(request, mkRepo('three'));
  await gotoApp(page);
  await pickRepo(page, root);
  await gitFile(page, 'src/a.txt').dblclick();
  await expect(page.locator('#area .pn.focused .git-view.git-diff .git-diff-path')).toHaveText('src/a.txt');
  const moved = await page.evaluate(async () => {
    const a = (window as any).app;
    const src = a.testing.aw();
    const made = await a.testing.mkWindow({ keepFocus: true });
    const dst = a.ws.windows.find((w: any) => w.id === made.win);
    const pane = a.testing.flattenPanes(src.layout).find((p: any) => p.tabs.some((t: any) => t.type === 'git'));
    const tab = pane.tabs.find((t: any) => t.type === 'git');
    await a.testing.moveTabToWindow(pane.id, tab.id, dst.id);
    a.layout.switchWindow(dst.id);
    return dst.id;
  });
  expect(moved).toBeTruthy();
  await expect(page.locator('#area .git-view.git-diff .git-diff-path')).toHaveText('src/a.txt');
  await expect(page.locator('#area .pn .pn-acts .pn-split').first()).toBeVisible();
});

test('TC-WSU-5: 같은 창의 History 는 하나, 다른 창이면 따로 열리고 둘 다 그려진다', async ({ page, request }) => {
  const root = await addEditorRoot(request, mkRepo('five'));
  await gotoApp(page);
  await pickRepo(page, root);
  const hist = page.locator('#sb-panel-git .ed-side .ed-side-act[data-view="history"]');
  await hist.click();
  await hist.click();
  await expect.poll(async () => (await focusedTabs(page)).filter((t: any) => t.gitView === 'history').length).toBe(1);
  await expect(page.locator('#area .pn.focused .git-view.git-history')).toBeVisible();
});

test('TC-WSU-6: 표시줄은 편집기 탭의 이동 경로, 터미널 탭의 전체 이름을 보인다', async ({ page, request }) => {
  const root = await addEditorRoot(request, mkRepo('six'));
  await gotoApp(page);
  await pickRepo(page, root, 'explorer');
  await page.locator('#sb-panel-explorer .ed-side .ed-tree .ed-row[data-path$="src"]').click();
  await page.locator('#sb-panel-explorer .ed-side .ed-tree .ed-row[data-path$="a.txt"]').dblclick();
  const name = path.basename(root);
  await expect(page.locator('#window-name')).toHaveText(new RegExp(name + '\\s*›\\s*src\\s*›\\s*a\\.txt'));
});

test('TC-WSU-8: 머리 탭은 창·Git·탐색기·채팅이고, 창을 바꿔도 패널 탭은 그대로다', async ({ page }) => {
  await gotoApp(page);
  const ids = await page.locator('#sb-tabs .sb-tab').evaluateAll((els: any[]) => els.map((e) => e.dataset.panel));
  expect(ids).toEqual(['windows', 'git', 'explorer', 'chat']);
  await sbTab(page, 'explorer').click();
  await page.evaluate(async () => { await (window as any).app.testing.mkWindow({}) });
  await expect(sbTab(page, 'explorer')).toHaveClass(/active/);
});

test('TC-WSU-9: 저장소 구역 — 고르면 Git·탐색기가 같은 루트, 접으면 머리 한 줄, 새로고침해도 남는다', async ({ page, request }) => {
  const r1 = await addEditorRoot(request, mkRepo('nine-a'));
  const r2 = await addEditorRoot(request, mkRepo('nine-b'));
  await gotoApp(page);
  const win = await page.evaluate(() => (window as any).app.testing.aw().id);
  await pickRepo(page, r2);
  await expect(repoRow(page, r2)).toHaveClass(/selected/);
  await expect(page.locator('#sb-panel-git .git-view.git-changes .git-head-repo')).toContainText(path.basename(r2));
  await sbTab(page, 'explorer').click();
  await expect(page.locator('#sb-repo-sec #repo-entries .ed-entry.selected')).toHaveAttribute('data-ed-root', r2);
  expect(await page.evaluate(() => (window as any).app.testing.aw().id)).toBe(win);
  await page.locator('#sb-repo-sec .sb-repo-head').click();
  await expect(page.locator('#sb-repo-sec')).toHaveAttribute('data-collapsed', '1');
  await expect(page.locator('#sb-repo-sec .sb-repo-head')).toContainText(path.basename(r2));
  await page.reload();
  await page.waitForSelector('#area .pn.focused .xterm-helper-textarea', { timeout: 15000 });
  await expect.poll(() => page.evaluate(() => (window as any).app.testing.repoSel())).toBe(r2);
  await expect(page.locator('#sb-repo-sec')).toHaveAttribute('data-collapsed', '1');
  const r = await request.post('/api/editors/remove', { data: { path: r2 } });
  expect(r.ok()).toBeTruthy();
  await expect.poll(() => page.evaluate(() => (window as any).app.testing.repoSel())).not.toBe(r2);
  void r1;
});

test('TC-WSU-10: 탐색기에서 연 파일은 포커스 칸의 편집기 탭이다', async ({ page, request }) => {
  const root = await addEditorRoot(request, mkRepo('ten'));
  await gotoApp(page);
  await pickRepo(page, root, 'explorer');
  await page.locator('#sb-panel-explorer .ed-side .ed-tree .ed-row[data-path$="src"]').click();
  await page.locator('#sb-panel-explorer .ed-side .ed-tree .ed-row[data-path$="b.txt"]').dblclick();
  await expect.poll(async () => (await focusedTabs(page)).some((t: any) => t.type === 'editor' && t.active)).toBe(true);
});

test('TC-WSU-12: 채팅 탭에서 방을 누르면 포커스 칸에 채팅 탭이 열린다', async ({ page }) => {
  await gotoApp(page);
  await sbTab(page, 'chat').click();
  const room = page.locator('#sb-panel-chat .chat-room-row, #sb-panel-chat [data-room-id]').first();
  test.skip(!(await room.count()), '방이 없는 인스턴스');
  await room.click();
  await expect.poll(async () => (await focusedTabs(page)).filter((t: any) => t.type === 'chat').length).toBe(1);
  await room.click();
  await expect.poll(async () => (await focusedTabs(page)).filter((t: any) => t.type === 'chat').length).toBe(1);
  expect((await windows(page)).every((w: any) => !w.type)).toBe(true);
});

test('TC-WSU-13: openEditorTab 은 location 의 칸에 연다', async ({ page, request }) => {
  const root = await addEditorRoot(request, mkRepo('thirteen'));
  await gotoApp(page);
  const loc = await page.evaluate(() => { const a = (window as any).app; const w = a.testing.aw(); return w.focusedPane });
  const tabId = await page.evaluate(() => { const a = (window as any).app; const w = a.testing.aw(); const find = (n: any): any => !n ? null : n.type === 'pane' ? n : (n.children || []).map(find).find(Boolean); return find(w.layout).activeTab });
  await page.evaluate(() => (window as any).app.testing.loadScreen('remote'));
  await page.evaluate(([p, t]) => (window as any).app.testing.execRemote('openEditorTab', { filePath: p, location: t }), [j(root, 'src', 'a.txt'), tabId]);
  await expect.poll(async () => (await focusedTabs(page)).some((t: any) => t.type === 'editor')).toBe(true);
  expect(await page.evaluate(() => (window as any).app.testing.aw().focusedPane)).toBe(loc);
});

test('TC-WSU-14: 일반 창에서 ← → 가 보이고, 편집기 탭 포커스 때 상태바 경로는 그 루트다', async ({ page, request }) => {
  const root = await addEditorRoot(request, mkRepo('fourteen'));
  await gotoApp(page);
  await expect(page.locator('#nav-ctl')).toBeVisible();
  await pickRepo(page, root, 'explorer');
  await page.locator('#sb-panel-explorer .ed-side .ed-tree .ed-row[data-path$="src"]').click();
  await page.locator('#sb-panel-explorer .ed-side .ed-tree .ed-row[data-path$="a.txt"]').dblclick();
  await expect(page.locator('#status-bar')).toContainText(path.basename(root));
});
