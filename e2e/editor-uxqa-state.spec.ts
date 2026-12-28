import {
  chmodSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync,
} from 'fs';
import { join } from 'path';

import { Page } from '@playwright/test';

import { test, expect, rmTree, addEditorRoot, waitForInit, switchToEditorRoot, openExplorerSide } from './fixtures';
import { TMP, allowAgain, cssPath, denyRead, denyWrite, realPath, readIsDenied } from './osenv';

let BASE = '';
test.beforeAll(() => { BASE = realPath(mkdtempSync(join(TMP, 'otter-uqf-st-'))) });
test.afterAll(() => { rmTree(BASE) });

const text = (page: Page, key: string, params: Record<string, unknown> = {}) =>
  page.evaluate(([k, p]) => (window as any).t(k, p), [key, params] as const);

async function enter(page: Page, request: any, name: string, files: Record<string, string>) {
  const dir = join(BASE, name);
  mkdirSync(dir, { recursive: true });
  for (const [f, body] of Object.entries(files)) writeFileSync(join(dir, f), body);
  const root = await addEditorRoot(request, dir);
  await waitForInit(page);
  await switchToEditorRoot(page, root);
  return root;
}

const openPath = (page: Page, path: string) =>
  page.evaluate((p) => { void (window as any).app.testing.edOpenFile(p, { pin: true }) }, path);
const content = (page: Page) => page.locator('.file-editor.vis .cm-content').first();
const errorBox = (page: Page) => page.locator('.file-editor.vis .fe-error').first();
const externBar = (page: Page) => page.locator('.file-editor.vis .fe-extern').first();
const tabLabel = (page: Page, name: string) => page.locator('.pn-tab .pn-tab-label', { hasText: name }).first();

async function openFile(page: Page, path: string) {
  await openPath(page, path);
  await expect(content(page)).toBeVisible({ timeout: 30000 });
}

async function typeAtStart(page: Page, s: string) {
  await content(page).click();
  await page.evaluate(() => { const w = window as any; w.edT.setCursor(w.edT.of(w.app.testing.edActiveEditor()), 1, 1) });
  await page.keyboard.type(s);
}

test.describe('FR-UQF-51 — 읽기 전용 파일', () => {
  test('UQF-51: 열 때 상태바에 보이고, 저장은 물은 뒤에만 덮어쓴다', async ({ page, request }) => {
    const root = await enter(page, request, 'ro', { 'ro.txt': 'one\n', 'rw.txt': 'two\n' });
    const f = join(root, 'ro.txt');
    chmodSync(f, 0o444);
    await openFile(page, f);
    const mark = await text(page, 'editor.enc_readonly');
    await expect(page.locator('.sb-enc')).toContainText(mark);
    await typeAtStart(page, 'AA');
    await page.keyboard.press('ControlOrMeta+KeyS');
    const ask = page.locator('.fe-readonly');
    await expect(ask).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(ask).toHaveCount(0);
    expect(readFileSync(f, 'utf8')).toBe('one\n');
    await expect(tabLabel(page, 'ro.txt')).toContainText('●');
    await content(page).click();
    await page.keyboard.press('ControlOrMeta+KeyS');
    await page.locator('.fe-readonly-go').click();
    await expect.poll(() => readFileSync(f, 'utf8')).toBe('AAone\n');
    expect(statSync(f).mode & 0o777).toBe(0o444);
    await openFile(page, join(root, 'rw.txt'));
    await expect(page.locator('.sb-enc')).not.toContainText(mark);
  });
});

