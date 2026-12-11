import { test, expect, waitForInit, openGitTab } from './fixtures';
import { Page } from '@playwright/test';

const smallestText = (page: Page) => page.evaluate(() => {
  const out: { px: number; sel: string; text: string }[] = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const t = (n.textContent || '').trim();
    if (!t) continue;
    const el = n.parentElement;
    if (!el || el.closest('.xterm, .cm-editor, svg, script, style, #ui-sprite')) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.opacity === '0') continue;
    out.push({ px: parseFloat(cs.fontSize), sel: el.tagName.toLowerCase() + '.' + [...el.classList].join('.'), text: t.slice(0, 20) });
  }
  out.sort((a, b) => a.px - b.px);
  return out.slice(0, 5);
});

test.describe('UX 일관성 묶음', () => {
  test('TC-UXC-11: 기본 배율에서 화면의 어떤 글자도 11px 보다 작지 않다 (FR-UXC-40)', async ({ page }) => {
    await waitForInit(page);
    await page.locator('#agents-panel .ag-collapse').click();
    await expect(page.locator('#agents-panel.open')).toBeVisible();
    const a = await smallestText(page);
    expect(a[0].px, JSON.stringify(a)).toBeGreaterThanOrEqual(11);
    await openGitTab(page);
    const b = await smallestText(page);
    expect(b[0].px, JSON.stringify(b)).toBeGreaterThanOrEqual(11);
  });
  test('TC-UXC-12: 상태 아이콘과 말이 카드·탭·창 행에서 같다 (FR-UXC-50~55)', async ({ page }) => {
    await waitForInit(page);
    const tab = page.locator('#area .pn.focused .pn-tab.active');
    const pid = await tab.getAttribute('data-toolid');
    const sid = await page.evaluate(() => (window as any).app.testing.aw().id);
    const row = page.locator(`#windows .si[data-sid="${sid}"]`);
    await page.locator('#agents-panel .ag-collapse').click();
    await expect(page.locator('#agents-panel.open')).toBeVisible();
    const set = (state: string) => page.evaluate(async (a) => (await fetch('/api/tools/activity/set', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a),
    })).status, { toolId: pid, state, tool: '', detail: '' });
    for (const [state, icon, word] of [['waiting', 'hourglass', '대기'], ['done', 'circle-check', '완료']]) {
      expect(await set(state)).toBe(200);
      for (const at of [tab, row]) {
        const mark = at.locator(`.state-icon.${state}`);
        await expect(mark).toHaveCount(1, { timeout: 10000 });
        await expect(mark.locator(`use[href="#i-${icon}"]`)).toHaveCount(1);
        await expect(at).toHaveAttribute('aria-label', new RegExp(word + '$'));
      }
      const card = page.locator('#agents-panel .ag-card').first();
      await expect(card.locator(`.ag-dot use[href="#i-${icon}"]`)).toHaveCount(1, { timeout: 10000 });
      await expect(card.locator('.ag-state')).toContainText(word);
    }
    expect(await set('idle')).toBe(200);
    await expect(tab.locator('.state-icon')).toHaveCount(0, { timeout: 10000 });
    await expect(row.locator('.state-icon')).toHaveCount(0);
  });
});
