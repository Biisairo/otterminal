import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSTANTS, HELPERS, load } from './harness.mjs';

const ctx = () => load(['core/i18n.js', 'i18n/ko.js', 'core/settings-schema.js', 'core/settings-defaults.js', ...CONSTANTS, ...HELPERS, 'core/chat-store.js'], { expose: ['ChatStore'] });
const ME = 'AAAA-me';
const m = (id, at, text, from = 'AAAA-b') => ({ id, at, text, from, room: 'r1' });

test('FR-UN2-X4-1: 지난 글을 시간 순으로 앞에 채우고 같은 id 는 한 번만 둔다', () => {
  const s = new (ctx().ChatStore)();
  s.add('r1', m('c', 300, 'live'), true);
  assert.equal(s.merge('r1', [m('a', 100, 'old1'), m('b', 200, 'old2'), m('c', 300, 'live')]), true);
  assert.deepEqual(Array.from(s.list('r1'), (x) => x.text), ['old1', 'old2', 'live']);
  assert.equal(s.merge('r1', [m('a', 100, 'old1')]), false);
});

test('FR-UN2-X4-1: 지난 글은 안 읽은 수를 늘리지 않는다', () => {
  const s = new (ctx().ChatStore)();
  s.merge('r1', [m('a', 100, 'old1')]);
  assert.equal(s.unread('r1'), 0);
});

test('CHAT_COLLAB_SRS FR-CCB-54: 이 화면에서 보낸 내 글과 사본의 같은 글은 id 로 한 번만 둔다', () => {
  const s = new (ctx().ChatStore)();
  s.add('r1', m('h1', 1000, '확인', ME), true);
  s.merge('r1', [m('h1', 1000, '확인', ME), m('srv2', 900, '다른 글')]);
  assert.deepEqual(Array.from(s.list('r1'), (x) => x.id), ['srv2', 'h1']);
});

test('FR-UN2-X4-1: 빈 응답·잘못된 값은 아무것도 바꾸지 않는다', () => {
  const s = new (ctx().ChatStore)();
  assert.equal(s.merge('r1', []), false);
  assert.equal(s.merge('r1', null), false);
  assert.equal(s.merge('', [m('a', 1, 'x')]), false);
  assert.equal(s.list('r1').length, 0);
});

test('FR-UN2-X4-1: 합친 뒤에도 방마다 남기는 수를 넘지 않는다', () => {
  const s = new (ctx().ChatStore)(3);
  s.add('r1', m('z', 999, 'live'), true);
  s.merge('r1', [m('a', 1, '1'), m('b', 2, '2'), m('c', 3, '3')]);
  assert.deepEqual(Array.from(s.list('r1'), (x) => x.id), ['b', 'c', 'z']);
});
