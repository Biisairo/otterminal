import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { AGENTS, BASE, TOOL, controllers, load } from './harness.mjs';

/**
 * UX_AUDIT_FIX_SRS TC-UXF-62 의 unit 부분 (FR-UXF-60·63) — 작업 중 판정과 에이전트 탭 배지.
 */
const ACTIVITY_STATE = { WORKING: 'working', WAITING: 'waiting', DONE: 'done', IDLE: 'idle', ENDED: 'ended' };

function setup(acts, { located = () => true, attn = new Set() } = {}) {
  const ctx = load([...BASE, ...AGENTS, ...TOOL], {
    expose: ['ACTIVITY_SECTIONS'],
    globals: { App: function App() {}, TIMERS: { disposeOwner() {} }, t: (k) => k, ACTIVITY_STATE },
  });
  const app = controllers(ctx, new ctx.App());
  app._activity = new Map(Object.entries(acts).map(([id, state]) => [id, { state }]));
  app.tool.life.findToolLocation = located;
  app.attn.attnHas = (id) => attn.has(id);
  const agents = ctx.ACTIVITY_SECTIONS.find((s) => s.key === 'agents');
  return { app, badge: (its) => JSON.parse(JSON.stringify(agents.badge(app, its))) };
}

test('TC-UXF-62: 배지는 자리가 있는 작업 중 에이전트의 수다', () => {
  const { badge } = setup({ a: 'working', b: 'working', c: 'done' });
  assert.deepEqual(badge([]), { n: 2, dot: false });
});

test('TC-UXF-62: 자리가 없는 도구는 세지 않는다', () => {
  const { badge } = setup({ a: 'working', b: 'working' }, { located: (id) => id === 'a' });
  assert.deepEqual(badge([]), { n: 1, dot: false });
});

test('TC-UXF-62: 주의가 있는 그룹이 있으면 수 대신 점이다', () => {
  const { badge } = setup({ a: 'working' });
  assert.deepEqual(badge([{ t: 'group', attn: 1 }]), { n: 0, dot: true });
});

/**
 * REFACTOR3_FE_FIX_SRS TC-FFX-1 → UX_CONSISTENCY_SRS FR-UXC-55: 상태가 있으면 툴팁 첫 줄 끝과 접근 이름이 그 상태의 말을 든다.
 */
function fakeEl(title, kids) {
  const attrs = {};
  return {
    title,
    dataset: {},
    children: kids.map(([text, hidden]) => ({ textContent: text, getAttribute: (k) => (k === 'aria-hidden' && hidden ? 'true' : null) })),
    attrs,
    setAttribute(k, v) { attrs[k] = String(v) },
    removeAttribute(k) { delete attrs[k] },
    getAttribute(k) { return k in attrs ? attrs[k] : null },
  };
}

const STATE_SEP = readFileSync(new URL('../core/constants-tips.js', import.meta.url), 'utf8')
  .match(/^const TIP_STATE_SEP='([^']*)';$/m)?.[1];
const LABEL = { working: '작업 중', waiting: '기다림', done: '완료', idle: '멈춤' };

function labelCtx() {
  return load([...BASE, ...AGENTS, ...TOOL], {
    expose: ['stateLabelSync'],
    globals: { App: function App() {}, TIMERS: { disposeOwner() {} }, t: (k) => k, ACTIVITY_STATE, TIP_STATE_SEP: STATE_SEP, AGENT_STATE_LABEL: LABEL },
  });
}

test('TC-FFX-1: 구분자 상수는 ` — ` 이다', () => {
  assert.equal(STATE_SEP, ' — ');
});

test('TC-FFX-1: 상태를 주면 첫 줄 끝에 붙고 접근 이름은 보이는 글자 + 상태 말, 둘째 줄은 그대로다', () => {
  const ctx = labelCtx();
  const el = fakeEl('claude\nwork@x', [['', true], ['claude', false], ['', true]]);
  ctx.stateLabelSync(el, 'working');
  assert.equal(el.title, 'claude — 작업 중\nwork@x');
  assert.equal(el.getAttribute('aria-label'), 'claude — 작업 중');
});

test('TC-FFX-1: 두 번 불러도 한 번이고, 상태가 바뀌면 말이 바뀌며, 없애면 원래 툴팁으로 돌아간다', () => {
  const ctx = labelCtx();
  const el = fakeEl('mywin', [['', true], ['mywin', false], [' dev', false]]);
  ctx.stateLabelSync(el, 'working');
  ctx.stateLabelSync(el, 'working');
  assert.equal(el.title, 'mywin — 작업 중');
  ctx.stateLabelSync(el, 'waiting');
  assert.equal(el.title, 'mywin — 기다림');
  assert.equal(el.getAttribute('aria-label'), 'mywin dev — 기다림');
  ctx.stateLabelSync(el, null);
  assert.equal(el.title, 'mywin');
  assert.equal(el.getAttribute('aria-label'), null);
});

test('TC-FFX-1: 상태가 없으면 툴팁도 접근 이름도 건드리지 않는다', () => {
  const ctx = labelCtx();
  const el = fakeEl('plain', [['plain', false]]);
  ctx.stateLabelSync(el, null);
  assert.equal(el.title, 'plain');
  assert.equal(el.getAttribute('aria-label'), null);
});
