import { readFileSync } from 'fs';
import { join } from 'path';

import { Page } from '@playwright/test';

import { VIEW as CHAT, openChat, enterRoom, room, post } from './chat-room-fx';
import {
  test, expect, waitForInit, gitFixture, cleanGitFixture, makeCopyFx, waitShellReady, nextFrames, clickGitView,
} from './fixtures';
import { tmpPath } from './osenv';

const VIEW = { width: 412, height: 839 };
const FRACTIONAL_TIP_PX = 90.4;
const FIXTURES = tmpPath('otter-git-fx-uqfm-' + process.pid);
const copyFx = makeCopyFx(FIXTURES);

test.beforeAll(() => { gitFixture(FIXTURES) });
test.afterAll(() => { cleanGitFixture(FIXTURES) });

const mobile = (page: Page, viewport = VIEW) => waitForInit(page, { mode: 'mobile', viewport });

const key = (page: Page, name: string) => page.locator('#mobile-keybar .mkb-btn[aria-label="' + name + '"]');

async function captureSends(page: Page) {
  await page.evaluate(() => {
    const p = (window as any).app.testing.focusedTerminal();
    (window as any).__sent = [];
    const orig = p._send.bind(p);
    p._send = (m: Uint8Array) => {
      if (m[0] === 0) {
        const s = new TextDecoder().decode(m.subarray(1));
        if (s !== '\x1b[I' && s !== '\x1b[O') (window as any).__sent.push(s);
      }
      return orig(m);
    };
  });
}

const sent = (page: Page) => page.evaluate(() => ((window as any).__sent as string[]).join(''));

const screenText = (page: Page) => page.evaluate(() => {
  const b = (window as any).app.testing.focusedTerminal().term.buffer.active;
  const out: string[] = [];
  for (let i = 0; i < b.length; i++) out.push(b.getLine(i).translateToString(true));
  return out.join('\n');
});

const scrollAt = (page: Page) => page.evaluate(() => {
  const b = (window as any).app.testing.focusedTerminal().term.buffer.active;
  return { y: b.viewportY as number, base: b.baseY as number };
});

const writeTerm = (page: Page, data: string) => page.evaluate((d: string) => new Promise<void>((res) => {
  (window as any).app.testing.focusedTerminal().term.write(d, () => res());
}), data);

async function openTerm(page: Page) {
  await mobile(page);
  await waitShellReady(page);
  await key(page, 'Toggle keyboard').tap();
  await expect.poll(() => page.evaluate(() => document.activeElement?.className || '')).toContain('xterm-helper-textarea');
  await captureSends(page);
}

test.describe('FR-UQF-205: 한글 조합 중의 키바', () => {
  const compose = async (page: Page, text: string) => {
    const cdp = await page.context().newCDPSession(page);
    for (let i = 1; i <= text.length; i++) {
      const part = text.slice(0, i);
      await cdp.send('Input.imeSetComposition', { text: part, selectionStart: part.length, selectionEnd: part.length });
    }
    return cdp;
  };

  test('⏎ 는 조합 글자 뒤에 나가고 명령이 온전히 실행된다', async ({ page }) => {
    await openTerm(page);
    await page.keyboard.insertText('echo ');
    await compose(page, '안녕');
    await key(page, 'Enter').tap();
    await expect.poll(() => sent(page)).toBe('echo 안녕\r');
    await expect.poll(() => screenText(page)).toMatch(/^안녕$/m);
  });

  for (const [name, seq] of [['Tab', '\t'], ['Slash', '/'], ['Interrupt (Ctrl+C)', '\x03']]) {
    test(name + ' 도 조합 글자 뒤에 나간다', async ({ page }) => {
      await openTerm(page);
      await compose(page, '안녕');
      await key(page, name).tap();
      await expect.poll(() => sent(page)).toBe('안녕' + seq);
    });
  }

  test('두 키를 잇달아 눌러도 누른 순서대로 나간다', async ({ page }) => {
    await openTerm(page);
    await compose(page, '가');
    await key(page, 'Slash').tap();
    await key(page, 'Tab').tap();
    await expect.poll(() => sent(page)).toBe('가/\t');
  });

  test('조합이 없으면 곧바로 나가고 포커스가 남는다', async ({ page }) => {
    await openTerm(page);
    await key(page, 'Slash').tap();
    await expect.poll(() => sent(page)).toBe('/');
    expect(await page.evaluate(() => document.activeElement?.className || '')).toContain('xterm-helper-textarea');
  });

  test('조합을 키바로 끝낸 뒤에도 이어서 조합한다', async ({ page }) => {
    await openTerm(page);
    await compose(page, '가');
    await key(page, 'Slash').tap();
    await expect.poll(() => sent(page)).toBe('가/');
    const cdp = await compose(page, '나');
    await cdp.send('Input.insertText', { text: '나' });
    await expect.poll(() => sent(page)).toBe('가/나');
  });
});

