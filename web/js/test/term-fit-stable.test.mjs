import assert from 'node:assert/strict';
import { test } from 'node:test';

import { load } from './harness.mjs';

function rig() {
  const ctx = load(['ui/term-fit.js'], { expose: ['TermFit'] });
  const parent = { clientWidth: 462, clientHeight: 300 };
  const term = { cols: 52, rows: 20, options: { fontSize: 13, fontFamily: 'mono' }, element: { parentElement: parent, style: {} },
    _core: { _charSizeService: { width: 8.43, height: 17 }, _renderService: { dimensions: { device: { cell: { width: 9, height: 17 } } } } } };
  const calls = [];
  const pane = {
    term,
    fit: { fit() { calls.push(term.cols); term.cols = term.cols === 52 ? 53 : 52 } },
  };
  return { ctx, sizer: new ctx.TermFit(pane), pane, term, parent, calls };
}

test('TC-TFS-1: 같은 상자·글꼴에서 다시 맞추지 않는다 — 칸 수가 52↔53 으로 오가지 않는다', () => {
  const { sizer, term, calls } = rig();
  sizer.doFit();
  assert.equal(term.cols, 53);
  sizer.doFit();
  sizer.doFit();
  assert.equal(term.cols, 53);
  assert.equal(calls.length, 1);
});

test('TC-TFS-2: 상자 폭·높이가 바뀌면 다시 맞춘다', () => {
  const { sizer, parent, calls } = rig();
  sizer.doFit();
  parent.clientWidth = 500;
  sizer.doFit();
  parent.clientHeight = 280;
  sizer.doFit();
  assert.equal(calls.length, 3);
});

test('TC-TFS-3: 글꼴 크기·글꼴이 바뀌면 다시 맞춘다', () => {
  const { sizer, term, calls } = rig();
  sizer.doFit();
  term.options.fontSize = 15;
  sizer.doFit();
  term.options.fontFamily = 'other';
  sizer.doFit();
  assert.equal(calls.length, 3);
});

test('TC-TFS-4: 맞춘 뒤 칸 수가 다른 길로 바뀌었으면 다시 맞춘다', () => {
  const { sizer, term, pane, calls } = rig();
  sizer.doFit();
  term.cols = 80;
  sizer.doFit();
  assert.equal(calls.length, 2);
  assert.equal(pane._ownCols, term.cols);
});

test('TC-TFS-5: 상자가 0 이면 기억하지 않는다 — 보이게 되면 맞춘다', () => {
  const { sizer, parent, calls } = rig();
  parent.clientWidth = 0;
  sizer.doFit();
  sizer.doFit();
  parent.clientWidth = 462;
  sizer.doFit();
  sizer.doFit();
  assert.equal(calls.length, 3);
});

test('TC-TFS-6: 잰 글자 크기나 화소 비율이 바뀌면 다시 맞춘다 — 웹 글꼴이 늦게 실리거나 모니터를 옮긴 때', () => {
  const { ctx, sizer, term, calls } = rig();
  sizer.doFit();
  term._core._charSizeService.width = 9.1;
  sizer.doFit();
  ctx.devicePixelRatio = 2;
  sizer.doFit();
  sizer.doFit();
  assert.equal(calls.length, 3);
});

test('TC-TFS-7: 렌더러의 칸 크기가 바뀌면 다시 맞춘다 — WebGL 과 DOM 을 오간 때', () => {
  const { sizer, term, calls } = rig();
  sizer.doFit();
  term._core._renderService.dimensions.device.cell.width = 8;
  sizer.doFit();
  sizer.doFit();
  assert.equal(calls.length, 2);
});
