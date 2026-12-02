import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { load, CONSTANTS } from './harness.mjs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const css = () => readFileSync(new URL('../../style.css', import.meta.url), 'utf8');

const state = () => load(['core/i18n.js', 'i18n/ko.js', 'core/settings-schema.js', ...CONSTANTS, 'core/settings-state.js'], {
  expose: ['SETTINGS_BY_KEY', 'MONO_STACK', 'fontFamilyValid', 'fontFamilyClean', 'fontStack', 'termFontStackNow'],
});
const picker = () => load(['core/settings-font.js'], {
  expose: ['FONT_SUGGEST', 'fontFamiliesFrom', 'fontFilter', 'fontIsMono', 'fontInstalled'],
});

test('FR-FNT-1: 표가 두 키를 string, 기본 "" 로 갖는다', () => {
  const { SETTINGS_BY_KEY: by } = state();
  for (const k of ['termFontFamily', 'uiFontFamily']) {
    assert.equal(by[k].type, 'string', k);
    assert.equal(by[k].def, '', k);
  }
  assert.equal(by.termFontFamily.where, 'Terminal ▸ 터미널 글꼴');
  assert.equal(by.uiFontFamily.where, 'Display ▸ UI 글꼴');
});

test('FR-FNT-2: 유효한 이름', () => {
  const { fontFamilyValid: ok } = state();
  for (const v of ['D2Coding', 'JetBrains Mono', '  Fira Code  ', 'Apple SD Gothic Neo', "O'Font", '나눔고딕코딩', 'a'.repeat(64)]) {
    assert.equal(ok(v), true, v);
  }
});

test('FR-FNT-2: 어긋난 이름', () => {
  const { fontFamilyValid: ok } = state();
  for (const v of ['', '   ', 'a'.repeat(65), 'A"B', 'A\\B', 'A;B', 'A{B', 'A}B', 'A<B', 'A>B', 'A,B', 'A\nB', 'A\u0000B', 'A\u007fB',
    null, undefined, 12, {}, []]) {
    assert.equal(ok(v), false, JSON.stringify(v));
  }
});

test('FR-FNT-2: 블롭 값 정리 — 어긋나면 "", 맞으면 공백을 걷는다', () => {
  const { fontFamilyClean: clean } = state();
  assert.equal(clean('  D2Coding '), 'D2Coding');
  assert.equal(clean('A;B'), '');
  assert.equal(clean(undefined), '');
  assert.equal(clean(7), '');
});

test('FR-FNT-3: 스택은 이름을 큰따옴표로 감싸 기본 스택 앞에 붙인다', () => {
  const { fontStack, MONO_STACK } = state();
  assert.equal(fontStack('D2Coding', MONO_STACK), '"D2Coding",' + MONO_STACK);
  assert.equal(fontStack(' JetBrains Mono ', 'x'), '"JetBrains Mono",x');
  assert.equal(fontStack('', MONO_STACK), MONO_STACK);
  assert.equal(fontStack('A;B', MONO_STACK), MONO_STACK);
  assert.equal(fontStack(undefined, MONO_STACK), MONO_STACK);
});

test('FR-FNT-3: 설정이 오기 전 터미널 스택은 기본 고정폭 스택이다', () => {
  const ctx = state();
  assert.equal(ctx.termFontStackNow(), ctx.MONO_STACK);
});

test('FR-FNT-7: JS 의 기본 고정폭 스택은 한 자리이고 CSS --mono 와 같다', () => {
  const { MONO_STACK } = state();
  const m = css().match(/--mono\s*:\s*var\(--font-mono-user,\)\s*([^;]+);/);
  assert.ok(m, '--mono 가 사용자 글꼴 변수를 앞에 둔 꼴이 아니다');
  assert.equal(m[1].trim(), MONO_STACK);
  assert.match(css(), /--sans\s*:\s*var\(--font-sans-user,\)\s*-apple-system,sans-serif;/);
  assert.match(src('core/constants-term.js'), /fontFamily:MONO_STACK/);
  assert.match(src('core/constants-editor.js'), /ED_FONT_FAMILY='var\(--mono\)'/);
  for (const f of ['core/constants-term.js', 'core/constants-editor.js', 'ui/cm-setup.js', 'ui/cm-sticky.js']) {
    const n = (src(f).match(/'Menlo'/g) || []).length;
    assert.ok(n <= (f === 'core/constants-term.js' ? 1 : 0), f + ' 에 스택 리터럴이 남았다');
  }
});

test('FR-FNT-8: 시스템 글꼴은 가족 이름으로 중복 없이 이름순이다', () => {
  const { fontFamiliesFrom } = picker();
  const got = fontFamiliesFrom([
    { family: 'Menlo', fullName: 'Menlo Bold' }, { family: 'Arial' }, { family: 'Menlo' }, { family: '' }, { family: 'D2Coding' }, {},
  ]);
  assert.deepEqual([...got], ['Arial', 'D2Coding', 'Menlo']);
  assert.deepEqual([...fontFamiliesFrom(null)], []);
});

test('FR-FNT-9: 추천 목록은 스펙의 24개다', () => {
  const { FONT_SUGGEST } = picker();
  assert.equal(FONT_SUGGEST.length, 24);
  for (const n of ['D2Coding', 'JetBrains Mono', 'Pretendard', 'Malgun Gothic', 'SF Mono']) assert.ok(FONT_SUGGEST.includes(n), n);
});

test('A-5: 거르기는 대소문자를 무시한 부분 일치다', () => {
  const { fontFilter } = picker();
  const list = ['Arial', 'D2Coding', 'Fira Code', 'Menlo'];
  assert.deepEqual([...fontFilter(list, 'co')], ['D2Coding', 'Fira Code']);
  assert.deepEqual([...fontFilter(list, '  ')], list);
  assert.deepEqual([...fontFilter(list, 'zz')], []);
});

const fakeMeasure = (fonts) => (text, family) => {
  const first = family.match(/^"([^"]+)"/);
  const name = first && fonts[first[1]] ? first[1] : family.split(',').pop().trim();
  const f = fonts[name];
  return [...text].reduce((w, ch) => w + (f.mono ? 10 : (ch === 'i' ? 4 : ch === 'W' ? 14 : f.w)), 0);
};
const FONTS = { monospace: { mono: true }, 'sans-serif': { mono: false, w: 8 }, D2Coding: { mono: true }, Pretendard: { mono: false, w: 9 } };

test('FR-FNT-10: 고정폭 판정', () => {
  const { fontIsMono } = picker();
  const m = fakeMeasure(FONTS);
  assert.equal(fontIsMono(m, 'D2Coding'), true);
  assert.equal(fontIsMono(m, 'Pretendard'), false);
  assert.equal(fontIsMono(m, 'NoSuchFont-Otter'), false);
});

test('A-4·FR-FNT-13b: 설치 판정 — 두 대체 글꼴과 모두 같으면 없는 글꼴이다', () => {
  const { fontInstalled } = picker();
  const m = fakeMeasure(FONTS);
  assert.equal(fontInstalled(m, 'D2Coding'), true);
  assert.equal(fontInstalled(m, 'Pretendard'), true);
  assert.equal(fontInstalled(m, 'NoSuchFont-Otter'), false);
});
