import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BASE, SETTINGS, load } from './harness.mjs';

/**
 * TELEGRAM_BRIDGE_SRS FR-TGB-1·3·10 — 설정창 Telegram 패널.
 *
 *   FR-TGB-3  token 칸은 서버 값으로 채우지 않는다. 저장에 성공하면 비운다.
 *   FR-TGB-10 등록 코드는 만든 응답에서만 보이고, 서버에 살아 있는 코드가 없으면 거둔다.
 */
function el() {
  const h = {};
  return {
    value: '', textContent: '', hidden: false, checked: false, children: [],
    append(...c) { this.children.push(...c) },
    after(...c) { this.next = c },
    setAttribute(k, v) { this[k] = v },
    removeAttribute(k) { delete this[k] },
    classList: { toggle() {} },
    addEventListener: (type, fn) => { h[type] = fn },
    fire: (type, e) => h[type](e),
  };
}

function setup() {
  const ids = ['panel-telegram', 'modal-overlay', 'tg-enabled', 'tg-alarms', 'tg-bot', 'tg-account', 'tg-unpair',
    'tg-silence', 'tg-token', 'tg-token-save', 'tg-token-status', 'tg-pair-make', 'tg-pair-status',
    'tg-pair-box', 'tg-pair-code', 'tg-pair-remain', 'tg-silence-save', 'tg-silence-status', 'tg-link-name', 'tg-link',
    'tg-enabled-status', 'tg-alarms-status', 'tg-kinds', 'tg-kinds-status', 'tg-test', 'tg-test-status', 'tg-test-hint',
    'tg-step-account', 'tg-step-notify', 'tg-step-topics', 'tg-need-account', 'tg-need-notify'];
  const dom = Object.fromEntries(ids.map((id) => [id, el()]));
  const calls = [];
  const asks = [];
  const statuses = [];
  const answer = { value: true };
  const replies = {};
  const reply = (method, path, body) => {
    calls.push([method, path, body]);
    return replies[method + ' ' + path] || { ok: true, status: 200, data: null };
  };
  const ctx = load([...BASE, ...SETTINGS, 'core/edges-controller.js'], {
    expose: ['SettingsController', 'TelegramSection'],
    globals: {
      App: function App() {},
      t: (k, p) => k + (p ? JSON.stringify(p) : ''), MS_PER_SEC: 1000, TG_PAIR_TICK_MS: 2000,
      document: { getElementById: (id) => dom[id] || null, activeElement: null },
      domEl: (tag, cls, text) => Object.assign(el(), { tag, className: cls, textContent: text || '' }),
      statusRun: async (box, _msgs, fn) => { statuses.push(Object.keys(dom).find((id) => dom[id] === box)); return fn() },
      UIKit: { ask: async (o) => { asks.push(o.msg); return answer.value }, button: (o) => Object.assign(el(), { id: '', label: o.label, title: o.title, click: o.onClick }) },
      ClipboardWriter: { write: async (text) => { calls.push(['COPY', text]); return true } },
      apiGet: async (p) => reply('GET', p),
      apiPut: async (p, b) => reply('PUT', p, b),
      apiPost: async (p, b) => reply('POST', p, b),
      apiDel: async (p) => reply('DELETE', p),
    },
  });
  const app = new ctx.App();
  app.timers = { every: () => ({ stop() {} }) };
  // REFACTOR3_FE_SETTINGS_SRS 8c: 패널은 `TelegramSection` 이다. `_loadTelegramPanel`·`_tgRead` 는 섹션에서 부른다.
  app.settings = new ctx.SettingsController(app);
  // 저장 단추 판정(`SettingsSaveState`)은 이 시험의 대상이 아니다 — 대역의 원소에 classList 가 없다.
  app.settings.saveState._saveBtnsPaint = () => {};
  app.settings.start(new ctx.TelegramSection(app));
  for (const e of dom['tg-step-topics'].children.flatMap((x) => [x, ...x.children])) if (e.id) dom[e.id] = e;
  return { app, dom, calls, replies, asks, statuses, answer };
}

const view = (o) => ({ enabled: false, tokenSet: false, botName: '', paired: false, silenceMin: 5, pair: null, ...o });

