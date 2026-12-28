import { ChildProcess, spawn } from 'child_process';
import type { Page } from '@playwright/test';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { delimiter } from 'path';

import { E2E_BIN, E2E_HOME, E2E_HOST } from '../playwright.config';
import { stopDaemon } from './daemon-cleanup';
import { test, expect, hermeticEnv, pingUntilUp, waitForInit, waitShellReady, JSON_HDR } from './fixtures';

const SLOW_DOCKER_SEC = 12;
const RESTART_PORT_OFFSET = 60;
const NO_UUID = '550e8400-e29b-41d4-a716-446655440999';

type CliOut = { code: number | null; out: string; err: string };

function helper(name: string, home: string, args: string[], env: Record<string, string> = {}): Promise<CliOut> {
  return new Promise((resolve, reject) => {
    const p = spawn(E2E_BIN, args, { argv0: name, env: { ...hermeticEnv(), OTTERMINAL_HOME: home, ...env } });
    let out = '';
    let err = '';
    p.stdout.on('data', (b) => { out += b });
    p.stderr.on('data', (b) => { err += b });
    p.on('error', reject);
    p.on('close', (code) => resolve({ code, out, err }));
  });
}

function ownServer(basePort: number, name: string, docker: (home: string) => string) {
  const port = basePort + RESTART_PORT_OFFSET;
  const home = E2E_HOME + '/' + name + '-' + basePort;
  const fakeBin = home + '/fake-bin';
  mkdirSync(home + '/tool-home', { recursive: true });
  mkdirSync(home + '/user-home', { recursive: true });
  mkdirSync(fakeBin, { recursive: true });
  const setDocker = (body: string) => writeFileSync(fakeBin + '/docker', '#!/bin/sh\n' + body + '\n', { mode: 0o755 });
  setDocker(docker(home));
  const start = () => spawn(E2E_BIN, ['start', '--foreground', '--port', String(port)], {
    env: {
      ...hermeticEnv(),
      OTTERMINAL_HOME: home,
      OTTERMINAL_TOOL_HOME: home + '/tool-home',
      HOME: home + '/user-home',
      PATH: fakeBin + delimiter + (process.env.PATH || ''),
    },
    stdio: 'ignore',
  });
  return { home, url: `http://${E2E_HOST}:${port}`, start, setDocker };
}

const focusedTab = (page: Page) => page.evaluate(() => {
  const a = (window as any).app;
  const pn = a.testing.flattenPanes(a.testing.aw().layout).find((x: any) => x.id === a.focused);
  return { tab: a.slot.paneTab(pn), tool: a.testing.focusedTerminal().id };
});
const paneCount = (page: Page) => page.evaluate(() => { const a = (window as any).app; return a.testing.flattenPanes(a.testing.aw().layout).length });

test.skip(process.platform === 'win32', 'POSIX 셸과 신호를 쓴다');

test('FR-UQF-250 서버를 다시 띄우면 컨테이너 정리가 느려도 곧바로 끊김을 알리고 친 글을 붙잡는다', async ({ browser, otterServer }) => {
  test.setTimeout(120_000);
  const { home, url, start } = ownServer(otterServer.port, 'restart', (dir) => `touch '${dir}/docker-called'\nexec sleep ${SLOW_DOCKER_SEC}`);
  const running: ChildProcess[] = [start()];
  try {
    await pingUntilUp(url + '/api/ping', 90_000);
    const ctx = await browser.newContext({ baseURL: url });
    const page = await ctx.newPage();
    await waitForInit(page);
    await waitShellReady(page);
    await page.click('#area .pn.focused .xterm-screen');

    running[0].kill('SIGTERM');
    await expect.poll(() => page.evaluate(() => (window as any).app.testing.focusedTerminal().ws?.readyState === 1), { timeout: 3000 }).toBe(false);
    await page.keyboard.type('echo kept_250');
    await expect.poll(() => existsSync(home + '/docker-called'), { timeout: 5000 }).toBe(true);
    expect(running[0].exitCode, '옛 서버가 벌써 끝났다 — 느린 정리를 재지 못했다').toBeNull();
    running.push(start());
    const held = page.locator('#area .pn.focused .tp-held');
    await expect(held).toContainText('kept_250', { timeout: 30_000 });
    expect(running[0].exitCode, '옛 서버가 끝난 뒤에야 다시 붙었다').toBeNull();
    await held.getByRole('button', { name: /보내기/ }).click();
    await page.keyboard.press('Enter');
    await expect(page.locator('#area .pn.focused .xterm-rows')).toContainText(/^.*(?<!echo )kept_250/m, { timeout: 15_000 });
    await ctx.close();
  } finally {
    stopDaemon(home);
    for (const p of running) p.kill('SIGKILL');
  }
});

