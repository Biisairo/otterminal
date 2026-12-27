import { readFileSync } from 'fs';
import { join } from 'path';

import { Page } from '@playwright/test';

import {
  test, expect, waitForInit, gitFixture, cleanGitFixture, makeCopyFx, waitShellReady,
} from './fixtures';
import { tmpPath } from './osenv';

const VIEW = { width: 412, height: 839 };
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
