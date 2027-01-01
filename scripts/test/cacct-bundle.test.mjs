import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { pageScripts, readBundles } from '../bundles-def.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const defs = readBundles(ROOT);
const boot = pageScripts(readFileSync(join(ROOT, 'web', 'index.html'), 'utf8'), defs);
const CACCT = ['js/core/claude-accounts-view.js', 'js/core/claude-accounts-acts.js', 'js/core/agent-accounts.js', 'js/core/git-accounts.js'];
const STAY = ['js/core/claude-accounts-controller.js', 'js/core/claude-maps.js', 'js/core/agent-accounts-controller.js', 'js/core/git-accounts-controller.js'];

test('[cacct] 는 Claude 계정 화면의 본체이고 부팅이 싣지 않는다', () => {
  assert.deepEqual(defs.get('cacct')?.js, CACCT);
  for (const f of CACCT) assert.ok(!boot.includes(f), '부팅이 싣는다: ' + f);
});

test('계정 목록 받기와 탭·폴더 표식은 부팅에 남는다', () => {
  for (const f of STAY) assert.ok(boot.includes(f), '부팅에 없다: ' + f);
});

test('settings 는 cacct 를 needs 로 싣는다', () => {
  const src = readFileSync(join(ROOT, 'web', 'js', 'core', 'settings-controller.js'), 'utf8');
  assert.match(src, /Screens\.register\('settings',\s*\{\s*needs:\s*\[[^\]]*'cacct'[^\]]*\][^}]*\}\)/);
});