test('FR-UQF-251 셸만 있는 탭에 온 메시지는 실행되지 않는다', async ({ page, request, otterServer }) => {
  await waitForInit(page);
  await waitShellReady(page);
  const id = await page.evaluate(() => (window as any).app.testing.focusedTerminal().id);
  const ran = otterServer.home + '/msg-ran';
  await request.post('/api/tools/input', { headers: JSON_HDR, data: { id, text: 'bash --norc', execute: true } });
  await expect(page.locator('#area .pn.focused .xterm-rows')).toContainText(/bash-[\d.]+\$/, { timeout: 15_000 });
  const r = await request.post('/api/tools/message', { headers: JSON_HDR, data: { to: id, from: '', message: `touch '${ran}'` } });
  expect(r.status()).toBe(409);
  expect((await r.json()).error).toContain('otterctl send-input');
  await request.post('/api/tools/input', { headers: JSON_HDR, data: { id, text: 'echo after_$((250+1))', execute: true } });
  await expect(page.locator('#area .pn.focused .xterm-rows')).toContainText('after_251', { timeout: 15_000 });
  expect(existsSync(ran)).toBe(false);
});

test('FR-UQF-253 없는 대상을 준 명령은 실패로 끝난다', async ({ page, otterServer }) => {
  await waitForInit(page);
  for (const [name, args] of [
    ['otterctl', ['new-window', '--group', NO_UUID]],
    ['otterctl', ['rename-group', '--at', NO_UUID, 'x']],
    ['otterctl', ['delete-group', '--at', NO_UUID]],
    ['detach', ['--restore', 'no-such-tool']],
  ] as [string, string[]][]) {
    const r = await helper(name, otterServer.home, args);
    expect(r.code, args.join(' ') + r.err).toBe(1);
    expect(r.err).toContain('대상을 찾지 못했습니다');
  }
  const made = await helper('otterctl', otterServer.home, ['new-group', '--name', '묶음']);
  const id = JSON.parse(made.out).newGroups[0];
  for (const args of [['rename-group', '--at', id, '새 이름'], ['delete-group', '--at', id]]) {
    expect(await helper('otterctl', otterServer.home, args), args.join(' ')).toMatchObject({ code: 0, err: '' });
  }
});

test('FR-UQF-254 edit 는 열렸는지를 한 줄과 종료 코드로 알린다', async ({ page, otterServer }) => {
  const file = otterServer.home + '/edit-254.txt';
  writeFileSync(file, 'hello_254\n');
  await waitForInit(page);
  expect(await helper('edit', otterServer.home, [file])).toEqual({ code: 0, out: `편집기 탭으로 엽니다: ${file}\n`, err: '' });
  await expect(page.locator('#area .pn.focused')).toContainText('hello_254', { timeout: 15_000 });
  await page.goto('about:blank');
  await expect.poll(async () => (await helper('edit', otterServer.home, [file])).code, { timeout: 15_000 }).toBe(1);
  const gone = await helper('edit', otterServer.home, [file]);
  expect(gone.out).toBe('');
  expect(gone.err).toContain('구독 중인 브라우저가 없습니다');
});