test.describe('FR-UQF-208·218: 커서 키', () => {
  const APP_CURSOR = '\x1b[?1h';

  test('응용 커서 모드면 ESC O, 아니면 ESC [ 로 나간다', async ({ page }) => {
    await openTerm(page);
    await key(page, 'Arrow Down').tap();
    await expect.poll(() => sent(page)).toBe('\x1b[B');
    await writeTerm(page, APP_CURSOR);
    for (const n of ['Arrow Down', 'Home', 'End']) await key(page, n).tap();
    await expect.poll(() => sent(page)).toBe('\x1b[B\x1bOB\x1bOH\x1bOF');
  });

  test('less 에서 ↓ 가 한 줄 내린다', async ({ page }) => {
    await openTerm(page);
    await page.keyboard.insertText('seq 1 300 | less');
    await key(page, 'Enter').tap();
    const first = () => page.evaluate(() => {
      const b = (window as any).app.testing.focusedTerminal().term.buffer.active;
      return b.getLine(b.viewportY).translateToString(true).trim();
    });
    await expect.poll(first).toBe('1');
    await key(page, 'Arrow Down').tap();
    await expect.poll(first).toBe('2');
    await page.keyboard.press('q');
  });

  for (const [mods, seq] of [
    [['Control (modifier)'], '\x1b[1;5D'],
    [['Control (modifier)', 'Alt (modifier)'], '\x1b[1;7D'],
    [['Alt (modifier)'], '\x1bb'],
  ] as [string[], string][]) {
    test(mods.join('+') + ' + ← 는 수식이 붙어 나가고 수식은 풀린다', async ({ page }) => {
      await openTerm(page);
      for (const m of mods) await key(page, m).tap();
      await key(page, 'Arrow Left').tap();
      await expect.poll(() => sent(page)).toBe(seq);
      await expect(page.locator('#mobile-keybar .mkb-btn.sticky[data-mod]')).toHaveCount(0);
    });
  }

  test('응용 커서 모드에서도 수식이 붙으면 ESC [1;5 형식이다', async ({ page }) => {
    await openTerm(page);
    await writeTerm(page, APP_CURSOR);
    await key(page, 'Control (modifier)').tap();
    await key(page, 'Home').tap();
    await expect.poll(() => sent(page)).toBe('\x1b[1;5H');
  });

  test('붙잡은 Ctrl 은 화살표 뒤에도 남는다', async ({ page }) => {
    await openTerm(page);
    const ctrl = key(page, 'Control (modifier)');
    await ctrl.tap();
    await ctrl.tap();
    await expect(ctrl).toHaveClass(/locked/);
    await key(page, 'Arrow Right').tap();
    await key(page, 'Arrow Right').tap();
    await expect.poll(() => sent(page)).toBe('\x1b[1;5C\x1b[1;5C');
    await expect(ctrl).toHaveClass(/locked/);
  });
});