test.describe('FR-UQF-52 — 못 여는 파일', () => {
  test('UQF-52: 까닭을 말하고, 파일이 생기면 스스로 연다', async ({ page, request }) => {
    const root = await enter(page, request, 'gone', { 'keep.txt': 'k\n' });
    const f = join(root, 'gone.txt');
    await openPath(page, f);
    await expect(errorBox(page)).toContainText(await text(page, 'editor.open_gone'), { timeout: 30000 });
    writeFileSync(f, 'BACK\n');
    await expect(content(page)).toContainText('BACK', { timeout: 15000 });
  });

  test('UQF-52: 권한이 없으면 그렇게 말하고, 다시 시도로 연다', async ({ page, request }) => {
    const root = await enter(page, request, 'denied', { 'locked.txt': 'SECRET\n' });
    const f = join(root, 'locked.txt');
    denyRead(f);
    await openPath(page, f);
    await expect(errorBox(page)).toContainText(await text(page, 'editor.open_denied'), { timeout: 30000 });
    await errorBox(page).locator('button').click();
    await expect(errorBox(page)).toContainText(await text(page, 'editor.open_denied'));
    allowAgain(f, 0o644);
    if (await errorBox(page).isVisible()) await errorBox(page).locator('button').click({ timeout: 2000 }).catch(() => {});
    await expect(content(page)).toContainText('SECRET', { timeout: 15000 });
  });
});

test.describe('FR-UQF-54 — 읽을 수 없는 폴더', () => {
  test('UQF-54: 추가는 까닭과 함께 막힌다', async ({ page, request }) => {
    await enter(page, request, 'addhost', { 'a.txt': 'a\n' });
    const locked = join(BASE, 'addhost', 'locked');
    mkdirSync(locked);
    denyRead(locked);
    const denied = readIsDenied(locked);
    const r = await request.post('/api/editors/add', { data: { path: locked } });
    allowAgain(locked);
    test.skip(!denied, '이 계정은 읽기 거부를 지나친다');
    expect(r.status()).toBe(403);
    expect((await r.json()).code).toBe('permission_denied');
  });

  test('UQF-54: 추가한 뒤 읽을 수 없게 되어도 같은 물음을 되풀이하지 않는다', async ({ page, request }) => {
    const root = await enter(page, request, 'lost', { 'a.txt': 'a\n' });
    await request.post('/api/git/init', { data: { path: root } });
    let asks = 0;
    page.on('request', (q) => { if (q.url().includes('/api/git/actions')) asks++ });
    await page.route('**/api/git/actions**', (r) => r.fulfill({ status: 500, body: 'x', headers: { 'X-Error-Code': 'git_failed' } }));
    await page.evaluate(() => { const a = (window as any).app; a.editor.pane.edSetSide(a.tool.life.aw(), 'changes') });
    await expect.poll(() => asks, { timeout: 15000 }).toBeGreaterThan(0);
    // **예외 (`TEST-16`)**: 물음이 **되풀이되지 않음**을 잰다 — 기다릴 신호가 없다.
    await page.waitForTimeout(1500);
    const before = asks;
    // **예외 (`TEST-16`)**: 위와 같다.
    await page.waitForTimeout(3000);
    expect(asks - before).toBeLessThanOrEqual(1);
  });
});

test.describe('FR-UQF-54 — 갱신 실패의 까닭', () => {
  test('UQF-54: 읽을 수 없게 된 저장소는 권한이 까닭이라고 말한다', async ({ page, request }) => {
    const root = await enter(page, request, 'shut', { 'a.txt': 'a\n' });
    await request.post('/api/git/init', { data: { path: root } });
    denyRead(root);
    try {
      test.skip(!readIsDenied(root), '이 계정은 읽기 거부를 지나친다');
      await page.reload();
      await page.locator('.ed-win').first().waitFor({ timeout: 30000 });
      await page.evaluate(() => { const a = (window as any).app; a.editor.pane.edSetSide(a.tool.life.aw(), 'changes') });
      await expect(page.locator('.git-stale-note.vis').first()).toContainText(await text(page, 'why.permission_denied'), { timeout: 20000 });
    } finally {
      allowAgain(root);
    }
  });
});

