import { Page } from '@playwright/test';

import { test, expect, waitForInit, nextFrames, makeCopyFx, gitFixture, cleanGitFixture, openGit, clickGitView } from './fixtures';
import { tmpPath } from './osenv';

const FIXTURES = tmpPath('otter-uxs-fx-' + process.pid);
test.beforeAll(() => { gitFixture(FIXTURES); });
test.afterAll(() => { cleanGitFixture(FIXTURES); });
const copyFx = makeCopyFx(FIXTURES);

// UIUX_SWEEP_SRS §4 — 전수 조사에서 찾은 결함의 회귀 시험 (V-UXS-*).

/** 보이는 글에서 두 한글 음절 사이의 줄바꿈 자리를 모은다 (FR-UXS-1). */
async function koMidwordBreaks(page: Page, root: string) {
  return page.evaluate((sel) => {
    const H = /[가-힣]/;
    const out: string[] = [];
    const host = document.querySelector(sel);
    if (!host) return ['(없음) ' + sel];
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const s = n.textContent || '';
      if (!H.test(s)) continue;
      const el = n.parentElement as HTMLElement;
      if (!el || el.getClientRects().length === 0) continue;
      let prev = -1;
      for (let i = 0; i < s.length; i++) {
        range.setStart(n, i); range.setEnd(n, i + 1);
        const q = range.getClientRects()[0];
        if (!q) continue;
        const top = Math.round(q.top);
        if (prev >= 0 && top > prev + 2 && H.test(s[i - 1]) && H.test(s[i])) out.push(s.slice(Math.max(0, i - 5), i) + '|' + s.slice(i, i + 5));
        prev = top;
      }
    }
    return out;
  }, root);
}

