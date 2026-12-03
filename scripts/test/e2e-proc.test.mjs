import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { killOrphans, orphanPids, stopChild } from '../lib/e2e-proc.mjs';

const skip = process.platform === 'win32' ? 'POSIX 신호 시험이다' : false;

const PS = [
  '  PID COMMAND',
  '  101 /tmp/otterminal-e2e-1-2/otterminal-e2e start --foreground --port 60147',
  '  102 /tmp/otterminal-e2e-1-2/otterminal-e2e start --foreground --port 60156',
  '  103 /tmp/otterminal-e2e-1-2/otterminal-e2e start --foreground --port 60157',
  '  104 /Applications/Otterminal.app/Contents/MacOS/otterminal start --foreground --port 60150',
  '  105 /tmp/otterminal-e2e-1-2/otterminal-e2e d --handover-fd 4',
  '  106 C:\\T\\otterminal-e2e.exe start --foreground --port 60148',
  '  107 /bin/sh /tmp/x/otterminal-e2e start --foreground --port 60149',
].join('\n');

test('TC-EST-2a: orphanPids 는 대역 안의 otterminal-e2e 서버만 고른다', () => {
  assert.deepEqual(orphanPids(PS, 60147, 60157), [101, 102, 106, 107]);
  assert.deepEqual(orphanPids(PS, 60157, 60167), [103]);
  assert.deepEqual(orphanPids('', 60147, 60157), []);
});

function ignoringTerm() {
  return spawn(process.execPath, ['-e', "process.on('SIGTERM',()=>{});setInterval(()=>{},1000)"], { stdio: 'ignore' });
}

test('TC-EST-1a: SIGTERM 을 무시하는 자식은 상한 뒤 SIGKILL 로 내려간다', { skip }, async () => {
  const c = ignoringTerm();
  await new Promise((r) => setTimeout(r, 300));
  const t0 = Date.now();
  assert.equal(await stopChild(c, 500), 'kill');
  assert.ok(Date.now() - t0 >= 450);
  assert.notEqual(c.exitCode === null && c.signalCode === null, true);
});

test('TC-EST-1b: SIGTERM 에 끝나는 자식은 SIGKILL 하지 않는다', { skip }, async () => {
  const c = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(await stopChild(c, 5000), 'term');
});

test('TC-EST-1c: 이미 끝난 자식은 그대로 둔다', { skip }, async () => {
  const c = spawn(process.execPath, ['-e', '0'], { stdio: 'ignore' });
  await new Promise((r) => c.on('exit', r));
  assert.equal(await stopChild(c, 500), 'gone');
});

test('TC-EST-2b: killOrphans 는 대역 안의 고아 서버를 내리고 대역 밖은 둔다', { skip }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'otter-orphan-'));
  try {
    const exe = join(dir, 'otterminal-e2e');
    writeFileSync(exe, "#!/bin/sh\ntrap '' TERM\nwhile :; do sleep 1; done\n");
    chmodSync(exe, 0o755);
    const inBand = spawn(exe, ['start', '--foreground', '--port', '60991'], { stdio: 'ignore' });
    const outBand = spawn(exe, ['start', '--foreground', '--port', '61991'], { stdio: 'ignore' });
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(killOrphans(60990, 61000), [inBand.pid]);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(spawnSync('kill', ['-0', String(inBand.pid)]).status !== 0, true);
    assert.equal(spawnSync('kill', ['-0', String(outBand.pid)]).status, 0);
    outBand.kill('SIGKILL');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
