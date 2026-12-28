import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSTANTS, HELPERS, load } from './harness.mjs';

const ctx = () => load(['core/i18n.js', 'i18n/ko.js', 'core/settings-schema.js', 'core/settings-defaults.js', ...CONSTANTS, ...HELPERS, 'core/chat-store.js'], { expose: ['chatListGroups', 'chatDirectOf', 'ChatStore', 'chatRoomName'] });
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

test('FR-TCN-62: 내 대화에는 접속자 목록에 상대가 있는 개인채팅이 없다', () => {
  const g = ctx().chatListGroups(rooms, ME, null, [{ id: ME }, { id: 'BBBB-x' }]);
  assert.deepEqual(Array.from(g.mine, (r) => r.id), ['g1']);
});

test('FR-TCN-62: 접속자 목록에 상대가 없는 개인채팅은 내 대화에 남는다', () => {
  const g = ctx().chatListGroups(rooms, ME, null, [{ id: 'BBBB-y' }]);
  assert.deepEqual(Array.from(g.mine, (r) => r.id), ['g1', 'd1']);
  const lone = [{ id: 'd2', kind: 'direct', joined: true, people: [{ id: ME }] }];
  assert.deepEqual(Array.from(ctx().chatListGroups(lone, ME, null, [{ id: ME }]).mine, (r) => r.id), ['d2']);
});

test('FR-TCN-61·63: 상대의 개인채팅은 들어간 방 가운데 마지막 글이 가장 늦은 방이다', () => {
  const { chatDirectOf } = ctx();
  const dm = (id, joined = true) => ({ id, kind: 'direct', joined, people: [{ id: ME }, { id: 'BBBB-x' }] });
  const at = { d1: 10, d2: 30, d3: 50 };
  const list = [dm('d1'), dm('d2'), dm('d3', false), { id: 'g', kind: 'group', joined: true, people: [{ id: ME }, { id: 'BBBB-x' }] }];
  assert.equal(chatDirectOf(list, 'BBBB-x', (id) => at[id] || 0).id, 'd2');
  assert.equal(chatDirectOf(list, 'BBBB-y', (id) => at[id] || 0), null);
  assert.equal(chatDirectOf(null, 'BBBB-x', () => 0), null);
});

test('FR-UN2-X2-1: 방이 없으면 두 묶음 모두 비었다', () => {
  const g = ctx().chatListGroups([], ME);
  assert.equal(g.open.length + g.mine.length, 0);
});

test('V-URT-31 (FR-URT-85): 두 묶음 모두 새 글 순서이고 글이 없는 방은 이름순으로 뒤에 선다', () => {
  const at = { g2: 300, d1: 500, g3: 100 };
  const more = [...rooms, { id: 'g3', kind: 'group', name: 'mid', joined: true }, { id: 'g4', kind: 'group', name: 'beta', joined: false }];
  const g = ctx().chatListGroups(more, ME, (id) => at[id] || 0);
  assert.deepEqual(Array.from(g.open, (r) => r.id), ['g2', 'g3', 'g1', 'g4']);
  assert.deepEqual(Array.from(g.mine, (r) => r.id), ['d1', 'g3', 'g1']);
});

test('V-URT-31 (FR-URT-85): 방의 마지막 글은 가장 늦은 글이다', () => {
  const s = new (ctx().ChatStore)();
  assert.equal(s.last('r1'), null);
  s.add('r1', { id: 'b', at: 20 }, true);
  s.merge('r1', [{ id: 'a', at: 10 }]);
  assert.equal(s.last('r1').id, 'b');
});

test('V-URT-31 (FR-URT-86): 목록의 이름에는 # 이 없고 개인채팅은 상대의 이름이다', () => {
  const c = ctx();
  assert.equal(c.chatRoomName({ kind: 'group', name: '##ops' }, ME), 'ops');
  assert.equal(c.chatRoomName({ kind: 'group', name: 'ops' }, ME), 'ops');
  assert.equal(c.chatRoomName(rooms[1], ME), 'pc › x');
});