async function putSettings(page: Page, patch: Record<string, unknown>) {
  await page.evaluate(async (p) => {
    const cur = await (await fetch('/api/settings')).json();
    await fetch('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...cur, ...p }) });
  }, patch);
}

const keybar = (page: Page) => page.evaluate(async () => (await (await fetch('/api/settings')).json()).keybar || {});

async function openSettings(page: Page, tab: string) {
  await page.click('#settings-btn');
  await expect(page.locator('#modal-overlay')).toHaveClass(/open/, { timeout: 10000 });
  await page.click('.mtab[data-tab="' + tab + '"]');
  await expect(page.locator('.mtab[data-tab="' + tab + '"]')).toHaveClass(/active/);
}

test.describe('묶음 A — 한국어 글자', () => {
  test('V-UXS-1 (FR-UXS-1): 설정 안내문이 낱말 중간에서 줄을 바꾸지 않는다', async ({ page }) => {
    await waitForInit(page, { mode: 'desktop', viewport: { width: 768, height: 720 } });
    for (const tab of ['terminal', 'sandbox', 'backup', 'shortcuts', 'polling']) {
      await openSettings(page, tab);
      await nextFrames(page, 2);
      expect(await koMidwordBreaks(page, '#panel-' + tab), tab).toEqual([]);
      await page.keyboard.press('Escape');
    }
  });

  test('V-UXS-1 (FR-UXS-1): 띄어쓰기 없는 긴 글도 칸을 넘치지 않는다', async ({ page }) => {
    await waitForInit(page, { mode: 'desktop', viewport: { width: 768, height: 720 } });
    const r = await page.evaluate(() => {
      const d = document.createElement('div');
      d.className = 'ds-hint';
      d.style.width = '120px';
      d.textContent = '아주아주긴낱말이띄어쓰기없이이어지는경우 https://example.com/a/very/long/path/that/never/breaks';
      document.body.appendChild(d);
      const ok = d.scrollWidth <= d.clientWidth + 1;
      d.remove();
      return ok;
    });
    expect(r).toBe(true);
  });

  test('V-UXS-2 (FR-UXS-2): 안내문에 ** 가 보이지 않고 강조는 굵은 글씨다', async ({ page }) => {
    await waitForInit(page, { mode: 'desktop', viewport: { width: 1280, height: 720 } });
    await openSettings(page, 'terminal');
    const txt = await page.locator('#panel-terminal').innerText();
    expect(txt).not.toContain('**');
    await expect(page.locator('#panel-terminal .ds-hint b').first()).toBeVisible();
  });
});

test.describe('U — 모바일 키바 설정', () => {
  const M1 = { id: 'm1', key: 'd', ctrl: true, alt: false, shift: false };
  const M2 = { id: 'm2', key: 'b', ctrl: false, alt: true, shift: false, label: 'WB' };

  test.beforeEach(async ({ page }) => {
    await waitForInit(page, { mode: 'desktop', viewport: { width: 1280, height: 720 } });
    await putSettings(page, { keybar: { order: [], off: [], macros: [M1, M2] } });
    await page.reload();
    await openSettings(page, 'terminal');
    await expect(page.locator('#ds-keybar .kbc-row.kbc-macro')).toHaveCount(2);
  });

  test('V-UXS-40 (FR-UXS-40): 행의 동작 단추는 모두 그려지는 아이콘을 갖는다', async ({ page }) => {
    const bad = await page.evaluate(() => [...document.querySelectorAll('#ds-keybar .kbc-row button')].filter((b) => {
      const u = b.querySelector('use');
      const href = u && (u.getAttribute('href') || u.getAttribute('xlink:href'));
      return !href || !document.querySelector(href);
    }).map((b) => b.className));
    expect(bad).toEqual([]);
    const row = page.locator('#ds-keybar .kbc-row[data-id="m1"]');
    await expect(row.locator('.kbc-del')).toBeVisible();
    await expect(row.locator('.kbc-edit')).toBeVisible();
  });

  test('V-UXS-41 (FR-UXS-41): 기본값으로는 확인 뒤 매크로까지 지우고, 취소는 아무것도 바꾸지 않는다', async ({ page }) => {
    await page.locator('#ds-keybar .kbc-reset').click();
    const confirm = page.locator('#ds-keybar .kbc-reset-confirm');
    await expect(confirm).toBeVisible();
    await confirm.locator('.kbc-reset-cancel').click();
    await expect(confirm).toBeHidden();
    expect((await keybar(page)).macros).toHaveLength(2);
    await page.locator('#ds-keybar .kbc-reset').click();
    await confirm.locator('.kbc-reset-apply').click();
    await expect(page.locator('#ds-keybar .kbc-row.kbc-macro')).toHaveCount(0);
    await expect.poll(async () => JSON.stringify(await keybar(page))).toBe('{}');
  });

  test('V-UXS-42 (FR-UXS-42): 매크로를 고치면 같은 자리의 값이 바뀌고, 취소하면 그대로다', async ({ page }) => {
    const add = page.locator('#ds-keybar .kbc-add');
    await page.locator('#ds-keybar .kbc-row[data-id="m2"] .kbc-edit').click();
    await expect(add.locator('.kbc-alt')).toBeChecked();
    await expect(add.locator('.kbc-key')).toHaveValue('b');
    await expect(add.locator('.kbc-lbl')).toHaveValue('WB');
    await expect(add.locator('.kbc-cancel')).toBeVisible();
    await expect(page.locator('#ds-keybar .kbc-row[data-id="m2"]')).toHaveClass(/kbc-editing/);
    await add.locator('.kbc-cancel').click();
    await expect(add.locator('.kbc-cancel')).toBeHidden();
    expect((await keybar(page)).macros[1]).toEqual(M2);

    await page.locator('#ds-keybar .kbc-row[data-id="m2"] .kbc-edit').click();
    await add.locator('.kbc-ctrl').check();
    await add.locator('.kbc-key').selectOption('x');
    await add.locator('.kbc-lbl').fill('XX');
    await add.locator('.kbc-add-btn').click();
    await expect.poll(async () => (await keybar(page)).macros).toEqual([M1, { id: 'm2', key: 'x', ctrl: true, alt: true, shift: false, label: 'XX' }]);
    await expect(page.locator('#ds-keybar .kbc-row[data-id="m2"] .kbc-label')).toHaveText('XX');
    await expect(add.locator('.kbc-cancel')).toBeHidden();
  });
});

/** 요소의 가로 넘침과, 바깥 상자 밖으로 나간 자식 단추. */
async function overflowOf(page: Page, sel: string) {
  return page.evaluate((s) => {
    const el = document.querySelector(s) as HTMLElement | null;
    if (!el) return { missing: true, over: 0, outside: [] as string[] };
    const r = el.getBoundingClientRect();
    const outside = [...el.querySelectorAll('button')].filter((b) => {
      const q = b.getBoundingClientRect();
      return q.width > 0 && (q.right > r.right + 1 || q.left < r.left - 1 || q.bottom > r.bottom + 1);
    }).map((b) => (b.textContent || b.className).trim());
    return { missing: false, over: el.scrollWidth - el.clientWidth, outside };
  }, sel);
}

const visible = (page: Page, sel: string) => page.evaluate((s) => {
  const el = document.querySelector(s) as HTMLElement | null;
  return !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none';
}, sel);

test.describe('묶음 B — 데스크톱 넘침·잘림', () => {
  test('V-UXS-10 (FR-UXS-10): 좁은 diff 도구 줄은 넘치지 않고 보조 토글이 ⋯ 메뉴에 있다', async ({ page }) => {
    test.setTimeout(120000);
    await waitForInit(page, { mode: 'desktop', viewport: { width: 1280, height: 720 } });
    await openGit(page, copyFx('basic', 'uxs10'));
    const changes = page.locator('#area .ed-side .git-view.git-changes');
    await changes.locator('.git-group[data-group="working"] .git-file').first().click();
    await expect(page.locator('#area .pn-body .git-view.git-diff .git-diff-path')).not.toHaveText('', { timeout: 15000 });
    expect(await visible(page, '#area .pn-body .git-diff-ws'), '넓으면 토글이 줄에 있다').toBe(true);
    let folded = false;
    for (const w of [1024, 900, 768]) {
      await page.setViewportSize({ width: w, height: 720 });
      await nextFrames(page, 3);
      const o = await overflowOf(page, '#area .pn-body .git-diff-bar');
      expect(o.over, w + ' 넘침').toBeLessThanOrEqual(1);
      expect(o.outside, String(w)).toEqual([]);
      const vw = await page.evaluate(() => document.querySelector('#area .pn-body .git-view.git-diff')!.getBoundingClientRect().width);
      // 접는 문턱은 뷰 폭 760 이다(style-git-views.css 의 컨테이너 질의).
      if (vw < 760) {
        expect(await visible(page, '#area .pn-body .git-diff-ws'), String(w)).toBe(false);
        expect(await visible(page, '#area .pn-body .git-diff-more'), String(w)).toBe(true);
        folded = true;
      }
    }
    expect(folded, '좁은 폭을 한 번도 재지 못했다').toBe(true);
    await page.locator('#area .pn-body .git-diff-more').click();
    await expect(page.locator('.git-diff-more-menu .ui-menu-item')).toHaveCount(3);
  });

  test('V-UXS-11 (FR-UXS-11): 충돌 중 조작 바의 단추가 모두 바 안에 있다', async ({ page }) => {
    test.setTimeout(120000);
    await waitForInit(page, { mode: 'desktop', viewport: { width: 1280, height: 720 } });
    await openGit(page, copyFx('conflict', 'uxs11'));
    await expect(page.locator('#area .ed-side .git-op-bar.vis')).toBeVisible({ timeout: 20000 });
    for (const w of [1280, 768]) {
      await page.setViewportSize({ width: w, height: 720 });
      await nextFrames(page, 3);
      const o = await overflowOf(page, '#area .ed-side .git-op-bar.vis');
      expect(o.outside, String(w)).toEqual([]);
      expect(o.over, String(w)).toBeLessThanOrEqual(1);
    }
  });

  test('V-UXS-12 (FR-UXS-12): 넘친 칸 탭은 동작 단추 밑에 깔리지 않고 스크롤로 닿는다', async ({ page }) => {
    test.setTimeout(120000);
    await waitForInit(page, { mode: 'desktop', viewport: { width: 768, height: 720 } });
    await openGit(page, copyFx('basic', 'uxs12'));
    const r = await page.evaluate(() => {
      const pn = document.querySelector('#area .pn.focused') as HTMLElement;
      const sc = pn.querySelector('.pn-tabs-scroll') as HTMLElement;
      const acts = pn.querySelector('.pn-acts') as HTMLElement;
      return { scRight: sc.getBoundingClientRect().right, actsLeft: acts.getBoundingClientRect().left };
    });
    expect(r.scRight).toBeLessThanOrEqual(r.actsLeft + 1);
  });

  test('V-UXS-13 (FR-UXS-13): 영어에서도 사이드바 동작 단추 라벨이 잘리지 않는다', async ({ page }) => {
    await waitForInit(page, { mode: 'desktop', viewport: { width: 1280, height: 720 } });
    await putSettings(page, { locale: 'en' });
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    const cut = await page.evaluate(() => [...document.querySelectorAll('#sb-panel-windows .sb-actions .ui-btn-label')]
      .filter((l) => (l as HTMLElement).offsetWidth > 0 && l.scrollWidth > (l as HTMLElement).clientWidth + 1).map((l) => l.textContent));
    await putSettings(page, { locale: 'ko' });
    expect(cut).toEqual([]);
  });

  test('V-UXS-14 (FR-UXS-14): 서브모듈 빈 안내는 목록 자리 위쪽에 여백을 두고 선다', async ({ page }) => {
    test.setTimeout(120000);
    await waitForInit(page, { mode: 'desktop', viewport: { width: 1280, height: 720 } });
    await openGit(page, copyFx('basic', 'uxs14'));
    await clickGitView(page, 'submodules');
    const empty = page.locator('#area .pn-body .git-view.git-submodules .git-sub-empty.vis');
    await expect(empty).toBeVisible({ timeout: 15000 });
    const r = await page.evaluate(() => {
      const v = document.querySelector('#area .pn-body .git-view.git-submodules') as HTMLElement;
      const e = v.querySelector('.git-sub-empty') as HTMLElement;
      return { gap: e.getBoundingClientRect().top - v.getBoundingClientRect().top, pad: parseFloat(getComputedStyle(e).paddingLeft) };
    });
    expect(r.gap).toBeLessThan(120);
    expect(r.pad).toBeGreaterThan(0);
  });

  test('V-UXS-15 (FR-UXS-15): Run 목적은 툴팁으로 전체가 보이고 머리에 원시 state= 가 없다', async ({ page }) => {
    const RUN = 'aaaaaaaa-1111-4111-8111-111111111111';
    const obj = 'UI/UX 전수 조사 — 데스크톱과 모바일의 모든 화면에서 넘침과 줄바꿈을 찾는다';
    const t0 = Math.floor(Date.now() / 1000);
    const graph = { runId: RUN, short: 'a1b2', objective: obj, state: 'open', isolation: 'per-member', createdAt: t0 - 100,
      coordinatorToolId: 'tool-coord', members: [], edges: [], messages: [], timeline: [] };
    await page.route('**/api/runs', (route) => route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ runs: [{ id: RUN, short: 'a1b2', objective: obj, state: 'open', isolation: 'per-member', createdAt: t0 - 100, members: [] }] }) }));
    await page.route('**/api/runs/*/graph', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(graph) }));
    await waitForInit(page, { mode: 'desktop', viewport: { width: 768, height: 720 } });
    await page.evaluate(async (rid) => {
      const app = (window as any).app;
      const w = app.ws.windows.find((x: any) => x.id === app.ws.activeWindow);
      const first = (n: any): any => !n ? null : n.type === 'pane' ? n : (n.children || []).map(first).find(Boolean);
      await app.layout.tabAdd.addTab(first(w.layout).id, 'run', { runId: rid });
      app.render();
    }, RUN);
    const sum = page.locator('.run-view.vis .run-summary');
    await expect(sum.locator('.run-sum-obj')).toHaveAttribute('title', obj, { timeout: 15000 });
    expect(await sum.innerText()).not.toMatch(/state=|isolation=/);
  });

  test('V-UXS-16 (FR-UXS-16): Claude 자동 전환의 라벨은 한 줄이다', async ({ page }) => {
    await waitForInit(page, { mode: 'desktop', viewport: { width: 1280, height: 720 } });
    await openSettings(page, 'claude');
    await expect(page.locator('#panel-claude .cacct-set-auto')).toBeVisible({ timeout: 15000 });
    for (const w of [1280, 768]) {
      await page.setViewportSize({ width: w, height: 720 });
      await nextFrames(page, 2);
      const multi = await page.evaluate(() => [...document.querySelectorAll('#panel-claude .cacct-set-auto .cacct-set-field')].filter((l) => {
        const n = [...l.childNodes].find((c) => c.nodeType === 3);
        if (!n) return false;
        const r = document.createRange(); r.selectNodeContents(n);
        return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size > 1;
      }).map((l) => l.textContent));
      expect(multi, String(w)).toEqual([]);
    }
  });
});

