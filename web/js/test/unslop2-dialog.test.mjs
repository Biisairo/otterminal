import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { load } from './harness.mjs';

const ctx = load(['core/contrast.js', 'ui/themes.js', 'ui/themes-catalog.js', 'core/theme-vars.js'], {
  globals: { TOPTS: {}, t: (k) => k },
  expose: ['CONTRAST_FLOORS', 'THEMES'],
});

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ');
const css = ['web/style-kit.css', 'web/style-kit-controls.css', 'web/style-status.css'].map((f) => strip(readFileSync(f, 'utf8'))).join('\n');
const rule = (sel) => {
  const m = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((r) => r[1].split(',').map((s) => s.trim()).includes(sel));
  return m.map((r) => r[2]).join(';');
};
const rootVar = (name) => {
  const root = strip(readFileSync('web/style.css', 'utf8'));
  const m = new RegExp(name + ':([^;]+);').exec(root);
  return m ? m[1].trim() : null;
};

test('FR-UN2-C3-1: 모든 테마에서 강조색 위 글자(--on-accent)는 강조색과 4.5:1 이상이다', () => {
  const names = Object.keys(ctx.THEMES);
  assert.ok(names.length >= 50);
  const bad = [];
  for (const n of names) {
    const v = ctx.themeVarsOf(ctx.THEMES[n]);
    const r = ctx.contrastRatio(v['--on-accent'], v['--accent']);
    if (!(r >= ctx.CONTRAST_FLOORS.strong)) bad.push(n + ' ' + r.toFixed(2));
  }
  assert.deepEqual(bad, []);
});

test('FR-UN2-C3-1: :root 의 --on-accent 는 기본 테마의 파생값이다', () => {
  const accent = rootVar('--accent');
  const onAttn = rootVar('--on-attn');
  const base = Object.values(ctx.THEMES).map((th) => ctx.themeVarsOf(th)).find((v) => v['--accent'] === accent && v['--on-attn'] === onAttn);
  assert.ok(base);
  assert.equal(rootVar('--on-accent'), base['--on-accent']);
});

test('FR-UN2-C3-1: 대화상자의 주 단추는 강조색으로 채우고 글자는 --on-accent 다', () => {
  const r = rule('.ui-modal-foot .ui-btn-primary:not(:disabled):not(.confirm-bg)');
  assert.match(r, /background:var\(--accent\)/);
  assert.match(r, /border-color:var\(--accent\)/);
  assert.match(r, /color:var\(--on-accent\)/);
  assert.match(rule('.ui-btn-primary'), /background:var\(--accent-subtle\)/);
});

test('FR-UN2-C3-1: 대화상자의 입력과 단추 줄 사이에 구분선이 없다', () => {
  assert.ok(!/border-top/.test(rule('.ui-modal-foot')), rule('.ui-modal-foot'));
  assert.match(rule('.ui-modal-body .ui-field'), /border-bottom:none/);
});
