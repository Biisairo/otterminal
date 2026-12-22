import assert from 'node:assert/strict';
import { test } from 'node:test';

import { load, plain } from './harness.mjs';

const ctx = load(['core/search-syntax.js', 'core/command-palette.js'], {
  expose: ['paletteParse', 'paletteRank', 'paletteLine', 'PALETTE_SECTIONS'],
});

test('TC-CPL-3a: 앞글자가 범위를 정한다 — 없으면 전부', () => {
  assert.deepEqual(plain(ctx.paletteParse('new tab')), { scope: 'all', text: 'new tab', filter: '' });
  assert.deepEqual(plain(ctx.paletteParse('>new')), { scope: 'cmd', text: 'new', filter: '' });
  assert.deepEqual(plain(ctx.paletteParse('@ claude')), { scope: 'agent', text: 'claude', filter: '' });
  assert.deepEqual(plain(ctx.paletteParse('#room')), { scope: 'chat', text: 'room', filter: '' });
  assert.deepEqual(plain(ctx.paletteParse(':12')), { scope: 'line', text: '12', filter: '' });
  assert.deepEqual(plain(ctx.paletteParse('%needle in:*.md in:!a.md')), { scope: 'grep', text: 'needle', filter: '*.md,!a.md' });
});

test('TC-CPL-3b: 구역 순서는 명령·창/탭·에이전트·파일·설정·채팅방', () => {
  assert.deepEqual(plain(ctx.PALETTE_SECTIONS), ['cmd', 'tab', 'agent', 'run', 'file', 'setting', 'chat']);
});

test('TC-CPL-3c: 순서는 앞 일치 먼저, 그 안은 원래 순서, 상한을 넘으면 more', () => {
  const items = ['Close tab', 'New tab', 'Next tab', 'Newline', 'Tab next'].map((name) => ({ name }));
  const r = ctx.paletteRank(items, 'n', 3);
  assert.deepEqual(plain(r.items.map((x) => x.name)), ['New tab', 'Next tab', 'Newline']);
  assert.equal(r.more, 1);
  assert.deepEqual(plain(ctx.paletteRank(items, 'tab', 9).items.map((x) => x.name)), ['Tab next', 'Close tab', 'New tab', 'Next tab']);
  assert.equal(ctx.paletteRank(items, 'tab', 9).more, 0);
  assert.deepEqual(plain(ctx.paletteRank(items, '', 2).items.map((x) => x.name)), ['Close tab', 'New tab']);
  assert.equal(ctx.paletteRank(items, '', 2).more, 3);
  const all = ctx.paletteRank(items, '', Infinity);
  assert.equal(all.items.length, 5);
  assert.equal(all.more, 0);
  assert.equal(ctx.paletteRank(items, '/(/', 9), null);
});

test('TC-CPL-6a: 줄 번호는 n 또는 n:m', () => {
  assert.deepEqual(plain(ctx.paletteLine('12')), { line: 12, col: 1 });
  assert.deepEqual(plain(ctx.paletteLine('3:7')), { line: 3, col: 7 });
  assert.equal(ctx.paletteLine('x'), null);
  assert.equal(ctx.paletteLine(''), null);
});
