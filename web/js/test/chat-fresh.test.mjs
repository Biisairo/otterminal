import assert from 'node:assert/strict';
import { test } from 'node:test';

import { load } from './harness.mjs';

const store = (keep) => new (load(['core/chat-store.js'], { expose: ['ChatStore'] }).ChatStore)(keep);
const ME = 'A-me';
const msg = (id, at, from = 'A-b') => ({ id, at, from });

test('V-URT-31 (FR-URT-87): 맨 아래를 본 뒤에 온 남의 글만 센다', () => {
  const s = store();
  s.add('r', msg('a', 1), true);
  assert.equal(s.fresh('r', ME), 0, '아직 한 번도 보지 않은 방은 세지 않는다');
  s.see('r');
  assert.equal(s.fresh('r', ME), 0);
  s.add('r', msg('b', 2), true);
  s.add('r', msg('c', 3, ME), true);
  s.add('r', msg('d', 4), true);
  assert.equal(s.fresh('r', ME), 2);
  s.see('r');
  assert.equal(s.fresh('r', ME), 0);
});

test('V-URT-31 (FR-URT-87): 지난 글을 앞에 이어 받아도 세지 않는다', () => {
  const s = store();
  s.add('r', msg('b', 20), true);
  s.see('r');
  s.merge('r', [msg('a', 10)]);
  assert.equal(s.fresh('r', ME), 0);
});

test('V-URT-31 (FR-URT-87): 본 글이 상한에 밀려나면 남은 글을 모두 센다', () => {
  const s = store(2);
  s.add('r', msg('a', 1), true);
  s.see('r');
  for (const [i, id] of ['b', 'c', 'd'].entries()) s.add('r', msg(id, i + 2), true);
  assert.equal(s.fresh('r', ME), 2);
});

test('V-URT-31 (FR-URT-87): 빈 방을 본 뒤에 온 글을 센다', () => {
  const s = store();
  s.see('r');
  s.add('r', msg('a', 1), true);
  assert.equal(s.fresh('r', ME), 1);
});
