import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SOURCE = path.join(ROOT, 'rust/crates/shared/agentadapter/assets/agent-ext.mjs');
const skip = process.platform === 'win32';

const DONE = { role: 'assistant', stopReason: 'stop', content: [{ type: 'text', text: 'all\n done' }] };
const ABORTED = { role: 'assistant', stopReason: 'aborted', content: [] };

async function load(agent, { settles = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-ext-'));
  const out = path.join(dir, 'out');
  const ctl = path.join(dir, 'otterctl');
  fs.writeFileSync(out, '');
  fs.writeFileSync(
    ctl,
    `#!/bin/sh\nIN=$(cat)\ncase "$IN" in *agent_start*) sleep 0.2;; esac\nprintf '%s %s %s\\n' "$1" "$2" "$IN" >> '${out}'\n`,
    { mode: 0o755 },
  );
  const file = path.join(dir, 'ext.mjs');
  fs.writeFileSync(
    file,
    fs
      .readFileSync(SOURCE, 'utf8')
      .replace('__OTTERCTL__', JSON.stringify(ctl))
      .replace('__AGENT__', JSON.stringify(agent)),
  );
  const handlers = new Map();
  const bus = new Map();
  const pi = {
    events: { on: (name, f) => bus.set(name, f) },
    on: (name, f) => handlers.set(name, [...(handlers.get(name) ?? []), f]),
    ...(settles ? { registerMcpServer() {} } : {}),
  };
  (await import(pathToFileURL(file).href)).default(pi);
  const ctx = (hasUI = true) => ({
    hasUI,
    sessionManager: { getSessionId: () => 's1', getSessionFile: () => '/t' },
  });
  const emit = async (name, event = {}, c = ctx()) => {
    for (const f of handlers.get(name) ?? []) await f(event, c);
  };
  const read = () =>
    fs
      .readFileSync(out, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l.slice(l.indexOf('{'))));
  const reports = async (count) => {
    for (let i = 0; i < 100 && read().length < count; i += 1) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 100));
    return read();
  };
  const signal = (data) => bus.get('task:subagent:lifecycle')(data);
  return { emit, signal, reports, read, ctx };
}

const names = (list) => list.map((r) => r.event);

test('보고는 일어난 순서대로 닿는다', { skip }, async () => {
  const x = await load('omp');
  await x.emit('agent_start');
  await x.emit('tool_call', { toolName: 'bash', input: { command: 'ls' } });
  await x.emit('tool_result', { toolName: 'bash' });
  await x.emit('agent_end', { messages: [DONE] });
  const got = await x.reports(4);
  assert.deepEqual(names(got), ['agent_start', 'tool_call', 'tool_result', 'agent_end']);
  assert.equal(got[1].detail, 'ls');
  assert.equal(got[3].detail, 'all done');
  assert.equal(got[3].sessionId, 's1');
});

test('화면이 없는 서브에이전트는 부모로 보고하지 않는다', { skip }, async () => {
  const x = await load('omp');
  await x.emit('session_start', {}, x.ctx(false));
  await x.emit('agent_end', { messages: [DONE] }, x.ctx(false));
  await x.emit('session_start');
  assert.deepEqual(names(await x.reports(1)), ['session_start']);
});

test('이어질 턴은 끝이 아니다', { skip }, async () => {
  const x = await load('omp');
  await x.emit('agent_start');
  await x.emit('agent_end', { messages: [DONE], willContinue: true });
  await x.emit('agent_start');
  await x.emit('agent_end', { messages: [DONE] });
  assert.deepEqual(names(await x.reports(3)), ['agent_start', 'agent_start', 'agent_end']);
});

test('agent_settled 를 내는 pi 는 그것만 끝으로 본다', { skip }, async () => {
  const x = await load('pi', { settles: true });
  await x.emit('agent_start');
  await x.emit('agent_end', { messages: [DONE] });
  await x.emit('agent_start');
  await x.emit('agent_end', { messages: [DONE] });
  await x.emit('agent_settled');
  assert.deepEqual(names(await x.reports(3)), ['agent_start', 'agent_start', 'agent_end']);
});

test('끝은 한 번만 보고한다', { skip }, async () => {
  const x = await load('pi');
  await x.emit('agent_start');
  await x.emit('agent_end', { messages: [DONE] });
  await x.emit('agent_settled');
  assert.deepEqual(names(await x.reports(2)), ['agent_start', 'agent_end']);
});

test('멈춘 턴은 중단으로 보고한다', { skip }, async () => {
  const x = await load('pi');
  await x.emit('agent_start');
  await x.emit('agent_end', { messages: [DONE, ABORTED] });
  assert.deepEqual(names(await x.reports(2)), ['agent_start', 'interrupted']);
});

test('기다림은 무엇을 기다리는지와 함께 보고한다', { skip }, async () => {
  const x = await load('omp');
  await x.emit('tool_approval_requested', { toolName: 'bash', input: { command: 'rm x' } });
  await x.emit('ui_prompt_start', { title: '고르세요' });
  await x.emit('ui_prompt_end');
  const got = await x.reports(3);
  assert.deepEqual(
    got.map((r) => [r.event, r.tool ?? '', r.detail ?? '']),
    [
      ['waiting', 'bash', 'rm x'],
      ['waiting', '', '고르세요'],
      ['session_start', '', ''],
    ],
  );
});

test('종료는 밀린 보고가 닿을 때까지 기다린다', { skip }, async () => {
  const x = await load('omp');
  await x.emit('agent_start');
  await x.emit('session_shutdown');
  assert.deepEqual(names(x.read()), ['agent_start', 'session_shutdown']);
});

test('서브에이전트의 시작과 끝을 부모에서만 한 번 보고한다', { skip }, async () => {
  const x = await load('omp');
  x.signal({ id: 'a0', agent: 'task', status: 'started' });
  await x.emit('session_start', {}, x.ctx(false));
  x.signal({ id: 'a0', agent: 'task', status: 'started' });
  await x.emit('session_start');
  x.signal({ id: 'a1', agent: 'task', status: 'started', description: '찾기' });
  x.signal({ id: 'a1', agent: 'task', status: 'completed' });
  x.signal(null);
  const got = (await x.reports(3)).slice(1);
  assert.deepEqual(
    got.map((r) => [r.event, r.agentId, r.agentType, r.status, r.detail, r.sessionId]),
    [
      ['subagent', 'a1', 'task', 'started', '찾기', 's1'],
      ['subagent', 'a1', 'task', 'completed', '', 's1'],
    ],
  );
});

test('깨진 이벤트와 맥락에도 던지지 않는다', { skip }, async () => {
  const x = await load('omp');
  for (const name of ['agent_start', 'agent_end', 'tool_call', 'tool_approval_requested', 'agent_settled']) {
    await x.emit(name, undefined, {});
    await x.emit(name, null, null);
  }
});
