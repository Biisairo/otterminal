import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { CONSTANTS, fakeClock, load, TERM_PANE } from './harness.mjs';

/**
 * WEB_BRAND_ART_SRS — 웹 UI 의 수달 그림.
 *
 *   묶음 A 공용 그림 자리(.ui-empty-center.ui-empty-art::before)
 *   묶음 M 메인 화면의 빈 자리 셋은 otter-04
 *   묶음 P 패널의 빈 자리는 otter-face
 *   묶음 T 연결 끊김은 미리 읽어 둔 otter-14-red
 *   묶음 N otter-02 는 웹에 없고, 그림 자리는 셋뿐이다
 */

const REPO = join(new URL('..', import.meta.url).pathname, '..', '..');
const read = (rel) => readFileSync(join(REPO, rel), 'utf8');
const MAIN_EMPTY = ['slot-empty-hint', 'ed-empty', 'chat-window-empty'];

/** CSS 의 규칙(선택자 → 선언 본문)을 주석을 걷고 모은다. 중첩 규칙(@media)은 이 검사가 보는 자리에 없다. */
function rules(css) {
  const out = [];
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of src.matchAll(/([^{}]+)\{([^{}]*)\}/g)) out.push({ sel: m[1].trim(), body: m[2] });
  return out;
}

const webCss = () => readdirSync(join(REPO, 'web')).filter((f) => f.endsWith('.css'))
  .map((f) => ({ f, rules: rules(read('web/' + f)) }));

/** 선택자 목록에 sel 이 그대로 든 규칙들의 선언 본문. */
function bodyOf(sel) {
  const hit = [];
  for (const { rules: rs } of webCss()) for (const r of rs) if (r.sel.split(',').map((s) => s.trim()).includes(sel)) hit.push(r.body);
  return hit.join(';');
}

const prop = (body, name) => {
  const m = body.match(new RegExp('(?:^|;|\\s)' + name.replace(/-/g, '\\-') + '\\s*:\\s*([^;]+)'));
  return m ? m[1].trim() : null;
};

function jsFiles(dir = join(REPO, 'web/js')) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'test' && e.name !== 'vendor') out.push(...jsFiles(p)) }
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

test('TC-WBA-1: 공용 그림 자리는 --art·--art-w·--art-ar 을 읽어 의사 요소로 그린다', () => {
  const body = bodyOf('.ui-empty-center.ui-empty-art::before');
  assert.ok(body, '.ui-empty-center.ui-empty-art::before 규칙이 없다');
  for (const v of ['--art', '--art-w', '--art-ar']) assert.match(body, new RegExp('var\\(' + v + '[,)]'), v);
  assert.match(body, /content\s*:\s*''/);
});

test('TC-WBA-2: 메인 화면의 빈 자리 셋은 otter-04 이고 폭은 --art-main-w 하나다', () => {
  for (const c of MAIN_EMPTY) {
    const body = bodyOf('.' + c);
    assert.equal(prop(body, '--art'), 'url(assets/brand/otter-04.svg)', c);
    assert.equal(prop(body, '--art-w'), 'var(--art-main-w)', c);
    assert.ok(prop(body, '--art-ar'), c + ' 의 --art-ar');
  }
  const root = webCss().flatMap((x) => x.rules).filter((r) => r.sel === ':root').map((r) => r.body).join(';');
  assert.ok(prop(root, '--art-main-w'), '--art-main-w 가 :root 에 없다');
});

test('TC-WBA-2: 세 자리를 만드는 JS 가 ui-empty-art 를 붙인다', () => {
  const src = jsFiles().map((f) => readFileSync(f, 'utf8')).join('\n');
  for (const c of MAIN_EMPTY) {
    assert.match(src, new RegExp("'ui-empty ui-empty-center ui-empty-art " + c + "'"), c);
  }
});

test('TC-WBA-3: 패널의 빈 구역은 otter-face 를 가운데에 보인다', () => {
  const before = bodyOf('.ag-sec-empty::before');
  assert.match(before, /url\(assets\/brand\/otter-face\.svg\)/);
  assert.match(before, /content\s*:\s*''/);
  assert.equal(prop(bodyOf('.ag-sec-empty'), 'text-align'), 'center');
});

/** 만든 원소를 모두 기억하는 문서 대역. 오버레이의 자식은 replaceChildren 이 받은 것이다. */
function termPane() {
  const made = [];
  const mk = (tag) => {
    const el = {
      tagName: String(tag).toUpperCase(), className: '', textContent: '', src: '', alt: '', dataset: {}, style: {},
      attrs: {}, kids: [],
      classList: { add() {}, remove() {}, contains: () => false, toggle() {} },
      setAttribute(k, v) { el.attrs[k] = String(v) },
      getAttribute: (k) => (k in el.attrs ? el.attrs[k] : null),
      appendChild(c) { el.kids.push(c); return c },
      replaceChildren(...cs) { el.kids = cs },
      querySelector: () => null,
      addEventListener() {}, removeEventListener() {}, remove() {},
    };
    made.push(el);
    return el;
  };
  const document = {
    hidden: false, addEventListener() {}, removeEventListener() {},
    createElement: mk, body: { classList: { contains: () => false } },
  };
  const ctx = load(['core/i18n.js', 'i18n/ko.js', ...CONSTANTS, 'core/timer-hub.js', 'ui/clipboard.js', 'ui/term-clipboard.js', ...TERM_PANE], {
    clock: fakeClock(), globals: { document, UIKit: { button: () => mk('button') } },
    expose: ['TerminalTool', 'TERM_LOST_ART'],
  });
  ctx.app = { isMobile: false, focus: { owner: { resizeCheck: () => true } } };
  return { ctx, made, mk };
}

