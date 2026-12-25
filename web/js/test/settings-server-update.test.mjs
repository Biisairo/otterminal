import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BASE, CONSTANTS, load } from './harness.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));

function el() {
  const on = {};
  const classes = new Set();
  return {
    textContent: '', hidden: false, disabled: false, checked: false, value: '',
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c), toggle: (c, v) => (v ? classes.add(c) : classes.delete(c)) },
    addEventListener: (t, fn) => { on[t] = fn },
    removeEventListener: () => {},
    fire: (t) => on[t] && on[t](),
  };
}

const IDS = ['srv-version', 'srv-version-row', 'srv-upd-row', 'srv-upd-state', 'srv-upd-check', 'srv-upd-install', 'srv-upd-again',
  'srv-upd-why', 'srv-restart-row', 'srv-restart-state', 'srv-restart', 'srv-restart-why'];

function setup({ confirm = true, reply = { ok: true, status: 202, data: {} } } = {}) {
  const dom = Object.fromEntries(IDS.map((id) => [id, el()]));
  const calls = [];
  const asked = [];
  const timers = [];
  const ctx = load([...CONSTANTS, ...BASE, 'core/settings-section.js', 'core/settings-server.js'], {
    expose: ['ServerSection'],
    globals: {
      t: (k, p) => k + (p ? JSON.stringify(p) : ''),
      document: { getElementById: (id) => dom[id] || null },
      statusRun: async (e, msgs, fn) => { const r = await fn(); if (!r || !r.ok) e.textContent = 'FAIL:' + msgs.fail; return !!(r && r.ok) },
      apiGet: async () => ({ ok: true, status: 200, data: null }),
      apiPost: async (p, b) => { calls.push([p, b]); return reply },
      TIMERS: { cancel: (id) => { timers[id] = null } },
      UIKit: { ask: async (o) => { asked.push(o.msg); return confirm } },
    },
  });
  const app = { _update: null, timers: { after: (ms, fn) => { timers.push({ ms, fn }); return timers.length - 1 } } };
  const srv = new ctx.ServerSection(app);
  srv.init();
  const show = (u) => { app._update = u; srv._updPaint() };
  return { dom, calls, asked, timers, show };
}

const view = (o = {}) => ({ enabled: true, current: 'v1.0.0', newer: false, failed: false,
  install: { ok: true }, restart: { ok: true, log: '/h/restart.log' }, ...o });

test('지금 판을 보인다. dev 는 개발 빌드라고 적는다', () => {
  const { dom, show } = setup();
  show(view());
  assert.equal(dom['srv-version'].textContent, 'v1.0.0');
  show(view({ current: 'dev' }));
  assert.equal(dom['srv-version'].textContent, 'srv.version_dev');
});

test('판 확인이 없는 서버에서는 행을 감춘다', () => {
  const { dom, show } = setup();
  show(null);
  for (const id of ['srv-version-row', 'srv-upd-row', 'srv-restart-row']) assert.equal(dom[id].hidden, true, id);
  show(view());
  for (const id of ['srv-version-row', 'srv-upd-row', 'srv-restart-row']) assert.equal(dom[id].hidden, false, id);
});

test('설치와 다시 시작을 모르는 서버에서는 그 단추만 감춘다', () => {
  const { dom, show } = setup();
  show(view({ install: undefined, restart: undefined }));
  assert.equal(dom['srv-upd-row'].hidden, false);
  assert.equal(dom['srv-upd-again'].hidden, true);
  assert.equal(dom['srv-upd-install'].hidden, true);
  assert.equal(dom['srv-restart-row'].hidden, true);
});

test('확인의 결과를 나눠 보인다', () => {
  const { dom, show } = setup();
  const text = (o) => { show(view(o)); return dom['srv-upd-state'].textContent };
  assert.equal(text({}), '');
  assert.match(text({ latest: 'v1.0.0' }), /^srv\.upd_latest/);
  assert.match(text({ latest: 'v1.2.0', newer: true }), /^srv\.upd_newer.*v1\.2\.0/);
  assert.match(text({ current: 'dev', latest: 'v1.2.0' }), /^srv\.upd_dev.*v1\.2\.0/);
  assert.match(text({ failed: true, error: '응답 500' }), /^srv\.upd_check_fail.*응답 500/);
  assert.equal(text({ checking: true, latest: 'v1.0.0' }), 'srv.upd_checking');
  assert.equal(text({ blocked: true }), 'srv.upd_blocked');
  assert.equal(dom['srv-upd-check'].disabled, true);
});

test('업데이트 단추는 새 판이 있거나 dev 일 때만 보이고, 다시 받기는 늘 켠다', () => {
  const { dom, show } = setup();
  const shown = (o) => { show(view(o)); return !dom['srv-upd-install'].hidden };
  assert.equal(shown({ latest: 'v1.0.0' }), false);
  assert.equal(dom['srv-upd-again'].disabled, false);
  assert.equal(shown({ latest: 'v1.2.0', newer: true }), true);
  assert.match(dom['srv-upd-install'].textContent, /srv\.upd_install.*v1\.2\.0/);
  assert.equal(shown({ current: 'dev', latest: 'v1.2.0' }), true);
  assert.equal(shown({ latest: 'v1.2.0', newer: true, install: { ok: true, installed: 'v1.2.0' } }), false);
  assert.match(dom['srv-upd-state'].textContent, /srv\.upd_installed.*v1\.2\.0/);
});

