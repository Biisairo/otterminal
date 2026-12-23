import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './harness.mjs';

const store = new Map();
const ctx = load(['core/screens.js', 'ui/runs-panel.js', 'ui/run-tree.js', 'ui/run-tree-list.js'], {
  globals: {
    t: (k) => k, panesOf: () => [], STORE_KEYS: { runTreeView: 'runTreeView' },
    PrefStore: { local: { get: (k) => store.get(k) ?? null, set: (k, v) => store.set(k, v) } },
  },
  expose: ['RunsPanel', 'runTreeRows'],
});
const { RunsPanel, runTreeRows } = ctx;
const n = (id, parent = '', over = {}) => ({ id, role: id, parent, state: 'working', ...over });
const shape = (nodes, folded = []) => [...runTreeRows(nodes, new Set(folded))].map((r) => [r.n.id, r.depth, r.kids, r.folded].join(' '));

test('V-URT-8: 목록은 깊이 우선으로 들여쓴 행이고, 접으면 그 아래가 모두 빠진다', () => {
  const nodes = [n('a'), n('b', 'a'), n('c', 'b'), n('d', 'a')];
  assert.deepEqual(shape(nodes), ['a 0 true false', 'b 1 true false', 'c 2 false false', 'd 1 false false']);
  assert.deepEqual(shape(nodes, ['b']), ['a 0 true false', 'b 1 true true', 'd 1 false false']);
  assert.deepEqual(shape(nodes, ['a']), ['a 0 true true']);
});

test('V-URT-8: 이슈 원천의 자리(tid)를 따르고, 부모가 없거나 고리인 노드도 버리지 않는다', () => {
  assert.deepEqual(shape([n('m', 'x', { tid: 'issue:2', tparent: 'issue:1' }), n('i', '', { tid: 'issue:1', tparent: '' })]), ['i 0 true false', 'm 1 false false']);
  assert.deepEqual(shape([n('a', '없음')]), ['a 0 false false']);
  assert.deepEqual(shape([n('a', 'b'), n('b', 'a')]).map((s) => s.split(' ')[0]), ['a', 'b']);
  assert.deepEqual(shape([]), []);
});

test('V-URT-8: 모바일은 목록, 데스크톱은 그림이 기본이고, 고른 값이 있으면 그것을 따른다', () => {
  const view = (isMobile) => new RunsPanel({ isMobile })._runTreeView();
  store.clear();
  assert.equal(view(true), 'list');
  assert.equal(view(false), 'map');
  store.set('runTreeView', 'map');
  assert.equal(view(true), 'map');
  store.set('runTreeView', 'list');
  assert.equal(view(false), 'list');
  store.set('runTreeView', 'bogus');
  assert.equal(view(false), 'map');
});
