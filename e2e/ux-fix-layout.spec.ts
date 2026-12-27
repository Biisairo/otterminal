import { Page, APIRequestContext } from '@playwright/test';

import { test, expect, waitForInit, waitSettled } from './fixtures';

const TOAST = '#win-undo';

const plainIds = (page: Page) => page.evaluate(() =>
  (window as any).app.testing.plainWindows().map((w: any) => w.id) as string[]);
const activeWindow = (page: Page) => page.evaluate(() => (window as any).app.ws.activeWindow as string);
const firstTool = (page: Page, sid: string) => page.evaluate((id) => {
  const w = (window as any).app.ws.windows.find((x: any) => x.id === id);
  let n = w?.layout;
  while (n?.children) n = n.children[0];
  return (n?.tabs?.[0]?.toolId ?? null) as string | null;
}, sid);
const row = (page: Page, sid: string) => page.locator(`#windows .si[data-sid="${sid}"]`);

async function alive(request: APIRequestContext, id: string) {
  const state = await (await request.get('/api/state')).json();
  return (state.tools || []).some((t: any) => t.id === id) as boolean;
}

async function addWindow(page: Page) {
  const before = await plainIds(page);
  await page.click('#add-window');
  await expect.poll(async () => (await plainIds(page)).length, { timeout: 10000 }).toBe(before.length + 1);
  await waitSettled(page);
  return (await plainIds(page)).find((x) => !before.includes(x))!;
}

const typed = async (page: Page, text: string) => {
  await page.keyboard.type('echo ' + text);
  await page.keyboard.press('Enter');
};
const slotText = (page: Page, i: number) => page.locator(`#area .slot[data-slot="${i}"] .xterm-rows`).first();

test.describe('창 닫기 (FR-UQF-1~3)', () => {
  test('FR-UQF-1: 창의 마지막 탭을 닫고 되돌리면 셸이 그대로 돌아온다', async ({ page, request }) => {
    await waitForInit(page, { clearLocalStorage: true });
    const sid = await addWindow(page);
    const tool = (await firstTool(page, sid))!;
    await typed(page, 'keep-$((40+2))');
    await expect(page.locator('#area .pn.focused .xterm-rows')).toContainText('keep-42');

    await page.keyboard.press('Control+Shift+W');
    await expect(row(page, sid)).toHaveCount(0);
    await expect(page.locator(TOAST)).toHaveCount(1);
    expect(await alive(request, tool)).toBe(true);

    await page.locator(`${TOAST} .toast-act`).click();
    await expect(row(page, sid)).toHaveClass(/active/);
    expect(await firstTool(page, sid)).toBe(tool);
    await expect(page.locator('#area .pn.focused .xterm-rows')).toContainText('keep-42');
  });

  test('FR-UQF-1: 마지막 탭을 백그라운드로 보내면 되돌리기를 띄우지 않고 도구는 산다', async ({ page, request }) => {
    await waitForInit(page, { clearLocalStorage: true });
    const sid = await addWindow(page);
    const tool = (await firstTool(page, sid))!;
    await page.locator('#area .pn-tab.active').click({ button: 'right' });
    await page.locator('.tab-menu [data-id="background"], .tab-menu [data-item="background"]').first().click();
    await expect(row(page, sid)).toHaveCount(0);
    expect(await page.locator(TOAST).count()).toBe(0);
    expect(await alive(request, tool)).toBe(true);
  });

  test('FR-UQF-2: 창이 둘일 때 둘째를 닫으면 첫 창으로 가고 새 창이 생기지 않는다', async ({ page }) => {
    await waitForInit(page, { clearLocalStorage: true });
    const [first] = await plainIds(page);
    const second = await addWindow(page);
    await page.keyboard.press('Control+Shift+D');
    await expect(row(page, second)).toHaveCount(0);
    await expect.poll(() => activeWindow(page)).toBe(first);
    expect(await plainIds(page)).toEqual([first]);
  });

  test('FR-UQF-3: 슬롯에서 창을 닫으면 강조된 칸이 목록 선택·입력의 대상이고, 되돌리면 원래 칸에 선다', async ({ page }) => {
    await waitForInit(page, { clearLocalStorage: true });
    await addWindow(page);
    await addWindow(page);
    const [a, b, c] = await plainIds(page);
    await page.evaluate(([x, y, z]) => {
      const ops = (window as any).app.slot.ops;
      ops.slotAdd(); ops.slotAdd();
      ops.slotOpen(0, z); ops.slotOpen(1, x); ops.slotOpen(2, y);
      ops.slotFocusTo(0);
    }, [a, b, c]);
    await waitSettled(page);

    await page.keyboard.press('Control+Shift+D');
    await expect(row(page, c)).toHaveCount(0);
    await expect(page.locator('#area .slot.slot-focused')).toHaveAttribute('data-slot', '1');
    await expect(row(page, a)).toHaveClass(/active/);
    await typed(page, 'to-a-$((1+1))');
    await expect(slotText(page, 1)).toContainText('to-a-2');

    await page.locator(`${TOAST} .toast-act`).click();
    await expect.poll(() => page.evaluate(() => (window as any).app.slots.windows)).toEqual([c, a, b]);
    await expect(page.locator('#area .slot.slot-focused')).toHaveAttribute('data-slot', '0');
    await expect(row(page, c)).toHaveClass(/active/);
  });
});

