import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { load } from './harness.mjs';

const ctx = load(['core/screens.js', 'ui/runs-panel.js', 'ui/runs-list.js', 'ui/run-timeline.js'], {
  globals: { t: (k, p) => (p ? k + JSON.stringify(p) : k), panesOf: () => [], AGENT_STATE_LABEL: { idle: 'activity.state_idle' } },
  expose: ['runMemberStateLabel', 'runStateLabel', 'runEventLabel', 'runOutcomeLabel'],
});

const DOMAIN = readFileSync(new URL('../../../rust/crates/webserver/domain/run/src/lib.rs', import.meta.url), 'utf8');
const GRAPH = readFileSync(new URL('../../../rust/crates/webserver/httpapi/src/runs_graph.rs', import.meta.url), 'utf8');

test('V-URT-3 (FR-URT-14): 서버가 내는 상태마다 화면 언어의 이름이 있다', () => {
  const own = ['OPEN', 'CLOSED', 'ABORTED', 'STARTING', 'READY', 'FAILED', 'LOST', 'RELEASED', 'SUCCEEDED', 'WAITING_CHILDREN']
    .map((n) => DOMAIN.match(new RegExp('pub const ' + n + ': &str = "([^"]+)"'))[1]);
  for (const s of own.concat('working', 'waiting', 'done')) assert.notEqual(ctx.runStateLabel(s), s, s);
});

test('V-URT-3 (FR-URT-14): 서버가 내는 사건마다 화면 언어의 이름이 있다', () => {
  const kinds = [...GRAPH.matchAll(/const GRAPH_EVENT_\w+: &str = "([^"]+)"/g)].map((m) => m[1]);
  assert.equal(kinds.length, 5);
  for (const k of kinds) assert.notEqual(ctx.runEventLabel(k), k, k);
});

test('V-URT-3 (FR-URT-14): 보고 결과의 succeeded 는 승계 상태와 다른 이름이다', () => {
  assert.notEqual(ctx.runOutcomeLabel('succeeded'), ctx.runStateLabel('succeeded'));
  assert.notEqual(ctx.runOutcomeLabel('failed'), 'failed');
});

test('V-URT-3 (FR-URT-14): 모르는 값은 원문이고 빈 값은 빈 글이다', () => {
  for (const f of [ctx.runStateLabel, ctx.runEventLabel, ctx.runOutcomeLabel]) {
    assert.equal(f('brand-new'), 'brand-new');
    assert.equal(f('constructor'), 'constructor');
    assert.equal(f(''), '');
    assert.equal(f(undefined), '');
  }
});

test('V-AIN-3 (FR-AIN-13): 중단된 멤버는 상태 옆에 중단을 적는다', () => {
  assert.equal(ctx.runMemberStateLabel({ state: 'ready', interrupted: true }), 'activity.state_idle · activity.interrupted');
  assert.equal(ctx.runMemberStateLabel({ state: 'ready' }), 'activity.state_idle');
});
