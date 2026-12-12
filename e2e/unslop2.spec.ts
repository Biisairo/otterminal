import * as fs from 'fs';
import * as path from 'path';

import { test, expect, waitForInit, stubTopic, gotoWithEditors, switchToEditorRoot, openExplorerSide, rmTree } from './fixtures';
import { cssPath, realPath, TMP } from './osenv';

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
  test('사이드바·활동 패널 손잡이는 1px 이고 끄는 자리는 패널 쪽 7px·내용 쪽 3.5px 다', async ({ page }) => {
    await waitForInit(page);
    for (const sel of ['#sb-handle', '#agents-handle']) {
      const h = page.locator(sel);
      await expect(h).toBeVisible();
      const got = await h.evaluate((el) => ({
        w: Math.round(el.getBoundingClientRect().width),
        hit: Math.round(parseFloat(getComputedStyle(el, '::before').width)),
      }));
      expect(got, sel).toEqual({ w: 1, hit: 12 });
      const edge = await h.evaluate((el, s) => {
        const r = el.getBoundingClientRect();
        const y = r.top + r.height / 2;
        const toPanel = s === '#sb-handle' ? -1 : 1;
        return { panel: el.contains(document.elementFromPoint(r.left + r.width / 2 + toPanel * 6, y)), content: el.contains(document.elementFromPoint(r.left + r.width / 2 - toPanel * 3, y)), past: el.contains(document.elementFromPoint(r.left + r.width / 2 - toPanel * 5, y)) };
      }, sel);
      expect(edge, sel + ' 패널 쪽 6px·내용 쪽 3px 는 손잡이이고 내용 쪽 5px 는 아니다').toEqual({ panel: true, content: true, past: false });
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
    await page.locator('#sb-panel-chat .chat-room:not(.chat-mine)[data-room="r1"]').click();
    const texts = page.locator('#area .chat-view.vis .chat-log .chat-msg-text');
    await expect(texts).toHaveText(['지난 글 하나', '지난 내 글']);
    expect(asked.map((b) => JSON.parse(b).room)).toContain('r1');
  });
});

test.describe('UNSLOP2 — 다른 화면이 쥔 칸 (FR-UN2-U3-1~5)', () => {
  test('빼앗긴 칸은 평소 색에 오른쪽 위 칩이고(TERMINAL_SIZE_OWNER_SRS FR-TSO-10·12 개정), 누르면 가져온다. 포커스 칸은 강조선 실선이다', async ({ browser }) => {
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
        right: Math.round(body.getBoundingClientRect().right - hint.getBoundingClientRect().right),
        w: Math.round(hint.getBoundingClientRect().width), bw: Math.round(body.getBoundingClientRect().width),
        h: Math.round(hint.getBoundingClientRect().height), bh: Math.round(body.getBoundingClientRect().height),
        filter: other ? getComputedStyle(other).filter : '' };
    });
    expect(got.after).not.toBe('dashed');
    expect(got.bf).toBe('none');
    expect(got.right).toBeLessThan(20);
    expect(got.w).toBeLessThan(got.bw / 2);
    expect(got.h).toBeLessThan(got.bh / 3);
    expect(got.filter).toBe('none');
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

test.describe('UNSLOP2 — 저장 단추 자리 (FR-UN2-C1-1)', () => {
  test('프로필·간선·Claude 의 저장 단추는 카드 아래 오른쪽 끝에 같은 크기로 선다', async ({ page }) => {
    await waitForInit(page, { mode: 'desktop', viewport: { width: 1280, height: 800 } });
    await page.click('#settings-btn');
    await expect(page.locator('#modal-overlay.open')).toBeVisible({ timeout: 10000 });
    const at = async (tab: string, sel: string) => {
      await page.click('.mtab[data-tab="' + tab + '"]');
      const b = page.locator(sel);
      await expect(b).toBeVisible({ timeout: 15000 });
      return b.evaluate((el) => {
        const p = el.closest('.mpanel')!;
        const pr = p.getBoundingClientRect(), cs = getComputedStyle(p);
        const r = el.getBoundingClientRect();
        const row = el.parentElement!;
        return { gap: Math.round(pr.right - parseFloat(cs.paddingRight) - r.right), h: Math.round(r.height), bare: getComputedStyle(row).backgroundColor === 'rgba(0, 0, 0, 0)' };
      });
    };
    const pf = await at('profile', '#pf-save');
    const eg = await at('edges', '#eg-save');
    const cl = await at('claude', '#panel-claude .cacct-set-auto-save');
    expect(eg).toEqual(pf);
    expect(cl).toEqual(pf);
  });
});

test.describe('UNSLOP2 — 빈 상태 가운데 (FR-UN2-C4-1)', () => {
  test('활동 패널의 빈 상태는 세로 가운데에 선다', async ({ page }) => {
    await page.route('**/api/runs', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ runs: [] }) }));
    await waitForInit(page, { mode: 'desktop', viewport: { width: 1280, height: 800 } });
    if (!(await page.locator('#agents-panel.open').count())) await page.keyboard.press('Control+Shift+KeyO');
    await page.locator('#agents-panel .ag-tab[data-sec="runs"]').click();
    const e = page.locator('#agents-panel .ag-sec-empty');
    await expect(e).toBeVisible();
    const g = await e.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const p = el.parentElement!.getBoundingClientRect();
      const prev = el.previousElementSibling, next = el.nextElementSibling;
      const top = prev ? prev.getBoundingClientRect().bottom : p.top;
      const bottom = next ? next.getBoundingClientRect().top : p.bottom;
      return { up: Math.round(r.top - top), down: Math.round(bottom - r.bottom) };
    });
    expect(g.up).toBeGreaterThan(40);
    expect(Math.abs(g.up - g.down)).toBeLessThanOrEqual(2);
  });
});