test.describe('묶음 C — 모바일', () => {
  const settle = async (page: Page, sel: string) => {
    let prev = '';
    for (let i = 0; i < 40; i++) {
      const r = await page.evaluate((s) => { const b = document.querySelector(s)!.getBoundingClientRect(); return b.left + ',' + b.width; }, sel);
      if (r === prev) return;
      prev = r;
      await nextFrames(page, 5);
    }
  };
  const appOver = (page: Page) => page.evaluate(() => document.getElementById('app')!.scrollWidth - innerWidth);

  test('V-UXS-20 (FR-UXS-20): 활동 시트·서랍을 열어도 화면이 가로로 넘치지 않는다', async ({ page }) => {
    await waitForInit(page, { mode: 'mobile', viewport: { width: 390, height: 844 } });
    await page.waitForSelector('body.mobile');
    await page.locator('#m-act-btn').click();
    await expect(page.locator('#agents-panel.open')).toBeVisible();
    await settle(page, '#agents-panel');
    expect(await appOver(page), '활동 시트').toBeLessThanOrEqual(0);
    await page.keyboard.press('Escape');
    await page.locator('#m-drawer-toggle').click();
    await expect(page.locator('body')).toHaveClass(/drawer-open/);
    await settle(page, '#sidebar');
    expect(await appOver(page), '서랍').toBeLessThanOrEqual(0);
  });

  for (const w of [390, 360]) {
    test('V-UXS-21 (FR-UXS-21): 모바일 테마 미리보기가 목록 아래에 서고 넘치지 않는다 @' + w, async ({ page }) => {
      await waitForInit(page, { mode: 'mobile', viewport: { width: w, height: 844 } });
      await page.waitForSelector('body.mobile');
      await page.evaluate(() => (document.getElementById('settings-btn') as HTMLElement).click());
      await expect(page.locator('#modal-overlay')).toHaveClass(/open/, { timeout: 10000 });
      await expect(async () => {
        await page.evaluate(() => (document.querySelector('.mtab[data-tab="theme"]') as HTMLElement).click());
        await expect(page.locator('#panel-theme')).toBeVisible({ timeout: 2000 });
      }).toPass({ timeout: 15000 });
      await expect(page.locator('#theme-preview .pv-root')).toBeAttached({ timeout: 10000 });
      await page.screenshot({ path: '/tmp/otter-uiux-sweep/v21-' + w + '.png' });
      const r = await page.evaluate(() => {
        const pv = document.querySelector('#theme-preview') as HTMLElement;
        const root = pv.querySelector('.pv-root') as HTMLElement;
        const list = document.getElementById('theme-list') as HTMLElement;
        return { over: root.scrollWidth - root.clientWidth, below: pv.getBoundingClientRect().top >= list.getBoundingClientRect().bottom - 1 };
      });
      expect(r.over).toBeLessThanOrEqual(1);
      expect(r.below).toBe(true);
    });
  }

  test('V-UXS-22 (FR-UXS-22): 모바일 글 입력칸의 넘친 자리표시는 말줄임이다', async ({ page }) => {
    await waitForInit(page, { mode: 'mobile', viewport: { width: 360, height: 844 } });
    await page.waitForSelector('body.mobile');
    const to = await page.evaluate(() => {
      const i = document.createElement('input');
      i.type = 'text';
      document.body.appendChild(i);
      const v = getComputedStyle(i).textOverflow;
      i.remove();
      return v;
    });
    expect(to).toBe('ellipsis');
  });
});
