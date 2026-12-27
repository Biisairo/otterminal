import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BASE, EDITOR, controllers, load } from './harness.mjs';

function setup(docs) {
  const ctx = load([...BASE, ...EDITOR], { globals: { FILE_STAMP_HEADER: 'X-File-Stamp', App: class {}, TIMERS: { disposeOwner() {} }, serverMeta: {}, capToServer: (l) => l } });
  const app = controllers(ctx, new ctx.App());
  const log = [];
  app.render = () => log.push('render');
  app._edDocs = new Map(Object.entries(docs).map(([p, d]) => [p, {
    buf: {}, dirty: false, stamp: 's1', views: new Set([{ filePath: p, retryLoad: () => log.push('retry:' + p), onDocExtern: () => log.push('extern:' + p) }]),
    failed: null, ext: false, gone: false, savePromise: null, ...d,
  }]));
  app.editor.doc.edDocRefresh = (p) => { log.push('refresh:' + p); return Promise.resolve(true) };
  const end = (paths) => app.editor.open._edDocStampsEnd([...app._edDocs.keys()], { ok: true, status: 200, data: { paths } });
  return { ctx, app, log, end, doc: (p) => app._edDocs.get(p) };
}

const text = (s) => ({ s, eq: (o) => o.s === s });
const settle = () => new Promise((r) => setImmediate(r));

function live({ mine = 'mine', saved = 'base', dirty = true, reply } = {}) {
  const t = setup({ '/a': { dirty, savedDoc: text(saved), gen: 0 } });
  const d = t.doc('/a');
  const reads = [];
  d.buf = { doc: text(mine), replace: (s) => { t.log.push('replace:' + s); d.buf.doc = text(s); return true } };
  t.ctx.EdBuffer = { textOf: text };
  t.app.mobile = { nav: { mSaveSync: () => {} } };
  t.app.editor.doc._edDocRead = async (p) => { reads.push(p); return reply() };
  const disk = (s, stamp) => ({ ok: true, status: 200, text: s, headers: { get: (h) => (h === 'X-File-Stamp' ? stamp : null) } });
  const type = (s) => { d.buf.doc = text(s); t.app.editor.doc.edDocDirtySync(d) };
  return { ...t, d, reads, disk, type };
}

test('D-UQF-6: 표식이 같은 문서는 읽지 않고, 고치지 않은 문서는 다시 읽는다', () => {
  const t = setup({ '/b': {}, '/c': { dirty: true } });
  t.end({ '/b': 's2', '/c': 's1' });
  assert.equal(t.doc('/c').ext, false);
  assert.deepEqual(t.log, ['refresh:/b']);
});

test('D-UQF-6: 고치는 문서가 밖에서 바뀌면 버퍼는 두고 디스크의 내용을 견줄 기준으로 삼는다', async () => {
  const t = live({ reply: () => t.disk('theirs', 's2') });
  t.end({ '/a': 's2' });
  await settle();
  assert.equal(t.d.ext, true);
  assert.equal(t.d.buf.doc.s, 'mine');
  assert.equal(t.d.stamp, 's1', '저장은 여전히 충돌을 물어야 한다');
  t.type('base');
  assert.equal(t.d.dirty, true, '되돌린 내용이 디스크와 다르다');
  assert.equal(t.d.buf.doc.s, 'base');
  assert.equal(t.d.ext, true);
  t.end({ '/a': 's2' });
  await settle();
  assert.deepEqual(t.reads, ['/a'], '아는 표식은 다시 읽지 않는다');
});

test('D-UQF-6: 버퍼가 디스크와 같아지면 수정 상태와 띠가 풀리고 표식을 새것으로 옮긴다', async () => {
  const t = live({ reply: () => t.disk('theirs', 's2') });
  t.end({ '/a': 's2' });
  await settle();
  t.type('theirs');
  assert.equal(t.d.dirty, false);
  assert.equal(t.d.ext, false);
  assert.equal(t.d.stamp, 's2');
  assert.deepEqual(t.log.filter((x) => x.startsWith('refresh')), []);
});

test('D-UQF-6: 표시한 뒤 또 바뀌면 새 내용과 견준다', async () => {
  let n = 0;
  const t = live({ reply: () => (n++ ? t.disk('mine', 's3') : t.disk('theirs', 's2')) });
  t.end({ '/a': 's2' });
  await settle();
  t.end({ '/a': 's3' });
  await settle();
  assert.equal(t.d.dirty, false);
  assert.equal(t.d.ext, false);
  assert.equal(t.d.stamp, 's3');
});

test('D-UQF-6: 읽는 사이에 되돌렸어도 디스크와 다르면 수정 상태다', async () => {
  const t = live({ reply: () => t.disk('theirs', 's2') });
  t.end({ '/a': 's2' });
  t.type('base');
  assert.equal(t.d.dirty, false);
  await settle();
  assert.equal(t.d.dirty, true);
  assert.equal(t.d.buf.doc.s, 'base');
});

test('D-UQF-6: 읽는 사이에 저장했거나 읽지 못하면 기준을 바꾸지 않는다', async () => {
  const saved = live({ reply: () => saved.disk('old', 's2') });
  saved.end({ '/a': 's2' });
  saved.d.stamp = 's9';
  await settle();
  assert.equal(saved.d.ext, false);
  assert.equal(saved.d.savedDoc.s, 'base');
  const failed = live({ reply: () => ({ ok: false, status: 500 }) });
  failed.end({ '/a': 's2' });
  await settle();
  assert.equal(failed.d.ext, false);
  assert.equal(failed.d.savedDoc.s, 'base');
  assert.equal(failed.d.buf.doc.s, 'mine');
});

test('FR-UQF-56: 저장이 오가는 동안의 표식은 밖의 변경으로 읽지 않는다', () => {
  const t = setup({ '/a': { dirty: true, savePromise: Promise.resolve(true) } });
  t.end({ '/a': 's2' });
  assert.equal(t.doc('/a').ext, false);
});

test('FR-UQF-57: 답에서 빠진 문서는 지워졌다고 표시하고, 돌아오면 지운다', () => {
  const t = setup({ '/a': {} });
  t.end({});
  assert.equal(t.doc('/a').gone, true);
  t.end({});
  assert.deepEqual(t.log, ['extern:/a', 'render']);
  t.end({ '/a': 's1' });
  assert.equal(t.doc('/a').gone, false);
});

test('FR-UQF-52: 없어서 못 연 문서만 파일이 생기면 다시 연다', () => {
  const t = setup({
    '/gone': { buf: null, stamp: '', failed: { status: 404 } },
    '/denied': { buf: null, stamp: '', failed: { status: 403 } },
    '/loading': { buf: null, stamp: '' },
  });
  t.end({ '/gone': 's', '/denied': 's', '/loading': 's' });
  assert.deepEqual(t.log, ['retry:/gone']);
});

test('FR-UQF-52·56: 묻는 대상에 고치는 문서와 못 연 문서가 든다', () => {
  const t = setup({ '/a': { dirty: true }, '/f': { buf: null, stamp: '', failed: { status: 404 } }, '/l': { buf: null, stamp: '' }, '/o': { stamp: '' } });
  t.app.editor.open._edVisibleDocPaths = () => new Set(['/a', '/f', '/l', '/o']);
  assert.deepEqual([...t.app.editor.open._edLiveDocs()], ['/a', '/f']);
});
