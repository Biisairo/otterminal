import * as fs from 'fs';
import * as path from 'path';

import { APIRequestContext, Page } from '@playwright/test';

import { test, expect, rmTree, waitForInit, waitShellReady } from './fixtures';
import { TMP, isWin } from './osenv';

const isMac = process.platform === 'darwin';
const PNG = [0x89, 0x50, 0x4e, 0x47];
let dir = '';
const made = new Set<string>();

test.skip(isWin, '전경 이름을 흉내 낼 프로그램을 유닉스에서만 만든다');

test.beforeAll(() => {
  dir = fs.mkdtempSync(path.join(TMP, 'otter-attach-'));
  fs.copyFileSync(isMac ? process.execPath : '/bin/cat', path.join(dir, 'claude'), fs.constants.COPYFILE_FICLONE);
  fs.chmodSync(path.join(dir, 'claude'), 0o755);
});
test.afterAll(() => {
  rmTree(dir);
  for (const d of made) rmTree(d);
});

const toolId = (page: Page) => page.evaluate(() => (window as any).app.testing.focusedTerminal().id as string);
const sent = (page: Page) => page.evaluate(() => ((window as any).__sent as string[]).join(''));

async function canAttach(request: APIRequestContext, id: string) {
  const r = await request.get('/api/cwd?tool=' + id);
  return (await r.json()).actions['term.attach'].ok as boolean;
}

async function openAgent(page: Page, request: APIRequestContext) {
  await waitForInit(page);
  await waitShellReady(page);
  const id = await toolId(page);
  await page.click('#area .pn.focused .xterm-screen');
  await page.keyboard.type("printf '\\033[?2004h'; " + path.join(dir, 'claude') + (isMac ? " -e 'process.stdin.resume()'" : ''));
  await page.keyboard.press('Enter');
  await expect.poll(() => canAttach(request, id), { timeout: 20000 }).toBe(true);
  await page.evaluate(() => {
    const p = (window as any).app.testing.focusedTerminal();
    p.term.write('\x1b[?2004h');
    (window as any).__sent = [];
    const orig = p._send.bind(p);
    p._send = (m: Uint8Array) => {
      if (m[0] === 0) (window as any).__sent.push(new TextDecoder().decode(m.subarray(1)));
      return orig(m);
    };
  });
  await expect.poll(() => page.evaluate(() =>
    (window as any).app.testing.focusedTerminal().term.modes.bracketedPasteMode)).toBe(true);
  return id;
}

async function pasteImage(page: Page, text = '') {
  await page.evaluate(([bytes, t]) => {
    const ta = (window as any).app.testing.focusedTerminal().el.querySelector('.xterm-helper-textarea');
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(bytes as number[])], 'image.png', { type: 'image/png' }));
    if (t) dt.setData('text/plain', t as string);
    ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [PNG, text] as const);
}

function pathsIn(s: string) {
  const all = [...s.matchAll(/\/\S*otterminal-attach-[0-9a-f]{12}\/\S+/g)].map((m) => m[0]);
  for (const p of all) made.add(p.replace(/(otterminal-attach-[0-9a-f]{12}).*/, '$1'));
  return all;
}

test('V-TMA-7: 붙여넣은 이미지의 경로가 입력에 들어가고, 도구가 사라지면 파일도 사라진다', async ({ page, request }) => {
  const id = await openAgent(page, request);
  await pasteImage(page);
  await expect.poll(async () => pathsIn(await sent(page)).length, { timeout: 15000 }).toBe(1);
  const text = await sent(page);
  const [at] = pathsIn(text);
  expect(text).toContain('\x1b[200~' + at + ' \x1b[201~');
  expect(text).not.toMatch(/[\r\n]/);
  expect(path.basename(at)).toBe('image.png');
  expect(at).toContain('/' + id + '/');
  expect([...fs.readFileSync(at)]).toEqual(PNG);
  expect(fs.statSync(at).mode & 0o777).toBe(0o600);

  const gone = await request.delete('/api/tools/' + id, { headers: { 'Content-Type': 'application/json' } });
  expect(gone.ok(), await gone.text()).toBeTruthy();
  await expect.poll(() => fs.existsSync(at), { timeout: 15000 }).toBe(false);
});

test('V-TMA-7: 놓은 파일들은 한 번에 들어간다. 글이 있는 붙여넣기는 글이다', async ({ page, request }) => {
  await openAgent(page, request);
  await page.evaluate(() => {
    const el = (window as any).app.testing.focusedTerminal().el as HTMLElement;
    const dt = new DataTransfer();
    dt.items.add(new File(['A'], '메모 하나.txt', { type: 'text/plain' }));
    dt.items.add(new File(['B'], "it's.txt", { type: 'text/plain' }));
    el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await expect.poll(async () => pathsIn(await sent(page)).length, { timeout: 15000 }).toBe(2);
  const [a, b] = pathsIn(await sent(page));
  expect([a, b].map((p) => path.basename(p))).toEqual(['메모_하나.txt', 'it_s.txt']);
  expect(path.dirname(a)).toBe(path.dirname(b));
  expect(fs.readFileSync(a, 'utf8')).toBe('A');

  await page.evaluate(() => { (window as any).__sent = [] });
  await pasteImage(page, 'words_71');
  await expect.poll(() => sent(page), { timeout: 10000 }).toContain('words_71');
  expect(pathsIn(await sent(page))).toEqual([]);
});

test('V-TMA-7: 에이전트가 끝난 탭에서는 올리지 않는다', async ({ page, request }) => {
  const id = await openAgent(page, request);
  await page.keyboard.press('Control+c');
  await expect.poll(() => canAttach(request, id), { timeout: 20000 }).toBe(false);
  let uploads = 0;
  page.on('request', (r) => { if (r.url().includes('/api/upload')) uploads++ });
  await page.evaluate(() => { (window as any).__sent = [] });
  const asked = page.waitForResponse((r) => r.url().includes('/api/cwd'));
  await pasteImage(page);
  await asked;
  await expect.poll(() => sent(page), { timeout: 10000 }).toContain('\x1b[200~\x1b[201~');
  expect(uploads).toBe(0);
});
