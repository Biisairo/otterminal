import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BASE, EDITOR, controllers, load } from './harness.mjs';

function setup(docs) {
  const ctx = load([...BASE, ...EDITOR], { globals: { App: class {}, TIMERS: { disposeOwner() {} }, serverMeta: {}, capToServer: (l) => l } });
  const app = controllers(ctx, new ctx.App());
  const log = [];
  app.render = () => log.push('render');
  app._edDocs = new Map(Object.entries(docs).map(([p, d]) => [p, {
    buf: {}, dirty: false, stamp: 's1', views: new Set([{ filePath: p, retryLoad: () => log.push('retry:' + p), onDocExtern: () => log.push('extern:' + p) }]),
    failed: null, ext: false, gone: false, savePromise: null, ...d,
  }]));
  app.editor.doc.edDocRefresh = (p) => { log.push('refresh:' + p); return Promise.resolve(true) };
  const end = (paths) => app.editor.open._edDocStampsEnd([...app._edDocs.keys()], { ok: true, status: 200, data: { paths } });
  return { app, log, end, doc: (p) => app._edDocs.get(p) };
}

test('FR-UQF-56: 고치는 문서의 표식이 달라지면 읽지 않고 표시만 한다', () => {
  const t = setup({ '/a': { dirty: true }, '/b': {}, '/c': { dirty: true } });
  t.end({ '/a': 's2', '/b': 's2', '/c': 's1' });
  assert.equal(t.doc('/a').ext, true);
  assert.equal(t.doc('/c').ext, false);
  assert.deepEqual(t.log, ['extern:/a', 'refresh:/b']);
});

test('FR-UQF-56: 저장이 오가는 동안의 표식은 밖의 변경으로 읽지 않는다', () => {
  const t = setup({ '/a': { dirty: true, savePromise: Promise.resolve(true) } });
  t.end({ '/a': 's2' });
  assert.equal(t.doc('/a').ext, false);
});

test('FR-UQF-56: 편집을 모두 되돌리면 밀린 디스크 내용을 받는다', () => {
  const t = setup({ '/a': { dirty: true, ext: true, savedDoc: 'x' } });
  t.doc('/a').buf = { doc: { eq: () => true } };
  t.app.mobile = { nav: { mSaveSync: () => t.log.push('save') } };
  t.app.editor.doc.edDocDirtySync(t.doc('/a'));
  assert.deepEqual(t.log, ['save', 'refresh:/a']);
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