test.describe('FR-UQF-209: 입력하면 맨 아래로', () => {
  const scrolledUp = async (page: Page) => {
    await openTerm(page);
    await writeTerm(page, Array.from({ length: 200 }, (_, i) => 'L' + i).join('\r\n'));
    await page.evaluate(() => (window as any).app.testing.focusedTerminal().term.scrollLines(-60));
    const at = await scrollAt(page);
    expect(at.y).toBeLessThan(at.base);
  };
  const atBottom = async (page: Page) => { const s = await scrollAt(page); return s.base - s.y };

  test('키바 ⏎', async ({ page }) => {
    await scrolledUp(page);
    await key(page, 'Enter').tap();
    await expect.poll(() => atBottom(page)).toBe(0);
  });

  test('소프트 키보드 글자', async ({ page }) => {
    await scrolledUp(page);
    await page.keyboard.insertText('x');
    await expect.poll(() => atBottom(page)).toBe(0);
  });

  test('새 출력만으로는 읽던 자리가 남는다', async ({ page }) => {
    await scrolledUp(page);
    const y = (await scrollAt(page)).y;
    await writeTerm(page, '\r\nmore\r\nmore');
    expect((await scrollAt(page)).y).toBe(y);
  });
});

test('FR-UQF-219: 키바 이름표가 화면 안에 선다', async ({ page }) => {
  await openTerm(page);
  await page.addStyleTag({ content: `#mkb-tip{box-sizing:border-box;width:${FRACTIONAL_TIP_PX}px}` });
  const cdp = await page.context().newCDPSession(page);
  const hold = async (name: string) => {
    const b = key(page, name);
    await b.scrollIntoViewIfNeeded();
    const r = (await b.boundingBox())!;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x + r.width / 2, y: r.y + r.height / 2 }] });
    await expect(page.locator('#mkb-tip')).toBeVisible();
    const t = (await page.locator('#mkb-tip').boundingBox())!;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('#mkb-tip')).toHaveCount(0);
    return { t, mid: r.x + r.width / 2 };
  };
  const left = await hold('Toggle keyboard');
  expect(left.t.x).toBeGreaterThanOrEqual(8);
  const right = await hold('Page Down');
  expect(right.t.x + right.t.width).toBeLessThanOrEqual(VIEW.width - 8);
});

