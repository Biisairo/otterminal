import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './harness.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));

function setup(replies) {
  const posts = [];
  const toasts = [];
  const gets = [];
  const menu = {
    placed: 0, rows: [],
    ids: () => menu.rows.map((r) => r.dataset.id),
    render: () => { menu.placed++ },
    el: { querySelectorAll: () => menu.rows },
    _item(it) {
      const row = { dataset: { id: it.id }, disabled: it.disabled };
      row.after = (next) => menu.rows.splice(menu.rows.indexOf(row) + 1, 0, next);
      row.replaceWith = (next) => menu.rows.splice(menu.rows.indexOf(row), 1, next);
      return row;
    },
  };
  menu.rows = [menu._item({ id: 'todo' }), menu._item({ id: 'close' })];
  const reply = () => {
    const r = replies.shift();
    return { ok: r.ok !== false, status: r.status || 200, data: r.json, text: '' };
  };
  const ctx = load(['core/session-resume.js'], {
    globals: {
      t: (k, o) => (o ? k + JSON.stringify(o) : k),
      TOAST_MS: 3000, TOAST_ERR_MS: 8000, TIP_RESUME_FORCE: '',
      apiGet: async (url, opts) => { gets.push({ url, ...plain(opts) }); return reply() },
      apiPost: async (url, body) => { posts.push({ url, body: plain(body) }); return reply() },
      apiErrText: (_r, what) => what,
      Menu: { _cur: menu }, TAB_MENU_NO_TOOL: 'no tool',
      Toast: { show: (text, kind, _ms, opts) => { const h = { closed: 0, close() { h.closed++ } }; toasts.push({ text, kind, opts, h }); return h } },
    },
    expose: ['sessionMenuAdd', 'sessionResumeOff', 'sessionRun', 'resumeSummary', 'Menu'],
  });
  return { ctx, posts, toasts, gets, menu };
}

test('FR-ASR-21: 이어 열 기록이 없거나 답이 없으면 까닭과 함께 막고, 끝낸 세션은 연다', () => {
  const { ctx } = setup([]);
  assert.equal(ctx.sessionResumeOff({ ok: true, data: { resumable: true, closed: true } }), false);
  assert.equal(ctx.sessionResumeOff({ ok: true, data: { resumable: false } }), 'activity.menu_resume_none');
  assert.equal(ctx.sessionResumeOff({ ok: false, data: null }), 'activity.menu_resume_fail');
});

test('FR-ASR-23: 항목은 「할 일」 뒤에 서고, 답이 오면 열린 메뉴의 것만 바뀐다', async () => {
  const { ctx, gets, menu } = setup([{ json: { resumable: true } }]);
  const p = ctx.sessionMenuAdd(menu, 'T');
  assert.deepEqual(menu.ids(), ['todo', 'resume-session', 'close']);
  assert.equal(menu.rows[1].disabled, 'activity.menu_resume_wait');
  assert.equal(menu.placed, 1, '늘어난 메뉴의 자리를 다시 잡지 않았다');
  await p;
  assert.deepEqual(gets[0], { url: '/api/tools/session', query: { id: 'T' } });
  assert.equal(menu.rows[1].disabled, false);
  assert.deepEqual(menu.ids(), ['todo', 'resume-session', 'close']);
});

test('FR-ASR-23: 닫힌 메뉴는 고치지 않고, 도구가 없는 탭은 묻지 않는다', async () => {
  const { ctx, gets, menu } = setup([{ json: { resumable: true } }]);
  const p = ctx.sessionMenuAdd(menu, 'T');
  ctx.Menu._cur = null;
  await p;
  assert.equal(menu.rows[1].disabled, 'activity.menu_resume_wait');
  await ctx.sessionMenuAdd(menu, 'T');
  assert.equal(menu.rows.length, 3);
  const other = setup([]);
  await other.ctx.sessionMenuAdd(other.menu, '');
  assert.equal(other.menu.rows[1].disabled, 'no tool');
  assert.equal(gets.length + other.gets.length, 1);
});

test('FR-ASR-22: 모두 이어 열기는 수와 까닭을 알리고, 없으면 없다고 한다', async () => {
  const { ctx, posts, toasts } = setup([
    { json: { results: [{ outcome: 'resumed' }, { outcome: 'skipped', reason: 'busy' }] } }, { json: { results: [] } }]);
  await ctx.sessionRun({ all: true });
  assert.deepEqual(posts[0], { url: '/api/tools/session/resume', body: { all: true } });
  assert.equal(toasts[0].kind, 'ok');
  assert.ok(toasts[0].text.includes('"ok":1') && toasts[0].text.includes('resume.r_busy'), toasts[0].text);
  await ctx.sessionRun({ all: true });
  assert.equal(toasts[1].text, 'resume.none');
});

test('FR-ASR-24: 판정할 수 없으면 「계속」 으로 확인을 받고 강제로 다시 부른다', async () => {
  const { ctx, posts, toasts } = setup([
    { json: { results: [{ outcome: 'skipped', reason: 'unknown', needsForce: true }] } }, { json: { results: [{ outcome: 'resumed' }] } }]);
  await ctx.sessionRun({ id: 'T' });
  assert.equal(toasts[0].text, 'resume.q_force');
  await toasts[0].opts.actions[0].onClick();
  assert.equal(toasts[0].h.closed, 1);
  assert.deepEqual(posts[1].body, { id: 'T', force: true });
  assert.equal(toasts[1].kind, 'ok');
});

test('FR-ASR-22: 겹쳐 누른 요청은 한 번만 가고, 실패는 오류로 알린다', async () => {
  const { ctx, posts, toasts } = setup([{ ok: false, status: 500, json: null }]);
  await Promise.all([ctx.sessionRun({ all: true }), ctx.sessionRun({ all: true })]);
  assert.equal(posts.length, 1);
  assert.equal(toasts[0].kind, 'err');
});

test('FR-RIR-42: 결과 요약은 넣기 실패를 건너뜀과 따로 세고 사유는 한 번씩만 적는다', () => {
  const { ctx } = setup([]);
  assert.deepEqual(plain(ctx.resumeSummary([
    { outcome: 'resumed' }, { outcome: 'skipped', reason: 'busy' }, { outcome: 'skipped', reason: 'busy' },
    { outcome: 'skipped', reason: 'unknown', needsForce: true }, { outcome: 'failed', reason: 'paste: boom' },
  ])), { resumed: 1, skipped: 3, failed: 1, needsForce: true, reasons: ['busy', 'unknown', 'failed'] });
  assert.deepEqual(plain(ctx.resumeSummary(null)), { resumed: 0, skipped: 0, failed: 0, needsForce: false, reasons: [] });
});
