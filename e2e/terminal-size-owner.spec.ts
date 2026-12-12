import { test, expect, waitForInit, waitShellReady } from './fixtures';

async function client(browser, viewport) {
  const ctx = await browser.newContext({ viewport });
  await ctx.addInitScript(() => sessionStorage.setItem('displayMode', 'desktop'));
  const page = await ctx.newPage();
  await waitForInit(page);
  return { ctx, page };
}

const take = (page) => page.evaluate(() => (window as any).app.focus.setFocus((window as any).app.focused));
const win = (page) => page.evaluate(() => (window as any).app.ws.activeWindow);
const mine = (page) => page.evaluate(() => (window as any).app.clientId);
async function ownerOf(request, w) {
  const r = await request.get('/api/focus');
  return ((await r.json()).owners || {})[w];
}
const pty = (page) => page.evaluate(() => {
  const el = document.querySelector('#area .pn-tab.active[data-toolid]') as HTMLElement;
  const p = (window as any).app.tools.get(el.dataset.toolid);
  return { cols: p._ptyCols, rows: p._ptyRows, own: p._ownCols };
});
const ownCols = (page) => page.evaluate(() => {
  const el = document.querySelector('#area .pn-tab.active[data-toolid]') as HTMLElement;
  const p = (window as any).app.tools.get(el.dataset.toolid);
  return p.sizer.ptySize().cols;
});