test.describe('UNSLOP2 — 저장소 빈 상태 (FR-UN2-P4-1)', () => {
  test('빈 안내는 목록 자리 가운데에 서고, 아래 고정 항목은 머리 줄을 가진다', async ({ page }) => {
    await waitForInit(page, { mode: 'desktop', viewport: { width: 1280, height: 800 } });
    await page.locator('#sb-tabs .sb-tab[data-panel="repo"]').click();
    const none = page.locator('#repo-entries .ed-entries-none');
    await expect(none).toBeVisible();
    const g = await none.evaluate((el) => {
      const r = el.getBoundingClientRect(), p = el.parentElement!.getBoundingClientRect();
      return { up: Math.round(r.top - p.top), down: Math.round(p.bottom - r.bottom), cx: Math.round((r.left + r.right) / 2 - (p.left + p.right) / 2) };
    });
    expect(g.up).toBeGreaterThan(40);
    expect(Math.abs(g.up - g.down)).toBeLessThanOrEqual(2);
    expect(Math.abs(g.cx)).toBeLessThanOrEqual(2);
    const head = page.locator('#sb-panel-repo .sbl-fixed-h');
    await expect(head).toBeVisible();
    await expect(head).toHaveText('기본 항목');
    const touch = await head.evaluate((el) => Math.round(document.getElementById('repo-root')!.getBoundingClientRect().top - el.getBoundingClientRect().bottom));
    expect(touch).toBe(0);
  });
});

test.describe('UNSLOP2 — 모바일 검색 막대 (FR-UN2-U4-1)', () => {
  test('입력칸이 막대 폭의 절반 이상이고, 이전 기록 단추는 이름을 가진 아이콘 단추이며, 자리표시는 검색이다', async ({ page }) => {
    await waitForInit(page, { mode: 'mobile', viewport: { width: 390, height: 844 } });
    await page.locator('#m-search-btn').click();
    const bar = page.locator('#search-bar');
    await expect(bar).toBeVisible();
    const g = await bar.evaluate((el) => {
      const i = el.querySelector('#search-input') as HTMLInputElement;
      const o = el.querySelector('#search-older') as HTMLElement;
      const lab = o.querySelector('.ui-btn-label') as HTMLElement | null;
      return {
        half: i.getBoundingClientRect().width >= el.getBoundingClientRect().width / 2,
        icon: !!o.querySelector('svg.ui-icon'),
        label: lab ? getComputedStyle(lab).display : 'none',
        name: o.getAttribute('aria-label'),
        ph: i.placeholder,
      };
    });
    expect(g).toEqual({ half: true, icon: true, label: 'none', name: 'Search older history', ph: '검색' });
  });
});

test.describe('UNSLOP2 — 탐색기 경로 (FR-UN2-X3-1·2)', () => {
  test('머리는 루트 전체 경로(앞쪽 말줄임)이고, 고른 파일의 경로가 아래 줄에 서며 복사된다', async ({ page, request }) => {
    const dir = realPath(fs.mkdtempSync(path.join(TMP, 'otter-un2-x3-')));
    fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
    const r = await request.post('/api/editors/add', { data: { path: dir } });
    expect(r.ok()).toBeTruthy();
    await gotoWithEditors(page);
    await switchToEditorRoot(page, dir);
    await openExplorerSide(page);
    const head = page.locator('#area .ed-side .ed-explorer .ed-head-name');
    await expect(head).toHaveText(dir);
    await expect(head).toHaveAttribute('title', dir);
    expect(await head.evaluate((e) => getComputedStyle(e).direction)).toBe('rtl');
    const foot = page.locator('#area .ed-side .ed-explorer .ed-foot');
    await expect(foot).toBeHidden();
    await page.locator('#area .ed-side .ed-tree .ed-row[data-path="' + cssPath(path.join(dir, 'a.txt')) + '"]').click();
    await expect(foot).toBeVisible();
    await expect(foot.locator('.ed-foot-path')).toHaveText(path.join(dir, 'a.txt'));
    await page.evaluate(() => { (window as any).__copied = ''; (window as any).ClipboardWriter.write = async (s: string) => { (window as any).__copied = s; return true }; });
    await foot.locator('.ed-foot-copy').click();
    expect(await page.evaluate(() => (window as any).__copied)).toBe(path.join(dir, 'a.txt'));
    rmTree(dir);
  });
});

