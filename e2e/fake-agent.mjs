import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const [dir, agent, ...args] = process.argv.slice(2);
const CODEX_VERSION = 'codex-cli 0.180.0';
const QUEUE_POLL_MS = 100;
const STEP_MS = 100;
const MORE_STEPS = 150;
const COMMAND = 'npm test';
const ANSWER = 'fake answer';
const TAKES_VALUE = ['-c', '-e', '--model'];
const session = randomUUID();
const queueOf = (id) => join(dir, `queue-${id}.jsonl`);

const note = (what, more) => appendFileSync(join(dir, 'log.jsonl'), JSON.stringify({ agent, session, what, ...more }) + '\n');
const say = (text) => process.stdout.write(text + '\n');
const valueOf = (name) => (args.find((a) => a.startsWith(`${name}=`)) || '').slice(name.length + 1);

function finishTodo() {
  const otterctl = join(process.env.OTTERMINAL_HOME, 'bin', process.platform === 'win32' ? 'otterctl.exe' : 'otterctl');
  const todo = (...rest) => spawnSync(otterctl, ['todo', ...rest], { encoding: 'utf8' }).stdout;
  const item = JSON.parse(todo('list')).items.find((i) => i.state !== 'done');
  if (item) todo('edit', item.id, '--rev', String(item.rev), '--state', 'done', '--result', `finished by ${agent}`);
}

function openTurns(play) {
  const waiting = [];
  let release;
  let isRunning = false;

  const next = async () => {
    if (isRunning || !waiting.length) return;
    isRunning = true;
    const text = waiting.shift();
    const gate = text.includes('HOLD') ? new Promise((done) => { release = done }) : undefined;
    await play(text, gate);
    if (/todo/i.test(text)) finishTodo();
    note('end', { text });
    isRunning = false;
    next();
  };
  return {
    isRunning: () => isRunning,
    submit: (text) => {
      waiting.push(text);
      next();
    },
    typed: () => {
      if (!release) return false;
      release();
      release = undefined;
      return true;
    },
  };
}

const heard = (text) => {
  note('user', { text });
  say(`heard: ${text}`);
};

function codex() {
  const hooksOf = (event) =>
    [...valueOf(`hooks.${event}`).matchAll(/command=("(?:[^"\\]|\\.)*")/g)].map(([, command]) => JSON.parse(command));
  const run = (command, payload) =>
    new Promise((done) => {
      const p = spawn(command, { shell: true, stdio: ['pipe', 'ignore', 'ignore'] });
      p.on('close', done);
      p.stdin.on('error', () => {});
      p.stdin.end(JSON.stringify(payload));
    });
  const hook = async (event, more) => {
    const payload = { session_id: session, transcript_path: null, cwd: process.cwd(), hook_event_name: event, ...more };
    await Promise.all(hooksOf(event).map((command) => run(command, payload)));
  };

  const [, command, list, env] = /^\{command=(".*?"),args=(\[.*?\]),env=\{(.*?)\},/.exec(valueOf('mcp_servers.otterminal'));
  const pairs = [...env.matchAll(/("(?:[^"\\]|\\.)*")=("(?:[^"\\]|\\.)*")/g)].map(([, k, v]) => [JSON.parse(k), JSON.parse(v)]);
  const mcp = spawn(JSON.parse(command), JSON.parse(list), {
    env: { ...process.env, ...Object.fromEntries(pairs) },
    stdio: ['pipe', 'ignore', 'ignore'],
  });
  mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }) + '\n');

  let isFresh = true;
  const turns = openTurns(async (text, gate) => {
    if (isFresh) await hook('SessionStart', { source: 'startup' });
    isFresh = false;
    const turn = { turn_id: randomUUID() };
    heard(text);
    await hook('UserPromptSubmit', { ...turn, prompt: text });
    const use = { ...turn, tool_name: 'Bash', tool_input: { command: COMMAND } };
    await hook('PreToolUse', use);
    await gate;
    await hook('PostToolUse', { ...use, tool_response: '' });
    await hook('Stop', { ...turn, last_assistant_message: ANSWER });
  });

  let read = 0;
  setInterval(() => {
    if (turns.isRunning() || !existsSync(queueOf(session))) return;
    const lines = readFileSync(queueOf(session), 'utf8').split('\n').slice(0, -1);
    for (; read < lines.length; read += 1) turns.submit(JSON.parse(lines[read]));
  }, QUEUE_POLL_MS);
  return {
    turns,
    leave: async () => {
      await hook('SessionEnd', { reason: 'exit' });
      mcp.stdin.end();
    },
  };
}

async function extended() {
  const handlers = new Map();
  const steered = [];
  const pi = {
    events: { on: () => {} },
    on: (name, f) => handlers.set(name, [...(handlers.get(name) ?? []), f]),
    registerTool: () => {},
    registerCommand: () => {},
    sendUserMessage: (text) => (turns.isRunning() ? steered.push(text) : turns.submit(text)),
    ...(agent === 'pi' ? { registerMcpServer: () => {} } : {}),
  };
  const ctx = {
    hasUI: true,
    isIdle: () => !turns.isRunning(),
    signal: { aborted: false },
    getContextUsage: () => undefined,
    ui: { getEditorText: () => '', setEditorText: () => {} },
    sessionManager: { getSessionId: () => session, getSessionFile: () => '' },
  };
  const emit = async (name, event = {}) => {
    for (const f of handlers.get(name) ?? []) await f(event, ctx);
  };
  const enter = async (text) => {
    heard(text);
    await emit('message_start', { message: { role: 'user', content: text } });
  };
  const turns = openTurns(async (text, gate) => {
    await emit('before_agent_start', { systemPrompt: '' });
    await emit('agent_start');
    await enter(text);
    const use = { toolName: 'bash', toolCallId: randomUUID(), input: { command: COMMAND } };
    await emit('tool_call', use);
    await gate;
    await emit('tool_result', { ...use, content: [] });
    const step = () => emit('turn_end', { message: { role: 'assistant', stopReason: 'toolUse' }, toolResults: [{}] });
    await step();
    for (let i = 0; i < MORE_STEPS && text.includes('STEPS') && !steered.length; i += 1) {
      await sleep(STEP_MS);
      await step();
    }
    while (steered.length) await enter(steered.shift());
    await emit('agent_end', { messages: [{ role: 'assistant', stopReason: 'stop', content: [{ type: 'text', text: ANSWER }] }] });
    await emit('agent_settled');
  });
  const extension = await import(pathToFileURL(args[args.indexOf('-e') + 1]).href);
  extension.default(pi);
  await emit('session_start');
  return { turns, leave: () => emit('session_shutdown') };
}

async function chat() {
  note('start', { args, codexHome: process.env.CODEX_HOME || '' });
  const { turns, leave } = agent === 'codex' ? codex() : await extended();
  createInterface({ input: process.stdin }).on('line', async (line) => {
    note('line', { text: line });
    if (turns.typed() || !line) return;
    if (line !== 'quit') return turns.submit(line);
    await leave();
    process.exit(0);
  });
  say(`fake ${agent} ready`);
  const first = args.find((a, i) => !a.startsWith('-') && !TAKES_VALUE.includes(args[i - 1]));
  if (first) turns.submit(first);
}

if (args[0] === '--version') say(CODEX_VERSION);
else if (args[0] === 'queue') {
  const [thread, message] = ['--thread', '--message'].map(valueOf);
  appendFileSync(queueOf(thread), JSON.stringify(message) + '\n');
} else await chat();
