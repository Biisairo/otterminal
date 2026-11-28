import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chromeKind, chromeTreeCpu, framesFromTrace, parsePsTree } from '../perf/browser-metrics.mjs';

/**
 * 성능 이슈 5.1: scenario.mjs 의 Chrome 프로세스 CPU·합성기 프레임 (FR-ACT-1 (a)·(b)).
 */

const PS = [
  '  100     1   0:01.00 /usr/bin/node scenario.mjs',
  '  200   100   1:02.50 /Applications/Chromium.app/Contents/MacOS/Chromium --remote-debugging-pipe',
  '  201   200   0:10.00 /x/Chromium Helper (GPU).app/Contents/MacOS/Chromium Helper (GPU) --type=gpu-process --foo',
  '  202   200   0:20.25 /x/Chromium Helper (Renderer).app/Contents/MacOS/Chromium Helper (Renderer) --type=renderer --lang=ko',
  '  203   200   0:00.50 /x/Chromium Helper.app/Contents/MacOS/Chromium Helper --type=utility --utility-sub-type=network.mojom.NetworkService',
  '  204   200   0:00.10 /x/chrome_crashpad_handler --database=/tmp',
  '  300     1   9:00.00 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '  301   300   5:00.00 /x/Google Chrome Helper (Renderer) --type=renderer',
].join('\n');

test('ps 한 줄을 pid·ppid·CPU 초·명령으로 읽는다', () => {
  const rows = parsePsTree(PS);
  assert.equal(rows.length, 8);
  assert.deepEqual(rows[1], { pid: 200, ppid: 100, cpuS: 62.5, command: '/Applications/Chromium.app/Contents/MacOS/Chromium --remote-debugging-pipe' });
});

test('빈 줄과 읽을 수 없는 줄은 건너뛴다', () => {
  assert.deepEqual(parsePsTree('\n  \nabc\n'), []);
});

test('--type 으로 종류를 가른다. 없으면 브라우저 프로세스다', () => {
  assert.equal(chromeKind('/a/Chromium --remote-debugging-pipe'), 'browser');
  assert.equal(chromeKind('x --type=gpu-process'), 'gpu');
  assert.equal(chromeKind('x --type=renderer --lang=ko'), 'renderer');
  assert.equal(chromeKind('x --type=utility --utility-sub-type=a'), 'utility');
  assert.equal(chromeKind('/x/chrome_crashpad_handler --database=/tmp'), 'other');
  assert.equal(chromeKind('x --type=zygote'), 'other');
});

test('뿌리 아래 자손만 종류별로 더한다 — 다른 Chrome 은 섞지 않는다', () => {
  const t = chromeTreeCpu(parsePsTree(PS), 200);
  assert.deepEqual(t.pids.sort((a, b) => a - b), [200, 201, 202, 203, 204]);
  assert.equal(t.byKind.browser, 62.5);
  assert.equal(t.byKind.gpu, 10);
  assert.equal(t.byKind.renderer, 20.25);
  assert.equal(t.byKind.utility, 0.5);
  assert.equal(t.byKind.other, 0.1);
  assert.equal(Math.round(t.total * 100) / 100, 93.35);
});

test('뿌리가 없으면 빈 결과다', () => {
  const t = chromeTreeCpu(parsePsTree(PS), 999);
  assert.deepEqual(t.pids, []);
  assert.equal(t.total, 0);
});

test('합성기 프레임은 Display::DrawAndSwap 완결 사건의 수다', () => {
  const ev = [
    { name: 'Display::DrawAndSwap', ph: 'X' },
    { name: 'Display::DrawAndSwap', ph: 'X' },
    { name: 'Display::DrawAndSwap', ph: 'B' },
    { name: 'BeginFrame', ph: 'I' },
  ];
  assert.equal(framesFromTrace(ev), 2);
  assert.equal(framesFromTrace([]), 0);
});
