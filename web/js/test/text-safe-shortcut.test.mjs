import assert from 'node:assert/strict';
import { test } from 'node:test';

import { load } from './harness.mjs';

const make = (IS_MAC) => load(['ui/input-binding.js'], {
  expose: ['textSafeShortcut'],
  globals: { IS_MAC, KEY_EDIT_CODES: new Set(['ArrowLeft', 'Backspace']), KEY_BLOCK_EXEMPT_TEXT: new Set(['KeyZ', 'KeyY']) },
}).textSafeShortcut;
const ev = (code, mods) => ({ code, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });
const CS = { ctrlKey: true, shiftKey: true };
const MS = { metaKey: true, shiftKey: true };

test('FR-UQF-227: 입력칸에서도 듣는 것은 글자를 만들지 않는 Ctrl·Cmd+Shift 조합이다', () => {
  for (const mac of [true, false]) {
    const f = make(mac);
    assert.equal(f(ev('KeyP', CS)), true);
    assert.equal(f(ev('KeyP', MS)), true);
    assert.equal(f(ev('Tab', { ctrlKey: true })), true);
    assert.equal(f(ev('KeyP', { shiftKey: true })), false);
    assert.equal(f(ev('KeyP', { ctrlKey: true })), false);
    assert.equal(f(ev('KeyP', { ...CS, metaKey: true })), false);
    assert.equal(f(ev('BracketLeft', { ctrlKey: true, altKey: true })), false);
  }
});

test('FR-UQF-227: 선택·되돌리기·서식 없이 붙여넣기는 입력칸의 것이다', () => {
  for (const mac of [true, false]) {
    const f = make(mac);
    for (const code of ['ArrowLeft', 'Backspace', 'KeyZ', 'KeyY']) assert.equal(f(ev(code, CS)), false);
    assert.equal(f(ev('KeyV', MS)), false);
    assert.equal(f(ev('KeyV', CS)), mac);
  }
});
