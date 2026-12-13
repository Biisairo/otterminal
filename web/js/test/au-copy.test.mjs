import assert from 'node:assert/strict';
import test from 'node:test';

import { load } from './harness.mjs';

const NBSP = String.fromCharCode(160);

function catalog(locale) {
  const ctx = load(['core/i18n.js', 'i18n/' + locale + '.js', 'i18n/settings.' + locale + '.js', 'i18n/chat.' + locale + '.js'], {
    expose: ['t'],
    globals: {
      localStorage: { getItem: () => locale, setItem() {} },
      document: { documentElement: { setAttribute() {} }, querySelectorAll: () => [] },
    },
  });
  return ctx.t;
}

test('AU-28: 프리셋 빈 상태는 지시형이고, 채팅 입력 안내는 마침표로 끝나지 않으며, detach 와 조사가 갈리지 않는다', () => {
  const t = catalog('ko');
  assert.match(t('presets.empty'), /누르세요$/);
  assert.equal(t('chat.input_ph').endsWith('.'), false);
  assert.ok(t('bg.empty').includes('detach' + NBSP + '를'));
});

test('AU-28: 영어 채팅 입력 안내도 마침표로 끝나지 않는다', () => {
  assert.equal(catalog('en')('chat.input_ph').endsWith('.'), false);
});
