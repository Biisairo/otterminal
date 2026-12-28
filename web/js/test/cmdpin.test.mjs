import assert from 'node:assert/strict';
import { test } from 'node:test';

import { answer, mark, setup } from './cmdmark-fixture.mjs';
import { plain } from './harness.mjs';

const ROWS = 10;

function pinSetup() {
  const rows = [{ s: '$ ' }];
  const fx = setup(rows);
  fx.p.term.rows = ROWS;
  const last = () => rows.length - 1;
  const begin = (head, out, { aid = '7', n = 1 } = {}) => {
    fx.p._onMark('A;aid=' + aid);
    rows[last()] = typeof head[0] === 'string' ? { s: head[0] } : head[0];
    for (const h of head.slice(1)) rows.push(typeof h === 'string' ? { s: h } : h);
    rows.push({ s: '' });
    fx.p._onMark('C;aid=' + aid + ';n=' + n);
    rows[last()] = { s: 'o1' };
    for (let i = 2; i <= out; i++) rows.push({ s: 'o' + i });
  };
  const finish = (aid = '7') => {
    rows.push({ s: '$ ' });
    fx.p._onMark('D;0;aid=' + aid);
    fx.p._onMark('A;aid=' + aid);
  };
  const bottomAt = (row) => { fx.p.term.buffer.active.viewportY = row - ROWS + 1 };
  const toBottom = () => bottomAt(last());
  const lines = () => { const v = fx.p.marks.pin.look(); return v && plain(v.lines) };
  return { ...fx, rows, begin, finish, bottomAt, toBottom, lines };
}

test('TC-CPN-1: 도는 명령의 출력이 맨 아랫줄이면 고정한다 (FR-CPN-1)', async () => {
  const f = pinSetup();
  f.begin(['$ build'], 30);
  await f.settle();
  f.toBottom();
  assert.deepEqual(f.lines(), ['$ build']);
});

test('TC-CPN-1: 끝난 명령은 맨 아래가 프롬프트면 숨고, 위로 올려 출력이 맨 아랫줄이면 보인다 (FR-CPN-1·2)', async () => {
  const f = pinSetup();
  f.begin(['$ build'], 30);
  f.finish();
  await f.settle();
  f.toBottom();
  assert.equal(f.lines(), null);
  f.bottomAt(f.rows.length - 2);
  assert.deepEqual(f.lines(), ['$ build']);
});

test('TC-CPN-1: 화면 위쪽에 앞 명령의 출력이 있어도 맨 아랫줄의 명령만 본다 (FR-CPN-2)', async () => {
  const f = pinSetup();
  f.begin(['$ one'], 30);
  f.finish();
  f.begin(['$ two'], 30, { n: 2 });
  await f.settle();
  f.bottomAt(33);
  assert.equal(f.lines(), null, 'two 의 머리가 화면에 있다');
  f.toBottom();
  assert.deepEqual(f.lines(), ['$ two']);
});

test('TC-CPN-1: 중첩된 셸에서는 가장 늦게 시작한 명령을 고른다 (FR-CPN-3)', async () => {
  const f = pinSetup();
  f.begin(['$ bash'], 20);
  f.rows.push({ s: '' });
  f.begin(['inner$ make'], 20, { aid: '9' });
  await f.settle();
  f.toBottom();
  assert.deepEqual(f.lines(), ['inner$ make']);
  f.bottomAt(19);
  assert.deepEqual(f.lines(), ['$ bash']);
  f.finish('7');
  f.toBottom();
  assert.equal(f.lines(), null, '바깥이 끝나면 안쪽도 끝난다');
});

test('TC-CPN-2: 대체 화면에서는 숨는다 (FR-CPN-4)', async () => {
  const f = pinSetup();
  f.begin(['$ vim'], 30);
  await f.settle();
  f.toBottom();
  f.p.term.switchTo('alternate');
  assert.equal(f.lines(), null);
});

test('TC-CPN-2: 보통 화면의 TUI 가 도는 동안 숨고, 앞 명령의 출력을 보면 보인다 (FR-CPN-5)', async () => {
  const f = pinSetup();
  f.begin(['$ build'], 30);
  f.finish();
  f.begin(['$ agent'], 30, { n: 2 });
  f.p.term.modes.bracketedPasteMode = true;
  await f.settle();
  f.toBottom();
  assert.equal(f.lines(), null);
  f.bottomAt(25);
  assert.deepEqual(f.lines(), ['$ build']);
});

test('TC-CPN-3: 머리가 한 행이라도 화면에 있으면 숨는다 (FR-CPN-6)', async () => {
  const f = pinSetup();
  f.begin(['~/app main', '❯ build'], 30);
  await f.settle();
  const b = f.p.term.buffer.active;
  b.viewportY = 1;
  assert.equal(f.lines(), null);
  b.viewportY = 2;
  assert.deepEqual(f.lines(), ['~/app main', '❯ build']);
});

test('TC-CPN-4: 빈 줄을 빼고 최대 3줄이다. 접힌 줄은 하나로 잇는다 (FR-CPN-10·11)', async () => {
  const cases = [
    [['', '$ a'], ['$ a']],
    [['1', '2', '3'], ['1', '2', '3']],
    [['1', '2', '3', '4'], ['1', '2', '3…']],
    [['$ long ', { s: 'tail', w: true }], ['$ long tail']],
  ];
  for (const [head, want] of cases) {
    const f = pinSetup();
    f.begin(head, 30);
    await f.settle();
    f.toBottom();
    assert.deepEqual(f.lines(), want);
  }
});

