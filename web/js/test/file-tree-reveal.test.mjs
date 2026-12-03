import assert from 'node:assert/strict';
import { test } from 'node:test';

import vm from 'node:vm';

import { load, BASE } from './harness.mjs';

function setup() {
  const ctx = load([...BASE, 'core/path.js', 'ui/file-tree-select.js'], { globals: { FileTree: class {}, EDITOR_TREE_REVEAL_MAX: 64 } });
  const gates = new Map();
  const tree = {
    root: '/r',
    _open: new Set(),
    _kids: new Map(),
    _sel: '',
    _selSet: new Set(),
    painter: { _parent: (p) => p.slice(0, p.lastIndexOf('/')) || '/' },
    loader: {
      load: (dir) => new Promise((res) => { gates.set(dir, () => { tree._kids.set(dir, []); res() }) }),
    },
    _paintAll() {},
    list: { querySelector: () => null },
  };
  const sel = new (vm.runInContext('FileTreeSelect', ctx))(tree);
  tree.selector = sel;
  return { tree, sel, gates };
}

const tick = () => new Promise((r) => setImmediate(r));

test('E2E_STABILIZE FR-EST-4 (TC-FHL-3): 늦게 끝난 앞선 드러내기가 나중 드러내기의 선택을 덮지 않는다', async () => {
  const { tree, sel, gates } = setup();
  const slow = sel.revealPath('/r/d/nested.txt');
  await tick();
  await sel.revealPath('/r/top.txt');
  assert.equal(tree._sel, '/r/top.txt');
  gates.get('/r/d')();
  await slow;
  assert.equal(tree._sel, '/r/top.txt');
  assert.deepEqual([...tree._selSet], ['/r/top.txt']);
});

test('드러내기 하나만 돌면 끝날 때 그 경로를 고른다', async () => {
  const { tree, sel, gates } = setup();
  const p = sel.revealPath('/r/d/nested.txt');
  await tick();
  gates.get('/r/d')();
  await p;
  assert.equal(tree._sel, '/r/d/nested.txt');
  assert.ok(tree._open.has('/r/d'));
});