test('FR-UQF-257·265 거절은 까닭을 한국어 한 줄로 알린다', async ({ page, otterServer }) => {
  await waitForInit(page);
  const made = await helper('otterctl', otterServer.home, ['new-tab']);
  const tab = JSON.parse(made.out).newTabs[0].uuid;
  expect((await helper('otterctl', otterServer.home, ['close-tab', '--force', '--at', tab])).code).toBe(0);
  for (const [args, why] of [
    [['close-tab', '--force', '--at', tab], '그 uuid 의 탭이 없습니다'],
    [['focus', 'W1.P1.T1'], 'uuid 만 허용'],
    [['new-tab', '--name', 'x'.repeat(65)], '64자까지'],
    [['send', 'noSuchAction'], '모르는 action 입니다: noSuchAction'],
    [['edge', 'invite'], '노드 포트 열기를 켜세요'],
    [['read-screen', '--at', NO_UUID], 'otterctl list-workspace'],
  ] as [string[], string][]) {
    const r = await helper('otterctl', otterServer.home, args);
    expect(r.code, args.join(' ')).toBe(1);
    expect(r.err).toMatch(/^otterctl: [^\n]*\n$/);
    expect(r.err).toContain(why);
  }
});

test('FR-UQF-258 받지 않는 플래그를 준 명령은 아무것도 하지 않는다', async ({ page, otterServer }) => {
  await waitForInit(page);
  const tabs = () => page.evaluate(() => { const a = (window as any).app; return a.testing.flattenPanes(a.testing.aw().layout).flatMap((p: any) => p.tabs).length });
  const before = await tabs();
  const r = await helper('otterctl', otterServer.home, ['new-tab', '--cwd', '/tmp']);
  expect(r).toEqual({ code: 2, out: '', err: 'new-tab: --cwd 는 new-window 에만 쓴다\n' });
  expect(await tabs()).toBe(before);
});

test('FR-UQF-261 없는 파일은 편집기로 열지 않고, 열지 못한 편집기는 까닭을 적는다', async ({ page, otterServer }) => {
  await waitForInit(page);
  const { tab } = await focusedTab(page);
  const gone = otterServer.home + '/gone-261.txt';
  const r = await helper('otterctl', otterServer.home, ['open-editor', '--at', tab, gone]);
  expect(r).toEqual({ code: 1, out: '', err: `open-editor: 파일 없음: ${gone}\n` });
  await expect(page.locator('.fe-error')).toHaveCount(0);
  await helper('otterctl', otterServer.home, ['send', 'openEditorTab', JSON.stringify({ filePath: gone })]);
  await expect(page.locator('.fe-error')).toContainText('파일이 없습니다. 지워졌거나 이름이 바뀌었습니다', { timeout: 15_000 });
  await expect(page.locator('.fe-error-path')).toHaveText(gone);
});

test('FR-UQF-255 서버에 없는 파일을 받으려 하면 화면이 알린다', async ({ page, request, otterServer }) => {
  await waitForInit(page);
  await waitShellReady(page);
  const { tool } = await focusedTab(page);
  const osc = (path: string) => request.post('/api/tools/input', { headers: JSON_HDR, data: { id: tool, text: `printf '\\033]777;Download;${path}\\007'`, execute: true } });
  await osc('/no/such/255.txt');
  await expect(page.locator('.toast.err, .tp-toast.err').filter({ hasText: '/no/such/255.txt' })).toBeVisible({ timeout: 15_000 });
  const file = otterServer.home + '/real-255.txt';
  writeFileSync(file, 'x');
  const got = page.waitForEvent('download', { timeout: 15_000 });
  await osc(file);
  expect((await got).suggestedFilename()).toBe('real-255.txt');
});

