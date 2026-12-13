import { execFileSync } from 'child_process';
import { mkdtempSync, writeFileSync } from 'fs';
import { join } from 'path';

import { Page } from '@playwright/test';

import { test, expect, waitForInit } from './fixtures';
import { TMP } from './osenv';

// EDITOR_TAB_SRS §3.4 — git 핀 ↔ Editor 행 연동 (FR-EDT-31~39, V-EDT-17·18·21·26).
//
// **이 파일은 `/api/editors` 를 스텁하지 않는다.** `editor-tab.spec.ts` 는 목록
// 종단을 `page.route` 로 세워 클라이언트 계약만 재는데, 그 때문에 연동의 절반이
// e2e 를 통과한 채로 비어 있었다 — 서버는 두 목록을 함께 바꿔 응답에 실어
// 보내는데 브라우저가 그 절반을 버려도 아무 테스트도 울지 않았다.
//
// 여기서는 실서버·실저장소로 **화면까지** 도달하는지 본다. 새로고침 없이
// 나타나야 한다 (FR-EDT-20·39·43).

function makeRepo(prefix: string) {
  const dir = mkdtempSync(join(TMP, prefix));
  execFileSync('git', ['init', '-q', dir]);
  writeFileSync(join(dir, 'a.txt'), 'x');
  return dir;
}

const edRoots = (page: Page) =>
  page.evaluate(() => (window as any).app.editor.edRoots());

const kindWindows = (page: Page) =>
  page.evaluate(() => (window as any).app.ws.windows.filter((w: any) => !!w.type).length);

// 사이드바 Editor 탭에 실제로 그려진 행.
const edRows = (page: Page) =>
  page.locator('#repo-entries .sbl-item').evaluateAll(
    (els) => els.map((e) => (e as HTMLElement).dataset.edRoot || ''));

const editorsList = (page: Page) =>
  page.evaluate(() => ((window as any).app.testing.editors || {}).list || []);

