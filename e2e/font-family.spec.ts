import * as fs from 'fs';
import * as path from 'path';

import { Page } from '@playwright/test';

import { test, expect, waitForInit, rmTree, enterExplorer, closeSettings } from './fixtures';
import { TMP, realPath } from './osenv';

const j = (...p: string[]) => path.join(...p);
let BASE = '';

const MISSING_MONO = 'OtterNoSuchMono';
const MISSING_SANS = 'OtterNoSuchSans';
const SUGGEST = ['SF Mono', 'Menlo', 'Consolas', 'Cascadia Code', 'Cascadia Mono', 'JetBrains Mono', 'Fira Code',
  'D2Coding', 'Source Code Pro', 'Ubuntu Mono', 'DejaVu Sans Mono', 'Noto Sans Mono', 'Liberation Mono',
  'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', 'Nanum Gothic', 'Segoe UI', 'Helvetica Neue',
  'Inter', 'Roboto', 'Arial'];

test.beforeAll(() => { BASE = realPath(fs.mkdtempSync(j(TMP, 'otter-ff-'))) });
test.afterAll(() => { if (BASE) rmTree(BASE) });

test.afterEach(async ({ request }) => {
  const cur = await (await request.get('/api/settings')).json();
  await request.put('/api/settings', { data: { ...cur, termFontFamily: '', uiFontFamily: '' } });
});

const probeFont = (page: Page, token: string) => page.evaluate((tk) => {
  const el = document.createElement('div');
  el.style.position = 'absolute';
  el.style.visibility = 'hidden';
  el.style.fontFamily = `var(${tk})`;
  document.body.appendChild(el);
  const v = getComputedStyle(el).fontFamily;
  el.remove();
  return v;
}, token);

const termFamily = async (page: Page) => {
  if (await page.locator('#area #modal').count()) await closeSettings(page);
  return page.evaluate(() => {
    const t = (window as any).app.testing.focusedTerminal();
    return t && t.term ? String(t.term.options.fontFamily) : null;
  });
};

const termCols = (page: Page) => page.evaluate(() => {
  const t = (window as any).app.testing.focusedTerminal();
  return t && t.term ? t.term.cols : null;
});

const blob = async (request: any) => (await request.get('/api/settings')).json();

async function openPanel(page: Page, tab: string) {
  await page.click('#settings-btn');
  await expect(page.locator('#area #modal')).toBeVisible({ timeout: 10000 });
  await page.click(`.mtab[data-tab="${tab}"]`);
  await expect(page.locator(`#panel-${tab}`)).toBeVisible({ timeout: 10000 });
}

async function setFont(page: Page, sel: string, v: string) {
  const el = page.locator(sel);
  await expect(el).toBeVisible({ timeout: 10000 });
  await el.fill(v);
  await el.blur();
}

