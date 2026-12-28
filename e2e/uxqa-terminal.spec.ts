import { mkdirSync, writeFileSync } from 'fs';

import { Page } from '@playwright/test';

import { test, expect, waitForInit, waitShellReady, waitSettled, freshDir, JSON_HDR } from './fixtures';
import { isWin, realPath, tmpPath } from './osenv';

const FIND = 'ControlOrMeta+f';
const PASTE = 'ControlOrMeta+v';
const SLEEP_WAIT_MS = 3000;
const OVERLAY_WAIT_MS = 1000;

test.skip(isWin, 'POSIX 셸의 출력으로 잰다');
test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const pane = (page: Page, fn: string) => page.evaluate(`((p) => (${fn})(p))(window.app.testing.focusedTerminal())`);
const screen = (page: Page) => page.locator('#area .pn.focused .tp.vis');
const clip = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
const setClip = (page: Page, s: string) => page.evaluate((v) => navigator.clipboard.writeText(v), s);
const historyOpen = (page: Page) => pane(page, 'p => p.history.isOpen');

const bufferHas = (s: string) => `p => { const b = p.term.buffer.active; for (let i = b.length - 1; i >= 0; i--) if ((b.getLine(i)?.translateToString(true) || '').trim() === '${s}') return true; return false }`;

const visible = `p => { const b = p.term.buffer.active, out = []; for (let i = 0; i < p.term.rows; i++) out.push((b.getLine(b.viewportY + i)?.translateToString(true) || '').trimEnd()); return out }`;

const viewLines = `p => { const v = p.history.view; if (!v) return []; const b = v.buffer.active, out = []; for (let i = 0; i < b.length; i++) { const s = b.getLine(i).translateToString(true).trim(); if (s) out.push(s) } return out }`;

const promptAfter = (s: string) => `p => { const b = p.term.buffer.active, l = (b.getLine(b.baseY + b.cursorY)?.translateToString(true) || '').trim(); return !!l && l !== '${s}' }`;

const focusedId = async (page: Page) => String(await pane(page, 'p => p.id'));

async function slept(page: Page, id: string) {
  await expect.poll(() => page.evaluate((v) => {
    const a = (window as any).app, p = a.tools.get(a.slot.slotKey(v, 0));
    return !!p.term && !p._sock.live && !p._sock.want;
  }, id), { timeout: 10000 }).toBe(true);
}

async function still(page: Page, fn: string) {
  let last = '';
  await expect.poll(async () => {
    const now = JSON.stringify(await pane(page, fn)), same = now === last;
    last = now;
    return same;
  }).toBe(true);
}

async function start(page: Page) {
  await waitForInit(page, { clearLocalStorage: true });
  await waitShellReady(page);
  await page.click('#area .pn.focused .xterm-screen');
}

async function run(page: Page, request: any, text: string, done?: string) {
  const id = await pane(page, 'p => p.id');
  const mark = 'done' + Math.random().toString(36).slice(2, 8);
  const tail = done ?? `; printf '%s%s\\n' ${mark.slice(0, 5)} ${mark.slice(5)}`;
  const res = await request.post('/api/tools/input', { headers: JSON_HDR, data: { id, text: text + tail, execute: true } });
  expect(res.ok()).toBe(true);
  if (done !== undefined) return;
  await expect.poll(() => pane(page, bufferHas(mark)), { timeout: 20000 }).toBe(true);
  await expect.poll(() => pane(page, promptAfter(mark))).toBe(true);
}

