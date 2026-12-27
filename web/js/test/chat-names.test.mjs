import assert from 'node:assert/strict';
import { test } from 'node:test';

import { load } from './harness.mjs';

const ctx = () => load(['core/i18n.js', 'i18n/ko.js', 'i18n/chat.ko.js', 'core/chat-store.js', 'core/chat-names.js', 'core/chat-log.js', 'core/chat-mention.js'], {});

const ME = 'A-me';
const shell = (id, tool) => ({ id, label: 'mac/Shell', kind: 'agent', tool });
const twins = [
  { id: ME, label: 'mac/User', kind: 'user' },
  shell('A-aaaaaa1', 't1'),
  shell('A-bbbbbb2', 't2'),
  { id: 'A-c', label: 'mac/builder', kind: 'agent', tool: 't3' },
];
const wins = { t1: '작업', t2: '서버', t3: '작업' };
const winOf = (p) => wins[p.tool] || '';
const names = (c, people = twins, w = winOf) => c.chatNames(people, ME, w);

test('FR-UQF-183: 이름이 겹치면 창 이름을 붙이고, 겹치지 않으면 그대로다', () => {
  const n = names(ctx());
  assert.equal(n.get('A-aaaaaa1'), 'Shell (작업)');
  assert.equal(n.get('A-bbbbbb2'), 'Shell (서버)');
  assert.equal(n.get('A-c'), 'builder');
});

test('FR-UQF-183: 창도 같거나 모르면 짧은 id 로 가른다', () => {
  const c = ctx();
  const same = names(c, twins, () => '작업');
  assert.equal(same.get('A-aaaaaa1'), 'Shell (aaaaaa)');
  assert.equal(same.get('A-bbbbbb2'), 'Shell (bbbbbb)');
  const half = names(c, twins, (p) => (p.tool === 't1' ? '작업' : ''));
  assert.equal(half.get('A-aaaaaa1'), 'Shell (작업)');
  assert.equal(half.get('A-bbbbbb2'), 'Shell (bbbbbb)');
});

test('FR-UQF-183: @ 목록이 구별한 이름을 보이고, 그 이름은 그 참가자만 부른다', () => {
  const c = ctx(), n = names(c);
  assert.deepEqual([...c.chatMentionMatches(twins, ME, 'she', n)].map((m) => m.name), ['Shell (작업)', 'Shell (서버)']);
  assert.deepEqual([...c.chatCallsIn('@Shell (서버) 봐 줘', twins, ME, n)], ['A-bbbbbb2']);
  assert.deepEqual([...c.chatCallsIn('@Shell (서버) @Shell (작업)', twins, ME, n)], ['A-bbbbbb2', 'A-aaaaaa1']);
});

test('FR-UQF-183: 손으로 친 겹친 이름은 그 이름 모두를 부른다', () => {
  const c = ctx();
  assert.deepEqual([...c.chatCallsIn('@Shell 봐 줘', twins, ME, names(c))], ['A-aaaaaa1', 'A-bbbbbb2']);
});

test('FR-UQF-183: 고른 뒤 같은 이름이 들어와도 고른 참가자만 부른다', () => {
  const c = ctx();
  const picks = new Map([['Shell', 'A-bbbbbb2']]);
  assert.deepEqual([...c.chatCallsIn('@Shell 봐 줘', twins, ME, names(c), picks)], ['A-bbbbbb2']);
});

test('FR-UQF-183: 고른 참가자가 나갔으면 같은 이름의 다른 참가자를 부르지 않는다', () => {
  const c = ctx();
  const left = twins.filter((p) => p.id !== 'A-bbbbbb2');
  const picks = new Map([['Shell', 'A-bbbbbb2']]);
  assert.deepEqual([...c.chatCallsIn('@Shell @builder', left, ME, names(c, left), picks)], ['A-c']);
});

test('FR-UQF-183: 부른 상대의 표시도 구별한 이름이다', () => {
  const c = ctx();
  assert.deepEqual([...c.chatCallTags({ call: ['A-bbbbbb2'] }, ME, twins, names(c))], ['@Shell (서버)']);
});

test('FR-UQF-184: 나간 상대의 표시는 대화에 남은 그 사람의 이름이다. 모르면 짧은 id 다', () => {
  const c = ctx();
  const list = [{ id: '1', from: 'A-zzzzzz9', fromLabel: 'mac/gone' }];
  assert.deepEqual([...c.chatCallTags({ call: ['A-zzzzzz9', 'A-yyyyyy8'] }, ME, twins, names(c), list)], ['@gone', '@yyyyyy']);
});
