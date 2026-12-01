import { mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { join } from 'path';

import { Page } from '@playwright/test';

import { test, expect, waitForInit, addEditorRoot, rmTree, nextFrames } from './fixtures';
import { ED_SEL } from './editor';
import { TMP, realPath, appJoin } from './osenv';

// UIUX_SWEEP_SRS U1 — Android Chrome 의 선택 손잡이는 붙어 있던 글자 노드가 바뀌면 선택을 놓친다 (V-UXS-44, mobile-touch).

const DOC = 'alpha beta alpha gamma\nsecond line here\n';

let base = '';
test.beforeAll(() => { base = realPath(mkdtempSync(join(TMP, 'otter-uxs-sel-'))) });
test.afterAll(() => { rmTree(base) });
test.beforeEach(async ({ page }) => {
  await page.route('**/api/lsp/status', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ servers: [] }) }));
});

async function openMobileDoc(page: Page, request: any) {
  const root = join(base, 'sel');
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'doc.md'), DOC);
  const saved = await addEditorRoot(request, root);
  await waitForInit(page, { mode: 'mobile' });
  await page.evaluate((p: string) => (window as any).app.testing.edOpenFile(p, { pin: true }), appJoin(saved, 'doc.md'));
  await page.waitForFunction(() => [...(window as any).app.fileEditors.values()].some((e: any) => edT.has(e) && e.name === 'doc.md'),
    undefined, { timeout: 30000 });
  await expect(page.locator(ED_SEL.text).first()).toBeVisible();
  await page.locator(ED_SEL.text).first().tap();
}

async function select(page: Page, from: number, to: number) {
  await page.evaluate(([a, b]) => {
    const line = document.querySelector('.cm-content .cm-line') as HTMLElement;
    const w = window as any;
    if (!w.__u1) w.__u1 = { t: document.createTreeWalker(line, NodeFilter.SHOW_TEXT).nextNode() as Text };
    getSelection()!.setBaseAndExtent(w.__u1.t, a, w.__u1.t, b);
  }, [from, to]);
  await nextFrames(page, 4);
  return page.evaluate(() => {
    const s = getSelection()!;
    const t = (window as any).__u1.t;
    return { same: s.anchorNode === t && s.focusNode === t && t.isConnected, text: String(s) };
  });
}

test('V-UXS-44 (FR-UXS-44): 낱말을 고른 뒤 손잡이로 늘려도 선택 끝의 글자 노드가 그대로이고 편집기 선택이 따라온다', async ({ page, request }) => {
  await openMobileDoc(page, request);
  expect(await select(page, 0, 5)).toEqual({ same: true, text: 'alpha' });
  await expect.poll(() => page.evaluate(() => edT.selectedText(edT.firstInFileEditor()))).toBe('alpha');
  expect(await select(page, 0, 10)).toEqual({ same: true, text: 'alpha beta' });
  expect(await select(page, 0, 16)).toEqual({ same: true, text: 'alpha beta alpha' });
  await expect.poll(() => page.evaluate(() => edT.selectedText(edT.firstInFileEditor()))).toBe('alpha beta alpha');
});