async function over(page: Page) {
  const box = (await screen(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
}

async function openHistory(page: Page) {
  await over(page);
  await expect.poll(async () => {
    await page.mouse.wheel(0, -20000);
    return historyOpen(page);
  }, { timeout: 20000 }).toBe(true);
}

async function addTab(page: Page) {
  await page.evaluate(async () => { const a = (window as any).app; await a.layout.tabAdd.addTab(a.focused, 'terminal') });
  await waitSettled(page);
  await waitShellReady(page);
}

async function goTab(page: Page, i: number) {
  await page.evaluate((n) => {
    const a = (window as any).app;
    const pn = a.tool.life.findToolLocation(a.testing.focusedTerminal().id).pane;
    a.layout.tabOps.switchTab(pn.id, pn.tabs[n].id, 0);
  }, i);
}

async function spySends(page: Page) {
  await page.evaluate(() => {
    const p = (window as any).app.testing.focusedTerminal();
    (window as any).__sent = [];
    const orig = p._send.bind(p);
    p._send = (m: Uint8Array) => { if (m[0] === 0) (window as any).__sent.push(new TextDecoder().decode(m.subarray(1))); return orig(m) };
  });
}
const sent = (page: Page) => page.evaluate(() => ((window as any).__sent as string[]).join(''));

async function menu(page: Page, id: string, at = '#area .pn.focused .tp.vis') {
  await page.locator(at).click({ button: 'right', position: { x: 200, y: 60 } });
  return page.locator('.ui-menu.term-menu .ui-menu-item[data-id="' + id + '"]');
}

test.describe('FR-UQF-23 붙여넣은 글의 제어 문자', () => {
  const EVIL = 'safe\x1b[201~\necho INJ$((40+0))\n';
  for (const way of ['단축키', '메뉴']) {
    test(way + ': 본문의 ESC 는 보내지 않는다', async ({ page }) => {
      await start(page);
      await page.keyboard.type("printf '\\033[?2004h'\n");
      await expect.poll(() => pane(page, 'p => p.term.modes.bracketedPasteMode')).toBe(true);
      await setClip(page, EVIL);
      await spySends(page);
      if (way === '메뉴') await (await menu(page, 'paste')).click();
      else await page.keyboard.press(PASTE);
      await expect.poll(() => sent(page)).toContain('INJ');
      const s = await sent(page);
      expect(s.slice(s.indexOf('\x1b[200~'))).toBe('\x1b[200~safe[201~\recho INJ$((40+0))\r\x1b[201~');
    });
  }

  test('ESC 가 없는 글은 그대로 붙는다', async ({ page }) => {
    await start(page);
    await setClip(page, '한글 plain_93');
    await spySends(page);
    await page.keyboard.press(PASTE);
    await expect.poll(() => sent(page)).toContain('한글 plain_93');
  });
});

test.describe('기록 보기', () => {
  const FILL = "seq -f 'H%05g' 1 8000";

  test('FR-UQF-19 휠만으로 서버 기록의 맨 처음까지 간다', async ({ page, request }) => {
    await start(page);
    await run(page, request, FILL);
    await openHistory(page);
    await expect.poll(async () => {
      await page.mouse.wheel(0, -20000);
      return ((await pane(page, viewLines)) as string[]).includes('H00001');
    }, { timeout: 30000 }).toBe(true);
    const nums = ((await pane(page, viewLines)) as string[]).filter((s) => /^H\d{5}$/.test(s)).map((s) => Number(s.slice(1)));
    nums.forEach((n, i) => expect(n).toBe(i + 1));
  });

  test('FR-UQF-19 본문을 누르지 않아도 Shift+PageUp 이 기록 보기를 굴리고 더 받는다', async ({ page, request }) => {
    await start(page);
    await run(page, request, FILL);
    await openHistory(page);
    const n0 = ((await pane(page, viewLines)) as string[]).length;
    await expect.poll(async () => {
      for (let i = 0; i < 20; i++) await page.keyboard.press('Shift+PageUp');
      return ((await pane(page, viewLines)) as string[]).length;
    }, { timeout: 30000 }).toBeGreaterThan(n0);
    expect(await historyOpen(page)).toBe(true);
  });

  test('묶음이 늦게 와도 처음 올린 휠은 사라지지 않는다', async ({ page, request }) => {
    let release = () => {};
    const gate = new Promise<void>((r) => { release = r });
    let asked = 0;
    await page.route('**/b/uiact.js*', async (route) => { asked++; await gate; await route.continue() });
    await start(page);
    await run(page, request, FILL);
    await over(page);
    await expect.poll(async () => {
      await page.mouse.wheel(0, -20000);
      return pane(page, 'p => p.term.buffer.active.viewportY');
    }, { timeout: 20000 }).toBe(0);
    await page.mouse.wheel(0, -200);
    await expect.poll(() => pane(page, 'p => !!p.history.gest')).toBe(true);
    expect(asked).toBe(1);
    expect(await historyOpen(page)).toBe(false);
    release();
    await expect.poll(() => historyOpen(page), { timeout: 10000 }).toBe(true);
  });

  async function dragView(page: Page) {
    const b = (await page.locator('.tp-hist .xterm-screen').boundingBox())!;
    await page.mouse.move(b.x + 2, b.y + 40);
    await page.mouse.down();
    await page.mouse.move(b.x + 120, b.y + 90, { steps: 6 });
    await page.mouse.up();
    const sel = String(await pane(page, 'p => p.history.view.getSelection()'));
    expect(sel).toMatch(/H\d{5}/);
    return sel;
  }

  for (const key of ['Meta+c', 'Control+c', '메뉴']) {
    test('FR-UQF-20 고른 글자를 복사한다: ' + key, async ({ page, request }) => {
      await start(page);
      await run(page, request, FILL);
      await openHistory(page);
      await setClip(page, 'sentinel');
      const sel = await dragView(page);
      if (key === '메뉴') await (await menu(page, 'copy')).click();
      else await page.keyboard.press(key);
      await expect.poll(() => clip(page)).toBe(sel);
      expect(await historyOpen(page)).toBe(true);
      await expect(page.locator('#toast-host')).toContainText('복사');
    });
  }

  test('FR-UQF-33 창을 줄이면 기록 보기도 다시 맞는다', async ({ page, request }) => {
    await start(page);
    await run(page, request, FILL);
    await openHistory(page);
    const before = Number(await pane(page, 'p => p.term.rows'));
    await page.setViewportSize({ width: 900, height: 520 });
    await expect.poll(() => pane(page, 'p => p.term.rows')).toBeLessThan(before);
    await expect.poll(() => pane(page, 'p => p.history.view.cols === p.term.cols && p.history.view.rows === p.term.rows')).toBe(true);
    await expect.poll(() => page.evaluate(() => {
      const box = document.querySelector('.tp-hist')!.getBoundingClientRect(), s = document.querySelector('.tp-hist .xterm-screen')!.getBoundingClientRect();
      return Math.max(s.right - box.right, s.bottom - box.bottom);
    })).toBeLessThanOrEqual(0);
  });
});

test.describe('이전 기록에서 찾기', () => {
  async function findOlder(page: Page, q: string) {
    await page.keyboard.press(FIND);
    await page.fill('#search-input', q);
    await page.click('#search-older');
  }

  test('FR-UQF-21 clear 뒤에도 서버 기록에서 찾는다', async ({ page, request }) => {
    await start(page);
    await run(page, request, 'clear; printf "OLD%s\\n" Z1; seq 1 9000');
    await findOlder(page, 'OLDZ1');
    await expect(page.locator('#search-older-list .search-older-hit').filter({ hasText: /^OLDZ1$/ })).toHaveCount(1);
  });

  test('FR-UQF-21 새 탭에서도 찾는다', async ({ page, request }) => {
    await start(page);
    await addTab(page);
    await run(page, request, 'printf "OLD%s\\n" Z2; seq 1 9000');
    await findOlder(page, 'OLDZ2');
    await expect(page.locator('#search-older-list .search-older-hit').filter({ hasText: /^OLDZ2$/ })).toHaveCount(1);
  });

  test('FR-UQF-22·34 결과가 모두 화면 안에 있고, 고르면 그 줄이 강조된다', async ({ page, request }) => {
    await start(page);
    await run(page, request, 'for i in 1 2 3 4 5 6 7 8 9; do echo "nine$i-hit"; done; seq 1 9000');
    await findOlder(page, '-hit');
    const hits = page.locator('#search-older-list .search-older-hit');
    await expect.poll(() => hits.count()).toBeGreaterThanOrEqual(9);
    const box = (await page.locator('#search-older-list').boundingBox())!;
    const bar = (await page.locator('#search-bar').boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y + 1);
    await hits.filter({ hasText: /^nine4-hit$/ }).click();
    await expect.poll(() => historyOpen(page)).toBe(true);
    await expect(page.locator('.tp-hist-hit')).toBeVisible();
    const at = await page.evaluate(() => {
      const v = (window as any).app.testing.focusedTerminal().history.view;
      const m = document.querySelector('.tp-hist-hit')!.getBoundingClientRect(), s = document.querySelector('.tp-hist .xterm-screen')!.getBoundingClientRect();
      const row = Math.round((m.top - s.top) / (s.height / v.rows));
      return v.buffer.active.getLine(v.buffer.active.viewportY + row).translateToString(true).trim();
    });
    expect(at).toBe('nine4-hit');
  });

  test('FR-UQF-31 깨진 정규식은 일반 찾기와 같은 문구다', async ({ page }) => {
    await start(page);
    await page.keyboard.press(FIND);
    await page.click('#search-regex');
    await page.fill('#search-input', '(');
    await expect(page.locator('#search-count')).toHaveText('정규식 오류');
    await page.evaluate(() => { document.getElementById('search-count')!.textContent = '' });
    await page.click('#search-older');
    await expect(page.locator('#search-count')).toHaveText('정규식 오류');
  });
});

test.describe('찾기 줄', () => {
  test('FR-UQF-32 탭을 바꾸면 그 탭의 결과로 바뀐다', async ({ page, request }) => {
    await start(page);
    await addTab(page);
    await goTab(page, 0);
    await run(page, request, 'printf "uniq%s\\n" word');
    await page.keyboard.press(FIND);
    await page.fill('#search-input', 'uniqword');
    await expect(page.locator('#search-count')).toHaveText('1/1');
    await goTab(page, 1);
    await expect(page.locator('#search-count')).toHaveText('없음');
    await goTab(page, 0);
    await expect(page.locator('#search-count')).toHaveText('1/1');
  });

  test('FR-UQF-38 한 줄 선택은 검색어가 되고, 여러 줄 선택은 아니다', async ({ page, request }) => {
    await start(page);
    await run(page, request, 'printf "seed%s\\n" word77');
    await pane(page, "p => { const b = p.term.buffer.active; for (let i = 0; i < b.length; i++) if (b.getLine(i).translateToString(true) === 'seedword77') p.term.select(0, i, 10) }");
    await page.keyboard.press(FIND);
    await expect(page.locator('#search-input')).toHaveValue('seedword77');
    await expect(page.locator('#search-count')).toHaveText(/^\d+\/\d+$/);
    await page.keyboard.press('Escape');
    await pane(page, "p => { const b = p.term.buffer.active; for (let i = 0; i < b.length; i++) if (b.getLine(i).translateToString(true) === 'seedword77') p.term.selectLines(i, i + 1) }");
    expect(String(await pane(page, 'p => p.term.getSelection()')).trim()).toContain('\n');
    await page.keyboard.press(FIND);
    await expect(page.locator('#search-input')).toHaveValue('');
  });

  for (const plat of ['macOS', 'Linux']) {
    test('FR-UQF-39 Ctrl+F: ' + plat, async ({ page }) => {
      await page.addInitScript((pl) => {
        Object.defineProperty(navigator, 'userAgentData', { get: () => ({ platform: pl }), configurable: true });
      }, plat);
      await start(page);
      await spySends(page);
      await page.keyboard.press('Control+f');
      if (plat === 'macOS') {
        await expect.poll(() => sent(page)).toContain('\x06');
        await expect(page.locator('#search-bar')).toBeHidden();
        await page.keyboard.press('Meta+f');
      }
      await expect(page.locator('#search-bar')).toBeVisible();
    });
  }

  test('FR-UQF-27 일치한 글자의 대비가 4.5 이상이다', async ({ page, request }) => {
    await start(page);
    await run(page, request, 'printf "need%s need%s\\n" le le');
    await page.keyboard.press(FIND);
    await page.fill('#search-input', 'needle');
    await expect(page.locator('#search-count')).toHaveText(/^\d+\/\d+$/);
    const ratios = await page.evaluate(() => {
      const lum = (c: string) => {
        const v = c.match(/[\d.]+/g)!.slice(0, 3).map(Number).map((x) => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 });
        return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
      };
      return [...document.querySelectorAll('#area .pn.focused .xterm-rows span')].filter((e) => 'needle'.includes((e.textContent || '').trim()) && (e.textContent || '').trim())
        .map((e) => { const s = getComputedStyle(e); return s.backgroundColor === 'rgba(0, 0, 0, 0)' ? null : [lum(s.color), lum(s.backgroundColor)] })
        .filter(Boolean).map((p) => { const [a, b] = p as number[]; return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) });
    });
    expect(ratios.length).toBeGreaterThan(0);
    for (const r of ratios) expect(r).toBeGreaterThanOrEqual(4.5);
  });
});

