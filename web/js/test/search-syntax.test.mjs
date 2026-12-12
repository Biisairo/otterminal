import assert from 'node:assert/strict';
import { test } from 'node:test';

import { load, plain } from './harness.mjs';

const ctx = load(['core/search-syntax.js'], {
  expose: ['searchQuery', 'searchParams', 'searchMatcher', 'searchWildToRe', 'edFindReOk'],
});

test('TC-SRX-1a: 와일드카드가 없으면 글자 그대로, \\* 는 그 글자다', () => {
  assert.deepEqual(plain(ctx.searchQuery('Handler')), { q: 'Handler', re: false, case: false, word: false });
  assert.deepEqual(plain(ctx.searchQuery('a\\*b')), { q: 'a*b', re: false, case: false, word: false });
  assert.deepEqual(plain(ctx.searchQuery('a.b(c)')), { q: 'a.b(c)', re: false, case: false, word: false });
});

test('TC-SRX-1b: * ? 는 와일드카드다 — 나머지 글자는 정규식에서 글자로 남는다', () => {
  assert.equal(ctx.searchWildToRe('*.test.ts'), '.*\\.test\\.ts');
  assert.equal(ctx.searchWildToRe('a?c'), 'a.c');
  assert.equal(ctx.searchWildToRe('a\\*b*'), 'a\\*b.*');
  assert.deepEqual(plain(ctx.searchQuery('app*.go')), { q: 'app.*\\.go', re: true, case: false, word: false });
});

test('TC-SRX-1c: 정규식을 켜면 그대로 보내고, 잘못된 정규식은 error 다', () => {
  assert.deepEqual(plain(ctx.searchQuery('a*', { re: true })), { q: 'a*', re: true, case: false, word: false });
  assert.deepEqual(plain(ctx.searchQuery('(', { re: true })), { error: 'bad_re' });
  assert.deepEqual(plain(ctx.searchQuery('x', { caseOn: true, word: true })), { q: 'x', re: false, case: true, word: true });
  assert.equal(ctx.edFindReOk('a+'), true);
  assert.equal(ctx.edFindReOk('['), false);
});

test('TC-SRX-1d: 서버 인자는 켜진 것만 붙고, 필터는 glob 이다', () => {
  assert.equal(ctx.searchParams({ q: 'x', re: false, case: false, word: false }), '');
  assert.equal(ctx.searchParams({ q: 'x', re: true, case: true, word: true }, '*.ts, !a'), '&re=1&case=1&word=1&glob=' + encodeURIComponent('*.ts, !a'));
});

test('TC-SRX-1e: 로컬 항목 맞추기 — 앞이 맞으면 0, 들어 있으면 1, 아니면 -1 (대소문자 무시)', () => {
  const m = ctx.searchMatcher('new');
  assert.equal(m('New tab'), 0);
  assert.equal(m('Open new window'), 1);
  assert.equal(m('Close'), -1);
  const w = ctx.searchMatcher('n*tab');
  assert.equal(w('New tab'), 0);
  assert.equal(w('Close tab'), -1);
  const r = ctx.searchMatcher('/^cl.se/');
  assert.equal(r('Close tab'), 0);
  assert.equal(ctx.searchMatcher('/(/'), null);
});
