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
