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

const LINK = `
import fs from 'node:fs';
const [dir] = process.argv.slice(2);
fs.appendFileSync(dir + '/starts', process.pid + '\\n');
let read = 0;
setInterval(() => {
  const lines = fs.readFileSync(dir + '/offers', 'utf8').split('\\n').slice(0, -1);
  for (; read < lines.length; read += 1) {
    if (lines[read] === 'exit') {
      fs.writeFileSync(dir + '/offers', '');
      process.exit(0);
    }
    process.stdout.write(lines[read] + '\\n');
  }
}, 10);
process.stdin.on('data', (d) => fs.appendFileSync(dir + '/results', d));
process.stdin.on('end', () => {
  fs.writeFileSync(dir + '/ended', '');
  process.exit(0);
});
`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(what, isDone) {
  for (let i = 0; i < 200; i += 1) {
    if (isDone()) return;
    await sleep(25);
  }
  assert.fail(what);
}

async function load(agent, { settles = false, linked = false, landMs = 10_000 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-ext-'));
  const at = (name) => path.join(dir, name);
  const out = at('out');
  const ctl = at('otterctl');
  for (const name of ['out', 'offers', 'results', 'starts']) fs.writeFileSync(at(name), '');
  fs.writeFileSync(at('link.mjs'), LINK);
  fs.writeFileSync(
    ctl,
    `#!/bin/sh\n[ "$1" = prompt-link ] && exec '${process.execPath}' '${at('link.mjs')}' '${dir}'\nIN=$(cat)\ncase "$IN" in *agent_start*) sleep 0.2;; esac\nprintf '%s %s %s\\n' "$1" "$2" "$IN" >> '${out}'\n`,
    { mode: 0o755 },
  );
  const file = at('ext.mjs');
  fs.writeFileSync(
    file,
    fs
      .readFileSync(SOURCE, 'utf8')
      .replace('__OTTERCTL__', JSON.stringify(ctl))
      .replace('__AGENT__', JSON.stringify(agent))
      .replace(/const LAND_MS = [\d_]+/, `const LAND_MS = ${landMs}`),
  );
  if (linked) process.env.OTTERMINAL_TOOL_ID = 't1';
  else delete process.env.OTTERMINAL_TOOL_ID;
  const handlers = new Map();
  const bus = new Map();
  const sent = [];
  const screen = { isIdle: true, draft: '', isAborted: false, refuse: undefined };
  const pi = {
    events: { on: (name, f) => bus.set(name, f) },
    on: (name, f) => handlers.set(name, [...(handlers.get(name) ?? []), f]),
    sendUserMessage: (...args) => {
      if (screen.refuse) throw new Error(screen.refuse);
      sent.push(args);
    },
    ...(settles ? { registerMcpServer() {} } : {}),
  };
  (await import(pathToFileURL(file).href)).default(pi);
  const ctx = (hasUI = true) => ({
    hasUI,
    isIdle: () => screen.isIdle,
    signal: { aborted: screen.isAborted },
    ui: {
      getEditorText: () => screen.draft,
      setEditorText: (text) => {
        screen.draft = text;
      },
    },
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
  const lines = (name) => fs.readFileSync(at(name), 'utf8').split('\n').filter(Boolean);
  const link = {
    sent,
    screen,
    starts: () => lines('starts').length,
    hasEnded: () => fs.existsSync(at('ended')),
    results: () => lines('results').map((l) => JSON.parse(l)),
    raw: (line) => fs.appendFileSync(at('offers'), `${line}\n`),
    offer: (id, text, more = {}) => link.raw(JSON.stringify({ t: 'offer', id, text, ...more })),
    open: async () => {
      await emit('session_start');
      await until('연결을 열지 않았다', () => link.starts() === 1);
    },
    begin: async () => {
      screen.isIdle = false;
      await emit('agent_start');
    },
    end: async (message = DONE) => {
      screen.isIdle = true;
      await emit('agent_end', { messages: [message] });
    },
    land: (text) => emit('message_start', { message: { role: 'user', content: [{ type: 'text', text }] } }),
    sentCount: (n) => until(`보낸 글이 ${n}건이 아니다: ${JSON.stringify(sent)}`, () => sent.length === n),
    resultCount: (n) =>
      until(`결과가 ${n}건이 아니다: ${JSON.stringify(link.results())}`, () => link.results().length === n),
  };
  return { emit, signal, reports, read, ctx, link };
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

test('쉬는 중의 글은 곧바로 넣고, 들어간 것을 보고 답한다', { skip }, async (t) => {
  const { emit, link } = await load('pi', { linked: true });
  t.after(() => emit('session_shutdown'));
  await link.open();
  link.offer('1', '안녕');
  await link.sentCount(1);
  assert.deepEqual(link.sent[0], ['안녕']);
  await sleep(100);
  assert.deepEqual(link.results(), []);
  await link.begin();
  await link.land('안녕');
  await link.resultCount(1);
  assert.deepEqual(link.results(), [{ t: 'result', id: '1', result: 'entered' }]);
});

test('일하는 중의 메시지는 도구가 끝난 턴 경계에서만 넣는다', { skip }, async (t) => {
  const { emit, link } = await load('omp', { linked: true });
  t.after(() => emit('session_shutdown'));
  await link.open();
  await link.begin();
  link.offer('1', '급한 일', { mid: true });
  await sleep(200);
  await emit('turn_end', { message: DONE, toolResults: [] });
  assert.deepEqual(link.sent, []);
  await emit('turn_end', { message: { role: 'assistant', stopReason: 'toolUse' }, toolResults: [{}] });
  assert.deepEqual(link.sent, [['급한 일', { deliverAs: 'steer' }]]);
  await link.land('급한 일');
  await link.resultCount(1);
  assert.equal(link.results()[0].result, 'entered');
});

test('턴이 끝나거나 멈출 때까지 넣지 못한 메시지는 돌려준다', { skip }, async (t) => {
  const { emit, ctx, link } = await load('pi', { linked: true });
  t.after(() => emit('session_shutdown'));
  await link.open();
  link.offer('1', '늦은 글', { mid: true });
  await link.resultCount(1);
  await link.begin();
  link.offer('2', '끝까지 기다린 글', { mid: true });
  await sleep(200);
  await link.end();
  await link.resultCount(2);
  await link.begin();
  link.offer('3', '멈춘 턴의 글', { mid: true });
  await sleep(200);
  link.screen.isAborted = true;
  await emit('turn_end', { message: { role: 'assistant', stopReason: 'toolUse' }, toolResults: [{}] }, ctx());
  await link.end(ABORTED);
  await link.resultCount(3);
  assert.deepEqual(link.sent, []);
  assert.deepEqual(
    link.results().map((r) => [r.id, r.result]),
    [
      ['1', 'missed'],
      ['2', 'missed'],
      ['3', 'missed'],
    ],
  );
});

test('도는 턴과 겹친 글은 쉴 때까지 들고 있다가 하나씩 넣는다', { skip }, async (t) => {
  const { emit, link } = await load('pi', { linked: true });
  t.after(() => emit('session_shutdown'));
  await link.open();
  await link.begin();
  link.offer('1', '하나');
  link.offer('2', '둘');
  await sleep(400);
  assert.deepEqual(link.sent, []);
  await link.end();
  await link.sentCount(1);
  await sleep(400);
  assert.equal(link.sent.length, 1);
  await link.begin();
  await link.land('하나');
  await link.end();
  await link.sentCount(2);
  assert.deepEqual(link.sent[1], ['둘']);
});

test('글이 들어가며 지워진 초안을 되돌린다', { skip }, async (t) => {
  const { emit, link } = await load('omp', { linked: true });
  t.after(() => emit('session_shutdown'));
  await link.open();
  link.screen.draft = '쓰던 글';
  link.offer('1', '안녕');
  await link.sentCount(1);
  await link.land('안녕');
  link.screen.draft = '';
  await until('초안이 돌아오지 않았다', () => link.screen.draft === '쓰던 글');
});

test('넣지 못한 글은 까닭과 함께 돌려준다', { skip }, async (t) => {
  const { emit, link } = await load('pi', { linked: true, landMs: 100 });
  t.after(() => emit('session_shutdown'));
  await link.open();
  link.screen.refuse = 'no model';
  link.offer('1', '하나');
  await link.resultCount(1);
  assert.equal(link.results()[0].result, 'dropped');
  assert.match(link.results()[0].reason, /no model/);
  link.screen.refuse = undefined;
  link.offer('2', '둘');
  await link.resultCount(2);
  assert.deepEqual([link.results()[1].id, link.results()[1].result], ['2', 'dropped']);
});

test('연결이 끊기면 다시 열고, 닫으라고 하면 열지 않는다', { skip }, async (t) => {
  const { emit, link } = await load('pi', { linked: true });
  t.after(() => emit('session_shutdown'));
  await link.open();
  link.raw('깨진 줄');
  await link.resultCount(1);
  assert.equal(link.results()[0].t, 'error');
  link.raw('exit');
  await until('다시 열지 않았다', () => link.starts() === 2);
  link.offer('1', '안녕');
  await link.sentCount(1);
  link.raw(JSON.stringify({ t: 'closed' }));
  link.raw('exit');
  await sleep(600);
  assert.equal(link.starts(), 2);
});

test('화면이 없거나 탭 밖이면 연결하지 않고, 끝나면 닫는다', { skip }, async () => {
  const outside = await load('pi');
  await outside.emit('session_start');
  const x = await load('omp', { linked: true });
  await x.emit('session_start', {}, x.ctx(false));
  await sleep(300);
  assert.equal(outside.link.starts() + x.link.starts(), 0);
  await x.link.open();
  await x.emit('session_start');
  await sleep(300);
  assert.equal(x.link.starts(), 1);
  await x.emit('session_shutdown');
  await until('연결이 남았다', x.link.hasEnded);
  await sleep(300);
  assert.equal(x.link.starts(), 1);
});

const CHAT = '[otterminal 채팅] 사용자가 채팅으로 한 말이다. 답은 chat_send 로 room="r1", reply_to="m1" 을 넣어 보낸다.\n뭐 해?';

async function asked(t, agent = 'pi') {
  const x = await load(agent, { linked: true });
  t.after(() => x.emit('session_shutdown'));
  await x.link.open();
  x.link.offer('1', CHAT, { asUser: true });
  await x.link.sentCount(1);
  await x.link.begin();
  await x.link.land(CHAT);
  return x;
}

test('답하지 않은 채팅은 한 번 다시 알리고, 그래도 답이 없으면 알린다', { skip }, async (t) => {
  const { link } = await asked(t);
  await link.end();
  await link.sentCount(2);
  const [reminder] = link.sent[1];
  assert.match(reminder, /room="r1", reply_to="m1"/);
  await link.begin();
  await link.land(reminder);
  await link.end();
  await link.resultCount(2);
  assert.deepEqual(link.results()[1], { t: 'unanswered', room: 'r1', id: 'm1' });
  await sleep(300);
  assert.equal(link.sent.length, 2);
});

test('채팅으로 답했거나 멈춘 턴은 다시 알리지 않는다', { skip }, async (t) => {
  const told = await asked(t);
  await told.emit('tool_result', { toolName: 'mcp__otterminal__chat_send', input: { room: 'r1' }, isError: false });
  await told.link.end();
  const stopped = await asked(t);
  await stopped.link.end(ABORTED);
  await sleep(400);
  assert.equal(told.link.sent.length, 1);
  assert.equal(stopped.link.sent.length, 1);
});

test('실패한 답은 답으로 보지 않고, 실패한 턴은 곧바로 알린다', { skip }, async (t) => {
  const { emit, link } = await asked(t, 'omp');
  await emit('tool_result', { toolName: 'mcp__otterminal__chat_send', input: { room: 'r1' }, isError: true });
  await link.end({ role: 'assistant', stopReason: 'error', content: [] });
  await link.resultCount(2);
  assert.equal(link.results()[1].t, 'unanswered');
  assert.equal(link.sent.length, 1);
});

test('멈춘 턴의 끝이 새 턴의 시작보다 늦게 와도 새 턴의 끝을 보고한다', { skip }, async () => {
  const x = await load('omp');
  await x.emit('agent_start');
  await x.emit('agent_start');
  await x.emit('agent_end', { messages: [ABORTED] });
  await x.emit('agent_end', { messages: [DONE] });
  assert.deepEqual(names(await x.reports(5)), [
    'agent_start',
    'agent_start',
    'interrupted',
    'agent_start',
    'agent_end',
  ]);
});

test('글을 넣는 중에 멈추면 이어지는 턴이 있어도 중단으로 보고한다', { skip }, async (t) => {
  const { emit, reports, link } = await load('omp', { linked: true });
  t.after(() => emit('session_shutdown'));
  await link.open();
  await emit('agent_start');
  await emit('agent_end', { messages: [ABORTED], willContinue: true });
  await emit('agent_start');
  link.offer('1', '급한 일', { mid: true });
  await sleep(200);
  await emit('turn_end', { message: { role: 'assistant', stopReason: 'toolUse' }, toolResults: [{}] });
  await emit('agent_end', { messages: [ABORTED], willContinue: true });
  await emit('agent_start');
  await link.land('급한 일');
  await emit('agent_end', { messages: [DONE] });
  assert.deepEqual(names(await reports(6)), [
    'session_start',
    'agent_start',
    'agent_start',
    'interrupted',
    'agent_start',
    'agent_end',
  ]);
});
