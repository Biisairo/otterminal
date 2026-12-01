import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

/** UIUX_SWEEP_SRS FR-UXS-2 — 화면 문구에 Markdown 강조 `**` 가 글자 그대로 남지 않는다(A2). 강조는 `<b>` 다. */
const I18N = join(import.meta.dirname, '..', 'i18n');

test('V-UXS-2: ko·en 카탈로그의 값에 ** 가 없다', () => {
  const bad = [];
  for (const f of ['ko.js', 'en.js']) {
    for (const line of readFileSync(join(I18N, f), 'utf8').split('\n')) {
      const m = line.match(/^\s*'([^']+)':\s*'(.*)',?\s*$/);
      if (m && m[2].includes('**')) bad.push(f + ' ' + m[1]);
    }
  }
  assert.deepEqual(bad, []);
});
