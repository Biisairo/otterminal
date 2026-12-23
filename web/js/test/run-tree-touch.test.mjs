import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './harness.mjs';

const ctx = load(['core/screens.js', 'ui/runs-panel.js', 'ui/run-tree-cam.js', 'ui/run-tree-touch.js'], {
  globals: { t: (k) => k, panesOf: () => [] },
  expose: ['RunsPanel'],
});

function rig() {
  const on = {}, moves = [];
  const wrap = { addEventListener: (type, fn) => { on[type] = fn }, getBoundingClientRect: () => ({ left: 10, top: 20 }) };
  const root = { _treeCam: { cam: { s: 1, x: 0, y: 0 }, range: { min: 0.2, max: 3 } } };
  const p = Object.create(ctx.RunsPanel.prototype);
  p._runTreeMove = (_root, cam) => moves.push({ ...cam });
  p._runTreeTouch(root, wrap);
  const fire = (type, xs, cancelable = true) => {
    const e = { touches: xs.map((x) => ({ clientX: x, clientY: 120 })), cancelable, prevented: false, preventDefault() { this.prevented = true } };
    on[type](e);
    return e.prevented;
  };
  return { fire, moves };
}

test('V-URT-8: 한 손가락은 막지도 옮기지도 않는다', () => {
  const { fire, moves } = rig();
  assert.equal(fire('touchstart', [100]), false);
  assert.equal(fire('touchmove', [150]), false);
  assert.equal(moves.length, 0);
});

test('V-URT-8: 두 손가락은 브라우저의 동작을 막고 확대하며, 한 손가락을 떼면 끝난다', () => {
  const { fire, moves } = rig();
  assert.equal(fire('touchstart', [100, 200]), true);
  assert.equal(fire('touchmove', [50, 250]), true);
  assert.equal(moves.at(-1).s, 2);
  fire('touchend', [50]);
  fire('touchmove', [90]);
  assert.equal(moves.length, 1);
});

test('V-URT-8: 화면이 관성으로 움직여 막을 수 없는 동안 시작해도 확대한다', () => {
  const { fire, moves } = rig();
  assert.equal(fire('touchstart', [100, 200], false), false);
  assert.equal(fire('touchmove', [50, 250], false), false);
  assert.equal(moves.at(-1).s, 2);
});
