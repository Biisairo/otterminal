import { Page } from '@playwright/test';

import { test, expect, waitForInit, nextFrames } from './fixtures';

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