test.describe('TERMINAL_SIZE_OWNER_SRS — 손댄 화면이 크기를 정한다', () => {
  test('TC-TSO-1: 남이 쥔 창은 브라우저 포커스·창 전환·알림 이동으로 가져가지 않는다', async ({ browser, request }) => {
    const A = await client(browser, { width: 1600, height: 1000 });
    await take(A.page);
    const w = await win(A.page);
    const idA = await mine(A.page);
    await expect.poll(() => ownerOf(request, w), { timeout: 10000 }).toBe(idA);
    const aCols = await ownCols(A.page);

    const B = await client(browser, { width: 900, height: 700 });
    await B.page.evaluate((wid) => {
      const app = (window as any).app;
      app.testing.windowFocused = true;
      window.dispatchEvent(new Event('focus'));
      app.layout.switchWindow(wid);
      const el = document.querySelector('#area .pn-tab[data-toolid]') as HTMLElement;
      app.attn.jumpToTool(el.dataset.toolid);
    }, w);
    await expect.poll(() => pty(B.page).then((s) => s.cols), { timeout: 10000 }).toBe(aCols);
    expect(await ownerOf(request, w)).toBe(idA);
    await expect(B.page.locator('#area .pn.pn-dimmed')).toHaveCount(1);
    await A.ctx.close();
    await B.ctx.close();
  });

  test('TC-TSO-2: 보기 화면이 칸을 누르면 주인이 되고 PTY 가 그 크기다', async ({ browser, request }) => {
    const A = await client(browser, { width: 1600, height: 1000 });
    await take(A.page);
    const w = await win(A.page);
    const B = await client(browser, { width: 900, height: 700 });
    await expect(B.page.locator('#area .pn.pn-dimmed')).toHaveCount(1, { timeout: 10000 });
    await B.page.locator('#area .pn .pn-body').first().click({ position: { x: 40, y: 80 } });
    const idB = await mine(B.page);
    await expect.poll(() => ownerOf(request, w), { timeout: 10000 }).toBe(idB);
    const bCols = await ownCols(B.page);
    await expect.poll(() => pty(A.page).then((s) => s.cols), { timeout: 10000 }).toBe(bCols);
    await A.ctx.close();
    await B.ctx.close();
  });

  test('TC-TSO-3: 누르지 않고 입력해도 주인이 되고 입력은 셸에 닿는다', async ({ browser, request }) => {
    const A = await client(browser, { width: 1600, height: 1000 });
    await waitShellReady(A.page);
    await take(A.page);
    const w = await win(A.page);
    const B = await client(browser, { width: 900, height: 700 });
    await expect(B.page.locator('#area .pn.pn-dimmed')).toHaveCount(1, { timeout: 10000 });
    await B.page.evaluate(() => {
      const el = document.querySelector('#area .pn-tab.active[data-toolid]') as HTMLElement;
      (window as any).app.tools.get(el.dataset.toolid).term.focus();
    });
    await B.page.keyboard.type('echo tso$((40+3))');
    await B.page.keyboard.press('Enter');
    const idB = await mine(B.page);
    await expect.poll(() => ownerOf(request, w), { timeout: 10000 }).toBe(idB);
    await expect.poll(() => B.page.evaluate(() => {
      const el = document.querySelector('#area .pn-tab.active[data-toolid]') as HTMLElement;
      const b = (window as any).app.tools.get(el.dataset.toolid).term.buffer.active;
      const out = [];
      for (let i = 0; i < b.length; i++) out.push(b.getLine(i)?.translateToString(true) || '');
      return out.join('\n');
    }), { timeout: 10000 }).toContain('tso43');
    await A.ctx.close();
    await B.ctx.close();
  });

  test('TC-TSO-4: 보기 화면에서 새 탭을 만들면 그 창의 주인이 된다', async ({ browser, request }) => {
    const A = await client(browser, { width: 1600, height: 1000 });
    await take(A.page);
    const w = await win(A.page);
    const B = await client(browser, { width: 900, height: 700 });
    await expect(B.page.locator('#area .pn.pn-dimmed')).toHaveCount(1, { timeout: 10000 });
    await B.page.evaluate(() => (window as any).app.executeAction('newTab'));
    const idB = await mine(B.page);
    await expect.poll(() => ownerOf(request, w), { timeout: 10000 }).toBe(idB);
    await A.ctx.close();
    await B.ctx.close();
  });

  test('TC-TSO-6: 보기 화면은 평소 색이고 칩을 누르면 내 크기가 된다', async ({ browser, request }) => {
    const A = await client(browser, { width: 1600, height: 1000 });
    await take(A.page);
    const w = await win(A.page);
    const B = await client(browser, { width: 900, height: 700 });
    const pn = B.page.locator('#area .pn.pn-dimmed').first();
    await expect(pn).toHaveCount(1, { timeout: 10000 });
    const look = () => pn.evaluate((el: HTMLElement) => {
      const body = el.querySelector('.pn-body') as HTMLElement;
      const other = Array.from(body.children).find((c) => !c.classList.contains('pn-dim-hint')) as HTMLElement;
      const after = getComputedStyle(el, '::after');
      return [getComputedStyle(other).filter, getComputedStyle(other).opacity, after.borderTopStyle === 'dashed'].join('|');
    });
    await expect.poll(look, { timeout: 10000 }).toBe('none|1|false');
    const chip = pn.locator('.pn-dim-hint .pn-dim-take');
    await expect(chip).toBeVisible();
    await expect(chip).toHaveText(await B.page.evaluate("t('core.owned_elsewhere_hint')") as string);
    await chip.focus();
    await B.page.keyboard.press('Enter');
    const idB = await mine(B.page);
    await expect.poll(() => ownerOf(request, w), { timeout: 10000 }).toBe(idB);
    await expect(B.page.locator('#area .pn.pn-dimmed')).toHaveCount(0, { timeout: 10000 });
    await A.ctx.close();
    await B.ctx.close();
  });

  test('TC-TSO-7: 남의 크기가 칸보다 크면 줄여서 칸 안에 다 들어온다', async ({ browser }) => {
    const A = await client(browser, { width: 1800, height: 1100 });
    await take(A.page);
    const B = await client(browser, { width: 900, height: 650 });
    await expect(B.page.locator('#area .pn.pn-dimmed')).toHaveCount(1, { timeout: 10000 });
    const fits = () => B.page.evaluate(() => {
      const el = document.querySelector('#area .pn-tab.active[data-toolid]') as HTMLElement;
      const p = (window as any).app.tools.get(el.dataset.toolid);
      const box = p.box.getBoundingClientRect();
      const scr = p.box.querySelector('.xterm-screen').getBoundingClientRect();
      return scr.right <= box.right + 1 && scr.bottom <= box.bottom + 1 && p.term.cols === p._ptyCols;
    });
    await expect.poll(fits, { timeout: 10000 }).toBe(true);
    await B.page.locator('#area .pn .pn-body').first().click({ position: { x: 40, y: 80 } });
    await expect(B.page.locator('#area .pn.pn-dimmed')).toHaveCount(0, { timeout: 10000 });
    await expect.poll(() => B.page.evaluate(() => {
      const el = document.querySelector('#area .pn-tab.active[data-toolid]') as HTMLElement;
      return ((window as any).app.tools.get(el.dataset.toolid).term.element as HTMLElement).style.transform;
    }), { timeout: 10000 }).toBe('');
    await A.ctx.close();
    await B.ctx.close();
  });
});
