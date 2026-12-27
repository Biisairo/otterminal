import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BASE, TOOL, controllers, load } from './harness.mjs';

/**
 * OPTIMIZE_REFACTOR_SRS FR-OPT-11-7 (FEC-33): 검색은 키 입력마다 계산 스타일을 읽지 않는다 —
 * 장식은 테마를 바꾼 뒤 첫 찾기에서 한 번 계산된다(`searchDecor`).
 */
test('doSearch 세 번에 getComputedStyle 0회 — 테마가 계산해 둔 장식을 쓴다', () => {
  let reads = 0;
  const input = { value: 'foo' }, count = { textContent: '' };
  const seen = [];
  const ctx = load([...BASE, ...TOOL], {
    globals: {
      App: function App() {}, TIMERS: { disposeOwner() {} },
      document: { getElementById: (id) => (id === 'search-input' ? input : count), documentElement: {} },
      getComputedStyle: () => { reads++; return { getPropertyValue: () => '#000000' } },
      hexToRgba: (h, a) => h + '/' + a,
      searchDecor: { matchBackground: 'mb', matchBorder: 'b', activeMatchBackground: 'amb', activeMatchBorder: 'ab' },
      SEARCH_NONE: 'none', SEARCH_BAD_REGEX: 'bad',
    },
  });
  const a = controllers(ctx, new ctx.App());
  const term = { search: { findNext: (q, o) => { seen.push(o.decorations); return true } }, _searchSub: null };
  a.tool.search.focusedTerminal = () => term;
  a.tool.search._searchOpt = () => false;          // REFACTOR3_FE_APPCTL_SRS 9j: 부품 `ToolSearch` 의 것이다
  a.tool.search._searchBindResults = () => {};
  for (let i = 0; i < 3; i++) a.tool.search.doSearch('next');
  assert.equal(reads, 0);
  assert.equal(seen.length, 3);
  assert.equal(seen[0].matchBackground, 'mb');
});

test('FR-UQF-27: 모든 테마에서 일치 배경 위의 글자 대비가 4.5 이상이다', () => {
  const ctx = load(['core/i18n.js', 'i18n/ko.js', 'core/contrast.js', 'ui/themes.js', 'core/theme-vars.js', ...BASE, 'core/screens.js', 'core/tool-search.js', 'core/tool-search-bar.js'], { globals: { TOPTS: {} }, expose: ['THEMES', 'searchDecorOf', 'contrastRatio'] });
  let n = 0;
  for (const [name, th] of Object.entries(ctx.THEMES)) {
    const term = th.terminal;
    if (ctx.contrastRatio(term.foreground, term.background) < 5.5) continue;
    const d = ctx.searchDecorOf({ '--accent': th.ui.accent, '--accent-border': th.ui.accent, '--danger': th.ui.danger }, term);
    for (const c of [d.matchBackground, d.activeMatchBackground]) {
      assert.match(c, /^#[0-9a-f]{6}$/i);
      assert.ok(ctx.contrastRatio(term.foreground, c) >= 4.5, name + ' ' + c);
    }
    n++;
  }
  assert.ok(n > 0);
});
