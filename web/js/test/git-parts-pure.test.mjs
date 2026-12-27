import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';

import { BASE, load } from './harness.mjs';

/**
 * REFACTOR3_FE_REST3_SRS FR-FR3-18·19·20 (FU-15·16, TC-FR3-39·40) — Git 패널 부품의 큰 함수에서 뺀 순수 함수.
 * 골격 문자열 · 행 제목 · 행 동작 제목 · status 응답 판정.
 */
const ctx = load([...BASE, 'git/git-part.js', 'git/git-changes.js', 'git/git-change-rows.js', 'git/git-poll.js',
  'git/git-files.js', 'git/diff-cm.js'], {
  globals: {
    TIMERS: { disposeOwner() {} },
    GIT_OP_CONTINUE: 'continue', GIT_OP_SKIP: 'skip', GIT_OP_ABORT: 'abort',
    GIT_PARTIAL_TITLE: 'partly staged',
    GIT_SIDE_TITLE: { '': { ours: 'ours?', theirs: 'theirs?' }, merge: { ours: 'keep mine', theirs: 'take theirs' } },
    GIT_ACT_TITLE: { stage: 'Stage', discard: 'Discard' },
    GIT_ACT_TITLE_UNTRACKED: { discard: 'Delete' },
    GIT_ACT_COLS: [['openFile'], ['stage', 'unstage'], ['discard', 'side']],
    GIT_CONFLICT_MARK_RE: /^(?:<{7}|>{7})(?:\s|$)/,
    t: (k, v) => (v ? k + ' ' + v.from + '>' + v.to : k),
  },
});

test('TC-FR3-39: gitChangesHTML — 커밋 → 머리 → 잡 → 진행 중 작업 → 부분 노트 → 목록 순서다', () => {
  const html = ctx.gitChangesHTML('<HEAD/>', '<BOXES/>');
  const at = (s) => html.indexOf(s);
  const order = ['class="git-commit"', '<HEAD/>', 'class="git-jobs ui-scroll-sm"><BOXES/></div>', 'class="git-op-bar"',
    'git-partial-note', 'class="git-changes-body"', 'class="git-files ui-scroll-sm"'];
  for (const s of order) assert.ok(at(s) >= 0, s + ' 가 없다');
  for (let i = 1; i < order.length; i++) assert.ok(at(order[i - 1]) < at(order[i]), order[i - 1] + ' → ' + order[i]);
  for (const a of ['continue', 'skip', 'abort']) assert.match(html, new RegExp('git-op-act" data-act="' + a + '" hidden'));
  assert.match(html, /ui-btn-danger git-op-act" data-act="abort"/);
});

test('TC-FR3-39: gitRowTitle — 이름 바뀜·점수·일부 스테이지·디렉터리 설명', () => {
  const t = ctx.gitRowTitle;
  assert.equal(t({ path: 'a.js' }, false, ''), 'a.js');
  assert.equal(t({ path: 'b.js', origPath: 'a.js', score: 92 }, false, ''), 'a.js → b.js (92%)');
  assert.equal(t({ path: 'a.js' }, true, ''), 'a.js — partly staged');
  assert.equal(t({ path: 'sub', dir: true }, true, 'submodule'), 'sub — partly staged — submodule');
});

test('TC-FR3-39: gitRowActTitle — ours/theirs 는 진행 중 조작으로, 새 파일 폐기는 삭제 문구로', () => {
  const t = ctx.gitRowActTitle;
  assert.equal(t('ours', {}, 'merge'), 'keep mine');
  assert.equal(t('theirs', {}, ''), 'theirs?');
  assert.equal(t('theirs', {}, 'unknown-op'), 'theirs?', '모르는 조작은 양쪽을 다 밝히는 문구');
  assert.equal(t('discard', { untracked: true }, ''), 'Delete');
  assert.equal(t('discard', {}, ''), 'Discard');
  assert.equal(t('stage', { untracked: true }, ''), 'Stage', '새 파일 문구가 없는 동작은 기본 문구');
});

test('TC-FR3-40: gitStatusVerdict — net · error · drop · not_repo · ok', () => {
  const v = ctx.gitStatusVerdict;
  assert.equal(v({ status: 0, ok: false }, null, '/r'), 'net');
  assert.equal(v({ status: 500, ok: false }, { error: 'x' }, '/r'), 'error');
  assert.equal(v({ status: 200, ok: true }, null, '/r'), 'drop');
  assert.equal(v({ status: 200, ok: true }, { requested: '/other' }, '/r'), 'drop');
  assert.equal(v({ status: 200, ok: true }, { requested: '/r', isRepo: false }, '/r'), 'not_repo');
  assert.equal(v({ status: 200, ok: true }, { requested: '/r', isRepo: true }, '/r'), 'ok');
  assert.equal(v({ status: 200, ok: true }, { requested: '/r' }, '/r'), 'ok');
});

test('FR-UQF-75: _actCols — 충돌 행도 파일 행과 같은 세 열이다', () => {
  const cols = (have) => Array.from(vm.runInContext('GitChangeRows', ctx).prototype._actCols(have), (c) => c.act);
  assert.deepEqual(cols(['openFile', 'stage', 'side']), ['openFile', 'stage', 'side']);
  assert.deepEqual(cols(['openFile', 'unstage']), ['openFile', 'unstage', null]);
  assert.deepEqual(cols([]), []);
});

test('FR-UQF-82: gitEolNote — 줄 끝이 달라진 때만 말한다', () => {
  const n = ctx.gitEolNote;
  assert.equal(n('a\nb\n', 'a\r\nb\r\n'), 'git.diff_eol_note LF>CRLF');
  assert.equal(n('a\nb\n', 'a\r\nb\n'), 'git.diff_eol_note LF>git.eol_mixed');
  assert.equal(n('a\r\n', 'b\r\nc\r\n'), '');
  assert.equal(n('a', 'a\r\n'), '', '줄 끝이 없는 쪽은 견줄 것이 없다');
  assert.equal(n(undefined, 'a\n'), '');
});

test('FR-UQF-84: gitConflictMarkLines — 충돌 표식 줄의 번호', () => {
  const n = (s) => Array.from(ctx.gitConflictMarkLines(s));
  assert.deepEqual(n('a\n<<<<<<< HEAD\nx\n=======\ny\n>>>>>>> side\n'), [2, 6]);
  assert.deepEqual(n('<<<<<<<\r\n>>>>>>>\r\n'), [1, 2]);
  assert.deepEqual(n('제목\n=======\n<<<<<<<<\n <<<<<<< x\n'), []);
  assert.deepEqual(n(undefined), []);
});