test.describe('끝난 셸과 잠든 탭', () => {
  test('FR-UQF-24 셸이 끝난 안내와 마지막 출력은 탭을 다녀와도 남는다', {
    annotation: { type: 'TEST-16', description: '덮개가 걷히지 않음과 잠들지 않음을 잰다. 기다릴 신호가 없다' },
  }, async ({ page, request }) => {
    await start(page);
    await addTab(page);
    await goTab(page, 0);
    await run(page, request, 'printf "last%s\\n" words');
    await run(page, request, 'exit', '');
    const ov = page.locator('#area .pn.focused .tp.vis .tp-overlay.visible');
    await expect(ov).toBeVisible();
    await page.waitForTimeout(OVERLAY_WAIT_MS);
    await expect(ov.locator('.tp-ov-close')).toBeVisible();
    await goTab(page, 1);
    await page.waitForTimeout(SLEEP_WAIT_MS);
    await goTab(page, 0);
    await expect(ov.locator('.tp-ov-new')).toBeVisible();
    await expect.poll(() => pane(page, bufferHas('lastwords'))).toBe(true);
  });

  test('FR-UQF-28 보던 자리는 잠들었다 깨어도 그대로다', async ({ page, request }) => {
    await start(page);
    await addTab(page);
    await goTab(page, 0);
    await run(page, request, "seq -f 'V%04g' 1 500");
    await over(page);
    await page.mouse.wheel(0, -3000);
    await expect.poll(async () => ((await pane(page, visible)) as string[]).includes('V0500')).toBe(false);
    await still(page, visible);
    const before = await pane(page, visible);
    const id = await focusedId(page);
    await goTab(page, 1);
    await slept(page, id);
    await goTab(page, 0);
    await expect.poll(() => pane(page, visible)).toEqual(before);
  });

  test('FR-UQF-28 맨 아래에 있던 탭은 깨어도 맨 아래다', async ({ page, request }) => {
    await start(page);
    await addTab(page);
    await goTab(page, 0);
    await run(page, request, 'seq 1 500');
    const id = await focusedId(page);
    await goTab(page, 1);
    await slept(page, id);
    await goTab(page, 0);
    await expect.poll(() => pane(page, bufferHas('500'))).toBe(true);
    await expect.poll(() => pane(page, 'p => p.term.buffer.active.viewportY === p.term.buffer.active.baseY')).toBe(true);
  });

  test('FR-UQF-44 키운 뒤 잠들었다 깨어도 아래가 비지 않는다', async ({ page, request }) => {
    await start(page);
    await addTab(page);
    await goTab(page, 0);
    await run(page, request, 'seq 1 300');
    const id = await focusedId(page);
    const size = 'p => p._ptyRows === p.term.rows ? p.term.rows : 0';
    await page.setViewportSize({ width: 1280, height: 450 });
    await expect.poll(async () => { const n = Number(await pane(page, size)); return n > 0 && n < 25 }).toBe(true);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(() => pane(page, size)).toBeGreaterThan(30);
    await goTab(page, 1);
    await slept(page, id);
    await goTab(page, 0);
    await expect.poll(() => pane(page, bufferHas('300'))).toBe(true);
    const gap = await pane(page, 'p => { const b = p.term.buffer.active; return p.term.rows - 1 - b.cursorY }');
    expect(gap).toBeLessThanOrEqual(1);
  });
});

