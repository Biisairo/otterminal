import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './harness.mjs';

const ctx = load(['core/screens.js', 'ui/runs-panel.js', 'ui/runs-list.js', 'ui/run-sections.js', 'ui/run-tree-cam.js', 'ui/run-tree.js'], {
  globals: { t: (k) => k, panesOf: () => [], AGENT_STATE_LABEL: {}, getComputedStyle: () => ({ fontSize: '11px' }) },
  expose: ['RunsPanel', 'runTreeFocus'],
});
const { RunsPanel, runTreeFocus } = ctx;
const n = (id, state, over = {}) => ({ id, state, ...over });

test('V-URT-8: 사람 차례 → 작업 중 → 루트 순으로 가운데 노드를 고른다', () => {
  const root = n('r', 'waiting-children');
  assert.equal(runTreeFocus([root, n('a', 'working'), n('b', 'waiting')], true), 2);
  assert.equal(runTreeFocus([root, n('a', 'working'), n('b', 'lost')], true), 2);
  assert.equal(runTreeFocus([root, n('a', 'done'), n('b', 'working')], true), 2);
  assert.equal(runTreeFocus([root, n('a', 'done')], true), 0);
});

test('V-URT-8: 끝난 Run 의 실패·잃음은 사람 차례가 아니고, 조정자와 이슈 노드는 고르지 않는다', () => {
  assert.equal(runTreeFocus([n('r', 'done'), n('a', 'failed')], false), 0);
  assert.equal(runTreeFocus([n('c', 'working', { coord: true }), n('i', 'waiting', { issueNode: true }), n('a', 'working')], true), 2);
});

function view(spots, focus) {
  const svg = { dataset: { w: '2000', h: '1000' }, _spots: spots, _focus: focus, querySelector: () => ({}) };
  const wrap = { style: {}, clientWidth: 500, clientHeight: 300, querySelector: () => svg };
  return { clientHeight: 600, querySelector: () => wrap, svg };
}

test('V-URT-8: 데이터가 바뀌어도 처음 고른 노드를 지키고, 맞춤을 누른 뒤에는 전체를 보인다', () => {
  const p = Object.create(RunsPanel.prototype);
  p._runTreeApply = () => {};
  const root = view([{ id: 'a', x: 300, y: 400 }, { id: 'b', x: 900, y: 700 }], 0);
  const mid = () => ({ x: root._treeCam.cam.x + 250 / root._treeCam.cam.s, y: root._treeCam.cam.y + 150 / root._treeCam.cam.s });
  p._runTreeCam(root);
  assert.deepEqual(mid(), { x: 300, y: 400 });
  root.svg._focus = 1;
  root.svg._spots = [{ id: 'a', x: 320, y: 420 }, { id: 'b', x: 900, y: 700 }];
  p._runTreeCam(root);
  assert.deepEqual(mid(), { x: 320, y: 420 });
  root.svg._spots = [{ id: 'c', x: 10, y: 20 }, { id: 'b', x: 900, y: 700 }];
  p._runTreeCam(root);
  assert.deepEqual(mid(), { x: 900, y: 700 });
  root._treeCam.whole = true;
  p._runTreeCam(root);
  assert.equal(root._treeCam.cam.s, 0.25);
});

test('V-URT-8: 글자가 하나도 없는 트리도 연다', () => {
  const p = Object.create(RunsPanel.prototype);
  p._runTreeApply = () => {};
  const root = view([{ id: 'a', x: 300, y: 400 }], 0);
  root.svg.querySelector = () => null;
  let asked;
  ctx.getComputedStyle = (el) => { asked = el; return { fontSize: '11px' } };
  p._runTreeCam(root);
  assert.equal(asked, root.svg);
  assert.equal(root._treeCam.cam.s, 1);
});