test.describe('FR-UQF-206: 모바일 편집기의 저장 단추', () => {
  const save = (page: Page) => page.locator('#m-save-btn');

  async function openFile(page: Page, tag: string) {
    const repo = copyFx('basic', tag);
    await page.evaluate((r: string) => (window as any).app.git.openGitWindow(r), repo);
    await page.locator('#m-repo-seg [data-seg="explorer"]').tap();
    await page.locator('.ed-tree .ed-row', { hasText: 'tracked.txt' }).first().tap();
    await expect(page.locator('#area .cm-content').first()).toBeVisible({ timeout: 15000 });
    return join(repo, 'tracked.txt');
  }

  const edit = async (page: Page, text: string) => {
    await page.locator('#area .cm-content').first().tap();
    await page.keyboard.insertText(text);
  };

  test('고치면 서고, 누르면 저장되고 사라진다', async ({ page }) => {
    await mobile(page);
    await expect(save(page)).toBeHidden();
    const file = await openFile(page, 'save-1');
    await expect(save(page)).toBeHidden();
    await edit(page, 'SAVED');
    await expect(save(page)).toBeVisible();
    const box = (await save(page).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
    await save(page).tap();
    await expect.poll(() => readFileSync(file, 'utf8')).toContain('SAVED');
    await expect(save(page)).toBeHidden();
  });

  test('다른 화면으로 가면 숨고 돌아오면 다시 선다', async ({ page }) => {
    await mobile(page);
    await openFile(page, 'save-2');
    await edit(page, 'KEEP');
    await expect(save(page)).toBeVisible();
    await page.locator('#m-repo-seg [data-seg="explorer"]').tap();
    await expect(save(page)).toBeHidden();
    await page.locator('#m-repo-seg [data-seg="editor"]').tap();
    await expect(save(page)).toBeVisible();
  });

  test('저장이 실패하면 단추와 편집이 남는다', async ({ page }) => {
    await mobile(page);
    const file = await openFile(page, 'save-3');
    const before = readFileSync(file, 'utf8');
    await edit(page, 'NOPE');
    await page.route('**/api/file/write', (r) => r.fulfill({ status: 500, body: 'disk full' }));
    await save(page).tap();
    await expect(page.locator('#area .file-editor')).toContainText('disk full');
    await expect(save(page)).toBeVisible();
    expect(readFileSync(file, 'utf8')).toBe(before);
  });
});

test('연결 점의 이름은 화면 언어를 따른다', async ({ page }) => {
  await mobile(page);
  const dot = page.locator('#topbar .m-conn-dot');
  await expect(dot).toHaveClass(/ok/);
  const want = await page.evaluate(() => (window as any).eval("t('statusbar.connected')"));
  expect(want).not.toBe('Connected');
  await expect(dot).toHaveAttribute('aria-label', want);
});

const bar = (page: Page, tab: string) => page.locator('#m-bottom-bar .m-bb-btn[data-m-tab="' + tab + '"]');

async function openRepo(page: Page, tag: string, side = 'explorer') {
  const repo = copyFx('basic', tag);
  await page.evaluate((r: string) => (window as any).app.git.openGitWindow(r), repo);
  await page.locator('#m-repo-seg [data-seg="' + side + '"]').tap();
  return repo;
}

test.describe('FR-UQF-210: 탐색기 행 길게 누르기', () => {
  test('메뉴가 열린 채 남고 파일은 열리지 않는다', async ({ page }) => {
    await mobile(page);
    await openRepo(page, 'hold');
    const row = page.locator('.ed-tree .ed-row', { hasText: 'tracked.txt' }).first();
    let r = { x: 0, y: 0, width: 0, height: 0 };
    await expect.poll(async () => { r = (await row.boundingBox()) ?? r; return r.height }, { timeout: 15000 }).toBeGreaterThan(0);
    const cdp = await page.context().newCDPSession(page);
    const at = { x: r.x + 40, y: r.y + r.height / 2 };
    await page.evaluate(() => {
      (window as any).__clicks = 0;
      document.addEventListener('click', () => { (window as any).__clicks++ }, true);
    });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    await expect(page.locator('.ui-menu')).toBeVisible();
    await expect(row).toHaveClass(/sel/);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // TEST-16: 일어나지 않는 클릭을 잰다.
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => (window as any).__clicks)).toBe(0);
    await expect(page.locator('.ui-menu')).toBeVisible();
    await expect(page.locator('#area .cm-content')).toHaveCount(0);
  });

  test('짧게 누르면 전처럼 파일이 열린다', async ({ page }) => {
    await mobile(page);
    await openRepo(page, 'tap');
    await page.locator('.ed-tree .ed-row', { hasText: 'tracked.txt' }).first().tap();
    await expect(page.locator('#area .cm-content').first()).toBeVisible({ timeout: 15000 });
  });
});

