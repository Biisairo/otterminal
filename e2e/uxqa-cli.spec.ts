import { ChildProcess, spawn } from 'child_process';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { delimiter } from 'path';

import { E2E_BIN, E2E_HOME, E2E_HOST } from '../playwright.config';
import { stopDaemon } from './daemon-cleanup';
import { test, expect, hermeticEnv, pingUntilUp, waitForInit, waitShellReady, JSON_HDR } from './fixtures';

const SLOW_DOCKER_SEC = 12;
const RESTART_PORT_OFFSET = 60;

test.skip(process.platform === 'win32', 'POSIX 셸과 신호를 쓴다');

test('FR-UQF-250 서버를 다시 띄우면 컨테이너 정리가 느려도 곧바로 끊김을 알리고 친 글을 붙잡는다', async ({ browser, otterServer }) => {
  test.setTimeout(120_000);
  const port = otterServer.port + RESTART_PORT_OFFSET;
  const home = E2E_HOME + '/restart-' + otterServer.port;
  const fakeBin = home + '/fake-bin';
  mkdirSync(home + '/tool-home', { recursive: true });
  mkdirSync(home + '/user-home', { recursive: true });
  mkdirSync(fakeBin, { recursive: true });
  writeFileSync(fakeBin + '/docker', `#!/bin/sh\ntouch '${home}/docker-called'\nexec sleep ${SLOW_DOCKER_SEC}\n`, { mode: 0o755 });
  const url = `http://${E2E_HOST}:${port}`;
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