test('FR-UQF-262 칸에 들어가지 않는 수로는 나누지 않는다', async ({ page, otterServer }) => {
  await waitForInit(page);
  await waitShellReady(page);
  const shown = await focusedTab(page);
  const made = await helper('otterctl', otterServer.home, ['new-window', '-n']);
  const hidden = JSON.parse(made.out).newTabs[0].uuid;
  for (const at of [shown.tab, hidden]) {
    const r = await helper('otterctl', otterServer.home, ['split-h', '99', '-n', '--at', at]);
    expect(r.code, r.err).toBe(1);
    expect(r.err).toContain('나눌 수 없습니다');
  }
  expect(await paneCount(page)).toBe(1);
  expect((await helper('otterctl', otterServer.home, ['split-h', '2', '--at', shown.tab])).code).toBe(0);
  expect(await paneCount(page)).toBe(2);
});

test('FR-UQF-263 창을 만들지 못한 까닭을 CLI 가 알린다', async ({ browser, otterServer }) => {
  test.setTimeout(120_000);
  const { home, url, start, setDocker } = ownServer(otterServer.port, 'sandbox', () => 'exit 1');
  const server = start();
  try {
    await pingUntilUp(url + '/api/ping', 90_000);
    const ctx = await browser.newContext({ baseURL: url });
    const page = await ctx.newPage();
    await waitForInit(page);
    const windows = () => page.evaluate(() => (window as any).app.testing.plainWindows().length);
    const before = await windows();
    const gone = await helper('otterctl', home, ['new-window', '--cwd', '/no/such/dir']);
    expect(gone.code).toBe(1);
    expect(gone.err).toContain('작업 디렉터리가 없거나');
    await expect(page.locator('.toast.err').filter({ hasText: '작업 디렉터리가 없거나' })).toBeVisible();
    await expect(page.locator('.notify-msg')).toHaveCount(0);
    for (const body of ['exit 1', 'exec sleep 20']) {
      setDocker(body);
      const at = Date.now();
      const r = await helper('otterctl', home, ['new-window', '--sandbox', 'scratch']);
      expect(r.code).toBe(1);
      expect(r.err).toContain('컨테이너 런타임(docker)이 응답하지 않습니다');
      expect(Date.now() - at).toBeLessThan(8000);
    }
    setDocker('case "$1" in version|info) echo 27.0; exit 0;; esac\necho "docker: no /secret/path" >&2\nexit 1');
    const failed = await helper('otterctl', home, ['new-window', '--sandbox', 'scratch']);
    expect(failed.code).toBe(1);
    expect(failed.err).toContain('샌드박스 컨테이너를 만들지 못했습니다');
    expect(failed.err).not.toContain('/secret/path');
    expect(await windows()).toBe(before);
    await ctx.close();
  } finally {
    stopDaemon(home);
    server.kill('SIGKILL');
  }
});

test('FR-UQF-267 실행 중인 탭을 닫으려 하면 확인이 필요하다고 알린다', async ({ page, request, otterServer }) => {
  await waitForInit(page);
  await waitShellReady(page);
  const { tab, tool } = await focusedTab(page);
  await request.post('/api/tools/input', { headers: JSON_HDR, data: { id: tool, text: 'sleep 300', execute: true } });
  await expect.poll(async () => (await (await request.get('/api/tools/' + tool + '/busy')).json()).busy, { timeout: 15_000 }).toBe(true);
  for (const args of [['close-tab', '--at', tab], ['close-window', '--at', tab], ['close-tab']]) {
    const r = await helper('otterctl', otterServer.home, args);
    expect(r.code, args.join(' ')).toBe(1);
    expect(r.err).toContain('--background');
    expect(JSON.parse(r.out).needsConfirm).toBe(true);
    await page.locator('.confirm-cancel').click();
    await expect(page.locator('.confirm-cancel')).toHaveCount(0);
  }
  expect((await focusedTab(page)).tab).toBe(tab);
  expect(await helper('otterctl', otterServer.home, ['close-tab', '--force'])).toMatchObject({ code: 0, err: '' });
  await expect.poll(() => page.evaluate((id) => JSON.stringify((window as any).app.ws.windows).includes(id), tab)).toBe(false);
});