test('token 칸은 서버 값으로 채우지 않고, 저장에 성공하면 비운다', async () => {
  const { app, dom, calls, replies } = setup();
  replies['GET /api/telegram'] = { ok: true, status: 200, data: view({ tokenSet: true, botName: 'good_bot' }) };
  await app.settings.section('telegram')?._loadTelegramPanel();
  assert.equal(dom['tg-token'].value, '');
  assert.equal(dom['tg-bot'].textContent, 'tg.bot_set{"name":"@good_bot"}');

  dom['tg-token'].value = ' 111:abc ';
  replies['PUT /api/telegram/token'] = { ok: false, status: 400, data: null };
  dom['tg-token-save'].fire('click');
  await new Promise((r) => setImmediate(r));
  assert.equal(JSON.stringify(calls.at(-1)), JSON.stringify(['PUT', '/api/telegram/token', { token: '111:abc' }]));
  assert.equal(dom['tg-token'].value, ' 111:abc ', '실패하면 고치도록 남긴다');

  replies['PUT /api/telegram/token'] = { ok: true, status: 200, data: view({ tokenSet: true, botName: 'other_bot' }) };
  dom['tg-token-save'].fire('click');
  await new Promise((r) => setImmediate(r));
  assert.equal(dom['tg-token'].value, '');
  assert.equal(dom['tg-bot'].textContent, 'tg.bot_set{"name":"@other_bot"}');
});

test('빈 token 은 보내지 않는다', async () => {
  const { dom, calls } = setup();
  dom['tg-token-save'].fire('click');
  await new Promise((r) => setImmediate(r));
  assert.equal(calls.length, 0);
});

test('등록 코드는 만든 응답에서만 보이고, 등록이 끝나면 거둔다', async () => {
  const { app, dom, replies } = setup();
  const exp = new Date(Date.now() + 600_000).toISOString();
  app._tg = view({ tokenSet: true });
  replies['POST /api/telegram/pair'] = { ok: true, status: 200, data: { code: '123456', expires: exp } };
  dom['tg-pair-make'].fire('click');
  await new Promise((r) => setImmediate(r));
  assert.equal(dom['tg-pair-box'].hidden, false);
  assert.equal(dom['tg-pair-code'].value, '/pair 123456');

  replies['GET /api/telegram'] = { ok: true, status: 200, data: view({ tokenSet: true, paired: true, pair: { expires: exp } }) };
  await app.settings.section('telegram')?._tgRead();
  assert.equal(dom['tg-pair-box'].hidden, false, '서버에 코드가 살아 있으면 그대로 보인다');

  replies['GET /api/telegram'] = { ok: true, status: 200, data: view({ tokenSet: true, paired: true }) };
  await app.settings.section('telegram')?._tgRead();
  assert.equal(dom['tg-pair-box'].hidden, true);
  assert.equal(dom['tg-pair-code'].value, '');
  assert.equal(dom['tg-account'].textContent, 'tg.paired');
  assert.equal(dom['tg-unpair'].hidden, false);
});

test('등록 코드 — 봇 열기 링크와 명령 복사가 코드와 함께 서고 함께 걷힌다', async () => {
  const { app, dom, calls, replies } = setup();
  const exp = new Date(Date.now() + 600_000).toISOString();
  const row = dom['tg-pair-box'].next[0];
  const [open, copy] = row.children;
  assert.equal(row.hidden, true);
  app._tg = view({ tokenSet: true, botName: 'good_bot' });
  replies['POST /api/telegram/pair'] = { ok: true, status: 200, data: { code: '123456', expires: exp } };
  dom['tg-pair-make'].fire('click');
  await new Promise((r) => setImmediate(r));
  assert.equal(row.hidden, false);
  assert.equal(open.hidden, false);
  assert.equal(open.href, 'https://t.me/good_bot?start=123456');
  assert.equal(open.target, '_blank');
  assert.equal(open.rel, 'noopener noreferrer');
  await copy.click();
  assert.deepEqual(calls.at(-1), ['COPY', '/pair 123456']);

  app.settings.section('telegram')._tgApply({ ok: true, data: view({ tokenSet: true, botName: 'good_bot', paired: true }) });
  assert.equal(row.hidden, true);
  assert.equal(open.href, undefined, '걷은 뒤에 코드가 링크에 남지 않는다');
});

test('등록 코드 — 봇 이름을 모르면 봇 열기를 보이지 않는다', async () => {
  const { app, dom, replies } = setup();
  const exp = new Date(Date.now() + 600_000).toISOString();
  app._tg = view({ tokenSet: true });
  replies['POST /api/telegram/pair'] = { ok: true, status: 200, data: { code: '123456', expires: exp } };
  dom['tg-pair-make'].fire('click');
  await new Promise((r) => setImmediate(r));
  const row = dom['tg-pair-box'].next[0];
  assert.equal(row.hidden, false);
  assert.equal(row.children[0].hidden, true);
});

