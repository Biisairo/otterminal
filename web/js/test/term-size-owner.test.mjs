import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { BASE, FOCUS, controllers, load } from './harness.mjs';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');

function rig(owners) {
  const posts = [];
  const ctx = load([...BASE, ...FOCUS], {
    globals: { App: function App() {}, apiPost: (_u, b) => { posts.push(b) }, apiGet: () => Promise.resolve({ ok: false }) },
    expose: ['App'],
  });
  const a = controllers(ctx, new ctx.App());
  a.windowFocused = true;
  a._windowFocusOwner = owners;
  a._ownersKnown = true;
  a.clientId = 'me';
  a.slot._slotIdentity = (i) => (i ? 'me#' + i : 'me');
  a.slot._slotOwns = (id) => id === 'me' || id === 'me#1';
  a.slot.slotFocused = () => 0;
  a.slot.slotKey = (id, si) => id + '@' + si;
  a.ws = {
    activeWindow: 'W1',
    windows: [
      { id: 'W1', layout: { type: 'pane', tabs: [{ toolId: 't1' }] } },
      { id: 'W2', layout: { type: 'pane', tabs: [{ toolId: 't2' }] } },
    ],
  };
  const sent = [];
  a.tools = new Map([['t1@0', { term: {}, sizer: { ptySize: () => ({ cols: 108, rows: 40 }) }, _send: (m) => { sent.push(m) } }]]);
  a.focus.owner.applyFocusOverlay = () => false;
  return { a, posts, sent };
}

test('TC-TSO-5: 남이 쥔 창은 활성화만으로 주장하지 않는다 (FR-TSO-1·2)', () => {
  const { a, posts, sent } = rig({ W1: 'other' });
  a.focus.owner._focusWindow('W1');
  assert.equal(a._windowFocusOwner.W1, 'other');
  assert.equal(posts.length, 0);
  assert.equal(sent.length, 0);
});

test('TC-TSO-5: 주인 없는 창은 포커스 있는 화면이 주장한다 (FR-TSO-6)', () => {
  const { a, posts } = rig({});
  a.focus.owner._focusWindow('W1');
  assert.equal(a._windowFocusOwner.W1, 'me');
  assert.equal(JSON.stringify(posts), JSON.stringify([{ clientId: 'me', windowId: 'W1' }]));
});

test('TC-TSO-5: 맵을 받기 전에는 활성화만으로 주장하지 않는다 (FR-TSO-6, A-2)', () => {
  const { a, posts } = rig({});
  a._ownersKnown = false;
  a.focus.owner._focusWindow('W1');
  assert.equal(posts.length, 0);
});

test('TC-TSO-5: 손대기는 남이 쥔 창도 가져오고 크기를 보낸다 (FR-TSO-3·4)', () => {
  const { a, posts, sent } = rig({ W1: 'other' });
  a.focus.owner.takeWindow('W1');
  assert.equal(a._windowFocusOwner.W1, 'me');
  assert.equal(posts.length, 1);
  assert.equal(sent.length, 1);
});

test('TC-TSO-5: 도구로 손대면 그 도구의 창을 가져온다 (FR-TSO-4)', () => {
  const { a } = rig({ W1: 'other', W2: 'other' });
  a.focus.owner.takeTool('t2', 0);
  assert.equal(a._windowFocusOwner.W2, 'me');
  assert.equal(a._windowFocusOwner.W1, 'other');
});

test('TC-TSO-5: 이미 내 것이면 손대도 서버에 가지 않는다 (NFR-TSO-1)', () => {
  const { a, posts } = rig({ W1: 'me' });
  a.focus.owner.takeTool('t1', 0);
  assert.equal(posts.length, 0);
});

test('TC-TSO-5: 주장할 때 이 칸이 쥔 다른 창은 놓는다 (FR-TSO-7)', () => {
  const { a } = rig({ W1: 'me', W2: 'other' });
  a.focus.owner.takeWindow('W2');
  assert.equal(a._windowFocusOwner.W2, 'me');
  assert.equal(a._windowFocusOwner.W1, undefined);
});

test('FR-UQF-15: 이 화면의 다른 칸이 쥔 창은 포커스 칸이 활성화만으로 가져온다', () => {
  const { a, posts } = rig({ W1: 'me#1' });
  a.focus.owner._focusWindow('W1');
  assert.equal(a._windowFocusOwner.W1, 'me');
  assert.equal(JSON.stringify(posts), JSON.stringify([{ clientId: 'me', windowId: 'W1' }]));
});

test('FR-UQF-15: 포커스가 없는 칸은 다른 칸이 쥔 창을 빼앗지 않는다', () => {
  const { a, posts } = rig({ W1: 'me' });
  a.focus.owner._focusWindow('W1', 1);
  assert.equal(a._windowFocusOwner.W1, 'me');
  assert.equal(posts.length, 0);
});

test('FR-UQF-15: 칩은 이 화면의 다른 칸과 다른 화면을 가려 말한다', () => {
  const ko = readFileSync(join(WEB, 'i18n/ko.js'), 'utf8');
  const en = readFileSync(join(WEB, 'i18n/en.js'), 'utf8');
  assert.ok(ko.includes("'core.owned_other_slot_hint': '다른 칸 크기 · 내 크기로'"));
  assert.ok(en.includes("'core.owned_other_slot_hint': 'Other slot\\'s size · Use mine'"));
});

test('TC-TSO-8: 칩 문구가 ko·en 사전에 있다 (FR-TSO-14)', () => {
  const ko = readFileSync(join(WEB, 'i18n/ko.js'), 'utf8');
  const en = readFileSync(join(WEB, 'i18n/en.js'), 'utf8');
  assert.ok(ko.includes("'core.owned_elsewhere_hint': '다른 화면 크기 · 내 크기로'"));
  assert.ok(en.includes("'core.owned_elsewhere_hint': 'Other screen\\'s size · Use mine'"));
});
