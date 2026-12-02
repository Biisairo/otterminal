import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { load } from './harness.mjs';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../style-status.css', import.meta.url), 'utf8');
const panel = html.slice(html.indexOf('id="panel-terminal"'), html.indexOf('id="panel-code"'));
const keys = [...panel.matchAll(/data-i18n-html="([^"]+)"/g)].map((m) => m[1]);

test('FR-UN2-P6-1: 터미널 설정 설명에 굵은 글이 없고, 강조할 말은 따로 된 줄이다', () => {
  assert.ok(keys.length >= 2);
  const c = load(['core/i18n.js', 'i18n/ko.js', 'i18n/en.js'], { expose: ['I18N', 't'] });
  for (const loc of ['ko', 'en']) {
    c.I18N.locale = loc;
    for (const k of keys) {
      const v = c.t(k);
      assert.doesNotMatch(v, /<b>|<strong>/, loc + ' ' + k);
    }
    assert.match(c.t('html.term_scrollback_hint'), /<span class="ds-hint-note">[^<]+<\/span>$/);
    assert.match(c.t('html.claude_scroll_speed_hint'), /<span class="ds-hint-note">[^<]+<\/span>$/);
  }
  assert.match(css, /\.ds-hint-note\{display:block;/);
});