test('TC-CPN-4: 모바일은 비어 있지 않은 마지막 줄 하나다 (FR-CPN-12)', async () => {
  const f = pinSetup();
  f.begin(['~/app main', '❯ build', ''], 30);
  await f.settle();
  f.toBottom();
  f.ctx.app.isMobile = true;
  assert.deepEqual(f.lines(), ['❯ build']);
});

test('TC-CPN-4: 화면 행의 절반을 넘지 않는다 (FR-CPN-13)', async () => {
  const f = pinSetup();
  f.begin(['1', '2', '3'], 30);
  await f.settle();
  for (const [rows, want] of [[5, ['1', '2…']], [2, ['1…']], [1, null]]) {
    f.p.term.rows = rows;
    f.p.term.buffer.active.viewportY = f.rows.length - rows;
    assert.deepEqual(f.lines(), want);
  }
});

test('TC-CPN-5: 시작 줄이 버퍼에서 밀려나도 기억한 머리를 보인다 (FR-CPN-14)', async () => {
  const f = pinSetup();
  f.begin(['$ build'], 30);
  f.answers.push(answer(mark(0, 'running', { start: { line: 0, col: 0 }, out: { line: 1, col: 0 }, ended: null })));
  await f.settle();
  [...f.p.marks.items][0].at.dispose();
  f.toBottom();
  assert.deepEqual(f.lines(), ['$ build']);
  await f.settle();
  assert.deepEqual(f.lines(), ['$ build']);
});

test('TC-CPN-5: 지워진 명령은 고정하지 않는다 (FR-CPN-7)', async () => {
  const f = pinSetup();
  f.begin(['$ build'], 30);
  await f.settle();
  [...f.p.marks.items][0].at.dispose();
  f.p.marks.wiped();
  f.toBottom();
  assert.equal(f.lines(), null);
});

test('TC-CPN-5: 스냅숏 뒤에도 본 적이 있는 머리를 보이고, 본 적이 없으면 숨는다 (FR-CPN-14)', async () => {
  for (const seen of [true, false]) {
    const f = pinSetup();
    if (seen) {
      f.begin(['$ build'], 30);
      await f.settle();
    } else for (let i = 0; i < 30; i++) f.rows.push({ s: 'o' + i });
    f.answers.push(answer(mark(0, 'running', { start: { line: 3, col: 0 }, out: { line: 4, col: 0 }, ended: null })));
    f.p.history.base(100, true);
    await f.settle();
    f.toBottom();
    assert.deepEqual(f.lines(), seen ? ['$ build'] : null);
  }
});

test('TC-CPN-5: 스냅숏의 표식은 줄 번호로 머리와 끝을 찾는다 (FR-CPN-1·14)', async () => {
  const f = pinSetup();
  f.rows.length = 0;
  f.rows.push({ s: '~/app' }, { s: '$ build' });
  for (let i = 0; i < 30; i++) f.rows.push({ s: 'o' + i });
  f.rows.push({ s: '$ ' });
  f.answers.push(answer(mark(0, 'done', { start: { line: 50, col: 0 }, out: { line: 52, col: 0 }, end: { line: 82, col: 0 } })));
  f.p.history.base(50, true);
  await f.settle();
  f.toBottom();
  assert.equal(f.lines(), null);
  f.bottomAt(31);
  assert.deepEqual(f.lines(), ['~/app', '$ build']);
});

test('TC-CPN-6: 누르면 시작 줄로, 버퍼에 없으면 기록 보기로, 데몬에도 없으면 맨 위로 간다 (FR-CPN-20·21)', async () => {
  const f = pinSetup();
  const opened = [];
  f.p.history.openAt = (no) => opened.push(no);
  f.begin(['$ one'], 30);
  f.finish();
  f.begin(['$ two'], 30, { n: 2 });
  f.answers.push(answer(mark(0, 'done'), mark(1, 'running', { ended: null })));
  await f.settle();
  f.toBottom();
  f.p.marks.pin.jump();
  assert.equal(f.p.term.buffer.active.viewportY, 31);
  assert.equal(f.p.marks.cur.n, 2, '명령 이동과 같이 강조한다');
  assert.deepEqual(opened, []);

  for (const start of [{ line: 3, col: 0 }, null]) {
    const g = pinSetup();
    g.p.history.openAt = (no) => opened.push(no);
    g.begin(['$ build'], 30);
    g.answers.push(answer(mark(0, 'running', { start, out: { line: 4, col: 0 }, ended: null })));
    await g.settle();
    [...g.p.marks.items][0].at.dispose();
    g.toBottom();
    g.p.marks.pin.jump();
    assert.equal(g.p.term.buffer.active.viewportY, 0);
  }
  assert.deepEqual(opened, [3]);
});

test('FR-CPN-30: 설정을 끄면 숨는다', async () => {
  const f = pinSetup();
  f.begin(['$ build'], 30);
  await f.settle();
  f.toBottom();
  f.ctx.cmdPin = false;
  assert.equal(f.lines(), null);
});

test('NFR-CPN-4: 표식이 없는 터미널에는 고정할 것이 없다', async () => {
  const f = pinSetup();
  f.p._onMark('C');
  await f.settle();
  f.toBottom();
  assert.equal(f.lines(), null);
});