test.describe('FR-UQF-211: 채팅의 맨 아래', () => {
  const LOG = CHAT + ' .chat-log';
  const gap = (page: Page) => page.locator(LOG).evaluate((e) => Math.round(e.scrollHeight - e.scrollTop - e.clientHeight));
  const openLong = async (page: Page) => {
    const old = Array.from({ length: 60 }, (_, i) => post('m' + i, '지난 글 ' + i, { at: Date.now() - (60 - i) * 1000 }));
    await openChat(page, { mobile: true, rooms: [room('r1', 'ops')], history: { r1: old } });
    await enterRoom(page);
    await expect(page.locator(LOG + ' .chat-msg')).toHaveCount(60);
    await expect.poll(() => gap(page)).toBeLessThan(4);
  };

  test('화면이 줄어도 맨 아래를 지키고, 되돌려도 그렇다', async ({ page }) => {
    await openLong(page);
    await page.setViewportSize({ width: 390, height: 480 });
    await expect.poll(() => page.locator(LOG).evaluate((e) => e.clientHeight)).toBeLessThan(450);
    await expect.poll(() => gap(page)).toBeLessThan(4);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => gap(page)).toBeLessThan(4);
  });

  test('위쪽을 읽고 있으면 읽던 자리가 남는다', async ({ page }) => {
    await openLong(page);
    const h = await page.locator(LOG).evaluate((e) => new Promise<number>((done) => {
      e.addEventListener('scroll', () => done(e.clientHeight), { once: true });
      e.scrollTop = 300;
    }));
    await page.setViewportSize({ width: 390, height: 480 });
    await expect.poll(() => page.locator(LOG).evaluate((e) => e.clientHeight)).toBeLessThan(h);
    await nextFrames(page, 3);
    expect(await page.locator(LOG).evaluate((e) => Math.round(e.scrollTop))).toBe(300);
  });
});

test('FR-UQF-212: 찾을 수 없는 화면에는 돋보기가 없다', async ({ page }) => {
  await mobile(page);
  const find = page.locator('#m-search-btn');
  await expect(find).toBeVisible();
  await openRepo(page, 'find');
  await expect(find).toBeHidden();
  await page.locator('.ed-tree .ed-row', { hasText: 'tracked.txt' }).first().tap();
  await expect(find).toBeVisible();
  await page.locator('#m-repo-seg [data-seg="changes"]').tap();
  await expect(find).toBeHidden();
  await page.evaluate(() => {
    const a = (window as any).app;
    a.layout.switchWindow(a.testing.plainWindows()[0].id);
  });
  await expect(find).toBeVisible();
});

test('FR-UQF-212: 채팅방에는 돋보기가 없다', async ({ page }) => {
  await openChat(page, { mobile: true, rooms: [room('r1', 'ops')] });
  await enterRoom(page);
  await expect(page.locator('#m-search-btn')).toBeHidden();
});

test.describe('FR-UQF-213: 뒤로 가기', () => {
  const alive = (page: Page) => page.evaluate(() => (window as any).__alive === 1);
  const start = async (page: Page) => {
    await mobile(page);
    await page.evaluate(() => { (window as any).__alive = 1 });
  };

  for (const tab of ['windows', 'agents']) {
    test(tab + ' 시트를 닫고 앱에 남는다', async ({ page }) => {
      await start(page);
      await bar(page, tab).tap();
      await expect(page.locator('body')).toHaveClass(/m-sheet/);
      await page.evaluate(() => history.back());
      await expect(page.locator('body')).not.toHaveClass(/m-sheet/);
      expect(await alive(page)).toBe(true);
    });
  }

  test('시트를 오간 뒤에도 한 번에 닫힌다', async ({ page }) => {
    await start(page);
    for (const tab of ['windows', 'agents', 'chat']) await bar(page, tab).tap();
    await page.evaluate(() => history.back());
    await expect(page.locator('body')).not.toHaveClass(/m-sheet/);
    expect(await alive(page)).toBe(true);
  });

  test('설정 상세에서는 목록으로 간다', async ({ page }) => {
    await start(page);
    await bar(page, 'windows').tap();
    await page.locator('#settings-btn').tap();
    const modal = page.locator('#area #modal');
    await expect(modal).toBeVisible();
    await expect(modal).toHaveAttribute('data-mview', 'list');
    await modal.locator('.mtab[data-tab="display"]').tap();
    await expect(modal).toHaveAttribute('data-mview', 'detail');
    await page.evaluate(() => history.back());
    await expect(modal).toHaveAttribute('data-mview', 'list');
    expect(await alive(page)).toBe(true);
  });

  test('손으로 닫은 뒤의 뒤로 가기는 앱을 떠난다', async ({ page }) => {
    await start(page);
    const before = await page.evaluate(() => history.length);
    await bar(page, 'windows').tap();
    await bar(page, 'windows').tap();
    await bar(page, 'windows').tap();
    await bar(page, 'windows').tap();
    await expect(page.locator('body')).not.toHaveClass(/m-sheet/);
    expect(await page.evaluate(() => history.length)).toBe(before + 1);
    await page.evaluate(() => history.back());
    await expect.poll(() => page.url()).toBe('about:blank');
  });

  test('데스크톱은 기록을 쌓지 않는다', async ({ page }) => {
    await waitForInit(page, { viewport: { width: 1280, height: 720 } });
    await page.setViewportSize({ width: 1280, height: 720 });
    const before = await page.evaluate(() => history.length);
    await page.evaluate(() => (window as any).app.testing.openSettings('display'));
    await expect(page.locator('#area #modal')).toBeVisible();
    expect(await page.evaluate(() => history.length)).toBe(before);
  });
});

