import assert from 'node:assert/strict';
import { test } from 'node:test';

import { load } from './harness.mjs';

const ctx = load(['core/contrast.js', 'core/hsv.js', 'ui/themes.js', 'ui/themes-catalog.js', 'core/theme-vars.js'], {
  globals: { TOPTS: {}, t: (k) => k },
  expose: ['THEMES', 'CONTRAST_FLOORS', 'TC_MIN_CHROMA', 'TC_HARMONY_MAX', 'TC_THEME_UI_KEYS', 'TC_THEME_TERM_KEYS',
    'TC_MEANING_TERM_KEYS', 'THEME_BG_HUE'],
});
const { THEMES, oklchOf, hexOfOklch, themeColorTheme, themeBgHue, themeVarsOf, pickAccent2, contrastRatio, hsvOfHex, hexOfHsv } = ctx;

const clone = (o) => JSON.parse(JSON.stringify(o));
const hueDelta = (a, b) => ((b - a + 540) % 360) - 180;
const TOKYO = THEMES['Tokyo Night'];
const hexRe = /^#[0-9a-f]{6}$/i;

test('hsvOfHex·hexOfHsv: 왕복이 같은 색이고 범위는 H 0~360, S·V 0~1 이다', () => {
  for (const hex of ['#7aa2f7', '#1a1b26', '#ffffff', '#000000', '#e0af68', '#ff00ff']) {
    const { h, s, v } = hsvOfHex(hex);
    assert.ok(h >= 0 && h < 360 && s >= 0 && s <= 1 && v >= 0 && v <= 1, hex);
    assert.equal(hexOfHsv(h, s, v), hex, hex);
  }
  assert.equal(hexOfHsv(0, 1, 1), '#ff0000');
  assert.equal(hexOfHsv(120, 1, 0.5), '#008000');
});

test('TC-TCH-1: 끔·형식 밖이면 원본과 같은 값의 사본이고 원본은 바뀌지 않는다', () => {
  const before = clone(TOKYO);
  for (const c of ['', null, undefined, 'red', '#12', '#1234567']) {
    const out = themeColorTheme(TOKYO, c);
    assert.notEqual(out, TOKYO);
    assert.equal(JSON.stringify(out), JSON.stringify(before), String(c));
  }
  themeColorTheme(TOKYO, '#203040');
  assert.equal(JSON.stringify(TOKYO), JSON.stringify(before));
});

test('TC-TCH-1: 테마의 기본 배경색을 주면 원본과 같다 (초기화)', () => {
  for (const th of Object.values(THEMES)) {
    assert.equal(JSON.stringify(themeColorTheme(th, th.ui.bg)), JSON.stringify(th));
    assert.equal(JSON.stringify(themeColorTheme(th, th.ui.bg.toUpperCase())), JSON.stringify(th));
  }
});

test('TC-TCH-2: 배경은 테마색 그대로, 강조색은 각도·밝기 차를 지켜 따라온다', () => {
  const B = oklchOf(TOKYO.ui.bg), A = oklchOf(TOKYO.ui.accent);
  const T = hexOfOklch(B.L + 0.04, 0.05, (B.h + 120) % 360);
  const t = oklchOf(T);
  const out = themeColorTheme(TOKYO, T);
  assert.equal(out.ui.bg, T);
  const a = oklchOf(out.ui.accent);
  assert.ok(Math.abs(hueDelta(A.h + (t.h - B.h), a.h)) <= 2, `h ${a.h}`);
  assert.ok(Math.abs((a.L - t.L) - (A.L - B.L)) <= 0.01, `L ${a.L}`);
});

test('TC-TCH-2: H 만 바꾸면 테마색 전체가 같은 각도만큼 돈다', () => {
  const B = oklchOf(TOKYO.ui.bg);
  const T = hexOfOklch(B.L, B.C, (B.h + 90) % 360);
  const D = hueDelta(B.h, oklchOf(T).h);
  const out = themeColorTheme(TOKYO, T);
  let checked = 0;
  for (const [sec, keys] of [['ui', ctx.TC_THEME_UI_KEYS], ['terminal', ctx.TC_THEME_TERM_KEYS]]) {
    for (const k of keys) {
      const raw = TOKYO[sec][k];
      if (k === 'bg' || !hexRe.test(raw || '')) continue;
      const o0 = oklchOf(raw), o = oklchOf(out[sec][k]);
      if (o0.C < 0.03) continue;
      assert.ok(Math.abs(hueDelta(o0.h + D, o.h)) <= (o0.C < 0.06 ? 6 : 2), `${sec}.${k}`);
      assert.ok(Math.abs(o.L - o0.L) <= 0.015, `${sec}.${k} L`);
      checked++;
    }
  }
  assert.ok(checked >= 5, `잰 색 ${checked}개`);
});

