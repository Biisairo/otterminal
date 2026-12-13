import { Page } from '@playwright/test';

import { test, expect, waitForInit, waitSettled } from './fixtures';

// RELOAD_CONTINUITY_SRS §5 — TC-RLC-5~9 (묶음 Q, 돌아갈 자리의 기억).
//
// 묶음 P(자동 새로고침)는 version-autoreload.spec.ts 가 잰다 — 그쪽은 문서를
// 다시 여는 것이 검증 대상이라 페이지를 살려 둘 수 없다.

const activeWindowOf = (page: Page) => page.evaluate(() => (window as any).app.ws.activeWindow);
const plainIds = (page: Page) =>
  page.evaluate(() => (window as any).app.testing.plainWindows().map((w: any) => w.id));

const addWindow = (page: Page) =>
  page.evaluate(async () => {
    const r = await (window as any).app.testing.mkWindow();
    (window as any).app.render();
    return r.win;
  });

const setTab = (page: Page, id: string) =>
  page.evaluate((t) => (window as any).app.testing.sbSetTab(t), id);
const tabOf = (page: Page) => page.evaluate(() => (window as any).app.testing.sbTab);

// 새로고침. 같은 브라우저 탭이므로 sessionStorage 는 살아남는다 — 그것이
// 이 검증의 전제다 (SRS §2.3).
//
// 터미널이 아니라 **앱과 사이드바 탭**이 설 때까지 기다린다. 새로고침 직후의
// 활성 창이 Editor 창일 수 있고 (보관된 `sidebarTab` 이 그것이므로) 그 창에는
// pane 이 없다 (FR-EDT-55) — 터미널을 기다리면 영영 오지 않는다.
async function reload(page: Page) {
  // FR-EQS-7: 화면이 만든 창·기억이 서버에 닿기 전에 새로고침하면 복원할 것이
  // 없다 (E2E_QUIESCENCE_SRS §2.2).
  await waitSettled(page);
  await page.reload();
  await page.waitForFunction(
    () => !!(window as any).app && !!(window as any).app.testing.sbTab && !!(window as any).app.ws.activeWindow,
    undefined, { timeout: 15000 });
}

test.describe('묶음 Q — 새로고침 뒤 돌아갈 자리', () => {
  test('TC-RLC-6 (FR-RLC-6 / FR-WSU-21): 새로고침 뒤 보던 창으로 돌아가고 패널 탭은 창을 바꾸지 않는다', async ({ page }) => {
    await waitForInit(page);
    await addWindow(page);
    const third = await addWindow(page);
    await page.evaluate((id) => (window as any).app.layout.switchWindow(id), third);
    expect(await activeWindowOf(page)).toBe(third);
    const ids = await plainIds(page);
    expect(ids.length).toBeGreaterThanOrEqual(3);
    expect(ids[0], '세 번째 창이 첫 번째와 같으면 이 검증은 아무것도 재지 않는다').not.toBe(third);

    await setTab(page, 'git');
    expect(await tabOf(page)).toBe('git');
    expect(await activeWindowOf(page)).toBe(third);

    await reload(page);

    expect(await tabOf(page)).toBe('git');
    expect(await activeWindowOf(page), '보던 창이 아니라 다른 창으로 갔다').toBe(third);
  });
});
