import { spawn } from 'child_process';
import { mkdirSync, readFileSync } from 'fs';
import { join } from 'path';

import { E2E_BIN, E2E_HOME, E2E_HOST } from '../playwright.config';
import { stopDaemon } from './daemon-cleanup';
import { test, expect, hermeticEnv, pingUntilUp, waitForInit, waitShellReady, JSON_HDR } from './fixtures';

/**
 * PERF M6 §3.6 트리 Run 의 방 복구 (FR-RRM-1~3, D-75·D-76).
 *
 * 데몬이 죽으면 채팅이 사라진다(진짜 재시작은 인계가 없다, D-72). 서버는 데몬을 다시 띄워 붙은 뒤 열린 트리 Run 의 방을
 * 맞추고, 방이 없으면 같은 이름·목적으로 되살려 Run 의 `chatRoom` 을 바꾼다. 죽이는 데몬은 이 시험이 띄운 인스턴스의 것이다.
 */

/** 데몬을 죽이는 인스턴스의 포트는 워커 포트에서 이만큼 떨어뜨린다 — W5(40)·H1(50)과 다르다. */
const PORT_OFFSET = 60;

test('R1 (FR-RRM-1·3): 데몬이 죽어 방을 잃은 트리 Run 은 다시 붙은 뒤 같은 이름·목적의 새 방을 얻는다', async ({ browser, otterServer }) => {
  test.setTimeout(180_000);
  const port = otterServer.port + PORT_OFFSET;
  const home = E2E_HOME + '/treeroom-' + otterServer.port;
  mkdirSync(home + '/tool-home', { recursive: true });
  const env = { ...hermeticEnv(), OTTERMINAL_HOME: home, OTTERMINAL_TOOL_HOME: home + '/tool-home' };
  const proc = spawn(E2E_BIN, ['start', '--foreground', '--port', String(port)], { env, stdio: ['ignore', 'ignore', 'ignore'] });
  const base = `http://${E2E_HOST}:${port}`;
  try {
    await pingUntilUp(base + '/api/ping', 90_000);
    const ctx = await browser.newContext({ baseURL: base });
    const page = await ctx.newPage();
    await waitForInit(page, { clearLocalStorage: true });
    await waitShellReady(page);
    const tool: string = await page.evaluate(() => (window as any).app.testing.focusedTerminal().id);

    const created = await (await ctx.request.post('/api/chat/create', { headers: JSON_HDR, data: { name: 'tree-r1', purpose: 'room recover' } })).json();
    const room: string = created.room.id;
    const started = await ctx.request.post('/api/runs', { headers: JSON_HDR,
      data: { objective: 'recover', projection: 'dedicated-window', tree: 'e2e/treeroom#' + port, chatRoom: room, toolId: tool } });
    expect(started.ok(), await started.text()).toBe(true);
    const run = await started.json();
    expect(run.chatRoomName).toBe('tree-r1');

    process.kill(parseInt(readFileSync(join(home, 'paned.pid'), 'utf8').trim(), 10), 'SIGKILL');

    const chatRoom = async () => {
      const r = await ctx.request.get('/api/runs?id=' + run.id).catch(() => null);
      return r?.ok() ? (await r.json()).chatRoom : room;
    };
    await expect.poll(chatRoom, { timeout: 90_000 }).not.toBe(room);
    const fresh = await chatRoom();
    const st = await (await ctx.request.get('/api/chat')).json();
    const got = (st.rooms || []).find((r: any) => r.id === fresh);
    expect(got, JSON.stringify(st.rooms)).toBeTruthy();
    expect([got.name, got.purpose, got.joined]).toEqual(['tree-r1', 'room recover', true]);
    const graph = await (await ctx.request.get('/api/runs/' + run.id + '/graph')).json();
    expect(graph.roomError).toBeUndefined();
    await ctx.close();
  } finally {
    proc.kill('SIGTERM');
    stopDaemon(home);
  }
});
