import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { BASE, load } from './harness.mjs';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');

function el(tag) {
  const e = {
    tag, className: '', textContent: '', title: '', children: [], style: {}, dataset: {}, parentNode: null,
    classList: { add() {}, remove() {}, contains: (c) => c === 'open' },
    appendChild(c) { return e.insertBefore(c, null) },
    insertBefore(c, ref) {
      if (c.parentNode) c.parentNode.children.splice(c.parentNode.children.indexOf(c), 1);
      const i = ref ? e.children.indexOf(ref) : -1;
      if (i < 0) e.children.push(c); else e.children.splice(i, 0, c);
      c.parentNode = e;
      return c;
    },
    removeChild(c) { e.children.splice(e.children.indexOf(c), 1); c.parentNode = null; return c },
    replaceChildren() { for (const c of [...e.children]) e.removeChild(c) },
    addEventListener() {},
    querySelector: () => el('button'),
  };
  return e;
}

function rig() {
  const center = el('center');
  const notes = [];
  const ctx = load([...BASE, 'ui/repaint.js', 'core/agent-text.js', 'core/attn-center.js', 'core/attn-center-view.js', 'core/attn-controller.js'], {
    expose: ['AttnCenter', 'AttnController'],
    globals: {
      App: function App() {}, TIMERS: { disposeOwner() {} }, Screens: { register() {}, call() {} }, stateFetch: (src) => src,
      document: { getElementById: (id) => (id === 'attn-center' ? center : null), createElement: el },
      escHtml: (s) => s, t: (k, o) => (o && o.t ? k + ' ' + o.t : k), tn: (_k, n) => String(n), tabName: (tab) => tab.name, ATTN_DETAIL_VIEW_MAX: 200,
      MS_PER_SEC: 1000, ACTIVITY_STATE: { DONE: 'done' }, AGENT_STATE_FAILED: 'failed', ATTN_TURN_FAILED: 'turn_failed',
      AGENT_STATE_LABEL: { failed: 'activity.state_failed' }, TIP_ATTN_CLEAR_ALL: '', TIP_ATTN_DISMISS: '', UIKit: { button: () => el('button') },
      AttnClaim: function AttnClaim() {}, AttnNext: function AttnNext() {},
      ErrorLog: { quiet: (_k, fn) => fn() },
      Notification: Object.assign(function Notification(title, opts) { notes.push({ title, body: opts.body }); this.close = () => {} }, { permission: 'granted' }),
      window: { focus() {} },
    },
  });
  const a = new ctx.App();
  a._attn = new Map();
  a._activity = new Map();
  a.attnDesktop = true;
  a.attnDetail = true;
  a.tool = { life: { _toolName: (id) => id, findToolLocation: () => ({ win: { name: 'w' }, tab: { name: 't' } }) } };
  a.attn = new ctx.AttnController(a);
  return { a, center, notes };
}

const part = (center, cls) => center.children.filter((c) => c.className === 'attn-item')
  .map((r) => r.children.find((c) => c.className.includes('attn-go')).children.find((c) => c.className === cls))
  .map((c) => (c ? c.textContent : ''));
const reasons = (center) => part(center, 'attn-reason');

test('TC-AWT-1: 알림 센터의 사유 글자는 사유마다 다르고 기다림은 도구를 붙인다', () => {
  const { a, center } = rig();
  a._activity.set('w1', { state: 'waiting', tool: 'Bash' });
  a._activity.set('w2', { state: 'waiting', tool: '' });
  a._attn.set('w1', { reason: 'waiting' });
  a._attn.set('w2', { reason: 'waiting' });
  a._attn.set('d', { reason: 'done' });
  a._attn.set('i', { reason: 'idle' });
  a._attn.set('s', { reason: 'signaled' });
  a._attn.set('x', { reason: 'e2e' });
  a._attn.set('z', { reason: 'interrupted' });
  a._attn.set('zz', { reason: 'todo_stalled' });
  a.attn.center._attnCenterRender();
  assert.deepEqual(reasons(center), [
    'attn.head_waiting · Bash', 'attn.head_waiting', 'attn.head_done', 'attn.reason_idle', 'attn.head_other', 'e2e', 'attn.head_interrupted', 'attn.head_todo_stalled',
  ]);
});