test.describe('글꼴 설정 (FONT_FAMILY_SETTING_SRS)', () => {

  test('FF1 (FR-FNT-6): 기본값이면 종전 스택 그대로다', async ({ page }) => {
    await waitForInit(page);
    expect(await probeFont(page, '--mono')).toMatch(/^Menlo,/);
    await expect.poll(() => termFamily(page), { timeout: 15000 }).toMatch(/^'Menlo',/);
    expect(await probeFont(page, '--sans')).toMatch(/^-apple-system,/);
  });

  test('FF2 (FR-FNT-4·6b·13b / D-FNT-6): 없는 터미널 글꼴 — 값은 남고 기본 글꼴로 그리며 안내가 뜬다',
    async ({ page, request }) => {
      await waitForInit(page);
      await expect.poll(() => termCols(page), { timeout: 15000 }).toBeGreaterThan(0);
      const cols0 = await termCols(page);
      await openPanel(page, 'terminal');
      await expect(page.locator('#ds-termfont-missing')).toBeHidden();
      await setFont(page, '#ds-termfont', MISSING_MONO);
      await expect(page.locator('#ds-termfont-missing')).toBeVisible();
      await expect.poll(async () => (await blob(request)).termFontFamily, { timeout: 10000 }).toBe(MISSING_MONO);
      expect(await probeFont(page, '--mono')).toMatch(new RegExp('^"?' + MISSING_MONO + '"?, ?Menlo,'));
      await expect.poll(() => termFamily(page), { timeout: 10000 }).toBe(`"${MISSING_MONO}",'Menlo','Consolas','Liberation Mono','Courier New',monospace`);
      expect(await termCols(page)).toBe(cols0);
      const pv = await page.locator('#ds-termfont-preview').evaluate((e) => getComputedStyle(e).fontFamily);
      expect(pv).toContain(MISSING_MONO);

      await openPanel(page, 'terminal');
      await setFont(page, '#ds-termfont', '');
      await expect(page.locator('#ds-termfont-missing')).toBeHidden();
      await expect.poll(() => termFamily(page), { timeout: 10000 }).toMatch(/^'Menlo',/);
      await expect.poll(async () => (await blob(request)).termFontFamily, { timeout: 10000 }).toBe('');
    });

  test('FF3 (FR-FNT-4): 열린 편집기도 터미널 글꼴을 따른다', async ({ page, request }) => {
    const R = realPath(fs.mkdtempSync(j(BASE, 'ed-')));
    fs.writeFileSync(j(R, 'a.txt'), 'AAA\n');
    await enterExplorer(page, request, R);
    await page.evaluate((p) => (window as any).app.testing.edOpenFile(p), j(R, 'a.txt'));
    const edFam = () => page.evaluate(() => {
      const s = document.querySelector('.cm-editor .cm-scroller');
      return s ? getComputedStyle(s).fontFamily : null;
    });
    await expect.poll(edFam, { timeout: 15000 }).toMatch(/^Menlo,/);
    await openPanel(page, 'terminal');
    await setFont(page, '#ds-termfont', MISSING_MONO);
    await closeSettings(page);
    await expect.poll(edFam, { timeout: 10000 }).toContain(MISSING_MONO);
  });

  test('FF4 (FR-FNT-5·FR-FNT-1): UI 글꼴은 --sans 를 바꾸고 새로고침 뒤에도 남는다', async ({ page, request }) => {
    await waitForInit(page);
    await openPanel(page, 'display');
    await setFont(page, '#ds-uifont', MISSING_SANS);
    await expect(page.locator('#ds-uifont-missing')).toBeVisible();
    await expect.poll(async () => (await blob(request)).uiFontFamily, { timeout: 10000 }).toBe(MISSING_SANS);
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain(MISSING_SANS);
    expect(await probeFont(page, '--mono')).toMatch(/^Menlo,/);
    await closeSettings(page);
    await page.reload();
    await waitForInit(page);
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).fontFamily), { timeout: 10000 }).toContain(MISSING_SANS);
  });

  test('FF5 (FR-FNT-2 / A-2): 어긋난 이름은 오류 표시만 하고 저장하지 않는다', async ({ page, request }) => {
    await waitForInit(page);
    await openPanel(page, 'terminal');
    const el = page.locator('#ds-termfont');
    await el.fill('A;B');
    await expect(el).toHaveClass(/fnt-bad/);
    await el.blur();
    await expect(el).not.toHaveClass(/fnt-bad/);
    await expect(el).toHaveValue('');
    expect((await blob(request)).termFontFamily || '').toBe('');
    await expect.poll(() => termFamily(page), { timeout: 10000 }).toMatch(/^'Menlo',/);
  });

  test('FF6 (FR-FNT-8·10·11): 시스템 글꼴 목록 — 중복 없이, 고정폭 표시, 고르면 반영된다', async ({ page, request }) => {
    await page.addInitScript(() => {
      (window as any).queryLocalFonts = () => Promise.resolve([
        { family: 'Menlo' }, { family: 'Consolas' }, { family: 'DejaVu Sans Mono' }, { family: 'Liberation Mono' },
        { family: 'Courier New' }, { family: 'Menlo' }, { family: 'Arial' },
      ]);
    });
    await waitForInit(page);
    await openPanel(page, 'terminal');
    await page.click('#ds-termfont-list');
    const pop = page.locator('#ds-termfont-pop');
    await expect(pop).toBeVisible({ timeout: 10000 });
    const names = await pop.locator('.fnt-item').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.name));
    expect(names).toEqual(['Arial', 'Consolas', 'Courier New', 'DejaVu Sans Mono', 'Liberation Mono', 'Menlo']);
    expect(await pop.locator('.fnt-item .fnt-mono').count()).toBeGreaterThan(0);
    await expect(pop.locator('.fnt-item[data-name="Arial"] .fnt-mono')).toHaveCount(0);

    await page.locator('#ds-termfont').fill('co');
    await expect(pop.locator('.fnt-item')).toHaveCount(2);
    await page.locator('#ds-termfont').press('Escape');
    await expect(pop).toHaveCount(0);
    await expect(page.locator('#area #modal')).toBeVisible();

    await page.locator('#ds-termfont').fill('');
    await page.click('#ds-termfont-list');
    await pop.locator('.fnt-item[data-name="Courier New"]').click();
    await expect(pop).toHaveCount(0);
    await expect(page.locator('#ds-termfont')).toHaveValue('Courier New');
    await expect.poll(async () => (await blob(request)).termFontFamily, { timeout: 10000 }).toBe('Courier New');
    await expect.poll(() => termFamily(page), { timeout: 10000 }).toMatch(/^"Courier New",/);
  });

  for (const [label, init] of [
    ['API 없음', () => { delete (window as any).queryLocalFonts; Object.defineProperty(window, 'queryLocalFonts', { value: undefined }) }],
    ['권한 거절', () => { (window as any).queryLocalFonts = () => Promise.reject(new DOMException('denied', 'NotAllowedError')) }],
  ] as const) {
    test(`FF7 (D-FNT-2 / FR-FNT-9): ${label} — 추천 목록 가운데 설치된 것만 보여 준다`, async ({ page }) => {
      await page.addInitScript(init);
      await waitForInit(page);
      await openPanel(page, 'display');
      await page.click('#ds-uifont-list');
      const pop = page.locator('#ds-uifont-pop');
      await expect(pop).toBeVisible({ timeout: 10000 });
      const names = await pop.locator('.fnt-item').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.name!));
      for (const n of names) expect(SUGGEST).toContain(n);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
      if (!names.length) await expect(pop.locator('.fnt-empty')).toBeVisible();
    });
  }
});
