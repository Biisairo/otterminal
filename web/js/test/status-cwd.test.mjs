import assert from 'node:assert/strict';
import test from 'node:test';

import { BASE, CONSTANTS, load } from './harness.mjs';

function short(home) {
  const ctx = load([...BASE, 'core/pref-store.js', 'core/i18n.js', 'i18n/ko.js', ...CONSTANTS, 'core/path.js', 'core/statusbar-controller.js'], {
    expose: ['StatusBarController'],
  });
  const c = Object.create(ctx.StatusBarController.prototype);
  c.app = { editor: { _edHome: () => home } };
  return (p) => c._shortCwd(p);
}

test('AU-31: 홈 밖의 깊은 경로는 줄임표를 한 번만 쓴다', () => {
  assert.equal(short('/Users/me')('/private/tmp/otter/fx/copy-b'), '…/otter/fx/copy-b');
});

test('AU-31: 홈 아래의 깊은 경로는 ~/… 로 시작한다', () => {
  assert.equal(short('/Users/me')('/Users/me/a/b/c/d'), '~/…/b/c/d');
});

test('AU-31: 짧은 경로는 줄이지 않는다', () => {
  const s = short('/Users/me');
  assert.equal(s('/Users/me/a'), '~/a');
  assert.equal(s('/tmp/a'), '/tmp/a');
});