test('TC-AWT-1: 같은 도구의 사유가 바뀌면 그 줄이 다시 그려진다', () => {
  const { a, center } = rig();
  a._attn.set('t', { reason: 'done' });
  a.attn.center._attnCenterRender();
  a._activity.set('t', { state: 'waiting', tool: 'Edit' });
  a._attn.set('t', { reason: 'waiting' });
  a.attn.center._attnCenterRender();
  assert.deepEqual(reasons(center), ['attn.head_waiting · Edit']);
});

test('TC-AWT-3: 데스크톱 알림 제목은 기다림이면 도구를 붙이고 다른 사유는 그대로다', () => {
  const { a, notes } = rig();
  a._activity.set('w', { state: 'waiting', tool: 'Bash', detail: 'git push' });
  a.attn._attnDesktopNotify('waiting', 'w');
  a._activity.set('d', { state: 'done', tool: 'Bash' });
  a.attn._attnDesktopNotify('done', 'd');
  a.attn._attnDesktopNotify('idle', 'i');
  a.attn._attnDesktopNotify('signaled', 's');
  assert.deepEqual(notes.map((n) => n.title), ['attn.head_waiting · Bash', 'attn.head_done', 'attn.head_idle', 'attn.head_other']);
  assert.equal(notes[0].body, 'git push\nw · t');
});

test('FR-CMK-43: 끝난 명령의 사유는 성공·실패와 걸린 시간을 말한다', () => {
  const { a, notes } = rig();
  for (const r of ['cmd_done:12999', 'cmd_failed:125000', 'cmd_done:x']) a.attn._attnDesktopNotify(r, 'c');
  assert.deepEqual(notes.map((n) => n.title), ['attn.head_cmd_done 12', 'attn.head_cmd_failed 2 5', 'attn.head_other']);
});

test('FR-UQF-159: 오류로 끝난 턴은 완료가 아니라 오류로 말하고 코드는 사람 말로 바꾼다', () => {
  const { a, center, notes } = rig();
  a._activity.set('f', { state: 'done', failed: true, detail: 'rate_limit' });
  a._activity.set('u', { state: 'done', failed: true, detail: 'new_code' });
  a._attn.set('f', { reason: 'turn_failed' });
  a._attn.set('u', { reason: 'turn_failed' });
  a.attn.center._attnCenterRender();
  assert.deepEqual(reasons(center), ['activity.state_failed', 'activity.state_failed']);
  assert.deepEqual(part(center, 'attn-detail'), ['activity.fail.rate_limit', '']);
  a.attn._attnDesktopNotify('turn_failed', 'f');
  assert.equal(notes[0].title, 'activity.state_failed');
  assert.equal(notes[0].body, 'activity.fail.rate_limit\nw · t');
});

test('FR-UQF-164: 라벨과 터미널 알림의 글을 보이고, 활동과 무관한 알림에는 활동 내용을 붙이지 않는다', () => {
  const { a, center, notes } = rig();
  for (const id of ['l', 'o', 'n', 'm']) a._activity.set(id, { state: 'done', detail: '옛 답' });
  a._attn.set('l', { reason: '배포가 끝났습니다' });
  a._attn.set('o', { reason: 'text:done' });
  a._attn.set('n', { reason: 'attention' });
  a._attn.set('m', { reason: 'done' });
  a.attn.center._attnCenterRender();
  assert.deepEqual(reasons(center), ['배포가 끝났습니다', 'done', 'attn.head_other', 'attn.head_done']);
  assert.deepEqual(part(center, 'attn-detail'), ['', '', '', '옛 답']);
  a.attn._attnDesktopNotify('배포가 끝났습니다', 'l');
  assert.deepEqual(notes[0], { title: '배포가 끝났습니다', body: 'w · t' });
});

