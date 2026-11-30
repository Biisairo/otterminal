import { ChildProcess, spawn } from 'child_process';
import { mkdirSync } from 'fs';
import { createInterface } from 'readline';

import { E2E_BIN, E2E_HOME, E2E_HOST } from '../playwright.config';
import { stopDaemon } from './daemon-cleanup';
import { test, expect, hermeticEnv, pingUntilUp, waitForInit, waitShellReady, JSON_HDR } from './fixtures';
import { daemonHandover } from './osenv';

/**
 * PERF M6 §3.6 채팅 인계 (FR-CKP-1~6, NFR-CKP-1, D-72~D-74).
 *
 * 같은 홈으로 `start` 를 한 번 더 부르면 데몬이 세션을 유지하며 교체된다(DAEMON_SESSION_KEEP_SRS). 교체 뒤에도
 * 방·참가자·트리 규칙이 그대로고, 쉬던 chat-mcp 는 도구 호출 없이 다시 붙어 유예(60초)가 지나도 같은 참가자로 남는다.
 *
 * **고정 대기의 예외 (`TEST-16`).** 인계 참가자가 유예 뒤에 **지워지지 않음**을 재는 자리의 `waitForTimeout` 하나.
 */

/** 교체를 거는 인스턴스의 포트는 워커 포트에서 이만큼 떨어뜨린다 — 워커 수보다 크고 W5(40)와 다르다. */
const PORT_OFFSET = 50;
/** 데몬 `CHAT_HANDOVER_GRACE`(60초)에 여유를 더한 관찰 시간이다. */
const GRACE_WATCH_MS = 65_000;

type Rpc = { call: (name: string, args?: object) => Promise<any>; proc: ChildProcess };

/** `otterctl chat-mcp` 를 띄워 MCP 를 말한다. argv[0] 이 otterctl 이면 헬퍼로 돈다. */
function chatMcp(env: NodeJS.ProcessEnv, tool: string, session: string): Rpc {
  const proc = spawn(E2E_BIN, ['chat-mcp'], {
    argv0: 'otterctl',
    env: { ...env, OTTERMINAL_TOOL_ID: tool, CLAUDE_CODE_SESSION_ID: session },
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  const waiting = new Map<number, (v: any) => void>();
  createInterface({ input: proc.stdout! }).on('line', (l) => {
    const m = JSON.parse(l);
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  });
  let n = 0;
  const rpc = (method: string, params: object) => new Promise<any>((done) => {
    const id = ++n;
    waiting.set(id, done);
    proc.stdin!.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  rpc('initialize', { protocolVersion: '2025-06-18' });
  return {
    proc,
    call: async (name, args = {}) => {
      const r = await rpc('tools/call', { name, arguments: args });
      const item = r.result.content[0];
      return { err: !!r.result.isError, body: JSON.parse(item.text) };
    },
  };
}

test('H1 (NFR-CKP-1): 데몬 교체 뒤 방·참가자·트리 규칙이 같고, 쉬던 chat-mcp 는 스스로 다시 붙는다', async ({ browser, otterServer }) => {
  test.skip(!daemonHandover, '이 OS 에는 세션 유지 교체가 없다 (D-DSK-7)');
  test.setTimeout(240_000);
  const port = otterServer.port + PORT_OFFSET;
  const home = E2E_HOME + '/handover-' + otterServer.port;
  mkdirSync(home + '/tool-home', { recursive: true });
  const env = { ...hermeticEnv(), OTTERMINAL_HOME: home, OTTERMINAL_TOOL_HOME: home + '/tool-home' };
  const start = () => spawn(E2E_BIN, ['start', '--foreground', '--port', String(port)], { env, stdio: ['ignore', 'pipe', 'ignore'] });
  const base = `http://${E2E_HOST}:${port}`;
  const procs: ChildProcess[] = [start()];
  try {
    await pingUntilUp(base + '/api/ping', 90_000);
    const ctx = await browser.newContext({ baseURL: base });
    const page = await ctx.newPage();
    await waitForInit(page, { clearLocalStorage: true });
    await waitShellReady(page);
    const tool: string = await page.evaluate(() => (window as any).app.testing.focusedTerminal().id);

    const created = await (await ctx.request.post('/api/chat/create', { headers: JSON_HDR, data: { name: 'tree', purpose: 'handover' } })).json();
    const room: string = created.room.id;
    const run = await ctx.request.post('/api/runs', { headers: JSON_HDR,
      data: { objective: 'handover', projection: 'dedicated-window', tree: 'e2e/handover#' + port, chatRoom: room, toolId: tool } });
    expect(run.ok(), await run.text()).toBe(true);

    const a = chatMcp(env, tool, 'session-a');
    procs.push(a.proc);
    const joined = async (m: Rpc) => {
      const r = await m.call('chat_rooms');
      return !r.err && (r.body.rooms || []).some((x: any) => x.id === room && x.joined);
    };
    await expect.poll(() => joined(a), { timeout: 15_000 }).toBe(true);
    const people = async () => {
      const st = await (await ctx.request.get('/api/chat')).json();
      const r = (st.rooms || []).find((x: any) => x.id === room);
      return r ? (r.people || []).map((p: any) => p.id).sort() : null;
    };
    const before = await people();
    expect(before).toHaveLength(2);

    // 교체: 같은 홈으로 다시 띄운다. 새 서버가 옛 서버의 포트를 비우고 데몬을 넘겨받는다.
    const swap = start();
    procs.push(swap);
    let said = '';
    swap.stdout!.on('data', (d) => { said += d });
    await expect.poll(() => said, { timeout: 60_000 }).toContain('otterminald 교체 완료 (세션 유지)');
    await expect.poll(async () => {
      const r = await ctx.request.get('/api/chat').catch(() => null);
      return r?.ok() ? people() : null;
    }, { timeout: 60_000 }).toEqual(before);

    // 트리 규칙도 넘어왔다 — 교체 뒤 새로 붙은 멤버 세션이 규칙으로 트리 방에 든다 (FR-CKP-6).
    const b = chatMcp(env, tool, 'session-b');
    procs.push(b.proc);
    await expect.poll(() => joined(b), { timeout: 15_000 }).toBe(true);

    // a 는 도구를 부르지 않았다. 스스로 다시 붙었으면 유예가 지나도 지워지지 않는다 (FR-CKP-4·5).
    await page.waitForTimeout(GRACE_WATCH_MS);
    const after = await people();
    for (const id of before) expect(after).toContain(id);
    expect(await joined(a)).toBe(true);
    await ctx.close();
  } finally {
    for (const p of procs.reverse()) p.kill('SIGTERM');
    stopDaemon(home);
  }
});
