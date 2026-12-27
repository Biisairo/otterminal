import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';

import { Page } from '@playwright/test';

import {
  test, expect, rmTree, addEditorRoot, waitForInit, switchToEditorRoot, openRowMenu, nextFrames,
} from './fixtures';
import { TMP, cssPath, isWin, realPath } from './osenv';

const KO = /[가-힣]/;
const EXE = isWin ? '.exe' : '';

let BASE = '';
test.beforeAll(() => { BASE = realPath(mkdtempSync(join(TMP, 'otter-uqf-po-'))) });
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

const content = (page: Page) => page.locator('.file-editor.vis .cm-content').first();
const note = (page: Page) => page.locator('.file-editor.vis .fe-note.vis').first();

async function openFile(page: Page, path: string) {
  await page.evaluate((p) => { void (window as any).app.testing.edOpenFile(p, { pin: true }) }, path);
  await expect(content(page)).toBeVisible({ timeout: 30000 });
  await expect.poll(() => page.evaluate(() => (window as any).app.testing.edActiveEditor()?.filePath || '')).toBe(path);
}

async function typeAtStart(page: Page, s: string) {
  await content(page).click();
  await page.evaluate(() => { const w = window as any; w.edT.setCursor(w.edT.of(w.app.testing.edActiveEditor()), 1, 1) });
  await page.keyboard.type(s);
}

const stubServers = (page: Page, servers: unknown[]) => page.route('**/api/lsp/status', (r) => r.fulfill({
  status: 200, contentType: 'application/json', body: JSON.stringify({ servers }),
}));

test.describe('FR-UQF-58 — 숨은 칸의 미니맵', () => {
  test('UQF-58: 고친 편집기를 두고 다른 창으로 가도 오류가 없고, 돌아오면 고친 내용이 그려진다', async ({ page, request }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) });
    await stubServers(page, []);
    const root = await enter(page, request, 'mini', { 'a.txt': Array.from({ length: 120 }, (_, i) => 'line ' + i).join('\n') + '\n' });
    await openFile(page, join(root, 'a.txt'));
    const canvas = page.locator('.file-editor.vis .cm-minimap-inner canvas').first();
    await expect(canvas).toBeVisible();
    const drawn = () => canvas.evaluate((c: HTMLCanvasElement) => {
      if (!c.width || !c.height) return 0;
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
      return n;
    });
    await expect.poll(drawn).toBeGreaterThan(0);
    const before = await drawn();
    for (let i = 0; i < 3; i++) {
      await content(page).click();
      await page.evaluate(() => {
        const w = window as any;
        w.edT.insert(w.edT.of(w.app.testing.edActiveEditor()), 1, 1, 'W'.repeat(40));
        w.app.layout.switchWindow(w.app.ws.windows.find((x: any) => x.type !== 'editor').id);
      });
      await expect(page.locator('.file-editor.vis')).toHaveCount(0);
      await nextFrames(page, 6);
      await switchToEditorRoot(page, root);
      await expect(canvas).toBeVisible();
    }
    await expect.poll(drawn).toBeGreaterThan(before);
    expect(errors.filter((e) => /drawImage|InvalidState/.test(e))).toEqual([]);
  });
});

