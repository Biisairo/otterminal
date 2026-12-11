import assert from 'node:assert/strict';
import test from 'node:test';

import { load } from './harness.mjs';

const sc = () => load(['core/i18n.js', 'i18n/ko.js', 'core/shortcuts.js'], { expose: ['SHORTCUT_DEFAULTS', 'migrateCloseKeys'] });

test('TC-UXR-11a: 기본 키는 Ctrl+Shift+W 가 탭 닫기, Ctrl+Shift+D 가 창 닫기다 (UX-27)', () => {
  const d = sc().SHORTCUT_DEFAULTS;
  assert.equal(d.closeTab, 'Ctrl+Shift+KeyW');
  assert.equal(d.closeWindow, 'Ctrl+Shift+KeyD');
});

test('TC-UXR-11b: 옛 기본값 쌍이 그대로 저장돼 있으면 새 기본값으로 맞바꾼다', () => {
  const blob = { shortcuts: { closeWindow: 'Ctrl+Shift+KeyW', closeTab: 'Ctrl+Shift+KeyD', newTab: 'Ctrl+Shift+KeyT' } };
  sc().migrateCloseKeys(blob);
  assert.equal(blob.shortcuts.closeTab, 'Ctrl+Shift+KeyW');
  assert.equal(blob.shortcuts.closeWindow, 'Ctrl+Shift+KeyD');
  assert.equal(blob.shortcuts.newTab, 'Ctrl+Shift+KeyT');
});

test('TC-UXR-11c: 사용자가 바꾼 키는 건드리지 않는다', () => {
  const { migrateCloseKeys } = sc();
  const one = { shortcuts: { closeWindow: 'Ctrl+Shift+KeyW', closeTab: 'Ctrl+Shift+KeyK' } };
  migrateCloseKeys(one);
  assert.deepEqual({ ...one.shortcuts }, { closeWindow: 'Ctrl+Shift+KeyW', closeTab: 'Ctrl+Shift+KeyK' });
  const none = {};
  migrateCloseKeys(none);
  assert.deepEqual({ ...none }, {});
  assert.equal(migrateCloseKeys(null), null);
});
