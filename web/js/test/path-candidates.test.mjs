import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BASE, load, plain } from './harness.mjs';

const DIRS = ['repo', 'rest', 'docs', '.ssh'].map((name) => ({ name, dir: true })).concat({ name: 'read.me', dir: false });

function rig(home) {
  const asked = [];
  const { EditorSection } = load([...BASE, 'core/path.js', 'core/editor-section.js'], {
    expose: ['EditorSection'],
    globals: {
      App: class {}, PATH_SUGGEST_MAX: 8, FS_LIST_API: '/api/fs/list',
      apiGet: async (url) => {
        asked.push(new URLSearchParams(url.split('?')[1]).get('path'));
        return { ok: true, data: { entries: DIRS } };
      },
    },
  });
  const section = Object.create(EditorSection.prototype);
  Object.defineProperty(section, 'app', { value: { editor: { _edHome: () => home, edRoots: () => (home ? [home] : ['/srv']) } } });
  return { ask: async (v, cwds = []) => plain(await section._edPathCandidates(v, cwds)), asked };
}

test('FR-UIP-21: 물결표는 홈에서 찾고 후보도 물결표로 보인다', async () => {
  const r = rig('/Users/k');
  assert.deepEqual(await r.ask('~/re'), ['~/repo', '~/rest']);
  assert.deepEqual(await r.ask('~'), ['~/repo', '~/rest', '~/docs']);
  assert.deepEqual(await r.ask('~/'), ['~/repo', '~/rest', '~/docs']);
  assert.deepEqual(await r.ask('~/.s'), ['~/.ssh']);
  assert.deepEqual(r.asked, Array(4).fill('/Users/k'));
  assert.deepEqual(await r.ask('~/repo', ['/Users/k/repo/a', '/tmp/x']), ['~/repo/a', '~/repo']);
});

test('FR-UIP-21: 절대 경로와 빈 칸은 그대로다', async () => {
  const r = rig('/Users/k');
  assert.deepEqual(await r.ask('/Users/k/re'), ['/Users/k/repo', '/Users/k/rest']);
  assert.deepEqual(await r.ask('', ['/Users/k/repo', '/tmp/x']), ['/Users/k/repo', '/tmp/x']);
});

test('FR-UIP-21: 다른 사용자의 홈과 모르는 홈은 풀지 않고, 루트 밖은 묻지 않는다', async () => {
  const r = rig('/Users/k');
  assert.deepEqual(await r.ask('~nobody/'), []);
  assert.deepEqual(await r.ask('/etc/'), []);
  assert.deepEqual(r.asked, []);
  assert.deepEqual(await rig('').ask('~/re'), []);
});

test('FR-UIP-21: Windows 의 홈은 어느 구분자로 적어도 같다', async () => {
  const r = rig('C:\\Users\\k');
  assert.deepEqual(await r.ask('~\\re'), ['~\\repo', '~\\rest']);
  assert.deepEqual(await r.ask('~/re'), ['~\\repo', '~\\rest']);
});