test.describe('FR-UQF-66 — 작은 안내와 표시', () => {
  test('UQF-66: 파일을 열면 인코딩이 곧바로 상태바에 선다', async ({ page, request }) => {
    await stubServers(page, []);
    const root = await enter(page, request, 'enc', { 'a.txt': 'a\n', 'b.txt': 'b\n' });
    await openFile(page, join(root, 'a.txt'));
    await expect(page.locator('.sb-enc')).toContainText('UTF-8');
    const frames = await page.evaluate(async (p) => {
      const a = (window as any).app;
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      void a.testing.edOpenFile(p, { pin: true });
      for (;;) {
        const v = a.testing.edActiveEditor();
        if (v && v.filePath === p && v._view) break;
        await frame();
      }
      let n = 0;
      while (!/UTF-8/.test(document.querySelector('.sb-enc')?.textContent || '') && n < 600) { await frame(); n++ }
      return n;
    }, join(root, 'b.txt'));
    expect(frames).toBeLessThan(10);
  });

  test('UQF-66: 줄 끝이 섞인 파일을 저장하면 하나로 맞췄다고 한 번 알린다', async ({ page, request }) => {
    await stubServers(page, []);
    const root = await enter(page, request, 'eol', { 'mix.txt': 'a\r\nb\r\nc\n', 'lf.txt': 'a\nb\n' });
    const f = join(root, 'mix.txt');
    await openFile(page, f);
    await typeAtStart(page, 'X');
    await page.keyboard.press('ControlOrMeta+KeyS');
    await expect(note(page)).toHaveText(await text(page, 'editor.eol_unified', { eol: 'CRLF' }));
    expect(readFileSync(f, 'utf8')).toBe('Xa\r\nb\r\nc\r\n');
    await expect(note(page)).toHaveCount(0, { timeout: 15000 });
    await page.keyboard.type('Y');
    await page.keyboard.press('ControlOrMeta+KeyS');
    await expect.poll(() => readFileSync(f, 'utf8')).toBe('XYa\r\nb\r\nc\r\n');
    await expect(note(page)).toHaveCount(0);
    await openFile(page, join(root, 'lf.txt'));
    await typeAtStart(page, 'Z');
    await page.keyboard.press('ControlOrMeta+KeyS');
    await expect.poll(() => readFileSync(join(root, 'lf.txt'), 'utf8')).toBe('Za\nb\n');
    await expect(note(page)).toHaveCount(0);
  });

  test('UQF-66: 줄 번호가 아닌 것을 넣으면 무엇을 적을지 말한다', async ({ page, request }) => {
    await stubServers(page, []);
    const root = await enter(page, request, 'goto', { 'a.txt': 'a\nb\nc\n' });
    await openFile(page, join(root, 'a.txt'));
    await content(page).click();
    await page.keyboard.press('Control+KeyG');
    const box = page.locator('.fe-goto.vis .fe-goto-q');
    await box.fill('abc');
    await box.press('Enter');
    await expect(note(page)).toHaveText(await text(page, 'editor.goto_bad'));
    await expect(box).toBeFocused();
    await expect(box).toHaveAttribute('aria-invalid', 'true');
    await box.fill('2');
    await expect(box).not.toHaveAttribute('aria-invalid', 'true');
    await box.press('Enter');
    await expect(page.locator('.fe-goto.vis')).toHaveCount(0);
  });

  test('UQF-66: 언어 서버 제안은 언어 이름으로 말한다', async ({ page, request }) => {
    await stubServers(page, [{ pack: 'vscode-langservers', id: 'json', langs: ['json'], exts: ['.json'], found: false, canInstall: true }]);
    const root = await enter(page, request, 'offer', { 'a.json': '{}\n' });
    await openFile(page, join(root, 'a.json'));
    const msg = page.locator('.file-editor.vis .fe-offer-msg');
    await expect(msg).toContainText('JSON 언어 서버를 설치하면');
  });
});

test.describe('FR-UQF-66 — 모바일의 줄 번호 안내', () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true });

  test('UQF-66: 안내가 입력칸을 가리지 않는다', async ({ page, request }) => {
    await stubServers(page, []);
    const dir = join(BASE, 'gotom');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'a.txt'), 'a\nb\n');
    const root = await addEditorRoot(request, dir);
    await page.context().addInitScript(() => { sessionStorage.setItem('displayMode', 'mobile') });
    await page.goto('/');
    await page.waitForFunction(() => (window as any).app?.testing?.edWindows?.().length > 0);
    await switchToEditorRoot(page, root);
    await openFile(page, join(root, 'a.txt'));
    await content(page).click();
    await page.keyboard.press('Control+KeyG');
    const box = page.locator('.fe-goto.vis .fe-goto-q');
    await box.fill('abc');
    await box.press('Enter');
    await expect(note(page)).toBeVisible();
    const [b, n] = [await box.boundingBox(), await note(page).boundingBox()];
    expect(n!.y).toBeGreaterThanOrEqual(b!.y + b!.height);
  });
});

