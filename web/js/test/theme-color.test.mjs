import assert from 'node:assert/strict';
import { test } from 'node:test';

import { load } from './harness.mjs';

const ctx = load(['core/contrast.js', 'core/hsv.js', 'ui/themes.js', 'ui/themes-catalog.js', 'core/theme-vars.js'], {
  globals: { TOPTS: {}, t: (k) => k },
  expose: ['THEMES', 'CONTRAST_FLOORS', 'TC_MIN_CHROMA', 'TC_HUE_RANGE', 'TC_THEME_UI_KEYS', 'TC_THEME_TERM_KEYS',
    'TC_TEXT_UI_KEYS', 'TC_TEXT_TERM_KEYS', 'TC_ANSI_GROUPS', 'TC_ANSI_NEUTRAL_KEYS', 'TC_POLARITY_L', 'TC_FLIP_MEANING', 'TC_KEEP_CAP', 'TC_MEANING_MIN_C', 'TC_OPT_REACH',
    'TC_MEANING_TERM_KEYS', 'THEME_BG_HUE'],
});
const { THEMES, oklchOf, hexOfOklch, themeColorTheme, themeColorUi, tcMapL, tcKeep, themeBgHue, themeVarsOf, pickAccent2, contrastRatio, hsvOfHex, hexOfHsv } = ctx;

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

test('TC-TCH-2: 배경은 테마색 그대로, 강조색은 각도를 지키고 여유가 줄면 거리 비율로, 늘면 밝기 차로 따라온다', () => {
  const B = oklchOf(TOKYO.ui.bg), A = oklchOf(TOKYO.ui.accent);
  for (const dL of [0.08, -0.08]) {
    const T = hexOfOklch(B.L + dL, 0.05, (B.h + 120) % 360);
    const t = oklchOf(T);
    const out = themeColorTheme(TOKYO, T);
    assert.equal(out.ui.bg, T);
    const a = oklchOf(out.ui.accent);
    assert.ok(Math.abs(hueDelta(A.h + (t.h - B.h), a.h)) <= 2, `h ${a.h}`);
    const want = dL > 0 ? t.L + (A.L - B.L) * (1 - t.L) / (1 - B.L) : t.L + (A.L - B.L);
    assert.ok(Math.abs(a.L - want) <= 0.01, `dL ${dL} L ${a.L} want ${want}`);
  }
});

test('TC-TCH-2: H 만 바꾸면 글자색을 뺀 테마색 묶음이 같은 각도만큼 돈다', () => {
  const B = oklchOf(TOKYO.ui.bg);
  const T = hexOfOklch(B.L, B.C, (B.h + 90) % 360);
  const D = hueDelta(B.h, oklchOf(T).h);
  const out = themeColorTheme(TOKYO, T);
  let checked = 0;
  for (const [sec, keys, text] of [['ui', ctx.TC_THEME_UI_KEYS, ctx.TC_TEXT_UI_KEYS], ['terminal', ctx.TC_THEME_TERM_KEYS, ctx.TC_TEXT_TERM_KEYS]]) {
    for (const k of keys) {
      const raw = TOKYO[sec][k];
      if (k === 'bg' || text.includes(k) || !hexRe.test(raw || '')) continue;
      const o0 = oklchOf(raw), o = oklchOf(out[sec][k]);
      if (o0.C < 0.03) continue;
      assert.ok(Math.abs(hueDelta(o0.h + D, o.h)) <= (o0.C < 0.06 ? 6 : 2), `${sec}.${k}`);
      assert.ok(Math.abs(o.L - o0.L) <= 0.015, `${sec}.${k} L`);
      checked++;
    }
  }
  assert.ok(checked >= 3, `잰 색 ${checked}개`);
});

