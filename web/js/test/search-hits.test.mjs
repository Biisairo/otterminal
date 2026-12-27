import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

const ctx = createContext({});
for (const f of ['helpers', 'search-syntax', 'search-hits']) {
  runInContext(readFileSync(new URL('../core/' + f + '.js', import.meta.url), 'utf8'), ctx);
}
const run = (code, vars) => { Object.assign(ctx, vars); return JSON.parse(JSON.stringify(runInContext(code, ctx))) };
const hits = (text, q, o) => run('searchHitRanges(text,searchQuery(q,o))', { text, q, o: o || {} });
const names = (text, q, o) => run('searchNameRanges(text,searchQuery(q,o))', { text, q, o: o || {} });

test('맞은 자리를 모두 준다 — 대소문자·단어·정규식·와일드카드', () => {
  assert.deepEqual(hits('hay NEEDLE needle', 'needle'), [[4, 10], [11, 17]]);
  assert.deepEqual(hits('hay NEEDLE needle', 'needle', { caseOn: true }), [[11, 17]]);
  assert.deepEqual(hits('cat concat', 'cat', { word: true }), [[0, 3]]);
  assert.deepEqual(hits('a1 b22', '\\d+', { re: true }), [[1, 2], [4, 6]]);
  assert.deepEqual(hits('a.b axb', 'a.b'), [[0, 3]]);
  assert.deepEqual(hits('foo.test.ts', 'foo*ts'), [[0, 11]]);
});

test('빈 일치는 세지 않고, 없으면 빈 목록이다', () => {
  assert.deepEqual(hits('abc', 'x*', { re: true }), []);
  assert.deepEqual(hits('abc', 'z'), []);
});

test('이름은 이어진 글자가 없을 때만 띄엄띄엄 찾는다', () => {
  assert.deepEqual(names('foo-file.ts', 'foofile'), [[0, 3], [4, 8]]);
  assert.deepEqual(names('foofile.ts', 'foofile'), [[0, 7]]);
  assert.deepEqual(names('foo.ts', 'elif'), []);
  assert.deepEqual(names('foo-file.ts', '^file', { re: true }), []);
});

test('강조 안팎의 글자를 모두 이스케이프한다', () => {
  assert.equal(run('searchHitHtml(text,r)', { text: '<b>&x', r: [[1, 2]] }), '&lt;<mark>b</mark>&gt;&amp;x');
});