test.describe('FR-UQF-66 — 편집이 있는 저장소의 제거', () => {
  const row = (page: Page, root: string) => page.locator(`.ed-entry[data-ed-root="${cssPath(root)}"]`).first();
  const inList = async (request: any, root: string) =>
    ((await (await request.get('/api/editors')).json()).list as any[]).some((x) => (x.path || x) === root);

  async function removeByMenu(page: Page, root: string) {
    await page.locator('#sb-tabs [role=tab]').nth(1).click();
    const menu = await openRowMenu(page, row(page, root), { selector: '.ui-menu' });
    await menu.locator('.ui-menu-item[data-id="remove"]').click();
  }

  test('UQF-66: 취소하면 그대로, 저장 후 닫기는 저장하고 뺀다', async ({ page, request }) => {
    await stubServers(page, []);
    const root = await enter(page, request, 'rmsave', { 'a.txt': 'one\n' });
    const f = join(root, 'a.txt');
    await openFile(page, f);
    await typeAtStart(page, 'S');
    await removeByMenu(page, root);
    const save = page.locator('.confirm-save');
    await expect(save).toBeVisible();
    await page.locator('.confirm-cancel').click();
    await expect(save).toHaveCount(0);
    expect(await inList(request, root)).toBe(true);
    await expect(content(page)).toContainText('Sone');
    await removeByMenu(page, root);
    await save.click();
    await expect.poll(() => inList(request, root)).toBe(false);
    expect(readFileSync(f, 'utf8')).toBe('Sone\n');
    await expect(row(page, root)).toHaveCount(0);
    await expect(page.locator('.confirm-msg')).toHaveCount(0);
  });

  test('UQF-66: 닫기를 고르면 편집을 버리고 창까지 닫는다', async ({ page, request }) => {
    await stubServers(page, []);
    const root = await enter(page, request, 'rmdrop', { 'a.txt': 'one\n' });
    const f = join(root, 'a.txt');
    await openFile(page, f);
    await typeAtStart(page, 'D');
    await removeByMenu(page, root);
    await page.locator('.confirm-ok').click();
    await expect.poll(() => inList(request, root)).toBe(false);
    await expect.poll(() => page.evaluate((r) =>
      (window as any).app.testing.edWindows().some((w: any) => w.editor && w.editor.root === r), root)).toBe(false);
    await expect(page.locator('.confirm-msg')).toHaveCount(0);
    expect(readFileSync(f, 'utf8')).toBe('one\n');
    expect(await page.evaluate(() => (window as any).app.editor.sync.edAnyDirty())).toBe(false);
  });

  test('UQF-66: 저장하지 못하면 목록에서 빼지 않는다', async ({ page, request }) => {
    await stubServers(page, []);
    const root = await enter(page, request, 'rmfail', { 'a.txt': 'one\n' });
    const f = join(root, 'a.txt');
    chmodSync(f, 0o444);
    await openFile(page, f);
    await typeAtStart(page, 'F');
    await removeByMenu(page, root);
    await page.locator('.confirm-save').click();
    await page.locator('.fe-readonly-cancel').click();
    await expect(page.locator('.fe-readonly')).toHaveCount(0);
    expect(await inList(request, root)).toBe(true);
    await expect(content(page)).toContainText('Fone');
  });

  test('UQF-66: 뺄 수 없는 행의 목록에서 제거는 꺼진 색이다', async ({ page, request }) => {
    await enter(page, request, 'color', { 'a.txt': 'a\n' });
    await page.locator('#sb-tabs [role=tab]').nth(1).click();
    const home = (await (await request.get('/api/editors')).json()).home as string;
    const menu = await openRowMenu(page, row(page, home), { selector: '.ui-menu' });
    const item = menu.locator('.ui-menu-item[data-id="remove"]');
    await expect(item).toHaveAttribute('aria-disabled', 'true');
    const got = await item.evaluate((el: HTMLElement) => {
      const p = document.createElement('i');
      p.style.color = 'var(--text-hint)';
      el.parentElement!.appendChild(p);
      const want = getComputedStyle(p).color;
      p.remove();
      return { got: getComputedStyle(el).color, want };
    });
    expect(got.got).toBe(got.want);
    await item.hover();
    expect(await item.evaluate((el: HTMLElement) => getComputedStyle(el).color)).toBe(got.want);
  });
});