test('TC-TCH-3: 다크 테마에 밝은 테마색을 주면 글자가 뒤집혀 어두워지고 대비를 지킨다', () => {
  for (const name of ['Tokyo Night', 'Dracula', 'VSCode Dark+', 'Gruvbox Dark']) {
    const th = THEMES[name];
    const out = themeColorTheme(th, hexOfHsv(200, 0.1, 0.95));
    const bg = oklchOf(out.ui.bg), tx = oklchOf(out.ui.text);
    assert.ok(tx.L < bg.L, `${name} text ${tx.L} bg ${bg.L}`);
    const v = themeVarsOf(out);
    assert.ok(contrastRatio(v['--text'], v['--bg']) >= ctx.CONTRAST_FLOORS.strong, name);
  }
});

test('TC-TCH-3: 라이트 테마에 어두운 테마색을 주면 글자가 밝아진다', () => {
  const th = THEMES['GitHub Light'];
  const out = themeColorTheme(th, hexOfHsv(230, 0.4, 0.15));
  assert.ok(oklchOf(out.ui.text).L > oklchOf(out.ui.bg).L);
});

test('TC-TCH-4: 의미색은 새 강조색 쪽으로 15° 이하만 돌고 터미널 배경과의 밝기 차를 지킨다', () => {
  assert.equal(ctx.TC_HARMONY_MAX, 15);
  const B = oklchOf(TOKYO.ui.bg);
  const T = hexOfOklch(B.L + 0.03, B.C, (B.h + 150) % 360);
  const out = themeColorTheme(TOKYO, T);
  const tb0 = oklchOf(TOKYO.terminal.background), tb = oklchOf(out.terminal.background);
  for (const k of ctx.TC_MEANING_TERM_KEYS) {
    const o0 = oklchOf(TOKYO.terminal[k]), o = oklchOf(out.terminal[k]);
    if (o0.C >= 0.03) assert.ok(Math.abs(hueDelta(o0.h, o.h)) <= 15 + 2, `${k} h`);
    assert.ok(Math.abs((o.L - tb.L) - (o0.L - tb0.L)) <= 0.02, `${k} L`);
  }
});

test('TC-TCH-5: 무채색 배경 테마는 모두 표에 있고, 색 있는 배경 테마는 표에 없다', () => {
  const table = ctx.THEME_BG_HUE;
  for (const [n, th] of Object.entries(THEMES)) {
    const neutral = oklchOf(th.ui.bg).C < ctx.TC_MIN_CHROMA;
    assert.equal(n in table, neutral, n);
    if (neutral) assert.equal(themeBgHue(th), table[n], n);
    else assert.ok(Math.abs(hueDelta(oklchOf(th.ui.bg).h, themeBgHue(th))) < 0.001, n);
  }
  assert.equal(Object.keys(table).length, 16);
  assert.equal(table['GitHub Light'], 250);
  assert.equal(table['VSCode Dark+'], 66);
});

test('TC-TCH-5: 표에 없는 무채색 사용자 정의 테마는 강조색의 반대색이다', () => {
  const t = clone(TOKYO);
  t.ui.bg = '#202020';
  t.ui.accent = hexOfOklch(0.7, 0.15, 40);
  assert.ok(Math.abs(hueDelta(220, themeBgHue(t))) <= 1);
});

test('FR-TCH-5: 회색 테마색은 색상을 돌리지 않는다', () => {
  const out = themeColorTheme(TOKYO, '#303030');
  const a0 = oklchOf(TOKYO.ui.accent), a = oklchOf(out.ui.accent);
  assert.ok(Math.abs(hueDelta(a0.h, a.h)) <= 2);
});

test('FR-TCH-7: 변환된 테마는 accent2 명시값이 없고 --accent2 는 변환 팔레트에서 고른다', () => {
  const out = themeColorTheme(THEMES['Catppuccin'], '#203a30');
  assert.equal(out.ui.accent2, undefined);
  assert.equal(themeVarsOf(out)['--accent2'], pickAccent2(out));
});

test('FR-TCH-5: 알파는 보존하고 읽지 못하는 값은 그대로다. 54종 × 표본이 모두 #rrggbb(aa) 다', () => {
  const t = clone(TOKYO);
  t.terminal.selectionBackground = '#33467c80';
  t.terminal.cursorAccent = 'transparent';
  const out = themeColorTheme(t, '#40204a');
  assert.match(out.terminal.selectionBackground, /^#[0-9a-f]{6}80$/);
  assert.equal(out.terminal.cursorAccent, 'transparent');
  for (const [n, th] of Object.entries(THEMES)) {
    for (const [h, s, v] of [[0, 0, 0.1], [90, 0.5, 0.5], [210, 1, 0.95], [300, 1, 0]]) {
      const o = themeColorTheme(th, hexOfHsv(h, s, v));
      for (const sec of ['ui', 'terminal']) {
        for (const [k, val] of Object.entries(o[sec])) {
          if (/^#/.test(th[sec][k] || '')) assert.match(val, /^#[0-9a-f]{6}([0-9a-f]{2})?$/i, `${n} ${h},${s},${v} ${sec}.${k}`);
        }
      }
    }
  }
});

test('NFR-TCH-1: 변환 시간 기록 (실패 조건 아님)', () => {
  const names = Object.keys(THEMES);
  const t0 = performance.now();
  for (const n of names) themeColorTheme(THEMES[n], '#20304a');
  console.log(`themeColorTheme 평균 ${((performance.now() - t0) / names.length).toFixed(3)}ms/테마`);
});