function overlayOf(p, mk) {
  const ov = mk('div');
  p.el.querySelector = (s) => (s === '.tp-overlay' ? ov : null);
  p._scheduleReconnect = () => {};
  return ov;
}

test('TC-WBA-5: TERM_LOST_ART 는 otter-14-red 이고 파일이 있다', () => {
  const { ctx } = termPane();
  assert.equal(ctx.TERM_LOST_ART, 'assets/brand/otter-14-red.svg');
  assert.ok(existsSync(join(REPO, 'web', ctx.TERM_LOST_ART)));
});

test('TC-WBA-5: 끊기기 전(칸을 만들 때) 그림을 한 번만 미리 읽는다', () => {
  const { ctx, made } = termPane();
  new ctx.TerminalTool('t1', 'tool');
  assert.equal(made.filter((e) => e.src === ctx.TERM_LOST_ART).length, 1, '미리 읽은 그림이 하나여야 한다');
  new ctx.TerminalTool('t2', 'tool');
  assert.equal(made.filter((e) => e.src === ctx.TERM_LOST_ART).length, 1, '두 번째 칸이 다시 읽었다');
});

for (const kind of ['close', 'error']) {
  test('TC-WBA-4: 연결 끊김(' + kind + ')은 제목 위에 장식 그림을 둔다', () => {
    const { ctx, mk } = termPane();
    const p = new ctx.TerminalTool('t1', 'tool');
    const ov = overlayOf(p, mk);
    p._wsLost(kind);
    const [art, title] = ov.kids;
    assert.equal(art.className, 'tp-ov-art');
    assert.equal(art.src, ctx.TERM_LOST_ART);
    assert.equal(art.alt, '');
    assert.equal(art.getAttribute('aria-hidden'), 'true');
    assert.equal(title.className, 'tp-ov-title');
  });
}

test('TC-WBA-4: 다시 읽기 오버레이에는 그림이 없다', () => {
  const { ctx, mk } = termPane();
  const p = new ctx.TerminalTool('t1', 'tool');
  const ov = overlayOf(p, mk);
  p._sock = { want: true, reset() {} };
  p.connect = () => {};
  p._resetDecoderIfNoResume = () => {};
  p.reconnectNow();
  assert.equal(ov.kids[0].className, 'tp-ov-title');
  assert.ok(!ov.kids.some((k) => k.className === 'tp-ov-art'));
});

test('TC-WBA-4: 도구 종료 오버레이에는 그림이 없다', () => {
  const src = read('web/js/ui/term-pane.js');
  const call = src.match(/this\._showOverlay\(TERM_EXITED_TITLE[\s\S]*?\]\)/);
  assert.ok(call, '종료 오버레이 호출을 찾지 못했다');
  assert.doesNotMatch(call[0], /TERM_LOST_ART/);
});

test('TC-WBA-6: 프로필 카드의 아바타는 otter-14 이고 장식이다', () => {
  const html = read('web/index.html');
  const panel = html.slice(html.indexOf('id="panel-profile"'), html.indexOf('id="panel-display"'));
  const at = panel.indexOf('class="pf-card"');
  assert.ok(at >= 0, '프로필 패널에 .pf-card 가 없다');
  assert.ok(at < panel.indexOf('id="pf-name"'), '카드가 맨 위가 아니다');
  const card = panel.slice(at, panel.indexOf('id="pf-name"'));
  const img = card.match(/<img [^>]*>/);
  assert.ok(img, '아바타가 없다');
  assert.match(img[0], /src="assets\/brand\/otter-14\.svg"/);
  assert.match(img[0], /alt=""/);
  assert.match(img[0], /aria-hidden="true"/);
  assert.match(card, /id="pf-card-name"/);
  assert.match(card, /id="pf-card-tag"/);
});

test('TC-WBA-7: 웹은 otter-02 를 가리키지 않는다', () => {
  const files = ['web/index.html', ...webCss().map((x) => 'web/' + x.f)].map((f) => [f, read(f)]);
  for (const f of jsFiles()) files.push([f, readFileSync(f, 'utf8')]);
  for (const [f, s] of files) assert.doesNotMatch(s, /otter-02/, f);
});

test('TC-WBA-8: ui-empty-art 를 붙이는 자리는 세 클래스뿐이다', () => {
  for (const f of jsFiles()) {
    for (const m of readFileSync(f, 'utf8').matchAll(/ui-empty-art[^'"\n]*/g)) {
      const rest = m[0].replace('ui-empty-art', '').trim();
      assert.ok(MAIN_EMPTY.includes(rest), f + ': ' + m[0]);
    }
  }
});

test('TC-WBA-9: 그림이 가리키는 assets/brand 파일이 전부 있다', () => {
  const refs = new Set();
  const srcs = [read('web/index.html'), ...webCss().map((x) => read('web/' + x.f)), ...jsFiles().map((f) => readFileSync(f, 'utf8'))];
  for (const s of srcs) for (const m of s.matchAll(/assets\/brand\/[a-z0-9-]+\.svg/g)) refs.add(m[0]);
  assert.ok(refs.size >= 5);
  for (const r of refs) assert.ok(existsSync(join(REPO, 'web', r)), r);
});