test('바꿀 수 없으면 단추를 끄고 이유를 보인다', () => {
  const { dom, show } = setup();
  for (const reason of ['build_dir', 'no_asset', 'not_writable', 'appimage_unknown']) {
    show(view({ latest: 'v1.2.0', newer: true, install: { ok: false, reason } }));
    assert.equal(dom['srv-upd-install'].disabled, true, reason);
    assert.equal(dom['srv-upd-again'].disabled, true, reason);
    assert.equal(dom['srv-upd-why'].hidden, false, reason);
    assert.match(dom['srv-upd-why'].textContent, /^srv\.why_/, reason);
  }
  show(view());
  assert.equal(dom['srv-upd-why'].hidden, true);
});

test('확인은 묻지 않고 보내고, 설치는 물은 뒤에만 보낸다', async () => {
  const yes = setup();
  yes.show(view({ latest: 'v1.2.0', newer: true }));
  await yes.dom['srv-upd-check'].fire('click');
  assert.equal(yes.asked.length, 0);
  await yes.dom['srv-upd-install'].fire('click');
  await yes.dom['srv-upd-again'].fire('click');
  assert.equal(yes.asked.length, 2);
  assert.deepEqual(plain(yes.calls), [['/api/update/check', {}], ['/api/update/install', {}], ['/api/update/install', {}]]);
  const no = setup({ confirm: false });
  no.show(view({ latest: 'v1.2.0', newer: true }));
  await no.dom['srv-upd-install'].fire('click');
  await no.dom['srv-restart'].fire('click');
  assert.equal(no.calls.length, 0);
});

test('설치하는 동안 단추를 모두 끄고, 실패하면 이유를 보인다', () => {
  const { dom, show } = setup();
  show(view({ latest: 'v1.2.0', newer: true, install: { ok: true, busy: true } }));
  assert.equal(dom['srv-upd-state'].textContent, 'srv.upd_installing');
  for (const id of ['srv-upd-check', 'srv-upd-install', 'srv-upd-again', 'srv-restart']) assert.equal(dom[id].disabled, true, id);
  show(view({ latest: 'v1.2.0', newer: true, install: { ok: true, error: '해시' } }));
  assert.match(dom['srv-upd-state'].textContent, /srv\.upd_install_fail.*해시/);
  assert.equal(dom['srv-upd-state'].classList.contains('err'), true);
  assert.equal(dom['srv-upd-again'].disabled, false);
});

test('다시 시작: 새 서버에 이어지면 끝났다고 보이고 기다림을 걷는다', async () => {
  const { dom, calls, timers, show } = setup();
  show(view());
  await dom['srv-restart'].fire('click');
  assert.deepEqual(plain(calls), [['/api/server/restart', {}]]);
  show(view({ restart: { ok: true, busy: true, log: '/h/restart.log' } }));
  assert.equal(dom['srv-restart-state'].textContent, 'srv.restarting');
  assert.equal(dom['srv-restart'].disabled, true);
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 30000);
  show(view({ restart: { ok: true, busy: true, log: '/h/restart.log' } }));
  assert.equal(timers.length, 1);
  show(view());
  assert.equal(dom['srv-restart-state'].textContent, 'srv.restarted');
  assert.equal(timers[0], null);
});

test('다시 시작: 30초 안에 이어지지 않으면 로그의 자리를 알린다', () => {
  const { dom, timers, show } = setup();
  show(view({ restart: { ok: true, busy: true, log: '/h/restart.log' } }));
  timers[0].fn();
  assert.match(dom['srv-restart-state'].textContent, /srv\.restart_late.*\/h\/restart\.log/);
  assert.equal(dom['srv-restart-state'].classList.contains('err'), true);
});

test('다시 시작: 옛 서버가 실패를 알리면 이유와 로그를 보인다', () => {
  const { dom, show } = setup();
  show(view({ restart: { ok: true, error: 'fork', log: '/h/restart.log' } }));
  assert.match(dom['srv-restart-state'].textContent, /srv\.restart_fail.*fork.*\/h\/restart\.log/);
  assert.equal(dom['srv-restart'].disabled, false);
});

test('다시 시작할 수 없는 서비스면 끄고 이유를 보인다', () => {
  const { dom, show } = setup();
  for (const reason of ['kills_daemon', 'supervisor_unknown']) {
    show(view({ restart: { ok: false, reason, log: '' } }));
    assert.equal(dom['srv-restart'].disabled, true);
    assert.equal(dom['srv-restart-why'].hidden, false);
    assert.match(dom['srv-restart-why'].textContent, /^srv\.why_/);
  }
});

test('거절된 요청은 그 자리에 알린다', async () => {
  const { dom, show } = setup({ reply: { ok: false, status: 409, data: null } });
  show(view());
  await dom['srv-restart'].fire('click');
  assert.equal(dom['srv-restart-state'].textContent, 'FAIL:srv.restart_ask_fail');
  await dom['srv-upd-check'].fire('click');
  assert.equal(dom['srv-upd-state'].textContent, 'FAIL:srv.upd_ask_fail');
});
