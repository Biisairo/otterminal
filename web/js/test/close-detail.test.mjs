import assert from 'node:assert/strict';
import { test } from 'node:test';

import { load, plain } from './harness.mjs';

const lines = (app, ids) => plain(load(['core/agent-text.js', 'core/close-detail.js'], {
  expose: ['closeDetailLines'],
  globals: {
    t: (k, p) => k + ':' + p.n, tabName: (tab) => tab.name, DEFAULT_TOOL_NAME: 'Shell',
    AGENT_STATE_LABEL: { working: '작업 중', idle: '쉬는 중' }, ACTIVITY_STATE: { DONE: 'done' },
  },
}).closeDetailLines(app, ids));
const app = (o = {}) => ({
  fgNames: new Map(o.fg || []), _activity: new Map(o.act || []), todos: { all: o.todos || null },
  tool: { life: { findToolLocation: (id) => (id === 'gone' ? null : { tab: { name: 'tab-' + id } }) } },
});

test('FR-UQF-238: 이름·도는 것·에이전트 상태·남은 할 일을 한 줄에 적는다', () => {
  const a = app({ fg: [['a', 'claude'], ['b', 'tab-b']], act: [['a', { state: 'working' }]], todos: [{ toolId: 'a', total: 5, done: 2, asks: [] }] });
  assert.deepEqual(lines(a, ['a', 'b']), ['tab-a · claude · 작업 중 · close.todo_left:3', 'tab-b']);
});

test('FR-UQF-238: 할 일을 모르거나 다 끝났으면 적지 않고, 탭이 없으면 기본 이름이다', () => {
  assert.deepEqual(lines(app({ todos: [{ toolId: 'a', total: 2, done: 2, asks: [] }] }), ['a']), ['tab-a']);
  assert.deepEqual(lines(app(), ['a', 'gone']), ['tab-a', 'Shell']);
});

test('FR-UQF-238: 다섯을 넘으면 나머지는 수로 적는다', () => {
  const r = lines(app(), ['1', '2', '3', '4', '5', '6', '7']);
  assert.equal(r.length, 6);
  assert.equal(r[5], 'close.more:2');
});
