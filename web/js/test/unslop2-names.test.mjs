import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSTANTS, HELPERS, load } from './harness.mjs';

const tail = ['core/settings-schema.js', 'core/settings-defaults.js', ...CONSTANTS, ...HELPERS, 'core/chat-store.js'];
const ko = () => load(['core/i18n.js', 'i18n/ko.js', ...tail]);
const en = () => {
  const c = load(['core/i18n.js', 'i18n/ko.js', 'i18n/en.js', ...tail], { expose: ['I18N'] });
  c.I18N.locale = 'en';
  return c;
};

test('FR-UN2-U1-1: 창 기본 이름은 작업 폴더의 마지막 조각, 홈은 ~', () => {
  const c = ko();
  assert.equal(c.windowBaseName('/Users/a/personal/otterminal', '/Users/a'), 'otterminal');
  assert.equal(c.windowBaseName('/Users/a', '/Users/a'), '~');
  assert.equal(c.windowBaseName('/opt/x/', '/Users/a'), 'x');
  assert.equal(c.windowBaseName('C:\\Users\\a\\proj', 'C:\\Users\\a'), 'proj');
});

test('FR-UN2-U1-2: 폴더를 모르면 화면 언어의 기본 이름', () => {
  assert.equal(ko().windowBaseName('', '/Users/a'), '창');
  assert.equal(ko().windowBaseName(null, ''), '창');
  assert.equal(en().windowBaseName('', ''), 'Window');
});

test('FR-UN2-U1-1: 같은 이름이 있으면 비어 있는 가장 작은 번호', () => {
  const c = ko();
  assert.equal(c.uniqueWindowName('otterminal', []), 'otterminal');
  assert.equal(c.uniqueWindowName('otterminal', ['otterminal']), 'otterminal 2');
  assert.equal(c.uniqueWindowName('otterminal', ['otterminal', 'otterminal 2', 'otterminal 4']), 'otterminal 3');
  assert.equal(c.uniqueWindowName('~', ['otterminal']), '~');
});

test('FR-UN2-P1-1: auto 기본 탭 이름은 화면 언어를 따르고 저장값은 Shell 이다', () => {
  const c = ko();
  assert.equal(c.tabName({ type: 'terminal', toolId: 't1', name: 'Shell' }, new Map()), '셸');
  assert.equal(en().tabName({ type: 'terminal', toolId: 't1', name: 'Shell' }, new Map()), 'Shell');
  assert.equal(c.toolDisplayName('t9', new Map(), null, ''), '셸');
});

test('FR-UN2-P1-1: 사람이 지은 탭 이름은 번역하지 않는다', () => {
  const c = ko();
  assert.equal(c.tabName({ type: 'terminal', toolId: 't1', name: 'Shell', nameSource: 'manual' }, new Map()), 'Shell');
  assert.equal(c.tabName({ type: 'terminal', toolId: 't1', name: 'build' }, new Map()), 'build');
});

test('FR-UN2-P1-1: 내 노드의 사람 참가자 User 는 화면 언어로', () => {
  const c = ko();
  const me = 'abcd-1111';
  assert.equal(c.chatName('mac/User', 'abcd-2222', me), '나');
  assert.equal(c.chatName('mac/claude', 'abcd-3333', me), 'claude');
  assert.equal(en().chatName('mac/User', 'abcd-2222', me), 'User');
});