test('FR-UQF-214: 보류 배너는 시트 아래에 있다', async ({ page }) => {
  await mobile(page);
  await waitShellReady(page);
  await page.evaluate(() => {
    const p = (window as any).app.testing.focusedTerminal();
    p.ws.close();
    p.term.input('held', true);
  });
  const held = page.locator('#area .tp-held');
  await expect(held).toBeVisible({ timeout: 15000 });
  const r = (await held.boundingBox())!;
  const topIs = (sel: string) => page.evaluate(([x, y, s]) =>
    !!document.elementFromPoint(x as number, y as number)?.closest(s as string), [r.x + r.width / 2, r.y + 10, sel]);
  expect(await topIs('.tp-held')).toBe(true);
  for (const tab of ['windows', 'repo', 'agents']) {
    await bar(page, tab).tap();
    await expect.poll(() => topIs('.ui-panel')).toBe(true);
  }
});

test('FR-UQF-215: 커밋 메시지 칸은 16px 이상·44px 이고 단축키를 말하지 않는다', async ({ page }) => {
  await mobile(page);
  await openRepo(page, 'commit', 'changes');
  const msg = page.locator('.git-commit-msg');
  await expect(msg).toBeVisible({ timeout: 15000 });
  const m = await msg.evaluate((e) => ({ fs: parseFloat(getComputedStyle(e).fontSize), lh: parseFloat(getComputedStyle(e).lineHeight), h: e.getBoundingClientRect().height }));
  expect(m.fs).toBeGreaterThanOrEqual(16);
  expect(m.lh).toBeGreaterThan(m.fs);
  expect(m.h).toBeGreaterThanOrEqual(44);
  await expect(msg).not.toHaveAttribute('placeholder', /Enter/);
  await expect(msg).toHaveAttribute('placeholder', /.+/);
});