test.describe('FR-UQF-55 — 심볼릭 링크', () => {
  test('UQF-55: 파일 링크는 열리고, 폴더·깨진 링크는 까닭을 말한다', async ({ page, request }) => {
    const root = await enter(page, request, 'links', { 'target.txt': 'THROUGH\n' });
    mkdirSync(join(root, 'folder'));
    symlinkSync('target.txt', join(root, 'lnk-file'));
    symlinkSync('folder', join(root, 'lnk-dir'));
    symlinkSync('nowhere', join(root, 'lnk-broken'));
    await openExplorerSide(page);
    const row = (n: string) => page.locator(`.ed-row[data-path="${cssPath(join(root, n))}"]`).first();
    await expect(row('lnk-broken')).toBeVisible({ timeout: 15000 });
    await row('lnk-dir').click();
    await expect(page.locator('.ed-op-err')).toContainText(await text(page, 'editor.link_dir_no'));
    await row('lnk-broken').click();
    await expect(page.locator('.ed-op-err')).toContainText(await text(page, 'editor.link_broken_no'));
    await row('lnk-file').click();
    await expect(content(page)).toContainText('THROUGH', { timeout: 30000 });
    await expect(page.locator('.ed-op-err')).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+KeyP');
    await page.keyboard.type('lnk');
    await expect(page.locator('.ed-find.vis')).toContainText('lnk-file');
    await expect(page.locator('.ed-find.vis')).not.toContainText('lnk-broken');
  });
});

test.describe('FR-UQF-56·57 — 밖에서 바뀌거나 지워진 파일', () => {
  test('UQF-56: 고치는 중에 밖에서 바뀌면 띠가 서고 차이를 보인다', async ({ page, request }) => {
    const root = await enter(page, request, 'ext', { 'c.txt': 'line1\nline2\n' });
    const f = join(root, 'c.txt');
    await openFile(page, f);
    await typeAtStart(page, 'MINE');
    await expect(externBar(page)).toHaveCount(0);
    writeFileSync(f, 'line1\nTHEIRS\n');
    await expect(externBar(page)).toBeVisible({ timeout: 15000 });
    await externBar(page).locator('button').first().click();
    const diff = page.locator('.fe-extern-diff');
    await expect(diff.locator('.cm-editor')).toHaveCount(2, { timeout: 30000 });
    await expect(diff).toContainText('THEIRS');
    await expect(diff).toContainText('MINEline1');
    await page.keyboard.press('Escape');
    await expect(diff).toHaveCount(0);
    await expect(content(page)).toContainText('MINEline1');
    await content(page).click();
    await page.keyboard.press('ControlOrMeta+KeyS');
    await page.locator('.fe-conflict-go').click();
    await expect.poll(() => readFileSync(f, 'utf8')).toBe('MINEline1\nline2\n');
    await expect(externBar(page)).toHaveCount(0);
  });

  test('UQF-56: 되돌려도 디스크와 다르면 수정 상태로 남고, 편집을 되살릴 수 있다', async ({ page, request }) => {
    const root = await enter(page, request, 'undo', { 'c.txt': 'base\n' });
    const f = join(root, 'c.txt');
    await openFile(page, f);
    await typeAtStart(page, 'X');
    writeFileSync(f, 'NEWDISK\n');
    await expect(externBar(page)).toBeVisible({ timeout: 15000 });
    await expect(externBar(page).locator('button')).toHaveCount(1);
    await content(page).click();
    await page.keyboard.press('ControlOrMeta+KeyZ');
    await expect(content(page)).toHaveText('base');
    await expect(tabLabel(page, 'c.txt')).toContainText('●');
    await expect(externBar(page)).toBeVisible();
    await page.keyboard.press('Control+KeyY');
    await expect(content(page)).toHaveText('Xbase');
    await page.keyboard.press('ControlOrMeta+KeyS');
    await page.locator('.fe-conflict-cancel').click();
    expect(readFileSync(f, 'utf8')).toBe('NEWDISK\n');
  });

  test('UQF-56: 편집한 내용이 디스크와 같아지면 수정 상태가 풀리고 저장이 충돌하지 않는다', async ({ page, request }) => {
    const root = await enter(page, request, 'same', { 'c.txt': 'base\n' });
    const f = join(root, 'c.txt');
    await openFile(page, f);
    await typeAtStart(page, 'X');
    writeFileSync(f, 'XYbase\n');
    await expect(externBar(page)).toBeVisible({ timeout: 15000 });
    await page.keyboard.type('Y');
    await expect(tabLabel(page, 'c.txt')).not.toContainText('●');
    await expect(externBar(page)).toHaveCount(0);
    await page.keyboard.type('Z');
    await page.keyboard.press('ControlOrMeta+KeyS');
    await expect.poll(() => readFileSync(f, 'utf8')).toBe('XYZbase\n');
    await expect(page.locator('.fe-conflict')).toHaveCount(0);
  });

  test('UQF-57: 지워지거나 이름이 바뀌면 탭이 말하고, 돌아오면 지운다', async ({ page, request }) => {
    const root = await enter(page, request, 'del', { 'd1.txt': 'one\n', 'd2.txt': 'two\n' });
    const f = join(root, 'd1.txt');
    const gone = await text(page, 'editor.tab_gone');
    await openFile(page, f);
    unlinkSync(f);
    await expect(tabLabel(page, 'd1.txt')).toContainText(gone, { timeout: 15000 });
    await expect(content(page)).toContainText('one');
    writeFileSync(f, 'again\n');
    await expect(tabLabel(page, 'd1.txt')).not.toContainText(gone, { timeout: 15000 });
    await expect(content(page)).toContainText('again');
    await typeAtStart(page, 'E');
    renameSync(f, join(root, 'moved.txt'));
    await expect(tabLabel(page, 'd1.txt')).toContainText(gone, { timeout: 15000 });
    await expect(tabLabel(page, 'd1.txt')).toContainText('●');
    await content(page).click();
    await page.keyboard.press('ControlOrMeta+KeyS');
    await expect.poll(() => { try { return readFileSync(f, 'utf8') } catch { return '' } }).toBe('Eagain\n');
    await expect(tabLabel(page, 'd1.txt')).not.toContainText(gone);
  });
});

