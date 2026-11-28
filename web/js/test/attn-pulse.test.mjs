import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONSTANTS, load, fakeClock } from './harness.mjs';

/**
 * `web/js/core/attn-pulse.js` — 알림 맥박 (PERF 5.3, FR-ACT-3 · D-65·D-66).
 *
 * CSS 무한 애니메이션은 Chrome 이 화면 주사율(초당 약 100)로 프레임을 만든다. `steps()` 도 줄이지 못한다(5.1 실험).
 * 그래서 맥박이 도는 동안만 규칙 하나를 두고, 낮은 주기의 타이머가 그 규칙의 opacity 를 바꾼다. 모양(2초 주기로
 * 사라졌다 돌아옴)은 그대로다.
 */
function setup({ reduced = false } = {}) {
  const clock = fakeClock();
  const mq = { matches: reduced, fns: [], addEventListener(_t, fn) { this.fns.push(fn) }, removeEventListener() {} };
  const head = [];
  let writes = 0;
  const document = {
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
    createElement: () => {
      const style = {};
      let op = '';
      Object.defineProperty(style, 'opacity', { get: () => op, set: (v) => { writes++; op = v } });
      const el = { id: '', textContent: '', sheet: { cssRules: [{ style }] }, remove() { head.splice(head.indexOf(el), 1) } };
      return el;
    },
    head: { appendChild: (el) => head.push(el) },
    body: { classList: { contains: () => false } },
  };
  const ctx = load(['core/i18n.js', 'i18n/ko.js', ...CONSTANTS, 'core/timer-hub.js', 'core/base/component.js', 'core/base/controller.js',
    'core/constants-attnpulse.js', 'core/attn-pulse.js'], {
    clock,
    globals: { document, matchMedia: () => mq },
    expose: ['AttnPulse', 'attnPulseOpacity', 'ATTN_PULSE_TICK_MS', 'ATTN_PULSE_MS', 'ATTN_PULSE_STYLE_ID', 'ATTN_PULSE_SEL'],
  });
  const app = { _attn: new Map() };
  const pulse = new ctx.AttnPulse(app);
  const rule = () => head[0] && head[0].sheet.cssRules[0].style;
  return { clock, ctx, app, pulse, head, mq, rule, writes: () => writes, resetWrites: () => { writes = 0 } };
}

test('모양: 2초 주기로 1 → 0 → 1 이다 (양 끝이 정지 표식과 같다, FR-ATP-7)', () => {
  const { ctx } = setup();
  const o = ctx.attnPulseOpacity;
  assert.equal(ctx.ATTN_PULSE_MS, 2000);
  assert.equal(o(0), 1);
  assert.equal(o(500), 0.5);
  assert.equal(o(1000), 0);
  assert.equal(o(1500), 0.5);
  assert.equal(o(2000), 1);
  assert.equal(o(4500), 0.5);
});

test('갱신은 초당 10회 이하다 (NFR-ACT-2)', () => {
  const { ctx } = setup();
  assert.ok(1000 / ctx.ATTN_PULSE_TICK_MS <= 10, '주기 ' + ctx.ATTN_PULSE_TICK_MS + ' ms');
});

test('알림이 없으면 규칙을 두지 않는다', async () => {
  const { clock, pulse, head } = setup();
  pulse.sync();
  await clock.advance(1000);
  assert.equal(head.length, 0);
});

test('알림이 있으면 규칙 하나를 두고, 겹을 합성 레이어로 올리고, 1초에 주기 수만큼만 바꾼다', async () => {
  const { clock, ctx, app, pulse, head, rule, writes, resetWrites } = setup();
  app._attn.set('t1', { reason: 'x' });
  pulse.sync();
  assert.equal(head.length, 1);
  assert.equal(head[0].id, ctx.ATTN_PULSE_STYLE_ID);
  assert.equal(head[0].textContent, ctx.ATTN_PULSE_SEL + '{opacity:1;will-change:opacity}');
  assert.equal(rule().opacity, '1', '켜자마자 맥박의 시작 모습이다');
  // TimerHub 는 immediate 로 한 번 돈 뒤 첫 주기 하나를 건너뛴다 — 안정된 뒤 1초를 잰다.
  await clock.advance(500);
  resetWrites();
  await clock.advance(1000);
  assert.equal(writes(), 1000 / ctx.ATTN_PULSE_TICK_MS);
  assert.equal(rule().opacity, '0.5', '1.5초 뒤는 돌아오는 중간이다');
  pulse.sync();
  assert.equal(head.length, 1, '두 번 불러도 규칙은 하나다');
});

test('알림이 걷히면 멎고 규칙을 지운다 — 합성 레이어도 놓는다', async () => {
  const { clock, app, pulse, head, writes, resetWrites } = setup();
  app._attn.set('t1', {});
  pulse.sync();
  await clock.advance(300);
  app._attn.clear();
  pulse.sync();
  assert.equal(head.length, 0);
  resetWrites();
  await clock.advance(1000);
  assert.equal(writes(), 0, '멎은 뒤에도 썼다');
});

test('움직임을 줄이면 돌지 않는다 (FR-ATP-5)', async () => {
  const { clock, app, pulse, head } = setup({ reduced: true });
  app._attn.set('t1', {});
  pulse.sync();
  await clock.advance(1000);
  assert.equal(head.length, 0);
});

test('움직임 줄이기가 켜지면 그 자리에서 멎는다', async () => {
  const { clock, app, pulse, head, mq } = setup();
  app._attn.set('t1', {});
  pulse.sync();
  await clock.advance(300);
  mq.matches = true;
  for (const fn of mq.fns) fn();
  assert.equal(head.length, 0);
});
