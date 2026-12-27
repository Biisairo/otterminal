import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AGENTS, BASE, TOOL, controllers, load } from './harness.mjs';

const ACTIVITY_STATE = { WORKING: 'working', WAITING: 'waiting', DONE: 'done', IDLE: 'idle', ENDED: 'ended' };

function setup(acts) {
  const ctx = load([...BASE, ...AGENTS, ...TOOL], {
    globals: { App: function App() {}, TIMERS: { disposeOwner() {} }, t: (k) => k, ACTIVITY_STATE, AGENT_STATE_FAILED: 'failed' },
  });
  const app = controllers(ctx, new ctx.App());
  app._activity = new Map(Object.entries(acts).map(([id, state]) => [id, { state }]));
  app.tool.life.findToolLocation = () => true;
  app.attn.attnHas = () => false;
  app.attn.windowHasAttn = () => false;
  return app;
}

const win = (...ids) => ({ layout: { type: 'pane', tabs: ids.map((toolId) => ({ toolId })) } });

test('FR-UQF-159: 오류로 끝난 턴은 완료가 아니라 실패 표식이고, 창은 실패를 작업 중보다 먼저 보인다', () => {
  const app = setup({ a: 'done', b: 'working', c: 'waiting' });
  app._activity.get('a').failed = true;
  assert.equal(app.tool.work.tabState('a'), 'failed');
  assert.equal(app.tool.work.windowState(win('a', 'b')), 'failed');
  assert.equal(app.tool.work.windowState(win('a', 'b', 'c')), 'waiting');
  app._activity.set('a', { state: 'working', failed: true });
  assert.equal(app.tool.work.tabState('a'), 'working');
});

test('TC-UXC-12a: 탭의 상태는 진행·대기·완료만 표식을 갖고 멈춤·없음은 null 이다 (FR-UXC-52)', () => {
  const app = setup({ a: 'working', b: 'waiting', c: 'done', d: 'idle' });
  assert.equal(app.tool.work.tabState('a'), 'working');
  assert.equal(app.tool.work.tabState('b'), 'waiting');
  assert.equal(app.tool.work.tabState('c'), 'done');
  assert.equal(app.tool.work.tabState('d'), null);
  assert.equal(app.tool.work.tabState('zz'), null);
  assert.equal(app.tool.work.tabState(undefined), null);
});

test('TC-UXC-12b: 창 행은 대기 > 진행 > 완료 순으로 하나를 고른다 (FR-UXC-53)', () => {
  const app = setup({ a: 'working', b: 'waiting', c: 'done', d: 'idle' });
  assert.equal(app.tool.work.windowState(win('a', 'b', 'c')), 'waiting');
  assert.equal(app.tool.work.windowState(win('c', 'a')), 'working');
  assert.equal(app.tool.work.windowState(win('c', 'd')), 'done');
  assert.equal(app.tool.work.windowState(win('d')), null);
  assert.equal(app.tool.work.windowState(null), null);
});

test('TC-UXC-12c: 상태의 한국어 말은 작업 중·기다림·완료·멈춤이다 (FR-UXC-50)', async () => {
  const ko = load(['core/i18n.js', 'i18n/ko.js'], { expose: ['I18N', 't'] });
  ko.I18N.locale = 'ko';
  assert.deepEqual(['working', 'waiting', 'done', 'idle'].map((s) => ko.t('activity.state_' + s)), ['작업 중', '기다림', '완료', '멈춤']);
});