test('TC-TCH-2a: tcMapL 은 같은 배경이면 제자리이고, 늘 0~1 이며, 경계를 건너지 않으면 배경과 같은 쪽에 남는다', () => {
  const P = ctx.TC_POLARITY_L;
  for (const L of [0, 0.2, 0.5, 0.8, 1]) for (const r of [0.1, 0.3, 0.7, 0.95]) {
    assert.ok(Math.abs(tcMapL(L, r, r) - L) < 1e-12, `${L} ${r}`);
  }
  for (let r0 = 0.05; r0 < 1; r0 += 0.1) for (let r1 = 0.05; r1 < 1; r1 += 0.1) for (let L = 0; L <= 1; L += 0.1) {
    const out = tcMapL(L, r0, r1), out2 = tcMapL(L, r0, r1, ctx.TC_FLIP_MEANING);
    for (const v of [out, out2]) assert.ok(v >= -1e-12 && v <= 1 + 1e-12, `${L} ${r0} ${r1} → ${v}`);
    if ((r0 < P) === (r1 < P) && Math.abs(L - r0) > 1e-9) assert.equal(Math.sign(out - r1), Math.sign(L - r0), `${L} ${r0} ${r1}`);
  }
  assert.ok(Math.abs(tcMapL(0.8, 0.2, 0.4) - (0.4 + 0.6 * 0.6 / 0.8)) < 1e-12);
  assert.ok(Math.abs(tcMapL(0.8, 0.4, 0.2) - 0.6) < 1e-12);
  const flip = tcMapL(0.8, 0.2, 0.9, ctx.TC_FLIP_MEANING);
  assert.ok(Math.abs(flip - (0.9 - 0.9 * (0.6 / 0.8) * ctx.TC_FLIP_MEANING)) < 1e-12, `${flip}`);
});

test('TC-TCH-2b: 대비가 충분하면 글자색·무채색 ANSI 는 원래 값이고, 모자라면 색상·채도를 두고 밝기만 바닥까지 옮긴다', () => {
  assert.equal(tcKeep('#a9b1d6', '#1a1b26', '#202230', ctx.TC_KEEP_CAP), '#a9b1d6');
  const bg0 = '#1a1b26', bg1 = '#7a7fa0', c = '#a9b1d6';
  const out = tcKeep(c, bg0, bg1, ctx.TC_KEEP_CAP);
  const floor = Math.min(contrastRatio(c, bg0), ctx.TC_KEEP_CAP);
  assert.ok(contrastRatio(out, bg1) >= floor - 0.05 && contrastRatio(out, bg1) <= floor + 0.3, `${out} ${contrastRatio(out, bg1)}`);
  const o0 = oklchOf(c), o = oklchOf(out);
  assert.ok(Math.abs(hueDelta(o0.h, o.h)) <= 3 && Math.abs(o.C - o0.C) <= 0.01, out);
  assert.equal(tcKeep('#ffffff80', '#000000', '#111111', ctx.TC_KEEP_CAP), '#ffffff80');
  let kept = 0;
  for (const [n, th] of Object.entries(THEMES)) {
    const B = oklchOf(th.ui.bg);
    for (const dL of [0.03, -0.03, 0.1]) {
      const T = hexOfOklch(Math.min(1, Math.max(0, B.L + dL)), B.C, B.h);
      const out2 = themeColorTheme(th, T);
      const sets = [['terminal', [...ctx.TC_TEXT_TERM_KEYS, ...ctx.TC_ANSI_NEUTRAL_KEYS], (th.terminal.background || th.ui.bg).slice(0, 7), (out2.terminal.background || T).slice(0, 7)],
        ['ui', ctx.TC_TEXT_UI_KEYS, th.ui.bg.slice(0, 7), T]];
      for (const [sec, keys, b0, b1] of sets) for (const k of keys) {
        const v = th[sec][k];
        if (!hexRe.test((v || '').slice(0, 7))) continue;
        if (contrastRatio(v.slice(0, 7), b1) >= Math.min(contrastRatio(v.slice(0, 7), b0), ctx.TC_KEEP_CAP)) {
          assert.equal(out2[sec][k], v, `${n} ${dL} ${sec}.${k}`);
          kept++;
        }
      }
    }
  }
  assert.ok(kept > 500, `원래 값 그대로인 색 ${kept}개`);
});

const SIX = ['red', 'green', 'yellow', 'blue', 'magenta', 'cyan'];
const lab = (hex) => { const o = oklchOf(hex.slice(0, 7)); const r = o.h * Math.PI / 180; return [o.L, o.C * Math.cos(r), o.C * Math.sin(r)]; };
const minDE = (T) => {
  let m = Infinity;
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
    const a = lab(T[SIX[i]]), b = lab(T[SIX[j]]);
    m = Math.min(m, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
  }
  return m;
};

