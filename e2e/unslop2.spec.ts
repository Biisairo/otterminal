import { test, expect, waitForInit, stubTopic } from './fixtures';

test.describe('UNSLOP2 — 레일 이름 (FR-UN2-U2-1)', () => {
  test('한 단어 이름은 글자 중간에서 꺾이지 않고 넘치면 말줄임이다', async ({ page }) => {
    await waitForInit(page, { mode: 'desktop' });
    const rows = page.locator('#sidebar .sbl-item.si');
    const n = await rows.count();
    await page.evaluate(() => (window as any).app.testing.loadScreen('remote'));
    await page.evaluate(() => (window as any).app.testing.execRemote('newWindow', {}));
    await expect(rows).toHaveCount(n + 1);
    await page.evaluate(() => (window as any).app.testing.execRemote('renameWindow', { location: 'W1.P1.T1', name: 'otterminal' }));
    await expect(rows.filter({ hasText: 'otterminal' })).toHaveCount(1);
    await page.locator('#sidebar .sb-collapse').click();
    await expect(page.locator('#sidebar')).toHaveAttribute('data-rail', /.*/);
    const m = await page.locator('#sidebar .sbl-item.si .sbl-name', { hasText: 'otterminal' }).evaluate((e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      return { lines: new Set(Array.from(r.getClientRects()).map((q) => Math.round(q.top))).size, over: e.scrollWidth > e.clientWidth, to: getComputedStyle(e).textOverflow };
    });
    expect(m.lines, '한 단어가 두 줄로 꺾였다').toBe(1);
    expect(m.over).toBe(true);
    expect(m.to).toBe('ellipsis');
  });
});

test.describe('UNSLOP2 — 경계선 (FR-UN2-C5-1)', () => {
  test('사이드바·활동 패널 손잡이는 1px 이고 끄는 폭은 15px 이다', async ({ page }) => {
    await waitForInit(page);
    for (const sel of ['#sb-handle', '#agents-handle']) {
      const h = page.locator(sel);
      await expect(h).toBeVisible();
      const got = await h.evaluate((el) => ({
        w: Math.round(el.getBoundingClientRect().width),
        hit: Math.round(parseFloat(getComputedStyle(el, '::before').width)),
      }));
      expect(got, sel).toEqual({ w: 1, hit: 15 });
      const edge = await h.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const y = r.top + r.height / 2;
        return [-6, 6].map((dx) => el.contains(document.elementFromPoint(r.left + r.width / 2 + dx, y)));
      });
      expect(edge, sel + ' 양옆 6px 를 다른 요소가 덮는다').toEqual([true, true]);
    }
  });
});

