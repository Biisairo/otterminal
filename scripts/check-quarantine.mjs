#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TAG = '@quarantine';
export const TABLE = 'docs/internal/E2E_QUARANTINE.md';
const SPEC_DIR = 'e2e';
const SPEC_RE = /\.spec\.ts$/;
const TITLE_RE = /\btest(?:\.(?:skip|fixme|fail|only))?\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const COLUMNS = 6;

export function taggedTitles(src) {
  const out = [];
  for (const m of src.matchAll(TITLE_RE)) {
    const t = m[2];
    if (t.includes(TAG)) out.push(t.replace(TAG, '').trim());
  }
  return out;
}

export function tableEntries(md) {
  const keys = [];
  const bad = [];
  for (const line of md.split('\n')) {
    const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    const file = /^`(e2e\/[^`]+)`$/.exec(cells[0] || '');
    if (!file) continue;
    const key = file[1] + '\t' + (cells[1] || '');
    keys.push(key);
    if (cells.length !== COLUMNS || cells.some((c) => c === '') || !DATE_RE.test(cells[COLUMNS - 1])) bad.push(key);
  }
  return { keys, bad };
}

export function compare(tagged, tabled) {
  const t = new Set(tabled);
  const g = new Set(tagged);
  return { untabled: tagged.filter((k) => !t.has(k)), untagged: tabled.filter((k) => !g.has(k)) };
}

function taggedIn(root) {
  const dir = join(root, SPEC_DIR);
  const out = [];
  for (const f of readdirSync(dir).filter((n) => SPEC_RE.test(n)).sort()) {
    for (const t of taggedTitles(readFileSync(join(dir, f), 'utf8'))) out.push(SPEC_DIR + '/' + f + '\t' + t);
  }
  return out;
}

function main(root) {
  const path = join(root, TABLE);
  const md = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const table = tableEntries(md);
  const diff = compare(taggedIn(root), table.keys);
  const show = (k) => '  ' + k.replace('\t', ' — ');
  const problems = [
    ...diff.untabled.map((k) => ['표에 없는 ' + TAG, k]),
    ...diff.untagged.map((k) => [TAG + ' 가 없는 표 항목', k]),
    ...table.bad.map((k) => ['칸이 비었거나 날짜가 YYYY-MM-DD 가 아닌 표 항목', k]),
  ];
  if (problems.length) {
    for (const [why, k] of problems) console.log(why + ':\n' + show(k));
    console.log('E2E_STABILIZE_SRS FR-EST-6·8: 꼬리표와 ' + TABLE + ' 를 맞추세요');
    return 1;
  }
  console.log('quarantine ok — 격리 ' + table.keys.length + '건, 표와 꼬리표가 같다');
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exit(main(process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..')));
}
