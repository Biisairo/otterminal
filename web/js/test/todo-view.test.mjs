import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './harness.mjs';

const plain = (v) => JSON.parse(JSON.stringify(v));

const m = load(['ui/todo-model.js'], {
  globals: { TODO_MINUTE_MS: 60000, TODO_TITLE_MAX: 200, t: (k, v) => (v ? k + JSON.stringify(v) : k) },
  expose: ['todoAsks', 'todoAgents', 'todoTime', 'todoPatch', 'todoDraft', 'todoGrouped', 'todoDrop', 'todoStep', 'todoReady', 'todoDone', 'todoErr', 'todoSplit', 'todoJoin', 'todoPlain', 'todoBarSet'],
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

const shape = (items, self = 'me') => m.todoGrouped(items, self).map((g) => [g.key, g.items.map((i) => i.id)]);

test('FR-TDO-100: 답이 필요한 것부터 묶고, 빈 묶음은 없고, 안의 순서는 저장된 순서다', () => {
  const items = [item('d', { state: 'done' }), item('n1'), item('g', { state: 'doing', assignee: 'you' }), item('b', { state: 'blocked' }),
    item('l', { state: 'blocked', assignee: 'you' }), item('n2'), item('m', { state: 'blocked', assignee: 'me' })];
  assert.deepEqual(plain(shape(items)), [['ask', ['b', 'm']], ['lost', ['l']], ['doing', ['g']], ['next', ['n1', 'n2']], ['done', ['d']]]);
  assert.deepEqual(plain(shape([])), []);
});

test('FR-TDO-107: 다른 일을 기다리는 막힘은 답이 필요한 것과 따로 묶는다', () => {
  const items = [item('n'), item('c', { state: 'blocked', wait: 'other' }), item('q', { state: 'blocked' }), item('u', { state: 'blocked', wait: 'user' }),
    item('l', { state: 'blocked', wait: 'other', assignee: 'you' }), item('g', { state: 'doing' })];
  assert.deepEqual(plain(shape(items)), [['ask', ['q', 'u']], ['lost', ['l']], ['doing', ['g']], ['wait', ['c']], ['next', ['n']]]);
});

test('FR-TDO-108: 기다리는 것을 바꾸면 그 값만 보내고, 바꾸지 않으면 보내지 않는다', () => {
  const d = m.todoDraft(item('a', { state: 'blocked', reason: 'CI' }));
  assert.deepEqual(plain(m.todoPatch(d)), {});
  d.now.wait = 'other';
  assert.deepEqual(plain(m.todoPatch(d)), { wait: 'other' });
});

test('FR-TDO-104: 놓을 자리를 앞에 설 항목으로 말하고, 자리가 같으면 말하지 않는다', () => {
  const all = [item('a'), item('x', { state: 'done' }), item('b'), item('c'), item('y', { state: 'done' })];
  const g = all.filter((i) => i.state === 'todo');
  assert.equal(m.todoDrop(all, g, 'c', 'a', true), 'a');
  assert.equal(m.todoDrop(all, g, 'a', 'b', false), 'c');
  assert.equal(m.todoDrop(all, g, 'a', 'c', false), 'y');
  assert.equal(m.todoDrop(all.slice(0, 4), g, 'a', 'c', false), null);
  assert.equal(m.todoDrop(all, g, 'a', 'b', true), undefined);
  assert.equal(m.todoDrop(all, g, 'b', 'a', false), undefined);
  assert.equal(m.todoDrop(all, g, 'a', 'a', true), undefined);
  assert.equal(m.todoDrop(all, g, 'a', 'x', true), undefined);
});

test('FR-TDO-105: 위아래로도 같은 묶음 안에서 옮긴다', () => {
  const all = [item('a'), item('x', { state: 'done' }), item('b')];
  const g = [all[0], all[2]];
  assert.equal(m.todoStep(all, g, 'b', -1), 'a');
  assert.equal(m.todoStep(all, g, 'a', 1), null);
  assert.equal(m.todoStep(all, g, 'a', -1), undefined);
  assert.equal(m.todoStep(all, g, 'b', 1), undefined);
  assert.equal(m.todoStep(all, g, 'none', 1), undefined);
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
      TODO_ALL: 'all', findPane: (l, id) => (l.id === id ? l : null), firstPane: (l) => l,
      TodoAllView: class { constructor() { this.toolId = 'all' } wake() { this.on = true } sleep() { this.on = false } render() {} dispose() {} },
      TodoView: class { constructor(app, toolId) { this.toolId = toolId; } dispose() { dropped.push(this.toolId) } },
    },
    expose: ['TodoTabs'],
  });
  const seen = [];
  const app = {
    ws: { windows, activeWindow: windows[0].id }, focused: 'p', slot: { ops: { _slotOnSwitch() {} }, slotKey: (id, s) => (s ? id + '@' + s : id), slotBase: (k) => k.split('@')[0] },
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

test('FR-TDO-114: 상태마다 흐른 시간을 말하고, 모르는 시각은 말하지 않는다', () => {
  const MIN = 60000, now = 5000 * MIN;
  const say = (more) => m.todoTime(item('a', more), now);
  assert.equal(say({ state: 'doing', since: now - 12 * MIN }), 'todo.time_doing{"span":"todo.span_min{\\"m\\":12}"}');
  assert.equal(say({ state: 'blocked', since: now - 65 * MIN }), 'todo.time_blocked{"span":"todo.span_hour{\\"h\\":1,\\"m\\":5}"}');
  assert.equal(say({ state: 'done', since: now, spent: 1500 * MIN }), 'todo.time_done{"span":"todo.span_day{\\"d\\":1,\\"h\\":1}"}');
  assert.equal(say({ state: 'doing', since: now - 1 }), 'todo.time_now');
  assert.equal(say({ state: 'blocked', since: now + 9 * MIN }), 'todo.time_now');
  assert.equal(say({ state: 'done', since: now, spent: 5 }), 'todo.time_done_short');
  for (const s of ['todo', 'doing', 'blocked', 'done']) assert.equal(say({ state: s }), '');
  assert.equal(say({ state: 'todo', since: now - MIN }), '');
});

const agent = (toolId, more = {}) => ({ toolId, done: 0, total: 1, stopped: 0, asks: [], doing: [], ...more });

test('FR-TDO-121: 답이 필요한 일은 오래 기다린 것부터이고, 시각을 모르는 것은 끝이다', () => {
  const all = [agent('a', { asks: [{ id: '1', since: 30 }, { id: '2', since: 0 }] }), agent('b', { asks: [{ id: '3', since: 10 }] })];
  assert.deepEqual(plain(m.todoAsks(all).map((x) => [x.tool, x.item.id])), [['b', '3'], ['a', '1'], ['a', '2']]);
});

test('FR-TDO-122: 모두 끝난 에이전트는 맨 아래다', () => {
  const all = [agent('a', { done: 1 }), agent('b'), agent('c')];
  assert.deepEqual(plain(m.todoAgents(all).map((x) => x.toolId)), ['b', 'c', 'a']);
});

test('FR-TDO-127: 모아 보기 탭은 하나만 두고 보던 칸에 연다', () => {
  const pane = { id: 'p', tabs: [] };
  const win = { id: 'w', layout: pane };
  const { c } = tabs([win]);
  c.app.tool.life.aw = () => win;
  c.app.git = { plainWindows: () => [win], gitBackTarget: () => win };
  c.app.mobile = { nav: {} };
  c.leaveSheet = () => {};
  c.openAll();
  c.openAll();
  assert.deepEqual(plain(pane.tabs), [{ id: 'new', name: 'core.todo_all_tab', type: 'todo', todoOf: 'all' }]);
  assert.equal(c.viewOf(pane.tabs[0], 0).toolId, 'all');
});

test('FR-TDO-125·126: 레일의 수는 답이 필요한 일이고, 실패한 응답은 앞의 값을 지우지 않는다', async () => {
  const { c } = tabs([{ id: 'w', layout: { id: 'p', tabs: [] } }]);
  c.app.agents = { agentsRender() {} };
  assert.equal(c.askCount(), 0);
  await c._allRestore(Promise.resolve({ ok: true, data: { todos: [agent('a', { asks: [{}, {}] }), agent('b', { asks: [{}] })] } }));
  assert.equal(c.askCount(), 3);
  await c._allRestore(Promise.resolve({ ok: false, data: null }));
  await c._allRestore();
  assert.equal(c.askCount(), 3);
});

test('FR-UQF-178: 여러 줄이면 첫 줄이 제목이고 나머지는 메모이며, 한 줄이면 그대로다', () => {
  assert.deepEqual(plain(m.todoSplit('  한 줄  ')), { title: '한 줄', memo: '' });
  assert.deepEqual(plain(m.todoSplit('제목\n')), { title: '제목', memo: '' });
  assert.deepEqual(plain(m.todoSplit('\n첫 줄\r\n둘째 줄\r\n\r\n셋째 줄\n')), { title: '첫 줄', memo: '둘째 줄\n\n셋째 줄' });
  assert.deepEqual(plain(m.todoSplit('')), { title: '', memo: '' });
});

test('FR-UQF-178: 200자를 넘는 제목은 줄이고 온 글을 메모에 넣는다', () => {
  const fit = '가'.repeat(200), emoji = '😀'.repeat(200);
  assert.deepEqual(plain(m.todoSplit(fit)), { title: fit, memo: '' });
  assert.deepEqual(plain(m.todoSplit(emoji)), { title: emoji, memo: '' });
  const long = fit + '나';
  const cut = plain(m.todoSplit(long + '\n끝'));
  assert.equal([...cut.title].length, 200);
  assert.equal(cut.title, '가'.repeat(199) + '…');
  assert.equal(cut.memo, long + '\n끝');
  assert.equal(m.todoJoin(['', '가', '', '나']), '가\n나');
});

test('FR-UQF-169: 지운 목록은 상태·메모·막힌 이유를 담은 글로 복사한다', () => {
  const items = [item('a', { state: 'done' }), item('b', { memo: '첫 줄\n둘째 줄' }), item('c', { state: 'blocked', reason: '답' })];
  assert.equal(m.todoPlain(items), '- [x] a\n- [ ] b\n  첫 줄\n  둘째 줄\n- [ ] c\n  todo.reason: 답');
  assert.equal(m.todoPlain([]), '');
});

test('FR-UQF-179: 막대는 완료와 진행 중의 수를 툴팁으로 말하고, 비면 숨는다', () => {
  const bar = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v }, firstChild: { style: {} }, lastChild: { style: {} } };
  m.todoBarSet(bar, 0, 1, 4);
  assert.equal(bar.title, 'todo.bar{"done":0,"doing":1}');
  assert.equal(bar.attrs['aria-valuetext'], bar.title);
  assert.deepEqual([bar.firstChild.style.width, bar.lastChild.style.width, bar.hidden], ['0%', '25%', false]);
  m.todoBarSet(bar, 0, 0, 0);
  assert.equal(bar.hidden, true);
});
