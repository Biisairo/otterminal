import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const ROOT = new URL('../../../', import.meta.url).pathname;
const read = (p) => readFileSync(ROOT + p, 'utf8');
const keysOf = (...files) => new Set(files.flatMap((f) => [...read(f).matchAll(/^\s*'([a-z0-9_.]+)'\s*:/gm)].map((m) => m[1])));

const KO = keysOf('web/js/i18n/ko.js', 'web/js/i18n/chat.ko.js');
const EN = keysOf('web/js/i18n/en.js', 'web/js/i18n/chat.en.js');
const TIP_FILES = ['web/js/core/constants-tips.js', 'web/js/core/constants-chat.js'];
const SEPARATORS = ['TIP_STATE_SEP'];

test('TC-UXC-10a: TIP_* 는 사전을 지나고, 그 키가 ko·en 에 다 있다 (FR-UXC-34)', () => {
  const literal = [], missing = [];
  let n = 0;
  for (const f of TIP_FILES) {
    const src = read(f);
    for (const m of src.matchAll(/^const (TIP_[A-Z0-9_]+)=(.*)$/gm)) if (/^'/.test(m[2]) && !SEPARATORS.includes(m[1])) literal.push(f + ': ' + m[0]);
    for (const m of src.matchAll(/t\('([a-z0-9_.]+)'\)/g)) {
      n++;
      if (!KO.has(m[1]) || !EN.has(m[1])) missing.push(m[1]);
    }
  }
  assert.deepEqual(literal, []);
  assert.deepEqual(missing, []);
  assert.ok(n >= 72, 'TIP 키를 ' + n + '개밖에 읽지 못했다');
});

test('TC-UXC-10b: index.html 의 title 은 모두 data-i18n-title 을 갖고, 그 키가 ko·en 에 다 있다 (FR-UXC-34)', () => {
  const html = read('web/index.html');
  const bare = [], missing = [];
  let n = 0;
  for (const m of html.matchAll(/<[a-z0-9]+[^>]*\stitle="[^"]*"[^>]*>/g)) {
    n++;
    const k = (m[0].match(/data-i18n-title="([^"]+)"/) || [])[1];
    if (!k) bare.push(m[0].slice(0, 80));
    else if (!KO.has(k) || !EN.has(k)) missing.push(k);
  }
  assert.deepEqual(bare, []);
  assert.deepEqual(missing, []);
  assert.ok(n >= 70, 'title 을 ' + n + '개밖에 읽지 못했다');
});

const JS_SKIP = /\/(test|i18n|vendor)\//;
const jsFiles = (dir) => readdirSync(ROOT + dir, { withFileTypes: true }).flatMap((d) => {
  const p = dir + '/' + d.name;
  if (d.isDirectory()) return JS_SKIP.test(p + '/') ? [] : jsFiles(p);
  return p.endsWith('.js') ? [p] : [];
});
const BRAND = ['DEFAULT_PAGE_TITLE'];

test('TC-UXC-10c: JS 의 툴팁 상수·title 리터럴은 사전을 지난다 (FR-UXC-34 연장, 사용자 결정 2026-12-12)', () => {
  const found = [];
  let n = 0;
  for (const f of jsFiles('web/js')) {
    read(f).split('\n').forEach((ln, i) => {
      n++;
      const at = f + ':' + (i + 1) + ': ';
      const c = ln.match(/^const ([A-Z0-9_]*(?:TITLE|TIP)[A-Z0-9_]*)\s*=\s*'([^']*)'/);
      if (c && /[A-Za-z]/.test(c[2]) && !BRAND.includes(c[1])) found.push(at + c[1]);
      for (const m of ln.matchAll(/\btitle\s*[:=]\s*(?:[\w.]+\s*\|\|\s*)?'([^']*)'/gi)) if (/[A-Za-z]/.test(m[1])) found.push(at + m[1]);
      for (const m of ln.matchAll(/\btitle="([^"]*)"/g)) if (/[A-Za-z]/.test(m[1]) && !/'\s*\+|\$\{/.test(m[1])) found.push(at + m[1]);
    });
  }
  assert.deepEqual(found, []);
  assert.ok(n > 10000, 'JS 를 ' + n + '줄밖에 읽지 못했다');
});
