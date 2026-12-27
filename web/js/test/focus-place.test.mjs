import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BASE, FOCUS, controllers, load, plain } from './harness.mjs';

const settle = () => new Promise((r) => setTimeout(r, 0));

function screen() {
  const posts = [];
  const gate = { wait: null };
  const ctx = load([...BASE, ...FOCUS], {
    globals: {
      App: function App() {},
      apiPost: (path, body) => { posts.push([path, JSON.parse(body)]); return gate.wait || Promise.resolve({ ok: true }) },
    },
    expose: ['App'],
  });
  const a = controllers(ctx, new ctx.App());
  a.clientId = 'me';
  a.windowFocused = true;
  let tab = 't1';
  a.focus._navPlace = () => (tab ? { win: 'W1', pane: 'p1', tab } : null);
  return { owner: a.focus.owner, a, posts, gate, go: (id) => { tab = id } };
}

const place = (tabId, active = true) => ['/api/focus/place', { clientId: 'me', tabId, active }];

test('FR-UQF-252 보는 탭이 바뀔 때만 한 번 알린다', async () => {
  const s = screen();
  s.owner.reportPlace();
  s.go('t2');
  s.owner.reportPlace();
  await settle();
  assert.deepEqual(plain(s.posts), [place('t2')], '한 동작의 중간 자리를 알렸다');
  s.owner.reportPlace();
  await settle();
  assert.equal(s.posts.length, 1);
  s.go(null);
  s.owner.reportPlace();
  await settle();
  assert.deepEqual(plain(s.posts[1]), place(''));
});

test('FR-UQF-252 앞의 보고가 끝난 뒤에 마지막 자리를 알린다', async () => {
  const s = screen();
  let open;
  s.gate.wait = new Promise((r) => { open = r });
  s.owner.reportPlace();
  await settle();
  for (const id of ['t2', 't3']) { s.go(id); s.owner.reportPlace(); await settle() }
  assert.deepEqual(plain(s.posts), [place('t1')]);
  open();
  await settle();
  assert.deepEqual(plain(s.posts), [place('t1'), place('t3')]);
});

test('FR-UQF-252 포커스를 되찾거나 다시 붙으면 같은 자리도 다시 알린다', async () => {
  const s = screen();
  s.a.windowFocused = false;
  s.owner.reportPlace();
  await settle();
  s.owner.reportPlace(true);
  await settle();
  assert.deepEqual(plain(s.posts), [place('t1', false), place('t1', false)]);
});
