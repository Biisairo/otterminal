import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BASE, CONSTANTS, HELPERS, load } from './harness.mjs';

const ctx = load([...BASE, 'core/pref-store.js', 'core/i18n.js', 'i18n/ko.js', ...CONSTANTS, 'core/server-meta.js', ...HELPERS], {
  expose: ['displayKey'],
});
const dk = ctx.displayKey;

test('AU-08: macOS 는 기호를 붙여 쓰고 키 이름도 기호다', () => {
  assert.equal(dk('Ctrl+Shift+Comma', true), '⌃⇧,');
  assert.equal(dk('Ctrl+Shift+Period', true), '⌃⇧.');
  assert.equal(dk('Ctrl+Shift+ArrowUp', true), '⌃⇧↑');
  assert.equal(dk('Mod+Shift+KeyP', true), '⌘⇧P');
  assert.equal(dk('Ctrl+Alt+BracketLeft', true), '⌃⌥[');
  assert.equal(dk('Meta+Digit1', true), '⌘1');
  assert.equal(dk('Ctrl+Shift+Slash', true), '⌃⇧/');
  assert.equal(dk('Ctrl+Tab', true), '⌃Tab');
});

test('AU-08: 그 밖은 수식자 이름을 + 로 잇고 키 이름은 기호다', () => {
  assert.equal(dk('Ctrl+Shift+Comma', false), 'Ctrl+Shift+,');
  assert.equal(dk('Ctrl+Shift+ArrowUp', false), 'Ctrl+Shift+↑');
  assert.equal(dk('Mod+Shift+KeyP', false), 'Ctrl+Shift+P');
  assert.equal(dk('Mod+Alt+KeyS', false), 'Ctrl+Alt+S');
  assert.equal(dk('Shift+F12', false), 'Shift+F12');
  assert.equal(dk('F12', false), 'F12');
});

test('AU-08: 빈 바인딩은 빈 표기다', () => {
  assert.equal(dk('', true), '');
  assert.equal(dk('', false), '');
});
