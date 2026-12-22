import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './harness.mjs';

const calls = [];
let answer = () => ({ ok: true, status: 200 });
const ctx = load(['core/base/component.js', 'core/base/controller.js', 'core/screens.js', 'ui/runs-panel.js', 'ui/runs-list.js', 'core/activity-list.js'], {
  globals: {
    t: (k, p) => (p ? k + JSON.stringify(p) : k), panesOf: () => [], AGENT_STATE_LABEL: { idle: 'idle' },
    RUNS_API: '/api/runs', RUNS_CLOSE_API: '/api/runs/close', RUN_TAB_NAME_MAX: 24,
    apiDel: async (u) => { calls.push(u); return answer(u) }, apiPost: async (u, b) => { calls.push(u + ' ' + b.runId); return answer(u, b) },
    apiErrText: (r, w) => w, document: { activeElement: null, querySelector: () => null },
  },
  expose: ['RunsPanel', 'runsSplit', 'runRowCounts', 'runNeedsHuman', 'runTabName', 'ACTIVITY_SECTIONS'],
});
const plain = (v) => JSON.parse(JSON.stringify(v));
const run = (id, state, at, over = {}) => ({ id, state, createdAt: at, members: [], actions: { 'run.delete': { ok: true } }, ...over });

function panel(list = []) {
  const p = new ctx.RunsPanel({ agents: { agentsRender() {} }, ws: { windows: [] } });
  p._runsList = list;
  p.refreshed = 0;
  p._runsRefresh = async () => { p.refreshed++ };
  calls.length = 0;
  answer = () => ({ ok: true, status: 200 });
  return p;
}

test('V-URT-3 (FR-URT-10): 열린 Run 이 먼저이고 저마다 마지막 활동이 최근인 순서다', () => {
  const s = ctx.runsSplit([run('a', 'closed', 90), run('b', 'open', 10), run('c', 'open', 5, { members: [{ contextAt: 50 }] }), run('d', 'aborted', 95)]);
  assert.deepEqual(plain(s.open.map((r) => r.id)), ['c', 'b']);
  assert.deepEqual(plain(s.ended.map((r) => r.id)), ['d', 'a']);
});

test('V-URT-3 (FR-URT-10): 빈 목록과 끝난 것만 있는 목록', () => {
  assert.deepEqual(plain(ctx.runsSplit(undefined)), { open: [], ended: [] });
  const s = ctx.runsSplit([run('a', 'closed', 1)]);
  assert.equal(s.open.length, 0);
  assert.equal(s.ended.length, 1);
});

test('V-URT-3 (FR-URT-10): 배지는 열린 Run 만 센다', () => {
  const sec = ctx.ACTIVITY_SECTIONS.find((x) => x.key === 'runs');
  const p = panel([run('a', 'closed', 1), run('b', 'open', 1), run('c', 'open', 1)]);
  assert.equal(sec.badge({ runsPanel: () => p }, []).n, 2);
  assert.equal(sec.badge({ runsPanel: () => panel([run('a', 'closed', 1)]) }, []).n, 0);
});

test('V-URT-3 (FR-URT-13): 사람 차례를 먼저 말하고 0 인 것은 뺀다', () => {
  const m = (...s) => s.map((state) => ({ state }));
  assert.deepEqual(plain(ctx.runRowCounts(m('working', 'lost', 'waiting', 'working', 'failed', 'waiting', 'done')).map((c) => [c.state, c.n])),
    [['waiting', 2], ['failed', 1], ['lost', 1], ['working', 2]]);
  assert.deepEqual(plain(ctx.runRowCounts(m('working')).map((c) => c.state)), ['working']);
  assert.deepEqual(plain(ctx.runRowCounts(undefined)), []);
});

test('V-URT-3 (FR-URT-13): 사람 차례는 열린 Run 에서만 주의다', () => {
  assert.equal(ctx.runNeedsHuman(run('a', 'open', 1, { members: [{ state: 'lost' }] })), true);
  assert.equal(ctx.runNeedsHuman(run('a', 'open', 1, { members: [{ state: 'working' }, { state: 'waiting-children' }] })), false);
  assert.equal(ctx.runNeedsHuman(run('a', 'closed', 1, { members: [{ state: 'failed' }] })), false);
});

test('FR-URT-12: 탭 이름은 목적의 앞부분이고 목적이 비면 Run <id> 다', () => {
  assert.equal(ctx.runTabName({ objective: '짧은 목적', short: 'a1' }), '짧은 목적');
  assert.equal(ctx.runTabName({ objective: '첫 줄\n둘째 줄', short: 'a1' }), '첫 줄');
  const long = ctx.runTabName({ objective: '가'.repeat(40), short: 'a1' });
  assert.equal([...long].length, 24);
  assert.ok(long.endsWith('…'));
  assert.equal(ctx.runTabName({ objective: '  ', short: 'a1' }), 'Run a1');
  assert.equal(ctx.runTabName({}), 'Run');
});

test('V-URT-3 (FR-URT-11): 모두 삭제는 하나가 실패해도 나머지를 지우고 실패 수를 남긴다', async () => {
  const p = panel([run('a', 'closed', 1), run('b', 'closed', 1), run('c', 'closed', 1), run('d', 'closed', 1)]);
  answer = (u) => (u.endsWith('/b') ? { ok: false, status: 500 } : u.endsWith('/c') ? { ok: false, status: 404 } : { ok: true, status: 200 });
  await p._runsDeleteEnded(['a', 'b', 'c']);
  assert.deepEqual([...calls], ['/api/runs/a', '/api/runs/b', '/api/runs/c']);
  assert.equal(p.refreshed, 1);
  assert.match(p._runsErrOf('ended'), /runs\.delete_some_fail\{"n":1\}/);
  assert.equal(p._runsPendingOf('ended'), '');
});

test('V-URT-2 (FR-URT-5): 진행 중 표시와 실패는 그 Run 의 것이다', async () => {
  const p = panel([run('a', 'open', 1), run('b', 'open', 1)]);
  let free;
  answer = (u, b) => (b && b.runId === 'a' ? new Promise((r) => { free = () => r({ ok: false, status: 500 }) }) : { ok: true, status: 200 });
  const first = p._runsClose('a');
  assert.equal(p._runsPendingOf('a'), 'close');
  assert.equal(p._runsPendingOf('b'), '');
  await p._runsClose('b');
  assert.equal(p._runsPendingOf('a'), 'close');
  free();
  await first;
  assert.equal(p._runsPendingOf('a'), '');
  assert.equal(p._runsErrOf('a'), 'runs.close_fail');
  assert.equal(p._runsErrOf('b'), '');
});
