import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './harness.mjs';

let answer = { ok: true, status: 200, data: {} };
const ctx = load(['core/screens.js', 'ui/runs-panel.js', 'ui/runs-list.js', 'ui/run-dashboard.js', 'ui/run-timeline.js', 'ui/run-sections.js'], {
  globals: {
    t: (k, p) => (p ? k + JSON.stringify(p) : k), panesOf: () => [], AGENT_STATE_LABEL: { idle: 'idle' }, MS_PER_SEC: 1000,
    RUNS_DETACH_API: '/d', RUNS_ATTACH_API: '/a', apiPost: async () => answer, apiErrText: (r, w) => w,
    I18N: { locale: 'ko' }, console: { warn() {} },
  },
  expose: ['RunsPanel', 'runTimelineRows', 'runHumanMembers', 'runReports', 'RUN_TL_PAGE'],
});
const plain = (v) => JSON.parse(JSON.stringify(v));
const at = (d, h) => new Date(2026, 11, d, h).getTime() / 1000;
const NOW = at(23, 20);

test('V-URT-7 (FR-URT-24): 최신이 위이고 날짜가 바뀌는 자리에 구분선이 선다', () => {
  const tl = [{ at: at(21, 9), kind: 'run_start', text: '목적' }, { at: at(22, 9), kind: 'member_add', memberId: 'a', text: '백엔드' },
    { at: at(22, 10), kind: 'report', memberId: 'a', text: 'succeeded' }, { at: at(23, 9), kind: 'close' }];
  const r = ctx.runTimelineRows(tl, [{ id: 'a', role: '백엔드' }], 50, NOW);
  assert.deepEqual(plain(r.rows.map((x) => x.kind || 'day')), ['close', 'day', 'report', 'member_add', 'day', 'run_start']);
  assert.equal(r.more, false);
});

test('V-URT-7 (FR-URT-24): 줄마다 역할을 적고 합류의 역할은 되풀이하지 않는다', () => {
  const tl = [{ at: at(23, 8), kind: 'member_add', memberId: 'a', text: '백엔드' }, { at: at(23, 9), kind: 'report', memberId: 'a', text: 'succeeded' },
    { at: at(23, 10), kind: 'report', memberId: 'gone', text: 'odd' }];
  const [odd, report, add] = ctx.runTimelineRows(tl, [{ id: 'a', role: '백엔드' }], 50, NOW).rows;
  assert.deepEqual([report.role, report.note], ['백엔드', 'runs.outcome_ok']);
  assert.deepEqual([add.role, add.note], ['백엔드', '']);
  assert.deepEqual([odd.role, odd.note], ['', 'odd']);
});

test('V-URT-7 (FR-URT-24): 처음에는 50줄이고 남으면 더 있다고 말한다', () => {
  const tl = Array.from({ length: 51 }, (_, i) => ({ at: at(23, 1) + i, kind: 'report', memberId: 'm' + i, text: 'failed' }));
  assert.equal(ctx.RUN_TL_PAGE, 50);
  const r = ctx.runTimelineRows(tl, [], ctx.RUN_TL_PAGE, NOW);
  assert.equal(r.rows.length, 50);
  assert.equal(r.rows[0].memberId, 'm50');
  assert.equal(r.more, true);
  assert.equal(ctx.runTimelineRows(tl, [], 100, NOW).more, false);
  assert.deepEqual(plain(ctx.runTimelineRows(undefined, undefined, 50, NOW)), { rows: [], more: false });
});

test('V-URT-5 (FR-URT-20): 열린 Run 의 기다림 · 실패 · 잃음만 고른다', () => {
  const members = ['working', 'waiting', 'done', 'failed', 'lost', 'waiting-children'].map((state) => ({ id: state, state }));
  assert.deepEqual(plain(ctx.runHumanMembers({ state: 'open', members }).map((m) => m.id)), ['waiting', 'failed', 'lost']);
  assert.equal(ctx.runHumanMembers({ state: 'closed', members }).length, 0);
  assert.equal(ctx.runHumanMembers({ state: 'open' }).length, 0);
});

test('V-URT-5 (FR-URT-21): 보고한 멤버만 최신 순서로 고른다', () => {
  const r = ctx.runReports({ members: [{ id: 'a', reportedAt: 5, outcome: 'succeeded' }, { id: 'b' }, { id: 'c', reportedAt: 9, outcome: 'failed' }] });
  assert.deepEqual(plain(r.map((m) => m.id)), ['c', 'a']);
});

test('V-URT-7 (FR-URT-28): 실패 문구는 멤버마다이고 그 멤버의 다음 동작이 성공해야 지워진다', async () => {
  const p = new ctx.RunsPanel({ ws: { windows: [] }, tool: { life: { findToolLocation: () => null } } });
  answer = { ok: false, status: 409, text: '' };
  await p._runDetachMember({ id: 'a' });
  await p._runJumpToMember({ id: 'b' });
  assert.equal(p._runCardErrs.get('a'), 'runs.detach_fail');
  assert.equal(p._runCardErrs.get('b'), 'runs.attach_fail');
  answer = { ok: true, status: 200 };
  await p._runJumpToMember({ id: 'b' });
  assert.equal(p._runCardErrs.get('a'), 'runs.detach_fail');
  assert.equal(p._runCardErrs.has('b'), false);
  await p._runDetachMember({ id: 'a' });
  assert.equal(p._runCardErrs.size, 0);
});
