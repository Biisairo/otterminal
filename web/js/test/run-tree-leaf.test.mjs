import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './harness.mjs';

/**
 * UX_RUN_TELEGRAM_SRS V-URT-8·9 (FR-URT-33·35): 잎 표시는 `working` 인 잎에만 달고, 배율 툴팁은 지금 동작을 말한다.
 */
const LANGS = { ko: {}, en: {} };
load(['i18n/run.ko.js', 'i18n/run.en.js'], {
  globals: { I18N: { register: (lang, table) => Object.assign(LANGS[lang], table) } },
});

const el = (tag, attrs) => ({
  tag, attrs: { ...attrs }, dataset: {}, childNodes: [], textContent: '',
  setAttribute(k, v) { this.attrs[k] = v },
  appendChild(c) { this.childNodes.push(c); return c },
  addEventListener() {},
});
const ctx = load(['core/screens.js', 'ui/runs-panel.js', 'ui/runs-list.js', 'ui/run-tree.js'], {
  globals: { t: (k) => k, panesOf: () => [], svgEl: el, AGENT_STATE_LABEL: {} },
  expose: ['RunsPanel'],
});

const marks = (node) => {
  const g = Object.create(ctx.RunsPanel.prototype)._runTreeNodeEl(
    { id: 'n', role: 'r', agent: 'claude', ...node }, { x: 100, y: 0, w: 184, h: 64, depth: 0 });
  const out = [];
  const walk = (x) => { if (x.attrs.class === 'run-tree-leaf') out.push(x.textContent); x.childNodes.forEach(walk) };
  walk(g);
  return out;
};

test('FR-URT-33: 작업 중인 잎에만 표시를 단다', () => {
  assert.deepEqual(marks({ leaf: true, state: 'working' }), ['runs.tree_leaf']);
});

for (const state of ['waiting', 'lost', 'starting', 'waiting-children', undefined]) {
  test('FR-URT-33: 상태가 ' + state + ' 인 잎에는 표시가 없다', () => {
    assert.deepEqual(marks({ leaf: true, state }), []);
  });
}

test('FR-URT-33: 작업 중이어도 잎이 아니면 표시가 없다', () => {
  assert.deepEqual(marks({ leaf: false, state: 'working' }), []);
});

test('FR-URT-33·35: 두 언어의 문구', () => {
  assert.equal(LANGS.ko['runs.tree_leaf'], '현재 단계');
  assert.equal(LANGS.en['runs.tree_leaf'], 'current step');
  assert.equal(LANGS.ko['runs.tree_zoom'], '배율 — 휠로도 바꿉니다');
  assert.equal(LANGS.en['runs.tree_zoom'], 'Zoom — the wheel also works');
});
