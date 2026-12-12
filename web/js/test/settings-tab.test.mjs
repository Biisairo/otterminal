import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BASE, CONSTANTS, HELPERS, load } from './harness.mjs';

const tail = ['core/settings-schema.js', 'core/settings-defaults.js', ...CONSTANTS, ...HELPERS, ...BASE, 'core/settings-tab.js'];
const ko = () => load(['core/i18n.js', 'i18n/ko.js', 'i18n/settings.ko.js', ...tail]);
const en = () => {
  const c = load(['core/i18n.js', 'i18n/ko.js', 'i18n/en.js', 'i18n/settings.ko.js', 'i18n/settings.en.js', ...tail], { expose: ['I18N'] });
  c.I18N.locale = 'en';
  return c;
};

test('TC-STB-9: 설정 탭의 이름은 화면 언어의 설정이고, 사람이 바꾼 이름은 그대로다', () => {
  assert.equal(ko().tabName({ id: 's', type: 'settings', name: 'Settings' }, new Map()), '설정');
  assert.equal(en().tabName({ id: 's', type: 'settings', name: '설정' }, new Map()), 'Settings');
  assert.equal(ko().tabName({ id: 's', type: 'settings', name: 'cfg', nameSource: 'manual' }, new Map()), 'cfg');
  assert.equal(ko().tabNameSource({ id: 's', type: 'settings', name: '설정' }), 'manual');
});

test('TC-STB-9: clean 은 도구 없는 설정 탭을 남긴다', () => {
  const c = ko();
  const pane = { type: 'pane', id: 'p', activeTab: 's', tabs: [{ id: 's', type: 'settings', name: '설정' }] };
  assert.equal(c.clean(pane, new Set()), pane);
  assert.equal(pane.tabs.length, 1);
});

test('TC-STB-2 (FR-STB-3): 설정 탭이 둘 이상이면 창 배치 순서의 첫 것만 남긴다', () => {
  const c = ko();
  const st = (id) => ({ id, type: 'settings', name: '설정' });
  const term = (id) => ({ id, type: 'terminal', toolId: 'k' + id });
  const wins = [
    { id: 'a', layout: { type: 'split', children: [{ type: 'pane', id: 'pa', tabs: [term('t1'), st('s1')] }, { type: 'pane', id: 'pb', tabs: [st('s2')] }] } },
    { id: 'b', layout: { type: 'pane', id: 'pc', tabs: [st('s3'), term('t2')] } },
  ];
  assert.equal(c.settingsTabsDedupe(wins), 2);
  const left = [];
  for (const w of wins) for (const p of c.panesOf(w.layout)) for (const t of p.tabs) left.push(t.id);
  assert.deepEqual(left, ['t1', 's1', 't2']);
  assert.equal(c.settingsTabsDedupe(wins), 0);
  assert.equal(c.settingsTabsDedupe([]), 0);
});

test('TC-STD-1 (unit): 수정됨은 스키마 기본값과 지금 값이 다를 때만이다', () => {
  const c = ko();
  assert.equal(c.settingModified('confirmLeave', false), false);
  assert.equal(c.settingModified('confirmLeave', true), true);
  assert.equal(c.settingModified('confirmLeave', undefined), false);
  assert.equal(c.settingModified('termFontFamily', ''), false);
  assert.equal(c.settingModified('termFontFamily', 'Menlo'), true);
  assert.equal(c.settingModified('termFontSize', 14), false);
  assert.equal(c.settingModified('termFontSize', 15), true);
  assert.equal(c.settingModified('noSuchKey', 1), false);
});

test('TC-STB-20: 새 문구가 ko·en 사전에 있다', () => {
  const k = ko(), e = en();
  for (const key of ['core.settings_tab', 'settings.search_empty', 'settings.modified', 'settings.reset_default', 'settings.elsewhere', 'settings.close_dirty']) {
    assert.notEqual(k.t(key), key, 'ko ' + key);
    assert.notEqual(e.t(key), key, 'en ' + key);
  }
  assert.equal(k.t('settings.search_empty'), '맞는 설정이 없습니다');
  assert.equal(k.t('settings.modified'), '수정됨');
  assert.equal(k.t('settings.reset_default'), '기본값으로');
});
