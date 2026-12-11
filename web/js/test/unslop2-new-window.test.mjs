import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { load } from './harness.mjs';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const tag = (id) => {
  const i = html.indexOf('id="' + id + '"');
  assert.ok(i > 0, id);
  return html.slice(html.lastIndexOf('<', i), html.indexOf('>', i) + 1);
};
const after = (id, n) => html.slice(html.indexOf('id="' + id + '"'), html.indexOf('id="' + id + '"') + n);
const cat = () => {
  return load(['core/i18n.js', 'i18n/ko.js', 'i18n/en.js'], { expose: ['I18N', 't'] });
};

test('FR-UN2-U6-1: 샌드박스 단추는 상자 아이콘·샌드박스 라벨·툴팁이 모두 샌드박스 창을 말한다 (툴팁은 FR-UXC-34 로 화면 언어)', () => {
  const t = tag('add-sandbox-window');
  assert.match(t, /title="New sandbox window[^"]*"/);
  assert.match(t, /data-i18n-title="html\.add_sandbox_window_title"/);
  const body = after('add-sandbox-window', 400);
  assert.match(body, /#i-container/);
  assert.match(body, /data-i18n="html\.btn_new_box"/);
  const c = cat();
  c.I18N.locale = 'en';
  assert.equal(c.t('html.btn_new_box'), 'Sandbox');
  assert.match(c.t('html.add_sandbox_window_title'), /^New sandbox window/);
  c.I18N.locale = 'ko';
  assert.equal(c.t('html.btn_new_box'), '샌드박스');
  assert.match(c.t('html.add_sandbox_window_title'), /^새 샌드박스 창/);
});

test('FR-UN2-U6-1: 프리셋 단추는 책갈피 아이콘(설정의 기본 프리셋 표식)·프리셋 라벨·영어 툴팁이 기본 프리셋 창을 말한다', () => {
  assert.match(tag('add-preset'), /title="New window from the default preset"/);
  const body = after('add-preset', 300);
  assert.match(body, /#i-bookmark/);
  assert.match(body, /data-i18n="html\.btn_preset"/);
});