test.describe('복사와 지우기', () => {
  test('FR-UQF-40 모두 선택의 복사는 끝의 빈 줄이 없고 알림이 뜬다 (메뉴·단축키)', async ({ page, request }) => {
    await start(page);
    await run(page, request, 'printf "tail%s\\n" line');
    for (const way of ['메뉴', 'ControlOrMeta+c']) {
      await setClip(page, 'sentinel');
      await (await menu(page, 'selectAll')).click();
      if (way === '메뉴') await (await menu(page, 'copy')).click();
      else await page.keyboard.press(way);
      await expect.poll(() => clip(page)).toContain('tailline');
      expect(await clip(page)).not.toMatch(/\n\s*$/);
      await expect(page.locator('#toast-host')).toContainText('복사');
      await pane(page, 'p => p.term.clearSelection()');
    }
  });

  test('FR-UQF-37 지우기는 화면과 기록을 비우고, 다시 그려도 돌아오지 않는다', async ({ page, request }) => {
    await start(page);
    await run(page, request, 'printf "gone%s\\n" text; seq 1 300');
    await (await menu(page, 'clear')).click();
    await expect.poll(() => pane(page, bufferHas('300'))).toBe(false);
    await expect.poll(() => pane(page, 'p => p.term.buffer.active.baseY')).toBe(0);
    await page.keyboard.type('echo alive$((1+1))\n');
    await expect.poll(() => pane(page, bufferHas('alive2'))).toBe(true);
    await page.reload();
    await waitForInit(page);
    await waitShellReady(page);
    await expect.poll(() => pane(page, bufferHas('alive2'))).toBe(true);
    expect(await pane(page, bufferHas('gonetext'))).toBe(false);
    expect(await pane(page, bufferHas('300'))).toBe(false);
  });

  test('FR-UQF-36 위를 보는 동안 맨 아래로 단추가 서고, 누르면 내려간다', async ({ page, request }) => {
    await start(page);
    await run(page, request, 'seq 1 300');
    const down = page.locator('#area .pn.focused .tp.vis .tp-down');
    await expect(down).toBeHidden();
    await over(page);
    await page.mouse.wheel(0, -1500);
    await expect(down).toBeVisible();
    await expect(down).not.toHaveClass(/\bnew\b/);
    await run(page, request, 'echo more', '');
    await expect(down).toHaveClass(/\bnew\b/);
    await down.click();
    await expect(down).toBeHidden();
    await page.keyboard.type('echo typed$((1+1))\n');
    await expect.poll(() => pane(page, bufferHas('typed2'))).toBe(true);
  });

  test('FR-UQF-45 너무 큰 OSC 52 는 못 했다고 알린다', async ({ page, request }) => {
    await start(page);
    await setClip(page, 'sentinel');
    await run(page, request, "printf '\\033]52;c;'; head -c 900000 /dev/zero | tr '\\0' 'a' | base64 | tr -d '\\n'; printf '\\007'");
    await expect(page.locator('#toast-host .toast.err')).toContainText('너무 커서');
    expect(await clip(page)).toBe('sentinel');
  });
});