test.describe('UNSLOP2 — 온라인 노드 이름 (FR-UN2-P3-1)', () => {
  test('노드 이름은 한 줄 말줄임이고 지문 해시는 목록에 없고 툴팁에 있다', async ({ page }) => {
    const ME = 'AAAA-me', FP = '967badc4cf03aa11bb22cc33dd44ee55';
    const st = {
      me: { id: ME, label: 'mac/User' }, helper: false, rooms: [],
      online: { nodes: [{ fp: FP, name: 'DongyoonKimui-Macmini-with-a-very-long-host-name.local', online: true }], participants: [] },
    };
    await stubTopic(page, 'chat', () => st);
    await page.route('**/api/chat**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(route.request().method() === 'GET' ? st : {}) }));
    await waitForInit(page, { mode: 'desktop' });
    await page.locator('#sb-tabs .sb-tab[data-panel="chat"]').click();
    const node = page.locator('#sb-panel-chat .chat-node').first();
    await expect(node).toBeVisible();
    await expect(node.locator('.chat-node-fp')).toHaveCount(0);
    await expect(node).toHaveAttribute('title', new RegExp(FP));
    const g = await node.locator('.chat-node-name').evaluate((e) => {
      const r = document.createRange(); r.selectNodeContents(e);
      return { lines: new Set(Array.from(r.getClientRects()).map((q) => Math.round(q.top))).size, to: getComputedStyle(e).textOverflow };
    });
    expect(g).toEqual({ lines: 1, to: 'ellipsis' });
  });
});

test.describe('UNSLOP2 — 칸 수 조절 이름 (FR-UN2-P5-1)', () => {
  test('칸 수 조절은 보이는 이름과 접근 이름을 가진 묶음이다', async ({ page }) => {
    await waitForInit(page, { mode: 'desktop' });
    const ctl = page.locator('.slot-ctl');
    await expect(ctl).toHaveAttribute('role', 'group');
    await expect(ctl).toHaveAttribute('aria-label', 'Window slots');
    await expect(ctl.locator('.slot-ctl-name')).toHaveText('칸');
    await expect(ctl.locator('.slot-ctl-label')).toHaveText('1');
  });
});

test.describe('UNSLOP2 — 모바일 한 줄 머리 (FR-UN2-U5-1)', () => {
  test('상단 줄과 탭 줄이 48px 한 줄이고, 두 줄에 있던 단추가 모두 가려지지 않고 눌린다', async ({ page }) => {
    await waitForInit(page, { mode: 'mobile', viewport: { width: 390, height: 844 } });
    await page.locator('#area .pn-tab-add').click();
    await page.locator('#area .pn-tab-add').click();
    await expect(page.locator('#area .pn-tab')).toHaveCount(3);
    const g = await page.evaluate(() => {
      const top = document.getElementById('topbar')!.getBoundingClientRect();
      const tabs = document.querySelector('#area .pn-tabs')!.getBoundingClientRect();
      const scroll = document.querySelector('#area .pn-tabs-scroll')!.getBoundingClientRect();
      const acts = document.querySelector('#area .pn-acts')!.getBoundingClientRect();
      const h = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--m-top-h'));
      const sel = ['#topbar .m-conn-dot', '#m-search-btn', '#m-drawer-toggle', '#area .pn-tab-add', '#area .pn-tab.active', '#area .pn-tab.active .pn-tab-x'];
      const hit = sel.map((s) => {
        const el = document.querySelector(s) as HTMLElement | null;
        if (!el) return s + ':missing';
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return s + ':hidden';
        const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return at && (at === el || el.contains(at)) ? 'ok' : s + ':covered';
      });
      return {
        h,
        oneRow: Math.round(top.top) === Math.round(tabs.top),
        height: Math.max(top.bottom, tabs.bottom) - Math.min(top.top, tabs.top),
        tabsClear: scroll.right <= top.left + 0.5 && acts.right <= top.left + 0.5,
        activeShown: (() => { const a = document.querySelector('#area .pn-tab.active')!.getBoundingClientRect(); return a.left >= scroll.left - 0.5 && a.right <= scroll.right + 0.5; })(),
        hit,
      };
    });
    expect(g.h).toBe(48);
    expect(g.oneRow).toBe(true);
    expect(g.height).toBeLessThanOrEqual(48);
    expect(g.tabsClear).toBe(true);
    expect(g.activeShown).toBe(true);
    expect(g.hit).toEqual(['ok', 'ok', 'ok', 'ok', 'ok', 'ok']);
  });
});
