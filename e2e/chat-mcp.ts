import { ChildProcess, spawn } from 'child_process';
import { createInterface } from 'readline';

import { E2E_BIN } from '../playwright.config';

export type Rpc = { call: (name: string, args?: object) => Promise<any>; proc: ChildProcess };

/** `otterctl chat-mcp` 를 띄워 MCP 를 말한다. argv[0] 이 otterctl 이면 헬퍼로 돈다. */
export function chatMcp(env: NodeJS.ProcessEnv, tool: string, session: string): Rpc {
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
