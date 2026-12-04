import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRIPT = path.join(ROOT, 'rust/scripts/cross-check.sh');
const STUB = path.join(ROOT, 'rust/scripts/cross-check-include');
const LIBC = ['stdint.h', 'stddef.h', 'stdbool.h', 'string.h', 'stdlib.h', 'assert.h'];
const INTRINSICS = { aarch64: 'arm_neon.h', x86_64: 'immintrin.h' };

const clang = spawnSync('clang', ['--version']).status === 0;
const skip = clang ? false : 'clang 이 없다';

function targets() {
  const src = fs.readFileSync(path.join(ROOT, 'scripts/check-cross.sh'), 'utf8');
  return [...src.matchAll(/"[a-z]+\/[a-z0-9]+\|([a-z0-9_]+-[a-z0-9_-]+)"/g)].map((m) => m[1]);
}

function cflags(t) {
  return execFileSync('bash', [SCRIPT, '--cflags', t], { encoding: 'utf8' }).trim().split(/\s+/);
}

function poisonSysroot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cross-poison-'));
  const inc = path.join(dir, 'usr/include');
  fs.mkdirSync(inc, { recursive: true });
  for (const h of [...LIBC, ...Object.values(INTRINSICS)]) fs.writeFileSync(path.join(inc, h), '#error host header leaked\n');
  return dir;
}

function searchDirs(t, sysroot) {
  const r = spawnSync('clang', ['-v', '-fsyntax-only', '-x', 'c', `--target=${t}`, `--sysroot=${sysroot}`, ...cflags(t), '-'],
    { input: '', encoding: 'utf8' });
  const out = r.stderr || '';
  const a = out.indexOf('#include <...> search starts here:');
  const b = out.indexOf('End of search list.');
  assert.ok(a >= 0 && b > a, out);
  return out.slice(a, b).split('\n').slice(1).map((l) => l.trim()).filter(Boolean)
    .map((l) => fs.realpathSync(l.replace(/ \(framework directory\)$/, '')));
}

test('TC-XBD-3b: 대상마다 C 헤더 검색 경로는 내장 헤더와 최소 선언뿐이다 — 호스트 시스템 헤더를 찾지 않는다', { skip }, () => {
  const resource = fs.realpathSync(path.join(execFileSync('clang', ['-print-resource-dir'], { encoding: 'utf8' }).trim(), 'include'));
  const allowed = new Set([fs.realpathSync(STUB), resource]);
  const sysroot = poisonSysroot();
  const ts = targets();
  assert.ok(ts.length >= 5, ts.join(','));
  for (const t of ts) {
    const extra = searchDirs(t, sysroot).filter((d) => !allowed.has(d));
    assert.deepEqual(extra, [], t);
  }
});

test('TC-XBD-3b: 시스템 헤더가 모두 #error 인 sysroot 에서도 C 의존성이 쓰는 헤더가 컴파일된다', { skip }, () => {
  const sysroot = poisonSysroot();
  for (const t of targets()) {
    const arch = Object.keys(INTRINSICS).find((a) => t.startsWith(a));
    const src = [...LIBC, ...(arch ? [INTRINSICS[arch]] : [])].map((h) => `#include <${h}>`).join('\n') + '\nint probe(void) { return 0; }\n';
    const r = spawnSync('clang', ['-fsyntax-only', '-std=c11', '-x', 'c', `--target=${t}`, `--sysroot=${sysroot}`, ...cflags(t), '-'],
      { input: src, encoding: 'utf8' });
    assert.equal(r.status, 0, `${t}\n${r.stderr}`);
  }
});
