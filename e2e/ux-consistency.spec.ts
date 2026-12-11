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
});