test.describe('탭의 가운데 (FR-UQF-4)', () => {
  test('FR-UQF-4: 이름이 짧은 탭의 가운데를 누르면 그 탭으로 간다', async ({ page }) => {
    await waitForInit(page, { clearLocalStorage: true });
    await page.keyboard.press('Control+Shift+T');
    await expect(page.locator('#area .pn-tab')).toHaveCount(2);
    await page.evaluate(() => {
      const a = (window as any).app;
      for (const t of a.ws.windows.find((w: any) => w.id === a.ws.activeWindow).layout.tabs) { t.name = '~'; t.nameSource = 'manual' }
      a.render();
    });
    const id = (await page.locator('#area .pn-tab').first().getAttribute('data-tab-id'))!;
    const first = page.locator(`#area .pn-tab[data-tab-id="${id}"]`);
    await expect(first).not.toHaveClass(/active/);
    await first.hover();
    const box = (await first.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(first).toHaveClass(/active/);
    await expect(page.locator('#area .pn-tab')).toHaveCount(2);
  });

  test('FR-UQF-4: 고정 폭이 하한(40px)이어도 비활성 탭의 가운데는 닫기가 아니다', async ({ page }) => {
    await waitForInit(page, { clearLocalStorage: true });
    await page.keyboard.press('Control+Shift+T');
    await expect(page.locator('#area .pn-tab')).toHaveCount(2);
    await page.evaluate(() => {
      const w = window as any;
      w.tabFixedWidth = true; w.tabWidthPx = 40; w.applyTabWidth();
    });
    const id = (await page.locator('#area .pn-tab').first().getAttribute('data-tab-id'))!;
    const first = page.locator(`#area .pn-tab[data-tab-id="${id}"]`);
    await first.hover();
    const box = (await first.boundingBox())!;
    expect(box.width).toBeLessThan(45);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(first).toHaveClass(/active/);
    await expect(page.locator('#area .pn-tab')).toHaveCount(2);
    await expect(first.locator('.pn-tab-x')).toBeVisible();
  });
});

const focusInTerm = (page: Page) => page.evaluate(() => !!document.activeElement?.closest('.xterm'));

test.describe('다른 화면이 닫은 창 (FR-UQF-5)', () => {
  test('FR-UQF-5: 보던 창을 다른 화면이 닫으면 알리고, 누르기 전에는 다른 셸에 입력되지 않으며, 되돌릴 수 있다', async ({ page, browser, otterServer }) => {
    await waitForInit(page, { clearLocalStorage: true });
    const [first] = await plainIds(page);
    const sid = await addWindow(page);
    const other = await browser.newContext({ baseURL: otterServer.baseURL });
    const b = await other.newPage();
    await waitForInit(b);
    await row(b, sid).click();
    await page.bringToFront();
    await page.locator('#area .pn.focused .xterm').click();
    await page.keyboard.type('echo le');

    await b.evaluate((id) => (window as any).app.layout.delWindow(id), sid);
    await expect(row(page, sid)).toHaveCount(0);
    await expect(page.locator('#win-gone')).toBeVisible();
    expect(await activeWindow(page)).toBe(first);
    expect(await focusInTerm(page)).toBe(false);
    await page.keyboard.type('ak-xyz');
    await expect(page.locator('#area .pn .xterm-rows').first()).not.toContainText('ak-xyz');

    await page.locator('#win-gone .toast-act').click();
    await expect(row(page, sid)).toHaveClass(/active/);
    await expect.poll(() => focusInTerm(page)).toBe(true);
    await expect(page.locator('#win-gone')).toHaveCount(0);
    await expect(row(b, sid)).toHaveCount(1);
    await other.close();
  });

  test('FR-UQF-5: 알림 뒤 터미널을 누르면 다시 입력된다', async ({ page, browser, otterServer }) => {
    await waitForInit(page, { clearLocalStorage: true });
    const sid = await addWindow(page);
    const other = await browser.newContext({ baseURL: otterServer.baseURL });
    const b = await other.newPage();
    await waitForInit(b);
    await b.evaluate((id) => (window as any).app.layout.delWindow(id), sid);
    await expect(page.locator('#win-gone')).toBeVisible();
    await page.locator('#area .pn .xterm').first().click();
    await typed(page, 'back-$((3+4))');
    await expect(page.locator('#area .pn.focused .xterm-rows')).toContainText('back-7');
    await other.close();
  });
});

test.describe('창 목록 (FR-UQF-6·8)', () => {
  test('FR-UQF-6: 활성 창의 행을 눌러도 터미널에 입력되고 Backspace 가 창을 닫지 않는다', async ({ page }) => {
    await waitForInit(page, { clearLocalStorage: true });
    const sid = await addWindow(page);
    await row(page, sid).click();
    await expect.poll(() => focusInTerm(page)).toBe(true);
    await page.keyboard.type('echo rowx');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('-$((2+3))');
    await page.keyboard.press('Enter');
    await expect(page.locator('#area .pn.focused .xterm-rows')).toContainText('row-5');
    await expect(row(page, sid)).toHaveCount(1);
  });

  test('FR-UQF-6: 마우스로 누른 그룹 머리에서는 Backspace 가 지우지 않고, 키로 온 행에서는 지운다', async ({ page }) => {
    await waitForInit(page, { clearLocalStorage: true });
    const gid = await page.evaluate(() => (window as any).app.layout.groups.newGroup('g').id as string);
    const head = page.locator(`#windows [data-group-id="${gid}"]`);
    await head.click();
    await head.focus();
    await head.click();
    await page.keyboard.press('Backspace');
    await expect(head).toHaveCount(1);
    await page.locator('#windows .si').first().focus();
    await page.keyboard.press('End');
    await page.keyboard.press('Backspace');
    await expect(head).toHaveCount(0);
  });

  test('FR-UQF-8: 창이 많아도 활성 창의 행이 목록 안에 보인다', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 420 });
    await waitForInit(page, { clearLocalStorage: true });
    const inView = () => page.evaluate(() => {
      const l = document.getElementById('windows')!.getBoundingClientRect();
      const r = document.querySelector('#windows .si.active')!.getBoundingClientRect();
      return r.top >= l.top - 1 && r.bottom <= l.bottom + 1;
    });
    for (let i = 0; i < 13; i++) await addWindow(page);
    expect(await inView()).toBe(true);
    await page.keyboard.press('Control+Shift+BracketRight');
    await expect.poll(inView).toBe(true);
    await page.keyboard.press('Control+Shift+BracketLeft');
    await expect.poll(inView).toBe(true);
  });
});

