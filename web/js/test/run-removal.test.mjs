import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { CONSTANTS, load } from './harness.mjs';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(join(WEB, p), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));

function layout() {
  return load([...CONSTANTS, 'core/layout-tree.js'], { globals: { t: (k) => k }, expose: ['clean'] });
}

const run = (id) => ({ id, type: 'run', runId: 'r1', name: 'Run' });
const term = (id) => ({ id, type: 'terminal', toolId: 'k-' + id });

test('TC-RIR-6: 저장된 Run 탭만 빠지고 같은 칸의 다른 탭은 남는다', () => {
  const pane = { type: 'pane', id: 'p', activeTab: 'a', tabs: [run('a'), term('b'), { id: 'c', type: 'todo' }] };
  const got = plain(layout().clean(pane, new Set(['k-b'])));
  assert.deepEqual(got.tabs.map((x) => x.id), ['b', 'c']);
  assert.equal(got.activeTab, 'b');
});

test('TC-RIR-6: 활성이 아닌 Run 탭이 빠져도 활성 탭은 그대로다', () => {
  const pane = { type: 'pane', id: 'p', activeTab: 'c', tabs: [run('a'), term('b'), term('c')] };
  assert.equal(layout().clean(pane, new Set(['k-b', 'k-c'])).activeTab, 'c');
});

test('TC-RIR-6: Run 탭뿐인 칸은 접히고 옆 칸이 남는다', () => {
  const tree = { type: 'split', children: [
    { type: 'pane', id: 'p1', activeTab: 'a', tabs: [run('a')] },
    { type: 'pane', id: 'p2', activeTab: 'b', tabs: [term('b')] },
  ] };
  assert.equal(layout().clean(tree, new Set(['k-b'])).id, 'p2');
});

test('TC-RIR-11: Run 화면의 파일과 묶음이 없다', () => {
  assert.deepEqual(readdirSync(join(WEB, 'js/ui')).filter((f) => /^runs?-/.test(f)), []);
  assert.deepEqual(readdirSync(join(WEB, 'js/i18n')).filter((f) => /^run\./.test(f)), []);
  assert.doesNotMatch(read('bundles.txt'), /^\[run\]$|\/runs?-/m);
  assert.equal(existsSync(join(WEB, 'style-run-view.css')), false);
});

test('TC-RIR-11: Run 과 이슈 트리의 문구가 없다', () => {
  for (const f of readdirSync(join(WEB, 'js/i18n'))) {
    const src = read('js/i18n/' + f);
    assert.doesNotMatch(src, /'(?:tip\.)?runs[._]|'tip\.act_runs'|issue.tree/, f);
  }
});

test('TC-RIR-4·6: 설정과 팔레트와 단축키에 Run 과 issue-tree 가 없다', () => {
  assert.doesNotMatch(read('js/core/settings-schema.js'), /issueTree/);
  assert.doesNotMatch(read('index.html'), /issue_tree|ds-treemig/);
  assert.doesNotMatch(read('js/core/command-palette.js'), /'run'/);
  assert.doesNotMatch(read('js/core/shortcuts.js'), /runsToggle/);
});