test('FR-UQF-164: 내용 보이기를 끄면 데스크톱 알림의 제목에 라벨과 터미널 글을 싣지 않는다', () => {
  const { a, center, notes } = rig();
  a.attnDetail = false;
  for (const r of ['배포가 끝났습니다', 'text:secret', 'turn_failed']) a.attn._attnDesktopNotify(r, 'l');
  assert.deepEqual(notes.map((n) => n.title), ['attn.head_other', 'attn.head_other', 'activity.state_failed']);
  a._attn.set('l', { reason: 'text:secret' });
  a.attn.center._attnCenterRender();
  assert.deepEqual(reasons(center), ['secret']);
});

test('FR-UQF-166: 알림은 창 이름을 함께 보인다', () => {
  const { a, center } = rig();
  const win = { a: '프런트', b: '서버' };
  a.tool.life.findToolLocation = (id) => (win[id] ? { win: { name: win[id] }, tab: { name: '~' } } : null);
  a.tool.life._toolName = () => '~';
  for (const id of ['a', 'b', 'c']) a._attn.set(id, { reason: 'done' });
  a.attn.center._attnCenterRender();
  assert.deepEqual(part(center, 'attn-name'), ['~', '~', '~']);
  assert.deepEqual(part(center, 'attn-win'), ['프런트', '서버', '']);
});

test('FR-UQF-162: 되살린 알림은 서버의 사유를 갖고, 비행 중에 만진 것은 그대로다', async () => {
  const { a } = rig();
  const flight = new Set(['t']);
  a.wsSync = { _restoreBegin: () => flight, _restoreLive: () => true, _restoreEnd() {}, _restoreNote() {} };
  a.attn._attnRefresh = () => {};
  a._attn.set('t', { reason: 'waiting' });
  a._attn.set('s', { reason: 'signaled' });
  const data = { toolIds: ['d', 's', 't', 'x'], reasons: { d: 'done', s: 'turn_failed', t: 'done' } };
  await a.attn._attnRestore(Promise.resolve({ ok: true, data }));
  const got = Object.fromEntries([...a._attn].map(([k, v]) => [k, v.reason]));
  assert.deepEqual(got, { t: 'waiting', s: 'turn_failed', d: 'done', x: 'signaled' });
});

test('FR-UQF-173: 마지막 답의 제목·굵게·코드 표시를 걷고, 기다림의 명령은 그대로 둔다', () => {
  const { a } = rig();
  a._activity.set('d', { state: 'done', detail: '## 결과 - **굵게** 고침 ```js code ``` 와 `x` 2 ** 3 이슈 #4' });
  a._activity.set('w', { state: 'waiting', tool: 'Bash', detail: 'ls **/*.js `pwd`' });
  assert.equal(a.attn._attnDetail('d', 'done'), '결과 - 굵게 고침 code 와 x 2 ** 3 이슈 #4');
  assert.equal(a.attn._attnDetail('w', 'waiting'), 'ls **/*.js `pwd`');
});

test('TC-AWT-2: 사유 문구가 ko·en 사전에 있고 알림 신호는 없다', () => {
  for (const lang of ['ko', 'en']) {
    const boot = readFileSync(join(WEB, 'i18n', lang + '.js'), 'utf8');
    const uiact = readFileSync(join(WEB, 'i18n', 'uiact.' + lang + '.js'), 'utf8');
    for (const k of ['attn.head_done', 'attn.head_waiting', 'attn.head_idle', 'attn.head_other', 'attn.head_todo_stalled']) assert.ok(boot.includes("'" + k + "'"), lang + ' ' + k);
    assert.ok(uiact.includes("'attn.reason_idle'"), lang + ' reason_idle');
    assert.ok(!(uiact + boot).includes('attn.reason_signal'), lang + ' reason_signal');
  }
});