test.describe('FR-UQF-67 — 마크다운 미리보기', () => {
  const body = (page: Page) => page.locator('.doc-render.vis .dr-body').first();
  const shown = (page: Page) => page.evaluate(() => {
    const a = (window as any).app;
    const s = a.testing.aw();
    const pn = a.testing.flattenPanes(s.layout).find((p: any) => p.id === a.focused) || a.testing.flattenPanes(s.layout)[0];
    const at = pn.tabs.find((x: any) => x.id === pn.activeTab) || {};
    return { path: at.filePath as string, render: !!at.render };
  });

  async function preview(page: Page, path: string) {
    await openFile(page, path);
    await page.locator('.file-editor.vis .fe-render').click();
    await expect(body(page)).toBeVisible();
  }

  test('UQF-67: 툴팁은 자리를 말하지 않고, 체크박스는 상자로 보인다', async ({ page, request }) => {
    await stubServers(page, []);
    const root = await enter(page, request, 'md', {
      'doc.md': '# t\n\n- [x] done\n- [ ] later\n- plain [x] text\n\n1. [X] numbered\n\n`[x] code`\n',
    });
    await openFile(page, join(root, 'doc.md'));
    await expect(page.locator('.file-editor.vis .fe-render')).toHaveAttribute('title', '렌더된 모습 열기');
    await page.locator('.file-editor.vis .fe-render').click();
    const boxes = body(page).locator('input[type=checkbox]');
    await expect(boxes).toHaveCount(3);
    expect(await boxes.evaluateAll((l) => l.map((x: any) => [x.checked, x.disabled]))).toEqual([[true, true], [false, true], [true, true]]);
    await expect(body(page).locator('li').nth(0)).toHaveText('done');
    await expect(body(page).locator('li').nth(1)).toHaveText('later');
    await expect(body(page).locator('li').nth(2)).toHaveText('plain [x] text');
    await expect(body(page).locator('code')).toHaveText('[x] code');
  });

  test('UQF-67: 미리보기에서 누른 .md 는 미리보기로, 그 밖의 파일은 소스로 연다', async ({ page, request }) => {
    await stubServers(page, []);
    const root = await enter(page, request, 'mdlink', {
      'a.md': '# A\n\n[to b](./b.md)\n\n[to txt](./c.txt)\n', 'b.md': '# B\n', 'c.txt': 'c\n',
    });
    await preview(page, join(root, 'a.md'));
    await body(page).locator('a', { hasText: 'to b' }).click();
    await expect(body(page).locator('h1')).toHaveText('B');
    expect(await shown(page)).toEqual({ path: join(root, 'b.md'), render: true });
    await page.evaluate((p) => (window as any).app.editor.docRender._docRenderOpen(p), join(root, 'a.md'));
    await body(page).locator('a', { hasText: 'to txt' }).click();
    await expect.poll(() => shown(page)).toEqual({ path: join(root, 'c.txt'), render: false });
  });

  test('UQF-67: 없는 .md 의 링크는 없다고 말하고, 파일이 생기면 그린다', async ({ page, request }) => {
    await stubServers(page, []);
    const root = await enter(page, request, 'mdgone', { 'a.md': '# A\n\n[gone](./none.md)\n' });
    await preview(page, join(root, 'a.md'));
    await body(page).locator('a', { hasText: 'gone' }).click();
    await expect(page.locator('.doc-render.vis .dr-note')).toHaveText('파일이 없습니다. 지워졌거나 이름이 바뀌었습니다. 다시 생기면 저절로 열립니다');
    writeFileSync(join(root, 'none.md'), '# NEW\n');
    await expect(body(page).locator('h1')).toHaveText('NEW', { timeout: 15000 });
  });
});

