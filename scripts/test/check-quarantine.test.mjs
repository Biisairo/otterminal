import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { compare, tableEntries, taggedTitles } from '../check-quarantine.mjs';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'check-quarantine.mjs');

const SPEC = [
  "test('A1: 그대로다', async () => {});",
  "test('B2 (FR-X-1): 가끔 진다 @quarantine', async () => {});",
  'test(`C3: 역따옴표 @quarantine`, async () => {});',
  "test.describe('묶음 @quarantine', () => {});",
].join('\n');

const HEAD = '| 파일 | 시험 | 증상 | 찾은 것 | 막힌 이유 | 날짜 |\n|---|---|---|---|---|---|\n';
const row = (f, t, date = '2026-12-04') => `| \`${f}\` | ${t} | 증상 | 찾은 것 | 막힌 이유 | ${date} |\n`;

test('TC-EST-5a: 꼬리표 단 시험 제목만 꼬리표를 떼고 고른다', () => {
  assert.deepEqual(taggedTitles(SPEC), ['B2 (FR-X-1): 가끔 진다', 'C3: 역따옴표']);
  assert.deepEqual(taggedTitles(''), []);
});

test('TC-EST-5b: 표의 행을 파일·시험으로 읽고, 빈 칸이나 날짜 꼴이 틀린 행은 따로 낸다', () => {
  const md = '# 제목\n\n' + HEAD + row('e2e/a.spec.ts', 'B2 (FR-X-1): 가끔 진다') + row('e2e/b.spec.ts', 'X', '어제')
    + '| `e2e/c.spec.ts` | Y |  | 찾은 것 | 막힌 이유 | 2026-12-04 |\n';
  const t = tableEntries(md);
  assert.deepEqual(t.keys, ['e2e/a.spec.ts\tB2 (FR-X-1): 가끔 진다', 'e2e/b.spec.ts\tX', 'e2e/c.spec.ts\tY']);
  assert.deepEqual(t.bad, ['e2e/b.spec.ts\tX', 'e2e/c.spec.ts\tY']);
});

test('TC-EST-5c: 대조는 양쪽의 빠진 것을 모두 낸다', () => {
  assert.deepEqual(compare(['f\ta', 'f\tb'], ['f\tb', 'f\tc']), { untabled: ['f\ta'], untagged: ['f\tc'] });
  assert.deepEqual(compare(['f\ta'], ['f\ta']), { untabled: [], untagged: [] });
});

function fixture(specText, md) {
  const root = mkdtempSync(join(tmpdir(), 'otter-quar-'));
  mkdirSync(join(root, 'e2e'));
  mkdirSync(join(root, 'docs/internal'), { recursive: true });
  writeFileSync(join(root, 'e2e/a.spec.ts'), specText);
  writeFileSync(join(root, 'docs/internal/E2E_QUARANTINE.md'), md);
  return root;
}

function run(root) {
  return spawnSync(process.execPath, [SCRIPT, root], { encoding: 'utf8' });
}

test('TC-EST-5d: 꼬리표와 표가 어긋나면 검사가 실패하고, 맞으면 통과한다', () => {
  const tagged = "test('B2: 가끔 진다 @quarantine', async () => {});\n";
  const cases = [
    { spec: tagged, md: HEAD, ok: false },
    { spec: "test('B2: 가끔 진다', async () => {});\n", md: HEAD + row('e2e/a.spec.ts', 'B2: 가끔 진다'), ok: false },
    { spec: tagged, md: HEAD + row('e2e/a.spec.ts', 'B2: 가끔 진다', ''), ok: false },
    { spec: tagged, md: HEAD + row('e2e/a.spec.ts', 'B2: 가끔 진다'), ok: true },
    { spec: "test('A1', async () => {});\n", md: HEAD, ok: true },
  ];
  for (const c of cases) {
    const root = fixture(c.spec, c.md);
    try {
      const r = run(root);
      assert.equal(r.status === 0, c.ok, r.stdout + r.stderr);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});
