import { test, expect, waitForInit, gitFixture, cleanGitFixture, makeCopyFx, openGit, clickGitView } from './fixtures';
import { tmpPath } from './osenv';

const FX = tmpPath('otter-git-fx-us-' + process.pid);
test.beforeAll(() => gitFixture(FX));
test.afterAll(() => cleanGitFixture(FX));

const unnamed = (page: any) => page.evaluate(() => [...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),textarea')]
  .filter((e) => (e as HTMLElement).offsetParent)
  .filter((e) => {
    const el = e as HTMLInputElement;
    const by = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => document.getElementById(id)?.textContent?.trim()).filter(Boolean);
    return !((el.getAttribute('aria-label') || '').trim() || by.length || (el.labels && el.labels.length) || (el.title || '').trim());
  })
  .map((e) => e.outerHTML.slice(0, 90)));

test('US-01: 입력칸은 자리표시자가 아닌 이름을 가진다 — Git 뷰·팔레트·편집기 찾기·설정', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await waitForInit(page);
  await openGit(page, makeCopyFx(FX)('basic', 'us1'));
  const bad: string[] = [];
  bad.push(...await unnamed(page));
  for (const v of ['history', 'branches', 'stash', 'console']) { await clickGitView(page, v); bad.push(...await unnamed(page)); }
  await page.evaluate(() => { const a = (window as any).app; a.testing.edSetSide(a.testing.aw(), 'explorer'); });
  await page.locator('#area .ed-tree .ed-row.ed-file').first().dblclick();
  await expect(page.locator('#area .cm-editor').first()).toBeVisible();
  await page.locator('#area .cm-content').first().click();
  await page.keyboard.press('Control+f');
  await expect(page.locator('.fe-find-q').first()).toBeVisible();
  bad.push(...await unnamed(page));
  await page.keyboard.press('Escape');
  await page.locator('#palette-btn').click();
  bad.push(...await unnamed(page));
  await page.keyboard.press('Escape');
  await page.click('#settings-btn');
  await expect(page.locator('#area #modal')).toBeVisible();
  for (const tab of ['code', 'edges', 'telegram', 'sandbox']) {
    await page.click('#area .mtab[data-tab="' + tab + '"]');
    await expect(page.locator('#area #panel-' + tab)).toBeVisible();
    bad.push(...await unnamed(page));
  }
  expect([...new Set(bad)]).toEqual([]);
});

test('US-02: Git 그룹 머리의 일괄 단추 바탕은 목록 바탕과 같다 — 어두운 띠가 없다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await waitForInit(page);
  await openGit(page, makeCopyFx(FX)('basic', 'us2'));
  const r = await page.evaluate(() => {
    const h = document.querySelector('#area .ed-side .git-group-head') as HTMLElement;
    const acts = getComputedStyle(h.querySelector('.git-group-acts')!).backgroundImage;
    const view = getComputedStyle(h.closest('.git-view')!).backgroundColor;
    return { acts, view };
  });
  expect(r.acts).toContain(r.view);
});

test('US-03: 모바일 375 에서 에이전트 시트의 구역 탭 이름이 잘리지 않는다', async ({ page }) => {
  await waitForInit(page, { mode: 'mobile', viewport: { width: 375, height: 839 }, clearLocalStorage: true });
  await page.locator('#m-bottom-bar .m-bb-btn[data-m-tab="agents"]').click();
  await expect(page.locator('#agents-panel')).toHaveClass(/\bopen\b/);
  const cut = await page.evaluate(() => [...document.querySelectorAll('#agents-panel .ag-tabs .ui-tab-label')]
    .filter((l) => (l as HTMLElement).offsetParent && l.scrollWidth > l.clientWidth).map((l) => l.textContent));
  expect(cut).toEqual([]);
});

test('US-04: 단축키 되돌리기 단추는 기본값과 다를 때만 누를 수 있다', async ({ page }) => {
  await waitForInit(page);
  await page.click('#settings-btn');
  await page.click('#area .mtab[data-tab="shortcuts"]');
  const row = page.locator('#area .sc-row').filter({ has: page.locator('.sc-key[data-action="newTab"]') });
  const rst = row.locator('.sc-btns .ui-btn');
  await expect(rst).toBeDisabled();
  const enabled = await page.locator('#area .sc-btns .ui-btn:not(:disabled)').count();
  expect(enabled).toBe(0);
  await row.locator('.sc-key').click();
  await page.keyboard.press('Control+Shift+Y');
  await expect(row.locator('.sc-key')).not.toHaveText(/T$/);
  await expect(rst).toBeEnabled();
  await rst.click();
  await expect(rst).toBeDisabled();
});

test('US-05: 작은 단추·키캡·스위치도 웹 하한 24px 을 지킨다(데스크톱)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await waitForInit(page);
  const low = async () => page.evaluate(() => [...document.querySelectorAll('.ui-btn-sm,.ui-key,.ui-switch')]
    .filter((e) => (e as HTMLElement).offsetParent)
    .map((e) => e.getBoundingClientRect())
    .filter((r) => r.height < 23.5).length);
  expect(await low()).toBe(0);
  await page.click('#settings-btn');
  await page.click('#area .mtab[data-tab="shortcuts"]');
  await expect(page.locator('#area #panel-shortcuts')).toBeVisible();
  expect(await low()).toBe(0);
});

test('US-06: 편집기 줄 번호는 보조 글자 색(--text-muted)이다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await waitForInit(page);
  await openGit(page, makeCopyFx(FX)('basic', 'us6'));
  await page.evaluate(() => { const a = (window as any).app; a.testing.edSetSide(a.testing.aw(), 'explorer'); });
  await page.locator('#area .ed-tree .ed-row.ed-file').first().dblclick();
  await expect(page.locator('#area .cm-gutters').first()).toBeVisible();
  const r = await page.evaluate(() => {
    const p = document.createElement('span'); p.style.color = 'var(--text-muted)'; document.body.appendChild(p);
    const want = getComputedStyle(p).color; p.remove();
    return { got: getComputedStyle(document.querySelector('#area .cm-gutters')!).color, want };
  });
  expect(r.got).toBe(r.want);
});
