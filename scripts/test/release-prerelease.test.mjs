import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MARK = 'mv full.md notes.md\n          fi\n';

const createArgs = (version) => {
  const y = fs.readFileSync(path.join(root, '.github/workflows/release.yml'), 'utf8');
  const at = y.indexOf(MARK);
  assert.ok(at > 0, '릴리스 생성 자리를 찾지 못했다');
  const body = y.slice(at + MARK.length).replaceAll('${{ github.repository }}', 'o/r');
  const r = spawnSync('bash', ['-c', `set -euo pipefail\ngh() { printf '%s\\n' "$@"; }\n${body}`], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, VERSION: version },
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim().split('\n');
};

test('FR-RWF-9: 사전 릴리스 태그는 prerelease 로 발행한다', () => {
  for (const v of ['v2.3.0-beta.1', 'v3.0.0-rc.2']) {
    const a = createArgs(v);
    assert.deepEqual(a.slice(0, 3), ['release', 'create', v]);
    assert.ok(a.includes('--prerelease'), v);
  }
});

test('FR-RWF-9: 정식 태그는 그대로 발행한다', () => {
  const a = createArgs('v2.3.0');
  assert.deepEqual(a.slice(0, 3), ['release', 'create', 'v2.3.0']);
  assert.ok(!a.includes('--prerelease'));
  assert.ok(!a.includes(''));
});
