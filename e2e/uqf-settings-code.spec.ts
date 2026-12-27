import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { test, expect, waitForInit } from './fixtures';
import { isWin, tmpPath } from './osenv';

const KO = /[가-힣]/;
const EXE = isWin ? '.exe' : '';
const paths = async (request: any) => (await (await request.get('/api/lsp/paths')).json()).paths;
const clear = (request: any) => request.put('/api/lsp/paths', { data: { paths: {} } });

async function openCode(page: any) {
  if (!(await page.locator('#area #modal').isVisible())) await page.click('#settings-btn');
  await page.click('#modal .mtab[data-tab="code"]');
  await expect(page.locator('#lsp-list .lsp-pathrow').first()).toBeVisible({ timeout: 10000 });
}

async function setLocale(request: any, locale: string | null) {
  const cur = await (await request.get('/api/settings')).json();
  if (locale) cur.locale = locale; else delete cur.locale;
  await request.put('/api/settings', { data: cur });
}

test.describe('코드 갈래 (FR-UQF-148·157)', () => {
  let dir = '';
  test.beforeEach(async ({ request }) => {
    dir = mkdtempSync(tmpPath('uqf-code-'));
    await clear(request);
  });
  test.afterEach(async ({ request }) => {
    await clear(request);
    rmSync(dir, { recursive: true, force: true });
  });

  const rowOf = (page: any, n: number) => page.locator('#lsp-list .lsp-pathrow').nth(n);
  const save = async (row: any, value: string) => {
    await row.locator('.lsp-pathin').fill(value);
    await row.locator('.lsp-pathsave').click();
  };

  test('없는 경로와 실행할 수 없는 파일은 저장하지 않고 까닭을 그 칸에 적는다', async ({ page, request }) => {
    await waitForInit(page);
    await openCode(page);
    const row = rowOf(page, 0);
    await save(row, join(dir, 'gone'));
    await expect(row).toContainText('이 경로에 파일이 없습니다');
    await expect(row.locator('.lsp-pathin')).toHaveAttribute('aria-invalid', 'true');

    const plain = join(dir, 'plain.txt');
    writeFileSync(plain, 'x', { mode: 0o644 });
    await save(row, plain);
    await expect(row).toContainText('실행할 수 있는 파일이 아닙니다');
    expect(await paths(request)).toEqual({});
  });

  test('저장한 경로를 쓰는지, 나중에 사라졌는지를 카드에 적는다', async ({ page, request }) => {
    const exe = join(dir, 'server' + EXE);
    writeFileSync(exe, '#!/bin/sh\n', { mode: 0o755 });
    await waitForInit(page);
    await openCode(page);
    await save(rowOf(page, 0), exe);
    await expect(rowOf(page, 0)).toContainText('이 경로를 씁니다');
    const key = await rowOf(page, 0).getAttribute('data-key');
    expect(await paths(request)).toEqual({ [key!]: exe });

    rmSync(exe);
    await page.click('#modal .mtab[data-tab="display"]');
    await openCode(page);
    await expect(rowOf(page, 0)).toContainText('이 경로에 파일이 없습니다. 이 경로를 쓰지 않습니다');

    const other = join(dir, 'other' + EXE);
    writeFileSync(other, '#!/bin/sh\n', { mode: 0o755 });
    await save(rowOf(page, 1), other);
    await expect(rowOf(page, 1)).toContainText('이 경로를 씁니다');
    expect(Object.keys(await paths(request))).toHaveLength(2);
  });

  test('영어 화면의 언어 서버 카드에 한국어가 섞이지 않는다', async ({ page, request }) => {
    await setLocale(request, 'en');
    await waitForInit(page);
    await openCode(page);
    const servers = (await (await request.post('/api/lsp/status', { data: {} })).json()).servers;
    expect(servers.some((s: any) => !s.found), '모든 서버가 있으면 이 시험은 뜻이 없다').toBe(true);
    expect(await page.locator('#lsp-list').innerText()).not.toMatch(KO);
    await save(rowOf(page, 0), 'relative/bin');
    await expect(rowOf(page, 0).locator('.lsp-pathin')).toHaveAttribute('aria-invalid', 'true');
    expect(await page.locator('#lsp-list').innerText()).not.toMatch(KO);
    await setLocale(request, null);
  });
});