test('TC-TCH-2c: 채도 있는 ANSI 는 대비 바닥과 색상 폭을 지키고, 중간 밝기에서도 원본만큼 구분된다(54종 중앙값)', () => {
  for (const [n, th] of Object.entries(THEMES)) {
    const B = oklchOf(th.ui.bg);
    for (const L of [0.2, 0.55, 0.9]) {
      const out = themeColorTheme(th, hexOfOklch(L, B.C, B.h));
      const bg0 = (th.terminal.background || th.ui.bg).slice(0, 7), bg1 = (out.terminal.background || out.ui.bg).slice(0, 7);
      const reach = Math.max(contrastRatio('#ffffff', bg1), contrastRatio('#000000', bg1));
      for (const k of ctx.TC_ANSI_GROUPS.flat()) {
        const o0 = oklchOf(th.terminal[k]);
        if (o0.C < ctx.TC_MEANING_MIN_C) continue;
        const v = out.terminal[k];
        const floor = Math.min(contrastRatio(th.terminal[k], bg0), ctx.TC_KEEP_CAP, reach * ctx.TC_OPT_REACH);
        assert.ok(contrastRatio(v, bg1) >= floor - 1e-9, `${n} L${L} ${k} ${v} ${contrastRatio(v, bg1)} < ${floor}`);
        const o = oklchOf(v);
        if (o.C >= 0.06) assert.ok(Math.abs(hueDelta(o0.h, o.h)) <= ctx.TC_HUE_RANGE + 2, `${n} L${L} ${k} h`);
      }
    }
  }
  const sep = [];
  for (const th of Object.values(THEMES)) {
    const B = oklchOf(th.ui.bg), base = minDE(th.terminal);
    if (base < 1e-6) continue;
    for (const L of [0.5, 0.6]) sep.push(minDE(themeColorTheme(th, hexOfOklch(L, B.C, B.h)).terminal) / base);
  }
  sep.sort((a, b) => a - b);
  assert.ok(sep[sep.length >> 1] >= 1, `중간 밝기 구분도 중앙값 ${sep[sep.length >> 1]}`);
});

test('TC-TCH-2d: themeColorUi 의 ui 는 themeColorTheme 의 ui 와 같다', () => {
  for (const [n, th] of Object.entries(THEMES)) {
    for (const c of ['#203040', hexOfHsv(30, 0.5, 0.8)]) {
      assert.equal(JSON.stringify(themeColorUi(th, c).ui), JSON.stringify(themeColorTheme(th, c).ui), `${n} ${c}`);
    }
  }
  assert.equal(JSON.stringify(themeColorUi(TOKYO, '')), JSON.stringify(TOKYO));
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

test('TC-TCH-4: 의미색은 조화하지 않는다 — danger 는 색상 그대로, ANSI 는 색상 폭 안이다', () => {
  assert.equal(ctx.TC_HUE_RANGE, 15);
  const B = oklchOf(TOKYO.ui.bg);
  const T = hexOfOklch(B.L + 0.03, B.C, (B.h + 150) % 360);
  const out = themeColorTheme(TOKYO, T);
  const d0 = oklchOf(TOKYO.ui.danger), d = oklchOf(out.ui.danger);
  assert.ok(Math.abs(hueDelta(d0.h, d.h)) <= 2, `danger h ${d0.h} → ${d.h}`);
  for (const k of ctx.TC_MEANING_TERM_KEYS) {
    const o0 = oklchOf(TOKYO.terminal[k]), o = oklchOf(out.terminal[k]);
    if (o0.C >= 0.03 && o.C >= 0.03) assert.ok(Math.abs(hueDelta(o0.h, o.h)) <= ctx.TC_HUE_RANGE + 2, `${k} h`);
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
  for (const [label, fn] of [['themeColorTheme', themeColorTheme], ['themeColorUi', themeColorUi]]) {
    const t0 = performance.now();
    for (const n of names) fn(THEMES[n], '#20304a');
    console.log(`${label} 평균 ${((performance.now() - t0) / names.length).toFixed(3)}ms/테마`);
  }
});