test.describe('UNSLOP2 — 지난 대화 (FR-UN2-X4-1)', () => {
  test('방을 열면 데몬이 든 지난 글이 대화에 선다', async ({ page }) => {
    const ME = 'AAAA-me';
    const me = { id: ME, label: 'mac/User', kind: 'user', node: 'AAAA', online: true };
    const st = {
      me: { id: ME, label: 'mac/User' }, helper: false,
      rooms: [{ id: 'r1', kind: 'group', name: '#ops', purpose: '', joined: true, members: 2, notify: 'called',
        people: [me, { id: 'AAAA-b', label: 'mac/builder', kind: 'agent', node: 'AAAA', online: true }] }],
      online: { nodes: [], participants: [] },
    };
    const now = Date.now();
    const history = { messages: [
      { id: 'h1', room: 'r1', from: 'AAAA-b', fromLabel: 'mac/builder', fromKind: 'agent', text: '지난 글 하나', at: now - 2000 },
      { id: 'h2', room: 'r1', from: ME, fromLabel: 'mac/User', fromKind: 'user', text: '지난 내 글', at: now - 1000 },
    ] };
    const asked: string[] = [];
    await stubTopic(page, 'chat', () => st);
    await page.route('**/api/chat**', (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (path === '/api/chat/history') asked.push(req.postData() || '');
      const body = req.method() === 'GET' ? st : path === '/api/chat/history' ? history : {};
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    await waitForInit(page);
    if (!(await page.locator('#sb-panel-chat').isVisible())) await page.locator('#sb-tabs .sb-tab[data-panel="chat"]').click();
    await page.locator('#sb-panel-chat .chat-room[data-room="r1"]').click();
    const texts = page.locator('#area .chat-view.vis .chat-log .chat-msg-text');
    await expect(texts).toHaveText(['지난 글 하나', '지난 내 글']);
    expect(asked.map((b) => JSON.parse(b).room)).toContain('r1');
  });
});

test.describe('UNSLOP2 — 다른 화면이 쥔 칸 (FR-UN2-U3-1~5)', () => {
  test('빼앗긴 칸은 주의 띠·주의선 점선·흑백 본문이고, 누르면 가져온다. 포커스 칸은 강조선 실선이다', async ({ browser }) => {
    const mk = async () => {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      await ctx.addInitScript(() => sessionStorage.setItem('displayMode', 'desktop'));
      const page = await ctx.newPage();
      await waitForInit(page);
      return { ctx, page };
    };
    const A = await mk();
    await A.page.evaluate(() => (window as any).app.layout.tabOps.split('horizontal'));
    await expect(A.page.locator('#area .sp > .sc .pn')).toHaveCount(2);
    const B = await mk();
    await A.page.evaluate(() => (window as any).app.focus.setFocus((window as any).app.focused));
    const focused = A.page.locator('#area .sp .pn.focused').first();
    expect(await focused.evaluate((el) => getComputedStyle(el, '::after').borderTopStyle)).toBe('solid');
    const dimmed = B.page.locator('#area .pn.pn-dimmed').first();
    await expect(dimmed).toBeVisible({ timeout: 10000 });
    const got = await dimmed.evaluate((pn) => {
      const hint = pn.querySelector('.pn-body>.pn-dim-hint') as HTMLElement;
      const body = pn.querySelector('.pn-body') as HTMLElement;
      const hs = getComputedStyle(hint);
      const other = Array.from(body.children).find((c) => !c.classList.contains('pn-dim-hint')) as HTMLElement;
      return { after: getComputedStyle(pn, '::after').borderTopStyle, bf: hs.backdropFilter,
        top: Math.round(hint.getBoundingClientRect().top - body.getBoundingClientRect().top),
        h: Math.round(hint.getBoundingClientRect().height), bh: Math.round(body.getBoundingClientRect().height),
        filter: other ? getComputedStyle(other).filter : '' };
    });
    expect(got.after).toBe('dashed');
    expect(got.bf).toBe('none');
    expect(got.top).toBe(0);
    expect(got.h).toBeLessThan(got.bh / 3);
    expect(got.filter).toContain('grayscale');
    await B.page.screenshot({ path: test.info().outputPath('u3-dimmed.png') });
    await dimmed.locator('.pn-body').click({ position: { x: 200, y: 120 } });
    await expect(B.page.locator('#area .pn.pn-dimmed')).toHaveCount(0, { timeout: 10000 });
    await A.ctx.close();
    await B.ctx.close();
  });
});

test.describe('UNSLOP2 — 포커스 테두리 (FR-UN2-C6-1)', () => {
  test('마우스로 열고 닫은 설정 뒤 톱니 단추에는 테두리가 없고, 키를 누르면 선다', async ({ page }) => {
    await waitForInit(page, { mode: 'desktop' });
    const ring = () => page.evaluate(() => {
      const a = document.activeElement as HTMLElement;
      const cs = getComputedStyle(a);
      return { id: a.id, ring: !(cs.outlineStyle === 'none' || cs.outlineColor === 'rgba(0, 0, 0, 0)') };
    });
    await page.locator('#settings-btn').click();
    await expect(page.locator('#modal-close')).toBeVisible();
    await expect.poll(async () => (await ring()).id).toBe('modal-close');
    await page.locator('#modal-close').click();
    await expect.poll(async () => (await ring()).id).toBe('settings-btn');
    expect((await ring()).ring).toBe(false);
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await ring()).ring).toBe(true);
  });
});

