import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AGENTS, BASE, PANELS, controllers, load } from './harness.mjs';

function el(tag) {
  const cls = new Set();
  const e = {
    tagName: tag, children: [], parentNode: null, dataset: {}, listeners: {}, attrs: {}, _text: '',
    classList: {
      add: (...c) => c.forEach((x) => cls.add(x)),
      remove: (...c) => c.forEach((x) => cls.delete(x)),
      contains: (c) => cls.has(c),
      toggle: (c, on) => { const v = on === undefined ? !cls.has(c) : !!on; if (v) cls.add(c); else cls.delete(c); return v },
    },
    get className() { return [...cls].join(' ') },
    set className(v) { cls.clear(); for (const c of String(v).split(' ').filter(Boolean)) cls.add(c) },
    get textContent() { return this._text + this.children.map((c) => c.textContent).join('') },
    set textContent(v) { this._text = String(v); this.children = [] },
    get title() { return this.attrs.title },
    set title(v) { this.attrs.title = String(v) },
    removeAttribute(k) { delete this.attrs[k] },
    setAttribute(k, v) { this.attrs[k] = String(v) },
    appendChild(c) { return this.insertBefore(c, null) },
    append(...cs) { for (const c of cs) this.appendChild(c) },
    replaceChildren(...cs) { for (const c of this.children) c.parentNode = null; this.children = []; this._text = ''; this.append(...cs) },
    insertBefore(c, at) {
      if (c.parentNode) c.parentNode.removeChild(c);
      const i = at ? this.children.indexOf(at) : -1;
      if (i < 0) this.children.push(c); else this.children.splice(i, 0, c);
      c.parentNode = this;
      return c;
    },
    removeChild(c) { this.children.splice(this.children.indexOf(c), 1); c.parentNode = null; return c },
    addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn) },
  };
  return e;
}

function setup() {
  const attn = new Set();
  const ctx = load([...BASE, 'ui/repaint.js', ...PANELS, 'core/helpers.js', ...AGENTS], {
    expose: ['reconcileList'],
    globals: {
      App: class {},
      document: { createElement: el, addEventListener() {}, body: { classList: { contains: () => false } } },
      ACTIVITY_STATE: { ENDED: 'ended', WORKING: 'working', DONE: 'done', WAITING: 'waiting', IDLE: 'idle' },
      AGENT_STATE_FAILED: 'failed', AGENT_STATE_ICON: { working: 'dot', done: 'check', waiting: 'more-horizontal', idle: 'circle' },
      AGENT_STATE_LABEL: { working: 'working', done: 'done' },
      UIKit: { iconHTML: (n) => '<i:' + n + '>', icon: () => el('svg') },
      t: (k) => k,
    },
  });
  const app = controllers(ctx, new ctx.App());
  app.attn = { attnHas: (id) => attn.has(id), _agFocusedTool: () => null, jumpToTool() {} };
  app.tool = { life: { _toolName: (_id, n) => n } };
  return { ctx, app, attn };
}

const LOC = { win: { name: 'w1' }, tab: { name: 'agent-a' } };

test('TC-ACI-1 update 가 true 면 같은 요소를 두고 근거만 바꾼다 (FR-ACI-1)', () => {
  const { ctx } = setup();
  const box = el('div');
  let built = 0, updated = 0;
  const opts = (upd) => ({
    key: (i) => i.id, sig: (i) => i.v,
    build: (i) => { built++; const d = el('div'); d.v = i.v; return d },
    ...(upd ? { update: upd } : {}),
  });
  const o = opts((d, i) => { updated++; d.v = i.v; return true });
  ctx.reconcileList(box, [{ id: 'a', v: '1' }], o);
  const a0 = box.children[0];
  ctx.reconcileList(box, [{ id: 'a', v: '2' }], o);
  assert.equal(box.children[0], a0);
  assert.equal(a0.v, '2');
  assert.equal(a0.dataset.rsig, '2');
  assert.equal(built, 1);
  assert.equal(updated, 1);
  ctx.reconcileList(box, [{ id: 'a', v: '2' }], o);
  assert.equal(updated, 1, '근거가 같으면 update 도 부르지 않는다');
});

test('TC-ACI-1 update 가 false 거나 없으면 지금처럼 새로 만든다 (FR-ACI-1·2)', () => {
  const { ctx } = setup();
  for (const upd of [() => false, null]) {
    const box = el('div');
    const o = { key: (i) => i.id, sig: (i) => i.v, build: () => el('div'), ...(upd ? { update: upd } : {}) };
    ctx.reconcileList(box, [{ id: 'a', v: '1' }], o);
    const a0 = box.children[0];
    ctx.reconcileList(box, [{ id: 'a', v: '2' }], o);
    assert.notEqual(box.children[0], a0);
    assert.equal(box.children[0].dataset.rsig, '2');
  }
});

test('TC-ACI-2 카드를 다시 채우면 같은 요소에 새 값이 선다 (FR-ACI-3·4·5)', () => {
  const { app, attn } = setup();
  const panel = el('div');
  const card = app.agents._agCardEl(panel, 'tA', { state: 'working', tool: 'Read', detail: 'a.ts' }, LOC);
  const clicks = card.listeners.click.length;
  card.classList.add('dragging');
  assert.match(card.textContent, /Read/);
  assert.equal(card.classList.contains('attn'), false);

  attn.add('tA');
  app.agents._agCardFill(card, 'tA', { state: 'working', tool: 'Grep', detail: 'b.ts' }, LOC);
  assert.match(card.textContent, /Grep/);
  assert.match(card.textContent, /b\.ts/);
  assert.doesNotMatch(card.textContent, /Read/);
  assert.equal(card.classList.contains('attn'), true);
  assert.equal(card.classList.contains('dragging'), true, '끌기 표식은 남는다');
  assert.equal(card.listeners.click.length, clicks, '리스너를 다시 달지 않는다');
  assert.equal(card.title, 'working · Grep');

  attn.delete('tA');
  app.agents._agCardFill(card, 'tA', {}, LOC);
  assert.equal(card.classList.contains('attn'), false);
  assert.equal(card.title, undefined, '상태가 없으면 title 도 없다');
});

test('V-AIN-3 중단된 카드는 상태 글과 툴팁이 중단을 말한다 (FR-AIN-11)', () => {
  const { app } = setup();
  const card = el('div');
  app.agents._agCardFill(card, 't1', { state: 'idle', interrupt: 'user' }, LOC);
  assert.match(card.title, /activity\.interrupted_user/);
  assert.match(card.textContent, /activity\.interrupted_user/);
  app.agents._agCardFill(card, 't1', { state: 'idle', interrupt: 'system' }, LOC);
  assert.match(card.title, /activity\.interrupted$/);
  app.agents._agCardFill(card, 't1', { state: 'done' }, LOC);
  assert.doesNotMatch(card.title, /interrupted/);
});