test.describe('파일과 링크', () => {
  async function inDir(page: Page, request: any, name: string) {
    const dir = realPath(freshDir(tmpPath(name)));
    mkdirSync(dir + '/fold', { recursive: true });
    writeFileSync(dir + '/fold/a.txt', 'a');
    writeFileSync(dir + '/one.txt', 'one');
    await run(page, request, 'cd ' + dir);
    return dir;
  }

  test('FR-UQF-25 download: 없는 파일·인자 없음은 오류, 폴더는 zip', async ({ page, request, otterServer }) => {
    const download = otterServer.home + '/bin/download';
    await start(page);
    await inDir(page, request, 'uxqa-dl');
    await run(page, request, download + ' nope.txt; echo "rc=$?"');
    expect(await pane(page, bufferHas('rc=1'))).toBe(true);
    expect(await screen(page).innerText()).toContain('nope.txt');
    await run(page, request, download + '; echo "none=$?"');
    expect(await pane(page, bufferHas('none=1'))).toBe(true);
    const zip = page.waitForEvent('download');
    await run(page, request, download + ' fold; echo "zip=$?"');
    expect((await zip).suggestedFilename()).toBe('fold.zip');
    expect(await pane(page, bufferHas('zip=0'))).toBe(true);
    const one = page.waitForEvent('download');
    await run(page, request, download + ' one.txt');
    expect((await one).suggestedFilename()).toBe('one.txt');
  });

  test('FR-UQF-29 올리지 못한 이유를 보인다', async ({ page, request }) => {
    await start(page);
    const dir = await inDir(page, request, 'uxqa-up');
    await run(page, request, 'chmod 555 ' + dir);
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(['x'], 'f.txt'));
      (window as any).app.testing.focusedTerminal().el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    });
    const err = page.locator('#toast-host .toast.err');
    await expect(err).toContainText('f.txt');
    await expect(err).toContainText('권한');
    await run(page, request, 'chmod 755 ' + dir);
  });

  test('FR-UQF-30 OSC 8 링크는 실제 주소를 보이는 앱 확인창으로 연다', async ({ page, request, context }) => {
    await context.route('https://example.com/**', (r) => r.fulfill({ body: 'ok' }));
    await start(page);
    let native = 0;
    page.on('dialog', (d) => { native++; d.dismiss() });
    await run(page, request, "clear; printf '\\033]8;;https://example.com/real\\033\\\\linktext\\033]8;;\\033\\\\\\n'");
    const at = await page.evaluate(() => {
      const p = (window as any).app.testing.focusedTerminal(), b = p.term.buffer.active;
      const s = p.el.querySelector('.xterm-screen').getBoundingClientRect();
      for (let i = 0; i < p.term.rows; i++) if (b.getLine(b.viewportY + i).translateToString(true) === 'linktext') return { x: s.left + 20, y: s.top + (i + 0.5) * s.height / p.term.rows };
      return null;
    });
    await page.mouse.move(at!.x, at!.y - 1);
    await page.mouse.move(at!.x + 4, at!.y);
    await page.mouse.click(at!.x + 4, at!.y);
    const dlg = page.locator('.ui-modal').filter({ hasText: 'https://example.com/real' });
    await expect(dlg).toBeVisible();
    expect(native).toBe(0);
    const opened = context.waitForEvent('page');
    await page.keyboard.press('Enter');
    expect((await opened).url()).toBe('https://example.com/real');
  });

  test('FR-UQF-35 조합 중인 글자는 테마의 색에 밑줄이다', async ({ page }) => {
    await start(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.imeSetComposition', { text: '한', selectionStart: 1, selectionEnd: 1 });
    const view = screen(page).locator('.composition-view.active');
    await expect(view).toHaveText('한');
    const c = await view.evaluate((el) => {
      const probe = document.createElement('div');
      probe.style.cssText = 'background:var(--bg);color:var(--text-bright)';
      document.body.appendChild(probe);
      const a = getComputedStyle(el), b = getComputedStyle(probe);
      return { bg: [a.backgroundColor, b.backgroundColor], fg: [a.color, b.color], line: a.textDecorationLine };
    });
    expect(c.bg[0]).toBe(c.bg[1]);
    expect(c.fg[0]).toBe(c.fg[1]);
    expect(c.line).toBe('underline');
  });

  test('FR-UQF-41 ~ 로 시작하는 경로도 편집기에서 열린다', async ({ page, request, otterServer }) => {
    await start(page);
    writeFileSync(otterServer.home + '/user-home/uxqa-tilde.txt', 'tilde');
    await run(page, request, 'clear; echo "~/uxqa-tilde.txt:1"');
    const row = await pane(page, "p => { const b = p.term.buffer.active; for (let i = 0; i < b.length; i++) if (b.getLine(i).translateToString(true) === '~/uxqa-tilde.txt:1') return i; return -1 }");
    const links = await page.evaluate((y) => new Promise<string[]>((res) => (window as any).app.testing.focusedTerminal()._fileLinks.provideLinks(y + 1, (l: any[]) => res((l || []).map((x) => x.text)))), row as number);
    expect(links).toEqual(['~/uxqa-tilde.txt:1']);
  });
});

