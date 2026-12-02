import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (p) => readFileSync(p, 'utf8');
const val = (src, key) => {
  const m = src.match(new RegExp("'" + key.replace(/\./g, '\\.') + "':\\s*'([^']*)'"));
  return m ? m[1] : null;
};

test('FR-UN2-P1-2: 테마 미리보기 목업에 하드코딩 영어 라벨이 없다', () => {
  const src = read('web/js/core/settings-theme.js');
  const html = src.slice(src.indexOf('function themePreviewHtml'), src.indexOf('class ThemeSection'));
  for (const s of ['SESSIONS', '>Split H<', '>Split V<', 'windows ·', '>ERR<', '>OK<', '>Main<', '>Work<', '>Test<']) {
    assert.ok(!html.includes(s), s);
  }
});

test('FR-UN2-P1-2: 목업 문구가 ko·en 조각에 있다', () => {
  const ko = read('web/js/i18n/settings.ko.js'), en = read('web/js/i18n/settings.en.js');
  for (const k of ['theme.pv_windows', 'theme.pv_win_a', 'theme.pv_win_b', 'theme.pv_win_c', 'theme.pv_status', 'theme.pv_err', 'theme.pv_ok']) {
    assert.ok(val(ko, k), 'ko ' + k);
    assert.ok(val(en, k), 'en ' + k);
  }
  assert.ok(!/^[A-Z ]+$/.test(val(en, 'theme.pv_windows')), '대문자 라벨');
});

test('FR-UN2-C7-1: 한 줄 빈 상태 문구는 마침표로 끝나지 않는다', () => {
  const ko = read('web/js/i18n/ko.js'), en = read('web/js/i18n/en.js');
  for (const k of ['chat.no_rooms', 'chat.empty', 'cacct.hist.empty']) {
    assert.ok(!val(ko, k).endsWith('.'), 'ko ' + k);
    assert.ok(!val(en, k).endsWith('.'), 'en ' + k);
  }
});
