import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BASE, load } from './harness.mjs';

/**
 * OPTIMIZE_REFACTOR_SRS FR-OPT-5-2 — 설정 저장 파이프라인의 남은 두 갈래.
 *
 *   ① 비행이 던져도 다음 저장은 새 비행이다 (`_settingsChain` 이 거부된 약속으로 남지 않는다).
 *   ② FEC-M3: 방송의 `origin` 이 이 창이면 GET 을 건너뛴다. 없으면(옛 서버) 종전대로 받는다.
 */
function setup() {
  const calls = { put: [], body: [], get: 0 };
  let putImpl = async () => ({ ok: true });
  const state = { n: 1, m: 1 };
  const ctx = load([...BASE, 'core/state-registry.js', 'core/settings-sync.js', 'core/settings-apply.js'], {
    expose: ['SettingsApply'],
    globals: {
      App: function App() {}, TIMERS: { disposeOwner() {} },
      SETTINGS_SCHEMA: [{ key: 'n' }, { key: 'm' }],
      SETTINGS_ACCESS: { n: { get: () => state.n }, m: { get: () => state.m } },
      SETTINGS_SAVE_FAIL: 'fail',
      apiPut: (path, body) => { calls.put.push(path); calls.body.push({ ...body }); return putImpl(path, body) },
      apiGet: async () => { calls.get++; return { ok: true, text: '{}', data: {} } },
    },
  });
  const app = new ctx.App();
  // REFACTOR3_FE_APPCTL_SRS 9a: 저장·복원은 `SettingsApply`(`settings.apply`) 다.
  app.settings = { apply: new ctx.SettingsApply(app) };
  app.clientId = 'c-self';
  app.wsSync = {};
  app.wsSync._restoreBegin = () => 1;
  app.wsSync._restoreLive = () => true;
  app.wsSync._restoreEnd = () => {};
  app.settings.apply._settingsApply = () => {};
  app.settings.apply._settingsSync();
  return { app, calls, state, setPut: (f) => { putImpl = f } };
}

test('saveSettings: 비행이 던져도 다음 저장은 새 비행으로 나간다', async () => {
  const { app, calls, state, setPut } = setup();
  state.n = 2;
  setPut(async () => { throw new Error('boom') });
  await assert.rejects(app.settings.apply.saveSettings(), /boom/);
  setPut(async () => ({ ok: true }));
  assert.equal(await app.settings.apply.saveSettings(), true);
  assert.equal(calls.put.length, 2);
  assert.equal(app.settings.apply._settingsLocalPending(), false);
});

test('saveSettings: PUT 은 clientId 를 싣는다', async () => {
  const { app, calls, state } = setup();
  state.n = 2;
  await app.settings.apply.saveSettings();
  assert.deepEqual([...calls.put], ['/api/settings?merge=1&clientId=c-self']);
});

test('FR-UQF-140: 서버의 값과 달라진 키만 보내고, 달라진 것이 없으면 보내지 않으며, 실패한 키는 다음에 다시 보낸다', async () => {
  const { app, calls, state, setPut } = setup();
  const save = () => app.settings.apply.saveSettings();
  assert.equal(await save(), true);
  assert.deepEqual(calls.body, []);
  state.n = 2;
  setPut(async () => ({ ok: false }));
  assert.equal(await save(), false);
  setPut(async () => ({ ok: true }));
  state.m = 5;
  assert.equal(await save(), true);
  assert.equal(await save(), true);
  assert.deepEqual(calls.body, [{ n: 2 }, { n: 2, m: 5 }]);
});

