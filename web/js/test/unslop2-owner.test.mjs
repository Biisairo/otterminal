import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { load } from './harness.mjs';

const ctx = load(['core/contrast.js', 'ui/themes.js', 'ui/themes-catalog.js', 'core/theme-vars.js'], {
  globals: { TOPTS: {}, t: (k) => k },
  expose: ['CONTRAST_FLOORS', 'THEMES'],
});

const css = ['web/style-modal.css', 'web/style-workspace.css'].map((f) => readFileSync(f, 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, ' ');
const rule = (sel) => {
  const m = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((r) => r[1].split(',').map((s) => s.trim()).includes(sel));
  return m.map((r) => r[2]).join(';');
};

test('FR-UN2-U3-2: 모든 테마에서 주의 띠의 글자(--on-attn)는 주의색과 4.5:1 이상이다', () => {
  const names = Object.keys(ctx.THEMES);
  assert.ok(names.length >= 50);
  const bad = [];
  for (const n of names) {
    const v = ctx.themeVarsOf(ctx.THEMES[n]);
    const r = ctx.contrastRatio(v['--on-attn'], v['--attn']);
    if (!(r >= ctx.CONTRAST_FLOORS.strong)) bad.push(n + ' ' + r.toFixed(2));
  }
  assert.deepEqual(bad, []);
});

test('FR-UN2-U3-1·2: 다른 화면이 쥔 칸은 흐림·막이 없고 위쪽 주의 띠다', () => {
  const hint = rule('.pn-dimmed .pn-body>.pn-dim-hint');
  assert.ok(!/backdrop-filter|blur/.test(hint), hint);
  assert.match(hint, /background:var\(--attn\)/);
  assert.match(hint, /color:var\(--on-attn\)/);
  assert.match(hint, /top:0/);
  assert.ok(!/inset:0/.test(hint));
  assert.match(rule('.pn-dimmed .pn-body>:not(.pn-dim-hint)'), /grayscale/);
});

test('FR-UN2-U3-4: 칸 둘레는 겹쳐 그린 선 — 포커스는 강조선 실선, 빼앗긴 칸은 주의선 점선', () => {
  assert.match(rule('.pn::after'), /position:absolute/);
  assert.match(rule('.pn::after'), /pointer-events:none/);
  assert.match(rule('.sp .pn.focused::after'), /2px solid var\(--accent\)/);
  assert.match(rule('.pn.pn-dimmed::after'), /2px dashed var\(--attn\)/);
});

test('FR-UN2-U3-5: 열린 탭 아래에만 선 — 포커스 칸은 강조선, 그 밖은 회색선', () => {
  assert.match(rule('.pn-tab.active'), /inset 0 -2px 0 var\(--text-muted\)/);
  assert.match(rule('.sp .pn.focused .pn-tab.active'), /inset 0 -2px 0 var\(--accent\)/);
  assert.equal(rule('.sp .pn.focused .pn-tabs'), '');
});