// ISSUE_TREE_CHAT_SRS FR-TGT-1: 채팅 토픽 켜기. 전제가 없으면 막히고, 바꾸면 PUT /api/telegram/topics 다.
test('채팅 토픽 — 전제가 없으면 막히고, 켜면 topics 를 보낸다', async () => {
  const { app, dom, calls, replies } = setup();
  const sec = app.settings.section('telegram');
  const sw = dom['tg-topics'];
  assert.ok(sw, '켜기 칸을 만든다');
  replies['GET /api/telegram'] = { ok: true, status: 200, data: view({ enabled: true, tokenSet: true, paired: false }) };
  await sec._loadTelegramPanel();
  assert.equal(sw.disabled, true, '허용 계정이 없으면 켤 수 없다');
  replies['GET /api/telegram'] = { ok: true, status: 200, data: view({ enabled: true, tokenSet: true, paired: true }) };
  await sec._loadTelegramPanel();
  assert.equal(sw.disabled, false);
  replies['PUT /api/telegram/topics'] = { ok: true, status: 200, data: view({ enabled: true, tokenSet: true, paired: true, chatTopics: true }) };
  await sw.fire('change', { target: { checked: true } });
  assert.deepEqual(JSON.parse(JSON.stringify(calls.filter((c) => c[1] === '/api/telegram/topics').map((c) => c[2]))), [{ topics: true }]);
  assert.equal(sw.checked, true);
});

const ready = (o) => view({ enabled: true, tokenSet: true, botName: 'good_bot', paired: true, ...o });
const settle = () => new Promise((r) => setImmediate(r));
const plain = (x) => JSON.parse(JSON.stringify(x));

test('단계 — 앞 단계가 끝나지 않으면 뒤를 막고 필요한 것을 적는다', () => {
  const { app, dom } = setup();
  const sec = app.settings.section('telegram');
  const steps = () => ['account', 'notify', 'topics'].map((s) => [!!dom['tg-step-' + s].disabled, dom['tg-need-' + s].textContent]);
  for (const [v, want] of [
    [view(), [[true, 'tg.need_token'], [true, 'tg.need_token'], [true, 'tg.need_token']]],
    [view({ tokenSet: true }), [[true, 'tg.need_enabled'], [true, 'tg.need_enabled'], [true, 'tg.need_enabled']]],
    [view({ tokenSet: true, enabled: true }), [[false, ''], [true, 'tg.need_account'], [true, 'tg.need_account']]],
    [ready(), [[false, ''], [false, ''], [false, '']]],
  ]) {
    sec._tgPaint(v);
    assert.deepEqual(steps(), want);
  }
  sec._tgPaint(view());
  assert.equal(dom['tg-enabled'].disabled, true, 'token 이 없으면 켤 수 없다');
  sec._tgPaint(view({ tokenSet: true, paired: true, chatTopics: true }));
  assert.equal(dom['tg-step-account'].disabled, false, '꺼져 있어도 해제할 수 있다');
  assert.equal(dom['tg-pair-make'].disabled, true);
  assert.equal(dom['tg-step-topics'].disabled, false, '꺼져 있어도 토픽을 끌 수 있다');
});

test('연결 상태 — 이유와 할 일을 보이고 오류만 강조한다', () => {
  const { app, dom } = setup();
  const sec = app.settings.section('telegram');
  const marks = [];
  dom['tg-link'].classList.toggle = (c, on) => marks.push([c, on]);
  for (const [v, text, err] of [
    [view(), 'tg.link_none', false],
    [view({ tokenSet: true }), 'tg.link_off', false],
    [ready(), 'tg.link_wait', false],
    [ready({ link: 'connected' }), 'tg.link_connected', false],
    [ready({ link: 'token_rejected' }), 'tg.link_token_rejected', true],
    [ready({ link: 'conflict' }), 'tg.link_conflict', true],
    [ready({ link: 'unreachable' }), 'tg.link_unreachable', true],
  ]) {
    sec._tgPaint(v);
    assert.equal(dom['tg-link'].textContent, text);
    assert.deepEqual(marks.at(-1), ['err', err], text);
  }
});