test.describe('FR-UQF-62 — 실패의 까닭', () => {
  test('UQF-62: 쓸 수 없는 폴더의 저장은 권한이라고 말한다', async ({ page, request }) => {
    const root = await enter(page, request, 'why', { 'a.txt': 'a\n' });
    const f = join(root, 'a.txt');
    await openFile(page, f);
    await typeAtStart(page, 'Z');
    denyWrite(root);
    try {
      await page.keyboard.press('ControlOrMeta+KeyS');
      await expect(page.locator('.file-editor.vis .fe-note').first()).toContainText(await text(page, 'editor.save_why_denied'), { timeout: 10000 });
      expect(readFileSync(f, 'utf8')).toBe('a\n');
    } finally {
      allowAgain(root);
    }
  });

  test('UQF-62: 터미널의 edit 가 보낸 줄로 간다', async ({ page, request }) => {
    const root = await enter(page, request, 'line', { 'a.txt': Array.from({ length: 200 }, (_, i) => 'row ' + (i + 1)).join('\n') });
    const r = await request.post('/api/commands', { data: { action: 'openEditorTab', args: { name: 'a.txt', filePath: join(root, 'a.txt'), line: 150, col: 3 } } });
    expect(r.ok()).toBe(true);
    await expect(content(page)).toContainText('row 150', { timeout: 30000 });
    await expect.poll(() => page.evaluate(() => {
      const v = (window as any).app.testing.edActiveEditor();
      return v && v._view ? v._view.state.doc.lineAt(v._view.state.selection.main.head).number : 0;
    })).toBe(150);
  });

  test('UQF-62: 너무 긴 이름은 길다고 말한다', async ({ request, page }) => {
    const root = await enter(page, request, 'long', { 'a.txt': 'a\n' });
    const r = await request.post('/api/fs/create', { data: { root, parent: root, name: 'n'.repeat(300), dir: false } });
    expect((await r.json()).code).toBe('file_name_too_long');
    rmSync(join(root, 'a.txt'));
  });
});