test.describe('명령 표식', () => {
  const mark = (page: Page) => page.locator('#area .pn.focused .tp.vis .cmdmark');

  test('FR-UQF-26 표식 메뉴를 닫으면 바로 칠 수 있다', async ({ page, request }) => {
    await start(page);
    await run(page, request, 'echo marked');
    await expect(mark(page).last()).toBeVisible();
    for (const close of ['copy', 'esc']) {
      await mark(page).last().click();
      await expect(page.locator('.cmdmark-menu')).toBeVisible();
      if (close === 'copy') await page.locator('.cmdmark-menu [data-id="copyOutput"]').click();
      else await page.keyboard.press('Escape');
      await expect(page.locator('.cmdmark-menu')).toHaveCount(0);
      await page.keyboard.type('echo ' + close + '$((1+1))\n');
      await expect.poll(() => pane(page, bufferHas(close + '2'))).toBe(true);
    }
  });

  test('FR-UQF-42 기록이 잘린 명령의 출력도 맨 위에서 복사한다', async ({ page, request }) => {
    await start(page);
    await run(page, request, 'seq 1 7000', '');
    await expect.poll(() => pane(page, bufferHas('7000')), { timeout: 20000 }).toBe(true);
    await expect.poll(() => pane(page, promptAfter('7000'))).toBe(true);
    await expect.poll(async () => {
      await page.keyboard.press('Control+Shift+PageUp');
      return pane(page, 'p => p.term.buffer.active.viewportY');
    }).toBe(0);
    await expect(mark(page).first()).toBeVisible();
    await mark(page).first().click();
    await page.locator('.cmdmark-menu [data-id="copyOutput"]').click();
    await expect.poll(async () => (await clip(page)).split('\n').length, { timeout: 15000 }).toBeGreaterThanOrEqual(7000);
    expect((await clip(page)).split('\n')[0]).toBe('1');
  });

  test('FR-UQF-43 백그라운드 작업 알림 뒤에도 표식은 명령 줄에 선다', async ({ page, request }) => {
    await start(page);
    await run(page, request, 'clear');
    const id = await focusedId(page);
    const busy = async () => (await (await request.get('/api/tools/' + id + '/busy')).json()).busy;
    await page.keyboard.type('sleep 2 &\n');
    await expect.poll(busy).toBe(true);
    await expect.poll(busy, { timeout: 10000 }).toBe(false);
    await page.keyboard.type('echo after\n');
    await expect.poll(() => pane(page, bufferHas('after'))).toBe(true);
    await expect.poll(() => pane(page, 'p => { const b = p.term.buffer.active; for (let i = 0; i < b.length; i++) if (/^\\[1\\].*done/i.test(b.getLine(i).translateToString(true))) return true; return false }'), { timeout: 10000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => {
      const p = (window as any).app.testing.focusedTerminal(), b = p.term.buffer.active;
      const s = p.el.querySelector('.xterm-screen').getBoundingClientRect();
      const ms = [...p.el.querySelectorAll('.cmdmark')].map((m) => m.getBoundingClientRect()).sort((a, c) => a.top - c.top);
      if (!ms.length) return '';
      const row = Math.round((ms[ms.length - 1].top - s.top) / (s.height / p.term.rows));
      return b.getLine(b.viewportY + row).translateToString(true);
    }), { timeout: 10000 }).toContain('echo after');
  });
});

test('FR-UQF-28 둘째 터미널에서도 위로 올리고 글자를 고를 때 오류가 나지 않는다', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await start(page);
  for (let i = 0; i < 2; i++) {
    if (i) await addTab(page);
    await run(page, request, 'seq 1 300');
    await screen(page).hover();
    await page.mouse.wheel(0, -600);
    await expect(screen(page).locator('.tp-down')).toBeVisible();
    await pane(page, 'p => p.term.selectAll()');
  }
  expect(errors).toEqual([]);
});