test.describe('FR-UQF-216: 데스크톱 화면의 터치 태블릿', () => {
  const tablet = async (page: Page, mode = 'auto') => {
    await page.context().addInitScript((m: string) => { sessionStorage.setItem('displayMode', m) }, mode);
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto('/');
    await waitShellReady(page);
    await expect(page.locator('body')).not.toHaveClass(/\bmobile\b/);
  };

  test('키바가 서고 Ctrl 이 듣고, 누르는 자리가 44px 이다', async ({ page }) => {
    await tablet(page);
    await expect(page.locator('#mobile-keybar')).toBeVisible();
    await expect(key(page, 'Toggle keyboard')).toHaveCount(0);
    await captureSends(page);
    await key(page, 'Escape').tap();
    await key(page, 'Control (modifier)').tap();
    await page.keyboard.insertText('c');
    await expect.poll(() => sent(page)).toBe('\x1b\x03');
    const small = await page.evaluate(() => {
      const out: string[] = [];
      for (const e of document.querySelectorAll('#area .pn-tab,#area .pn-tab-add,#area .pn-act,#windows .sbl-item,#topbar button,#mobile-keybar .mkb-btn')) {
        const r = e.getBoundingClientRect();
        if (r.height && r.height < 44) out.push(e.className + ' ' + r.height);
      }
      for (const e of document.querySelectorAll('#area .pn-tab-add,#area .pn-act')) {
        const r = e.getBoundingClientRect();
        if (r.width && r.width < 44) out.push(e.className + ' w' + r.width);
      }
      return out;
    });
    expect(small).toEqual([]);
    const over = await page.evaluate(() => {
      const k = document.getElementById('mobile-keybar')!.getBoundingClientRect();
      const s = document.querySelector('#area .pn.focused')!.getBoundingClientRect();
      return { pane: s.bottom <= k.top + 1, screen: k.bottom <= innerHeight + 1, wide: document.documentElement.scrollWidth <= innerWidth };
    });
    expect(over).toEqual({ pane: true, screen: true, wide: true });
  });

  test('화면 키보드가 올라오면 키바가 그 위에 서고, 내려가면 바닥으로 돌아온다', async ({ page }) => {
    await tablet(page);
    await expect(page.locator('#mobile-keybar')).toBeVisible();
    const keyboard = (kb: number) => page.evaluate((h: number) => {
      const vv = window.visualViewport!;
      Object.defineProperty(vv, 'height', { get: () => innerHeight - h, configurable: true });
      vv.dispatchEvent(new Event('resize'));
    }, kb);
    const gap = () => page.evaluate(() => {
      const k = document.getElementById('mobile-keybar')!.getBoundingClientRect();
      const p = document.querySelector('#area .pn.focused')!.getBoundingClientRect();
      return { below: Math.round(innerHeight - k.bottom), covered: p.bottom > k.top + 1 };
    });
    await keyboard(300);
    await expect.poll(gap).toEqual({ below: 300, covered: false });
    await keyboard(0);
    await expect.poll(gap).toEqual({ below: 0, covered: false });
  });

  test('터미널이 아닌 화면에서는 키바가 없다', async ({ page }) => {
    await tablet(page);
    const repo = copyFx('basic', 'tablet');
    await page.evaluate((r: string) => (window as any).app.git.openGitWindow(r), repo);
    await expect(page.locator('#mobile-keybar')).toBeHidden();
  });

  test('표시 모드를 데스크톱으로 고정하면 전과 같다', async ({ page }) => {
    await tablet(page, 'desktop');
    await expect(page.locator('#mobile-keybar')).toBeHidden();
    expect(await page.locator('#area .pn-tabs').first().evaluate((e) => e.getBoundingClientRect().height)).toBeLessThan(40);
  });
});

test('FR-UQF-220: 창이 많아도 새 창이 보이고 아래 단추가 남는다', async ({ page }) => {
  await mobile(page);
  await page.evaluate(async () => {
    const a = (window as any).app;
    for (let i = 0; i < 16; i++) await a.layout.addWindow();
  });
  await bar(page, 'windows').tap();
  await expect(page.locator('body')).toHaveClass(/m-sheet/);
  const top = (await page.locator('#m-bottom-bar').boundingBox())!.y;
  await expect.poll(async () => { const r = (await page.locator('#settings-btn').boundingBox())!; return r.y > 0 && r.y + r.height <= top + 1 }).toBe(true);
  const before = await page.evaluate(() => (window as any).app.ws.activeWindow);
  await page.locator('#add-window').tap();
  await expect(page.locator('body')).not.toHaveClass(/m-sheet/);
  expect(await page.evaluate(() => (window as any).app.ws.activeWindow)).not.toBe(before);
  await expect(page.locator('#area .pn.focused .xterm-screen')).toBeVisible();
});

