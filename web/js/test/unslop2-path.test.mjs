import assert from 'node:assert/strict';
import { test } from 'node:test';

import { load } from './harness.mjs';

const ctx = () => load(['core/path.js'], { expose: ['pathTilde'] });

test('FR-UN2-X3-1: 홈 아래 경로는 ~/… 로 줄인다', () => {
  const { pathTilde } = ctx();
  assert.equal(pathTilde('/Users/me', '/Users/me'), '~');
  assert.equal(pathTilde('/Users/me', '/Users/me/src/app'), '~/src/app');
  assert.equal(pathTilde('/Users/me/', '/Users/me/src'), '~/src');
});

test('FR-UN2-X3-1: 홈 밖이거나 이름만 같은 이웃은 그대로 둔다', () => {
  const { pathTilde } = ctx();
  assert.equal(pathTilde('/Users/me', '/tmp/x'), '/tmp/x');
  assert.equal(pathTilde('/Users/me', '/Users/meow/x'), '/Users/meow/x');
  assert.equal(pathTilde('', '/a/b'), '/a/b');
});

test('FR-UN2-X3-1: Windows 경로는 그 구분자를 지킨다', () => {
  const { pathTilde } = ctx();
  assert.equal(pathTilde('C:\\Users\\me', 'C:\\Users\\me\\src'), '~\\src');
});