test.describe('묶음 L — git 핀 ↔ Editor 행 연동 (실서버)', () => {
  test('L1 (V-EDT-17 / FR-EDT-31·39 / FR-WSU-2): 리포를 핀하면 새로고침 없이 저장소 행이 생기고 창은 생기지 않는다', async ({ page, request }) => {
    await waitForInit(page);
    const repo = makeRepo('otter-ed-link-');

    const before = await edRoots(page);
    const r = await request.post('/api/git/repos/pin', { data: { path: repo } });
    expect(r.ok(), await r.text()).toBeTruthy();
    const root = (await r.json()).root as string;

    // 브라우저는 SSE `workspace_changed` 로 그 사실을 안다 — 새로고침하지 않는다.
    await expect.poll(() => editorsList(page), { timeout: 10000 }).toContain(root);
    await expect.poll(() => edRoots(page), { timeout: 10000 }).toContain(root);
    await expect.poll(() => edRows(page), { timeout: 10000 }).toContain(root);
    expect(before).not.toContain(root);
    expect(await kindWindows(page)).toBe(0);
  });

  test('L2 (V-EDT-18 / FR-EDT-32): 핀을 지우면 저장소 행이 함께 사라진다', async ({ page, request }) => {
    await waitForInit(page);
    const repo = makeRepo('otter-ed-link2-');
    const root = (await (await request.post('/api/git/repos/pin', { data: { path: repo } })).json()).root as string;
    await expect.poll(() => edRoots(page), { timeout: 10000 }).toContain(root);

    const r = await request.post('/api/git/repos/unpin', { data: { path: root } });
    expect(r.ok(), await r.text()).toBeTruthy();

    await expect.poll(() => editorsList(page), { timeout: 10000 }).not.toContain(root);
    await expect.poll(() => edRoots(page), { timeout: 10000 }).not.toContain(root);
    await expect.poll(() => edRows(page), { timeout: 10000 }).not.toContain(root);
  });

  test('L3 (V-EDT-19·21 / FR-EDT-33·34): Editor 를 더하면 핀이 함께 생기고, 지우면 함께 사라진다', async ({ page, request }) => {
    await waitForInit(page);
    const repo = makeRepo('otter-ed-link3-');

    const add = await request.post('/api/editors/add', { data: { path: repo } });
    expect(add.ok(), await add.text()).toBeTruthy();
    const list = (await add.json()).list as string[];
    const root = list[list.length - 1];

    const pins = await (await request.get('/api/git/repos')).json();
    expect(pins.pinned.map((p: any) => p.path)).toContain(root);
    await expect.poll(() => edRoots(page), { timeout: 10000 }).toContain(root);

    const rm = await request.post('/api/editors/remove', { data: { path: root } });
    expect(rm.ok(), await rm.text()).toBeTruthy();
    expect((await rm.json()).pinned).not.toContain(root);
    await expect.poll(() => edRoots(page), { timeout: 10000 }).not.toContain(root);
  });

  test('L4 (FR-WSU-40): 핀 직후의 Git Open File 이 포커스 칸에 편집기 탭을 연다', async ({ page, request }) => {
    await waitForInit(page);
    const repo = makeRepo('otter-ed-link4-');
    const root = (await (await request.post('/api/git/repos/pin', { data: { path: repo } })).json()).root as string;
    await expect.poll(() => edRoots(page), { timeout: 10000 }).toContain(root);
    const win = await page.evaluate(() => (window as any).app.testing.aw().id);

    await page.evaluate(async (p) => {
      const a = (window as any).app;
      await a.git.openGitWindow(p);
      await a.testing.gitOpenFile(p + '/a.txt');
    }, root);

    await expect.poll(() => page.evaluate((p) => {
      const f = (window as any).app.testing.findEditorTab(p + '/a.txt');
      return f ? f.win.id : '';
    }, root), { timeout: 10000 }).toBe(win);
  });

  test('L5 (FR-EDT-20 / FR-GIT-31): 창이 하나도 없는 워크스페이스에 브라우저가 붙어도 핀과 Editor 목록이 지워지지 않는다', async ({ page, request }) => {
    // 창을 비운다 — 새 서버·새 워크스페이스와 같은 상태다.
    const get = await request.get('/api/workspace');
    await request.put('/api/workspace', {
      headers: { 'If-Match': get.headers()['etag'] || '0', 'Content-Type': 'application/json' },
      data: '{"schemaVersion":2,"windows":[]}',
    });

    // 그 상태에서 핀을 건다. 연동으로 Editor 행도 함께 생긴다 (FR-EDT-31).
    const repo = makeRepo('otter-ed-link5-');
    const root = (await (await request.post('/api/git/repos/pin', { data: { path: repo } })).json()).root as string;

    // 이제 브라우저가 처음 붙는다. 창이 없으므로 `_mkWindow()` 와 재조정이
    // `save()` 를 부른다 — 그 PUT 이 서버 소유 키를 덮어써서는 안 된다.
    await waitForInit(page);
    await expect.poll(() => edRoots(page), { timeout: 10000 }).toContain(root);

    const pins = await (await request.get('/api/git/repos')).json();
    expect(pins.pinned.map((p: any) => p.path)).toContain(root);

    const ws = await (await request.get('/api/workspace')).json();
    expect(ws.git?.pinned, 'git 키가 통째로 사라졌다').toContain(root);
    expect(ws.editors?.list).toContain(root);
  });

  test('L6 (FR-WSU-25): 고른 저장소의 핀을 지우면 다른 루트가 골라진다',
    async ({ page, request }) => {
      await waitForInit(page);
      const repo = makeRepo('otter-ed-link6-');
      const root = (await (await request.post('/api/git/repos/pin', { data: { path: repo } })).json()).root as string;
      await expect.poll(() => edRoots(page), { timeout: 10000 }).toContain(root);

      await page.evaluate(async (p) => { await (window as any).app.git.openGitWindow(p) }, root);
      await expect.poll(() => page.evaluate(() => (window as any).app.testing.repoSel()), { timeout: 10000 }).toBe(root);
      const win = await page.evaluate(() => (window as any).app.testing.aw().id);

      await page.evaluate(async (p) => { await (window as any).app.testing.gitUnpin(p) }, root);

      await expect.poll(() => edRoots(page), { timeout: 10000 }).not.toContain(root);
      await expect.poll(() => page.evaluate(() => (window as any).app.testing.repoSel() || ''), { timeout: 10000 })
        .not.toBe(root);
      expect(await page.evaluate(() => (window as any).app.testing.aw().id)).toBe(win);
    });
});
