import assert from 'node:assert/strict';
import { test } from 'node:test';

import { load, plain } from './harness.mjs';

/**
 * `web/js/core/chat-image.js` — 채팅 이미지의 순수 판정 (CHAT_IMAGE_SRS FR-CIM-30·31·34, V-CIM-8).
 */
const ctx = () => load(['core/api.js', 'core/constants-chat.js', 'core/chat-image.js'], { globals: { MS_PER_SEC: 1000, t: (k) => k } });
const f = (type, name = 'a') => ({ type, name });

test('V-CIM-8 넣기는 네 형식만 받고 4장에서 멈춘다', () => {
  const c = ctx();
  const r = c.chatImgTake(2, [f('image/png'), f('text/plain'), f('image/svg+xml'), f('image/gif'), f('image/webp'), f('image/jpeg')]);
  assert.deepEqual(plain(r.take.map((x) => x.type)), ['image/png', 'image/gif']);
  assert.equal(r.bad, 2);
  assert.equal(r.over, 2);
});

test('V-CIM-8 이미 4장이면 아무것도 넣지 않는다', () => {
  const r = ctx().chatImgTake(4, [f('image/png')]);
  assert.equal(r.take.length, 0);
  assert.equal(r.over, 1);
  assert.equal(r.bad, 0);
});

test('V-CIM-8 빈 목록과 이미지 아닌 것만 있으면 넣을 것이 없다', () => {
  const c = ctx();
  assert.equal(c.chatImgTake(0, []).take.length, 0);
  const r = c.chatImgTake(0, [f('application/pdf')]);
  assert.equal(r.take.length, 0);
  assert.equal(r.bad, 1);
  assert.equal(r.over, 0);
});

test('FR-CIM-34 원본 주소는 원 노드와 id 를 쿼리로 싣는다', () => {
  assert.equal(ctx().chatImgSrc({ node: 'AB CD', id: 'ff00' }), '/api/chat/image?node=AB+CD&id=ff00');
});

test('FR-CIM-34 미리보기는 512바이트 이하의 이미지 data URL 만 쓴다', () => {
  const c = ctx();
  assert.equal(c.chatImgThumbOk('data:image/webp;base64,AAAA'), true);
  assert.equal(c.chatImgThumbOk('data:image/png;base64,AAAA'), true);
  assert.equal(c.chatImgThumbOk('data:text/html;base64,AAAA'), false);
  assert.equal(c.chatImgThumbOk('data:image/svg+xml;base64,AAAA'), false);
  assert.equal(c.chatImgThumbOk('javascript:alert(1)'), false);
  const url = (n) => 'data:image/png;base64,'.padEnd(n, 'A');
  assert.equal(c.chatImgThumbOk(url(512)), true);
  assert.equal(c.chatImgThumbOk(url(513)), false);
  assert.equal(c.chatImgThumbOk(undefined), false);
});