test.describe('프리셋·분할·일괄 닫기 (FR-UQF-7·9·10)', () => {
  test('FR-UQF-7: 프리셋은 설정 탭을 세지 않고, 불러와도 셸이 더 생기지 않는다', async ({ page, request }) => {
    await waitForInit(page, { clearLocalStorage: true });
    await page.evaluate(() => (window as any).app.settings._openSettings('presets'));
    await page.locator('#preset-save').click();
    const item = page.locator('.preset-item').last();
    await expect(item.locator('.preset-desc')).toHaveText('탭 1개');
    const tools = async () => (await (await request.get('/api/state')).json()).tools.length as number;
    const before = await tools();
    const wins = (await plainIds(page)).length;
    await page.evaluate(async () => {
      const w = window as any;
      await w.app.layout.winState._loadPreset(document.querySelectorAll('.preset-item').length - 1);
    });
    await expect.poll(async () => (await plainIds(page)).length).toBe(wins + 1);
    await waitSettled(page);
    expect(await tools()).toBe(before + 1);
    await page.evaluate(() => (window as any).app.settings._openSettings('presets'));
    await page.evaluate(() => {
      const s = (window as any).app.settings.section('presets');
      s._deletePreset(document.querySelectorAll('.preset-item').length - 1);
    });
  });

  test('FR-UQF-9: 칸이 80px 보다 좁아지는 분할은 막고 알린다', async ({ page }) => {
    await waitForInit(page, { clearLocalStorage: true });
    for (let i = 0; i < 8; i++) await page.keyboard.press('Control+Shift+H');
    await expect(page.locator('.toast.err')).toHaveText(/나눌 수 없습니다/);
    await waitSettled(page);
    const w = await page.locator('#area .pn').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
    expect(w.length).toBeGreaterThan(2);
    expect(Math.min(...w)).toBeGreaterThanOrEqual(79);
  });

  test('FR-UQF-10: 오른쪽 탭 모두 닫기는 한 번 묻고, 취소하면 아무것도 닫지 않는다', async ({ page }) => {
    await waitForInit(page, { clearLocalStorage: true });
    for (let i = 2; i <= 4; i++) {
      await page.keyboard.press('Control+Shift+T');
      await expect(page.locator('#area .pn-tab')).toHaveCount(i);
    }
    await waitSettled(page);
    const names = page.locator('#area .pn-tab');
    await names.nth(2).locator('.pn-tab-label').dblclick();
    await page.keyboard.type('바쁜탭');
    await page.keyboard.press('Enter');
    await expect(names.nth(2)).toHaveClass(/active/);
    await page.locator('#area .pn.focused .xterm').click();
    await page.keyboard.type('sleep 300');
    await page.keyboard.press('Enter');
    const tool = (await names.nth(2).getAttribute('data-toolid'))!;
    await expect.poll(() => page.evaluate((id) => (window as any).app.tool._isToolBusy(id), tool)).toBeTruthy();
    const closeRight = async () => {
      await names.first().click({ button: 'right' });
      await page.locator('.tab-menu [data-id="close-right"]').click();
    };

    await closeRight();
    const box = page.locator('.confirm-overlay');
    await expect(box).toContainText('바쁜탭');
    await expect(names).toHaveCount(4);
    await box.locator('.confirm-cancel').click();
    await expect(box).toHaveCount(0);
    await waitSettled(page);
    await expect(names).toHaveCount(4);

    await closeRight();
    await box.locator('.confirm-ok').click();
    await expect(names).toHaveCount(1);
    await expect(box).toHaveCount(0);
  });
});