test('알림 종류 — 바꾼 종류만 보내고, 에이전트 알림이 꺼지면 고를 수 없다', async () => {
  const { app, dom, calls, replies, statuses } = setup();
  const sec = app.settings.section('telegram');
  const sw = Object.fromEntries(dom['tg-kinds'].children.map((r) => [r.children[1].id, r.children[1]]));
  assert.deepEqual(Object.keys(sw), ['tg-kind-done', 'tg-kind-error', 'tg-kind-question', 'tg-kind-permission', 'tg-kind-waiting']);
  sec._tgApply({ ok: true, data: ready({ alarmKindsOff: ['done'] }) });
  assert.deepEqual(Object.values(sw).map((s) => s.checked), [false, true, true, true, true]);
  replies['PUT /api/telegram/alarm-kinds'] = { ok: true, data: ready({ alarmKindsOff: ['done', 'waiting'] }) };
  sw['tg-kind-waiting'].checked = false;
  sw['tg-kind-waiting'].fire('change');
  await settle();
  assert.deepEqual(plain(calls.at(-1)), ['PUT', '/api/telegram/alarm-kinds', { kind: 'waiting', on: false }]);
  assert.equal(statuses.at(-1), 'tg-kinds-status');
  replies['PUT /api/telegram/alarm-kinds'] = { ok: false, status: 500, data: null };
  sw['tg-kind-error'].checked = false;
  sw['tg-kind-error'].fire('change');
  await settle();
  assert.equal(sw['tg-kind-error'].checked, true, '저장하지 못하면 되돌린다');
  sec._tgPaint(ready({ alarmsOff: true }));
  assert.ok(Object.values(sw).every((s) => s.disabled));
});

test('저장 결과는 바꾼 항목 옆에 보이고, 시험 알림을 보낸다', async () => {
  const { dom, calls, statuses } = setup();
  dom['tg-enabled'].fire('change', { target: { checked: true } });
  dom['tg-alarms'].fire('change', { target: { checked: false } });
  dom['tg-test'].fire('click');
  await settle();
  assert.deepEqual(statuses, ['tg-enabled-status', 'tg-alarms-status', 'tg-test-status']);
  assert.deepEqual(plain(calls.at(-1)), ['POST', '/api/telegram/test', {}]);
});

test('해제와 등록 뒤의 token 교체는 확인을 받는다', async () => {
  const { app, dom, calls, asks, answer } = setup();
  const sec = app.settings.section('telegram');
  sec._tgApply({ ok: true, data: ready() });
  answer.value = false;
  dom['tg-token'].value = '111:abc';
  dom['tg-token-save'].fire('click');
  dom['tg-unpair'].fire('click');
  await settle();
  assert.deepEqual(asks, ['tg.token_ask', 'tg.unpair_ask']);
  assert.equal(calls.length, 0, '취소했는데 보냈다');
  assert.equal(dom['tg-token'].value, '111:abc');
  answer.value = true;
  dom['tg-token-save'].fire('click');
  dom['tg-unpair'].fire('click');
  await settle();
  assert.deepEqual(calls.map((c) => c[0] + ' ' + c[1]).sort(), ['DELETE /api/telegram/pair', 'PUT /api/telegram/token']);
  sec._tgApply({ ok: true, data: ready({ paired: false }) });
  dom['tg-token'].value = '222:abc';
  dom['tg-token-save'].fire('click');
  await settle();
  assert.equal(asks.length, 4, '등록된 계정이 없으면 묻지 않는다');
});

test('에이전트 열기 — 토픽이 꺼져 있으면 켤 수 없고, 켜면 agents 를 보낸다', async () => {
  const { app, dom, calls, replies } = setup();
  const on = { enabled: true, tokenSet: true, paired: true, chatTopics: true };
  const sw = dom['tg-agents'];
  app.settings.section('telegram')._tgPaint(view({ ...on, chatTopics: false }));
  assert.deepEqual([sw.checked, sw.disabled], [false, true]);
  app.settings.section('telegram')._tgPaint(view({ ...on, chatTopics: false, homeAgents: true }));
  assert.deepEqual([sw.checked, sw.disabled], [true, false], '토픽이 꺼져도 끌 수 있다');
  app.settings.section('telegram')._tgPaint(view(on));
  assert.deepEqual([sw.checked, sw.disabled], [false, false]);

  app._tg = view(on);
  sw.checked = true;
  replies['PUT /api/telegram/agents'] = { ok: false, status: 409, data: null };
  sw.fire('change', { target: sw });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1))), ['PUT', '/api/telegram/agents', { agents: true }]);
  assert.equal(sw.checked, false, '실패하면 저장된 값으로 되돌린다');

  replies['PUT /api/telegram/agents'] = { ok: true, status: 200, data: view({ ...on, homeAgents: true }) };
  sw.checked = true;
  sw.fire('change', { target: sw });
  await new Promise((r) => setImmediate(r));
  assert.equal(sw.checked, true);
});