test.describe('FR-UQF-221: 44px', () => {
  test('편집기 찾기의 옵션은 44px 이고 이동·닫기는 첫 줄에 있다', async ({ page }) => {
    await mobile(page);
    await openRepo(page, 'find-size');
    await page.locator('.ed-tree .ed-row', { hasText: 'tracked.txt' }).first().tap();
    await expect(page.locator('#area .cm-content').first()).toBeVisible({ timeout: 15000 });
    await page.locator('#m-search-btn').tap();
    const f = page.locator('.fe-find.vis');
    await expect(f).toBeVisible();
    const m = await f.evaluate((p) => {
      const r = (s: string) => p.querySelector(s)!.getBoundingClientRect();
      const q = r('.fe-find-q');
      return {
        opts: [...p.querySelectorAll('.fe-find-opt')].map((e) => e.getBoundingClientRect()).every((b) => b.width >= 44 && b.height >= 44),
        first: ['.fe-find-prev', '.fe-find-next', '.fe-find-close'].every((s) => Math.abs(r(s).top + r(s).height / 2 - q.top - q.height / 2) < 4),
        inside: p.getBoundingClientRect().right <= innerWidth,
      };
    });
    expect(m).toEqual({ opts: true, first: true, inside: true });
  });

  test('기록 행은 44px 이고 갈래 칸은 접혀 있다가 옵션에서 편다', async ({ page }) => {
    await mobile(page);
    await openRepo(page, 'hist', 'changes');
    await clickGitView(page, 'history');
    const row = page.locator('.git-hist-row').first();
    await expect(row).toBeVisible({ timeout: 15000 });
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const refs = page.locator('.git-hist-main .git-refs');
    await expect(refs).toBeHidden();
    await page.locator('.git-hist-opts').tap();
    await page.locator('.git-hist-refs-on').tap();
    await expect(refs).toBeVisible();
  });
});

test('FR-UQF-222: 좁은 화면의 Diff 에는 방식 단추가 없고, 넓으면 있다', async ({ page }) => {
  await mobile(page);
  await openRepo(page, 'diff', 'changes');
  await page.locator('.git-file').first().tap();
  await expect(page.locator('.git-diff-body').first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.git-diff-mode')).toBeHidden();
  await page.setViewportSize({ width: 839, height: 412 });
  await expect(page.locator('.git-diff-mode')).toBeVisible();
});

test('FR-UQF-223: 모바일 탭 메뉴에는 분할이 없다', async ({ page }) => {
  await mobile(page);
  await page.locator('#area .pn-tab').first().dispatchEvent('contextmenu', { clientX: 60, clientY: 60 });
  await expect(page.locator('.tab-menu [data-id="rename"]')).toBeVisible();
  await expect(page.locator('.tab-menu [data-id^="split-"]')).toHaveCount(0);
});

test.describe('FR-UQF-224: 좁은 저장소 창의 파일 이름', () => {
  for (const width of [320, 280]) {
    test(width + 'px 에서도 지금 파일 이름이 보인다', async ({ page }) => {
      await mobile(page, { width, height: 640 });
      await openRepo(page, 'narrow-' + width);
      await page.locator('.ed-tree .ed-row', { hasText: 'tracked.txt' }).first().tap();
      const label = page.locator('#area .pn-tab.active .pn-tab-label');
      await expect(label).toBeVisible({ timeout: 15000 });
      const m = await label.evaluate((e) => {
        const r = e.getBoundingClientRect(), y = r.top + r.height / 2;
        const hit = (x: number) => !!document.elementFromPoint(x, y)?.closest('.pn-tab.active');
        const strip = e.closest('.pn-tabs')!, cs = getComputedStyle(strip);
        const room = strip.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        return { whole: hit(r.left + 2) && hit(r.right - 2), room: room >= 160, wide: document.documentElement.scrollWidth <= innerWidth };
      });
      expect(m).toEqual({ whole: true, room: true, wide: true });
      await expect(page.locator('#m-repo-seg')).toBeVisible();
    });
  }
});
