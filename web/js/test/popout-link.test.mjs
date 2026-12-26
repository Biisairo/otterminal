import assert from 'node:assert/strict';
import { test } from 'node:test';

import { load } from './harness.mjs';

const ORIGIN = 'http://127.0.0.1:8080';

function ctx(search = '', store = {}) {
  const root = { dataset: {} };
  const removed = [];
  const c = load(['core/popout-boot.js', 'core/popout-link.js'], {
    globals: {
      location: { search },
      document: { documentElement: root },
      sessionStorage: { getItem: (k) => store[k] ?? null, removeItem: (k) => { removed.push(k); delete store[k] } },
      ErrorLog: { quiet: (kind, fn) => { try { return fn() } catch { return undefined } } },
    },
    expose: ['popoutTargetOf', 'popoutKey', 'popoutUrl', 'popoutAccept', 'PopoutBook'],
  });
  return { c, root, removed };
}

const plain = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
const known = {};
const accept = (c, data, over = {}) => plain(c.popoutAccept(
  { origin: ORIGIN, source: known, data, ...over }, ORIGIN, (w) => w === known));
const msg = (t, more = {}) => ({ app: 'otterminal-popout', t, ...more });

test('FR-SPU-10: 주소에서 대상을 읽고, 빈칸과 한글이 든 경로가 오간다', () => {
  const { c } = ctx();
  const root = '/tmp/한글 폴더/a&b#c';
  const url = c.popoutUrl(ORIGIN + '/', { kind: 'repo', root });
  assert.deepEqual(plain(c.popoutTargetOf(new URL(url).search)), { kind: 'repo', root });
  assert.deepEqual(plain(c.popoutTargetOf(new URL(c.popoutUrl(ORIGIN + '/', { kind: 'chat' })).search)), { kind: 'chat' });
});

test('FR-PPU-10: pane 의 주소가 창과 pane 을 담고 오간다', () => {
  const { c } = ctx();
  const target = { kind: 'pane', win: 'w 1', pane: 'p&1' };
  assert.deepEqual(plain(c.popoutTargetOf(new URL(c.popoutUrl(ORIGIN + '/', target)).search)), target);
  assert.equal(c.popoutKey(target), 'pane:p&1');
});

test('FR-SPU-10: 팝업이 아닌 주소와 틀린 대상은 팝업이 아니다', () => {
  const { c } = ctx();
  for (const s of ['', '?', '?popout=', '?popout=term', '?popout=repo', '?popout=repo&root=', '?root=/a',
    '?popout=pane', '?popout=pane&win=w', '?popout=pane&pane=p', '?popout=pane&win=&pane=p'])
    assert.equal(c.popoutTargetOf(s), null, s);
});

test('FR-SPU-11·14: 팝업은 첫 페인트 전에 표시를 세우고 복사된 칸 배치를 지운다', () => {
  const pop = ctx('?popout=chat', { slots: '{}', sidebarCollapsed: '1' });
  assert.equal(pop.root.dataset.popout, 'chat');
  assert.deepEqual(pop.removed.sort(), ['sidebarCollapsed', 'slots']);
  const main = ctx('', { slots: '{}', sidebarCollapsed: '1' });
  assert.equal(main.root.dataset.popout, undefined);
  assert.deepEqual(main.removed, []);
});

test('TC-SPU-13: 다른 출처의 메시지를 버린다', () => {
  const { c } = ctx();
  assert.ok(accept(c, msg('bye')));
  assert.equal(accept(c, msg('bye'), { origin: 'http://evil.test' }), null);
  assert.equal(accept(c, msg('bye'), { origin: 'null' }), null);
});

test('TC-SPU-13: 모르는 창의 메시지를 버린다', () => {
  const { c } = ctx();
  assert.equal(accept(c, msg('bye'), { source: {} }), null);
  assert.equal(accept(c, msg('bye'), { source: null }), null);
});

test('TC-SPU-13: 형식이 틀린 메시지를 버린다', () => {
  const { c } = ctx();
  const bad = [null, undefined, 'hello', 7, [], {}, { t: 'bye' }, { app: 'other', t: 'bye' }, msg('nope'), msg('constructor'),
    msg('hello'), msg('hello', { search: 3, rooms: [] }), msg('hello', { search: '?popout=chat', rooms: 'r1' }),
    msg('hello', { search: '?popout=chat', rooms: [1] }), msg('hello', { search: '?popout=nope', rooms: [] }),
    msg('hello', { search: '?popout=chat', rooms: [], tool: 3 }), msg('file', { path: '' }), msg('file', { path: 3 }), msg('file', { path: '/a', line: 'x' }), msg('file', { path: '/a', line: -1 }),
    msg('file', { path: '/a', preview: 'yes' }), msg('room'), msg('window', { root: 1 }), msg('window', {}), msg('terminal', { cwd: '' }), msg('tab'),
    msg('tool', { id: {} }), msg('ack', { n: 'x' }), msg('ack', { ids: 'c1' }), msg('ack', { ids: [1] }), msg('own')];
  for (const d of bad) assert.equal(accept(c, d), null, JSON.stringify(d));
});

test('FR-SPU-32·33: 바른 요청은 정한 필드만 남겨 받는다', () => {
  const { c } = ctx();
  assert.deepEqual(accept(c, msg('file', { path: '/a/b.md', line: 3, col: 2, preview: false, x: 1 })),
    { t: 'file', path: '/a/b.md', line: 3, col: 2, preview: false });
  assert.deepEqual(accept(c, msg('hello', { search: '?popout=chat', rooms: ['r1'] })), { t: 'hello', search: '?popout=chat', rooms: ['r1'] });
  assert.deepEqual(accept(c, msg('window', { root: '/a' })), { t: 'window', root: '/a' });
  assert.deepEqual(accept(c, msg('ack', { ids: ['c1', 'c2'] })), { t: 'ack', ids: ['c1', 'c2'] });
  assert.deepEqual(accept(c, msg('own', { id: 'w1' })), { t: 'own', id: 'w1' });
  assert.deepEqual(accept(c, msg('window', { id: 'w1', n: 4 })), { t: 'window', id: 'w1', n: 4 });
});

const fakeWin = (search) => ({ closed: false, location: { search } });

test('FR-SPU-3·25: 등록부는 닫힌 팝업과 다른 곳으로 떠난 팝업을 버린다', () => {
  const { c } = ctx();
  const book = new c.PopoutBook();
  const a = fakeWin('?popout=repo&root=%2Fa');
  const b = fakeWin('?popout=chat');
  book.put('repo:/a', a).seen = true;
  book.put('chat', b).seen = true;
  assert.equal(book.get('repo:/a').win, a);
  assert.equal(book.sweep(), false);
  a.closed = true;
  assert.equal(book.get('repo:/a'), null);
  assert.equal(book.sweep(), true);
  b.location.search = '';
  assert.equal(book.get('chat'), null);
  assert.equal(book.sweep(), true);
  assert.equal(book.size, 0);
});

test('FR-SPU-30: 아직 알리지 않은 팝업은 주소가 비어 있어도 살아 있고, 다른 출처로 떠난 팝업은 죽은 것이다', () => {
  const { c } = ctx();
  const book = new c.PopoutBook();
  const w = fakeWin('');
  const e = book.put('chat', w);
  assert.ok(book.get('chat'));
  e.seen = true;
  Object.defineProperty(w, 'location', { get() { throw new Error('cross-origin') } });
  assert.equal(book.get('chat'), null);
});
