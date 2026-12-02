import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSTANTS, HELPERS, load } from './harness.mjs';

const ctx = () => load(['core/i18n.js', 'i18n/ko.js', 'core/settings-schema.js', 'core/settings-defaults.js', ...CONSTANTS, ...HELPERS, 'core/chat-store.js'], { expose: ['chatListGroups'] });
const ME = 'AAAA-me';
const rooms = [
  { id: 'g2', kind: 'group', name: 'zeta', joined: false },
  { id: 'd1', kind: 'direct', joined: true, people: [{ id: ME, label: 'mac/User' }, { id: 'BBBB-x', label: 'pc/x' }] },
  { id: 'g1', kind: 'group', name: 'alpha', joined: true },
];

test('FR-UN2-X2-1: 열린 방은 모든 단체 방이고 들어간 방도 빠지지 않는다', () => {
  const g = ctx().chatListGroups(rooms, ME);
  assert.deepEqual(Array.from(g.open, (r) => r.id), ['g1', 'g2']);
});

test('FR-UN2-X2-1: 내 대화는 들어간 방과 개인채팅이다', () => {
  const g = ctx().chatListGroups(rooms, ME);
  assert.deepEqual(Array.from(g.mine, (r) => r.id), ['g1', 'd1']);
});

test('FR-UN2-X2-1: 방이 없으면 두 묶음 모두 비었다', () => {
  const g = ctx().chatListGroups([], ME);
  assert.equal(g.open.length + g.mine.length, 0);
});