test.describe('settings 가 넘긴 것 — 언어 서버 설정', () => {
  const paths = async (request: any) => (await (await request.get('/api/lsp/paths')).json()).paths;

  async function openCode(page: Page) {
    if (!(await page.locator('#area #modal').isVisible())) await page.click('#settings-btn');
    await page.click('#modal .mtab[data-tab="code"]');
    await expect(page.locator('#lsp-list .lsp-pathrow').first()).toBeVisible({ timeout: 10000 });
  }

  async function setLocale(request: any, locale: string | null) {
    const cur = await (await request.get('/api/settings')).json();
    if (locale) cur.locale = locale; else delete cur.locale;
    await request.put('/api/settings', { data: cur });
  }

  test('경로 표를 읽지 못한 채 한 경로를 저장해도 다른 경로가 지워지지 않는다', async ({ page, request }) => {
    const dir = join(BASE, 'lsp-bin');
    mkdirSync(dir, { recursive: true });
    const [one, two] = ['one', 'two'].map((n) => join(dir, n + EXE));
    for (const f of [one, two]) writeFileSync(f, '#!/bin/sh\n', { mode: 0o755 });
    await waitForInit(page);
    await openCode(page);
    const keys = await page.locator('#lsp-list .lsp-pathrow').evaluateAll((l) => l.map((x) => (x as HTMLElement).dataset.key!));
    await request.put('/api/lsp/paths', { data: { paths: { [keys[0]]: one } } });
    let down = true;
    await page.route('**/api/lsp/paths', (r) => (down && r.request().method() === 'GET' ? r.abort() : r.continue()));
    await page.click('#modal .mtab[data-tab="display"]');
    await openCode(page);
    const row = (k: string) => page.locator(`#lsp-list .lsp-pathrow[data-key="${k}"]`);
    const fail = await text(page, 'editor.lsp_path_load_fail');
    await expect(row(keys[0])).toContainText(fail);
    await row(keys[1]).locator('.lsp-pathin').fill(two);
    await row(keys[1]).locator('.lsp-pathsave').click();
    await expect(row(keys[1]).locator('.lsp-pathin')).toHaveAttribute('aria-invalid', 'true');
    await expect(row(keys[1])).toContainText(fail);
    expect(await paths(request)).toEqual({ [keys[0]]: one });
    down = false;
    await row(keys[1]).locator('.lsp-pathsave').click();
    await expect.poll(() => paths(request)).toEqual({ [keys[0]]: one, [keys[1]]: two });
    await expect(row(keys[0]).locator('.lsp-pathin')).toHaveValue(one);
    await request.put('/api/lsp/paths', { data: { paths: {} } });
  });

  test('영어 화면에서 받기에 실패한 까닭은 영어다', async ({ page, request }) => {
    const home = (await (await request.get('/api/editors')).json()).plugins as string;
    const dir = join(home, 'uqf-pack');
    const target = { url: 'https://127.0.0.1:1/none', sha256: '0'.repeat(64), raw: true, bin: 'uqf-server' };
    const names = ['darwin-arm64', 'darwin-x64', 'linux-x64', 'linux-arm64', 'win32-x64', 'win32-arm64'];
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'plugin.json'), JSON.stringify({
      id: 'uqf-pack', kind: 'server', version: '1',
      source: { kind: 'archive', targets: Object.fromEntries(names.map((n) => [n, target])) },
      servers: [{ id: 'uqf', langs: ['uqf'], exts: ['.uqf'], exe: 'uqf-server', args: [] }],
    }));
    expect(existsSync(join(dir, 'plugin.json'))).toBe(true);
    await setLocale(request, 'en');
    await waitForInit(page);
    await openCode(page);
    const row = page.locator('#lsp-list .lsp-row[data-id="uqf-pack"]');
    await row.locator('.lsp-install').click();
    await expect(row.locator('.lsp-install')).toHaveText('Install', { timeout: 20000 });
    await expect(row.locator('.lsp-msg')).toContainText('Could not download uqf-pack');
    expect(await row.innerText()).not.toMatch(KO);
    await setLocale(request, null);
    rmSync(dir, { recursive: true, force: true });
  });
});
