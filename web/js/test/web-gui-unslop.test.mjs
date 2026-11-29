import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

/**
 * WEB_GUI_UNSLOP_SRS 묶음 W — 웹의 장식 걷기.
 */

const REPO = join(new URL('..', import.meta.url).pathname, '..', '..');
const files = readdirSync(join(REPO, 'web')).filter((f) => f.endsWith('.css'));
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const css = Object.fromEntries(files.map((f) => [f, strip(readFileSync(join(REPO, 'web', f), 'utf8'))]));

/** 가장 안쪽 규칙들(@media 안의 것도 선택자로 잡힌다). */
function rules() {
  const out = [];
  for (const [f, s] of Object.entries(css)) {
    for (const m of s.matchAll(/([^{}]+)\{([^{}]*)\}/g)) out.push({ f, sel: m[1].trim(), body: m[2] });
  }
  return out;
}

const decl = (body, prop) => [...body.matchAll(new RegExp('(?:^|[;\\s])' + prop + '\\s*:\\s*([^;]+)', 'g'))].map((m) => m[1].trim());

test('TC-WGU-1: 부팅 화면에 발광·로고 그림자·로고 반복 움직임이 없다', () => {
  const all = Object.values(css).join('\n');
  for (const gone of ['--boot-glow', '--boot-shadow', 'boot-breathe']) assert.ok(!all.includes(gone), gone);
  for (const r of rules()) {
    const sels = r.sel.split(',').map((s) => s.trim());
    if (sels.includes('#boot')) assert.doesNotMatch(r.body, /radial-gradient/, '#boot 바탕');
    if (sels.includes('.boot-logo')) {
      assert.deepEqual(decl(r.body, 'filter'), [], '.boot-logo filter');
      assert.ok(decl(r.body, 'animation').every((v) => v === 'none'), '.boot-logo animation');
    }
  }
});

test('TC-WGU-2: 넓은 자간은 지문과 부팅 단계 글자뿐이다', () => {
  const allowed = new Set(['.eg-fp-big', '#boot-step']);
  for (const r of rules()) {
    const v = decl(r.body, 'letter-spacing').filter((x) => x !== 'normal' && x !== '0');
    if (v.length) assert.ok(allowed.has(r.sel), r.f + ' ' + r.sel + ' letter-spacing:' + v);
  }
});

test('TC-WGU-3: transition:all 이 없다', () => {
  for (const r of rules()) {
    for (const v of decl(r.body, 'transition')) assert.doesNotMatch(v, /(^|,)\s*all\b/, r.f + ' ' + r.sel);
  }
});

test('TC-WGU-4: font-weight 는 600 이하다', () => {
  for (const r of rules()) {
    for (const v of decl(r.body, 'font-weight')) {
      assert.notEqual(v, 'bold', r.f + ' ' + r.sel);
      assert.notEqual(v, 'bolder', r.f + ' ' + r.sel);
      const n = Number(v);
      if (!Number.isNaN(n)) assert.ok(n <= 600, r.f + ' ' + r.sel + ' ' + v);
    }
  }
});

test('TC-WGU-5: 기울임꼴은 코드 주석과 문서 강조에만 있다', () => {
  const ok = /\.hljs-(comment|quote|emphasis)$/;
  for (const r of rules()) {
    if (!decl(r.body, 'font-style').includes('italic')) continue;
    for (const s of r.sel.split(',').map((x) => x.trim())) assert.match(s, ok, r.f + ' ' + s);
  }
});