test('FR-UQF-252·260 목록과 who-am-i 는 사용자가 보는 탭을 같은 행으로 알린다', async ({ page, otterServer }) => {
  await waitForInit(page);
  await waitShellReady(page);
  const home = otterServer.home;
  const rows = async () => JSON.parse((await helper('otterctl', home, ['list-workspace', '--json'])).out || '[]') as any[];
  const marked = async () => (await rows()).filter((r) => r.focused).map((r) => r.uuid);
  const first = await focusedTab(page);
  await expect.poll(marked).toEqual([first.tab]);
  expect((await helper('otterctl', home, ['list-workspace'])).out).toMatch(new RegExp('^▶ .*uuid=' + first.tab, 'm'));

  const made = JSON.parse((await helper('otterctl', home, ['new-tab', '--name', '둘째'])).out).newTabs[0].uuid;
  await expect.poll(marked).toEqual([made]);
  await page.locator('#area .pn-tab').first().click();
  await expect.poll(marked).toEqual([first.tab]);
  const pane = JSON.parse((await helper('otterctl', home, ['split-h'])).out).newTabs[0].uuid;
  await expect.poll(marked).toEqual([pane]);
  await page.locator('#area .pn:not(.focused) .xterm-screen').first().click();
  await expect.poll(marked).toEqual([first.tab]);
  await helper('otterctl', home, ['new-window', '--name', '다른 창']);
  await expect.poll(async () => (await rows()).find((r) => r.focused)?.window).toBe('다른 창');
  expect((await helper('otterctl', home, ['focus', first.tab])).code).toBe(0);
  await expect.poll(marked).toEqual([first.tab]);

  await expect.poll(async () => {
    const who = JSON.parse((await helper('otterctl', home, ['who-am-i', '--json'], { OTTERMINAL_TOOL_ID: first.tool })).out);
    const row = (await rows()).find((r) => r.uuid === first.tab);
    return who.shellPid > 0 && ['shellPid', 'tab', 'focused', 'window', 'label'].every((k) => who[k] === row[k]);
  }).toBe(true);

  await page.close();
  await expect.poll(marked).toEqual([]);
});

test('FR-UQF-259 detach --list 는 무엇이 언제부터 도는지 알린다', async ({ page, request, otterServer }) => {
  await waitForInit(page);
  await waitShellReady(page);
  const home = otterServer.home;
  for (const cmd of ['sleep 101', 'sleep 102; true']) expect((await helper('detach', home, ['--run', cmd])).code).toBe(0);
  const idle = (await focusedTab(page)).tool;
  await page.keyboard.press('Control+Shift+T');
  await expect.poll(async () => (await focusedTab(page)).tool).not.toBe(idle);
  await waitShellReady(page);
  const { tool } = await focusedTab(page);
  await request.post('/api/tools/input', { headers: JSON_HDR, data: { id: tool, text: 'sleep 103', execute: true } });
  await expect.poll(async () => (await (await request.get('/api/tools/' + tool + '/busy')).json()).busy, { timeout: 15_000 }).toBe(true);
  expect((await helper('detach', home, [], { OTTERMINAL_TOOL_ID: tool })).code).toBe(0);
  expect((await helper('detach', home, [], { OTTERMINAL_TOOL_ID: idle })).code).toBe(0);
  const line = async (id: string) => (await helper('detach', home, ['--list'])).out.split('\n').find((l) => l.includes(id)) || '';
  await expect.poll(() => line('toolId=' + tool)).toContain('command="sleep"');
  await expect.poll(() => line('toolId=' + idle)).toContain('toolId=' + idle);
  expect(await line('toolId=' + idle)).not.toContain('command=');
  const out = (await helper('detach', home, ['--list'])).out;
  expect(out).toContain('command="sleep 101"');
  expect(out).toContain('command="sleep 102; true"');
  expect(out.trimEnd().split('\n').every((l) => /since="\d{4}-\d\d-\d\d \d\d:\d\d:\d\d"$/.test(l)), out).toBe(true);
});
