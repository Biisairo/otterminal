import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './harness.mjs';

const plain = (v) => JSON.parse(JSON.stringify(v));

const m = load(['ui/todo-model.js'], {
  globals: { t: (k) => k },
  expose: ['todoPatch', 'todoDraft', 'todoBefore', 'todoReady', 'todoDone', 'todoErr'],
});

const item = (id, more = {}) => ({ id, rev: 1, title: id, memo: '', state: 'todo', reason: '', assignee: '', result: '', after: [], ...more });

test('FR-TDO-94: 사용자가 바꾼 값만 보낸다', () => {
  const base = item('a', { memo: '메모', after: ['b'] });
  const d = m.todoDraft(base);
  assert.deepEqual(plain(m.todoPatch(d)), {});
  d.now.title = '새 제목';
  d.now.after = ['b', 'c'];
  assert.deepEqual(plain(m.todoPatch(d)), { title: '새 제목', after: ['b', 'c'] });
});

test('FR-TDO-94: 막힘을 고르면 이유도 함께 보낸다', () => {
  const d = m.todoDraft(item('a', { state: 'blocked', reason: '답을 기다림' }));
  d.now.reason = '권한을 기다림';
  assert.deepEqual(plain(m.todoPatch(d)), { reason: '권한을 기다림' });
  const e = m.todoDraft(item('a'));
  e.now.state = 'blocked';
  e.now.reason = '이유';
  assert.deepEqual(plain(m.todoPatch(e)), { state: 'blocked', reason: '이유' });
});

test('FR-TDO-93: 위아래로 옮길 자리를 앞에 설 항목으로 말한다', () => {
  const items = [item('a'), item('b'), item('c')];
  assert.equal(m.todoBefore(items, 'a', -1), undefined);
  assert.equal(m.todoBefore(items, 'b', -1), 'a');
  assert.equal(m.todoBefore(items, 'a', 1), 'c');
  assert.equal(m.todoBefore(items, 'b', 1), null);
  assert.equal(m.todoBefore(items, 'c', 1), undefined);
  assert.equal(m.todoBefore(items, 'x', 1), undefined);
});

test('FR-TDO-11: 선행 항목이 끝나야 시작할 수 있다', () => {
  const items = [item('a'), item('b', { after: ['a'] })];
  assert.equal(m.todoReady(items, items[1]), false);
  items[0].state = 'done';
  assert.equal(m.todoReady(items, items[1]), true);
  assert.equal(m.todoDone(items), 1);
});

test('오류 코드는 화면의 말로 바꾼다', () => {
  const r = (code) => ({ headers: { get: () => code } });
  assert.equal(m.todoErr(r('stale_item')), 'todo.err_stale');
  assert.equal(m.todoErr(r('bad_title')), 'todo.err_title');
  assert.equal(m.todoErr(r('else')), '');
  assert.equal(m.todoErr({ headers: null }), '');
});

function tabs(windows) {
  const dropped = [];
  const ctx = load(['ui/todo-tabs.js'], {
    globals: {
      TAB_TYPE_TODO: 'todo', t: (k) => k, clampEntityName: (s) => s, newEntityId: () => 'new',
      Controller: class { constructor(app) { this.app = app } },
      Screens: { register() {}, ready: () => true },
      panesOf: (l) => (l ? [l] : []),
      findTabWhere: (ws, f) => {
        for (const win of ws) for (const tab of win.layout.tabs) if (f(tab)) return { win, pane: win.layout, tab };
        return null;
      },
      TodoView: class { constructor(app, toolId) { this.toolId = toolId; } dispose() { dropped.push(this.toolId) } },
    },
    expose: ['TodoTabs'],
  });
  const seen = [];
  const app = {
    ws: { windows }, slot: { slotKey: (id, s) => (s ? id + '@' + s : id), slotBase: (k) => k.split('@')[0] },
    renderer: { life: { unmount() {} } }, tool: { life: { _toolName: () => 'claude' } },
    layout: { tabAdd: { _revealTab: (f) => seen.push(f.tab.id) } }, render() {}, wsSave: { save() {} },
  };
  return { c: new ctx.TodoTabs(app), dropped, seen };
}

test('FR-TDO-90: 같은 목록의 탭이 있으면 그리로 옮긴다', () => {
  const pane = { id: 'p', tabs: [{ id: 't', type: 'terminal', toolId: 'x' }] };
  const win = { id: 'w', layout: pane };
  const { c, seen } = tabs([win]);
  c.add(win, pane, { todoOf: 'x' });
  c.add(win, pane, { todoOf: 'x' });
  assert.equal(pane.tabs.length, 2);
  assert.deepEqual(plain(pane.tabs[1]), { id: 'new', name: 'core.todo_tab', type: 'todo', todoOf: 'x' });
  assert.deepEqual(seen, ['new', 'new']);
  c.add(win, pane, {});
  assert.equal(pane.tabs.length, 2);
});

test('FR-TDO-96: 탭의 대상이 후임으로 바뀌면 화면을 새로 세우고, 닫힌 탭의 화면은 거둔다', () => {
  const tab = { id: 't', type: 'todo', todoOf: 'x' };
  const pane = { id: 'p', tabs: [tab] };
  const { c, dropped } = tabs([{ id: 'w', layout: pane }]);
  const first = c.viewOf(tab, 0);
  assert.equal(c.viewOf(tab, 0), first);
  assert.notEqual(c.viewOf(tab, 1), first);
  tab.todoOf = 'y';
  assert.equal(c.viewOf(tab, 0).toolId, 'y');
  assert.deepEqual(dropped, ['x']);
  const other = { id: 'u', type: 'todo', todoOf: 'z' };
  pane.tabs = [other];
  c.viewOf(other, 0);
  assert.deepEqual([...c.views.keys()], ['u']);
});