test.describe('목록 패널의 단추 (FR-UQF-11·12)', () => {
  const STOPPED = { state: 'stopped', installed: true, ready: false };

  test('FR-UQF-11: 상태를 모를 때 누르면 곧바로 확인 중을 보이고, 여러 번 눌러도 안내창은 하나다', async ({ page }) => {
    let asked = 0;
    await page.route('**/api/sandbox/runtime', async (r) => {
      if (!asked++) { await r.fulfill({ status: 503, body: '' }); return }
      await new Promise((ok) => setTimeout(ok, 1500));
      await r.fulfill({ json: STOPPED });
    });
    await waitForInit(page, { clearLocalStorage: true });
    const btn = page.locator('#add-sandbox-window');
    await btn.click();
    await expect(page.locator('.sbx-progress')).toBeVisible({ timeout: 800 });
    await btn.click({ force: true });
    await btn.click({ force: true });
    await expect(page.locator('.confirm-overlay')).toHaveCount(1);
    expect(asked).toBe(2);
    await expect(page.locator('.sbx-progress')).toHaveCount(0);
  });

  test('FR-UQF-11: 멎은 것을 이미 알면 기다리지 않고 안내창부터 띄우고, 그사이 살아나면 이어 간다', async ({ page }) => {
    let calls = 0;
    await page.route('**/api/sandbox/runtime', async (r) => {
      if (calls++) await new Promise((ok) => setTimeout(ok, 2500));
      await r.fulfill({ json: calls > 1 ? { state: 'ok', installed: true, ready: true } : STOPPED });
    });
    await page.route('**/api/sandbox/profiles', (r) => r.fulfill({ json: [{ name: 'scratch', isolated: true }] }));
    await waitForInit(page, { clearLocalStorage: true });
    await expect(page.locator('#add-sandbox-window')).toHaveAttribute('data-unavailable', '');
    await page.locator('#add-sandbox-window').click();
    await expect(page.locator('.sbx-rt')).toBeVisible({ timeout: 1000 });
    await expect(page.locator('.sbx-rt')).toHaveCount(0);
    await expect(page.locator('.confirm-overlay')).toHaveCount(1);
  });

  test('FR-UQF-12: 단추의 글자는 다 보이거나 아예 없고, 단추끼리 겹치지 않는다', async ({ page }) => {
    await waitForInit(page, { clearLocalStorage: true });
    for (const preset of [false, true]) for (const width of [130, 160, 200, 260, 340]) {
      const bad = await page.evaluate(([p, w]) => {
        document.documentElement.style.setProperty('--sb-w', w + 'px');
        document.getElementById('sidebar')!.style.width = w + 'px';
        document.getElementById('add-preset')!.style.display = p ? '' : 'none';
        const out: string[] = [];
        for (const l of document.querySelectorAll<HTMLElement>('#sb-panel-windows .sb-actions .ui-btn-label'))
          if (l.offsetWidth && l.scrollWidth > l.clientWidth) out.push('잘림:' + l.textContent);
        const at = ['add-window', 'add-preset', 'add-group'].map((id) => document.getElementById(id)!).filter((e) => e.offsetWidth);
        const box = document.getElementById('add-sandbox-window')!.getBoundingClientRect();
        const next = at[1].getBoundingClientRect();
        if (box.right > next.left + 0.5) out.push('겹침');
        const panel = document.getElementById('sb-panel-windows')!.getBoundingClientRect();
        if (at[at.length - 1].getBoundingClientRect().right > panel.right) out.push('넘침');
        return out;
      }, [preset, width] as const);
      expect(bad, `preset=${preset} width=${width}`).toEqual([]);
    }
  });
});