test.describe('UNSLOP2 — 레일 배지 (FR-UN2-P7-1)', () => {
  test('레일의 배지는 아이콘과 겹치지 않고 탭 안에 선다', async ({ page }) => {
    await waitForInit(page, { mode: 'desktop' });
    await page.evaluate(() => (window as any).app.testing.setSidebarCollapsed(true));
    await expect(page.locator('#sidebar')).toHaveAttribute('data-rail', /.*/);
    await expect(page.locator('#agents-panel')).toHaveAttribute('data-rail', /.*/);
    const got = await page.evaluate(() => {
      const tabs = [
        ...Array.from(document.querySelectorAll('#sidebar .sb-tab')).map((t) => [t, '.sb-tab-badge'] as const),
        ...Array.from(document.querySelectorAll('#agents-panel .ag-tab')).map((t) => [t, '.ag-tab-n'] as const),
      ];
      return tabs.map(([t, sel]) => {
        const b = t.querySelector(sel) as HTMLElement;
        const i = t.querySelector('.ui-tab-icon') as HTMLElement;
        b.hidden = false;
        b.textContent = '1';
        const br = b.getBoundingClientRect(), ir = i.getBoundingClientRect(), tr = t.getBoundingClientRect();
        const overlap = br.left < ir.right && ir.left < br.right && br.top < ir.bottom && ir.top < br.bottom;
        const inside = br.left >= tr.left && br.right <= tr.right && br.top >= tr.top && br.bottom <= tr.bottom;
        return { tab: (t as HTMLElement).dataset.panel || (t as HTMLElement).dataset.sec, overlap, inside };
      });
    });
    expect(got.length).toBeGreaterThan(3);
    for (const g of got) expect(g, g.tab).toEqual({ tab: g.tab, overlap: false, inside: true });
  });
});

test.describe('UNSLOP2 — Run 빈 상태 (FR-UN2-P2-1)', () => {
  test('명령은 따로 된 코드 조각이고 꺾이지 않으며 문장은 본문 글꼴이다', async ({ page }) => {
    await page.route('**/api/runs', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ runs: [] }) }));
    await waitForInit(page, { mode: 'desktop' });
    if (!(await page.locator('#agents-panel.open').count())) await page.keyboard.press('Control+Shift+KeyO');
    await page.locator('#agents-panel .ag-tab[data-sec="runs"]').click();
    const h = page.locator('#agents-panel .ag-sec-empty-h');
    await expect(h).toBeVisible();
    const got = await h.evaluate((el) => {
      const c = el.querySelector('code');
      const r = document.createRange();
      if (c) r.selectNodeContents(c);
      return {
        cmd: c ? c.textContent : null,
        cmdWrap: c ? getComputedStyle(c).whiteSpace : null,
        cmdLines: c ? new Set(Array.from(r.getClientRects()).map((q) => Math.round(q.top))).size : 0,
        mono: getComputedStyle(el).fontFamily === getComputedStyle(c || el).fontFamily,
      };
    });
    expect(got).toEqual({ cmd: '/otterminal:issue-tree', cmdWrap: 'nowrap', cmdLines: 1, mono: false });
  });
});

test.describe('UNSLOP2 — Claude 자동 전환 폼 (FR-UN2-C2-1)', () => {
  test('라벨·입력 2열이고 켜고 끄는 상태는 스위치 하나로만 말한다', async ({ page }) => {
    await waitForInit(page, { mode: 'desktop', viewport: { width: 1280, height: 720 } });
    await page.click('#settings-btn');
    await expect(page.locator('#modal-overlay.open')).toBeVisible({ timeout: 10000 });
    await page.click('.mtab[data-tab="claude"]');
    const box = page.locator('#panel-claude .cacct-set-auto');
    await expect(box).toBeVisible({ timeout: 15000 });
    const got = await box.evaluate((el) => {
      const cols = getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length;
      const ins = Array.from(el.querySelectorAll('.cacct-set-field :is(input,select)')).map((i) => Math.round(i.getBoundingClientRect().left));
      const labs = Array.from(el.querySelectorAll('.cacct-set-field')).map((l) => {
        const n = Array.from(l.childNodes).find((c) => c.nodeType === 3)!;
        const r = document.createRange(); r.selectNodeContents(n);
        return Math.round(r.getBoundingClientRect().left);
      });
      const prev = el.previousElementSibling as HTMLElement | null;
      const dup = !!prev && prev.classList.contains('ds-hint') && /자동 전환 (꺼짐|켜짐)/.test(prev.textContent || '');
      return { cols, inputCols: new Set(ins).size, labelCols: new Set(labs).size, dup };
    });
    expect(got).toEqual({ cols: 2, inputCols: 1, labelCols: 1, dup: false });
  });
});
