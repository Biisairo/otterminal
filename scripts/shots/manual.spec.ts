import { test, expect, Page, Locator } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const OUT = process.env.SHOT_DIR || 'docs/manual/images';
const BASE = process.env.SHOT_BASE || 'http://127.0.0.1:58198';
const list = (v?: string) => (v || '').split(',').map((s) => s.trim()).filter((s) => s.length > 2);
const FORBID = list(process.env.SHOT_FORBID);
const MASK_HOST = list(process.env.SHOT_MASK_HOST);
const MASK_IP = list(process.env.SHOT_MASK_IP).sort((a, b) => b.length - a.length);
const DEMO_HOST = 'demo-mac';
const DEMO_IP = '192.168.0.10';
const DEMO = '/tmp/otter-demo/notes-app';
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const TAB_ROW = { width: 900, height: 600 };

type Box = { x: number; y: number; width: number; height: number };

test.use({ viewport: DESKTOP, deviceScaleFactor: 1 });
test.describe.configure({ mode: 'serial' });

test.beforeEach(() => {
  execFileSync('bash', ['scripts/shots/manual.sh', '--serve'], { stdio: 'ignore' });
});

async function boot(page: Page, mode: 'desktop' | 'mobile' = 'desktop') {
  await page.context().addInitScript((m) => {
    sessionStorage.setItem('displayMode', m);
    localStorage.setItem('termGpu', '0');
  }, mode);
  await page.goto(BASE);
  await page.waitForSelector('#area .pn.focused .xterm-helper-textarea', { state: 'attached', timeout: 20000 });
  await page.evaluate(() => {
    const w = window as any;
    w.statusBar.hostname = false;
    w.app.testing.updateStatusBar();
  });
  await page.waitForTimeout(800);
}

async function phone(browser: import('@playwright/test').Browser) {
  const ctx = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await boot(page, 'mobile');
  return page;
}

async function type(page: Page, ...cmds: string[]) {
  await page.focus('#area .pn.focused .xterm-helper-textarea');
  for (const c of cmds) {
    await page.keyboard.type(c + '\n');
    await page.waitForTimeout(500);
  }
}

async function remote(page: Page, action: string, args: object = {}) {
  await page.evaluate(([a, b]) => (window as any).app.testing.execRemote(a, b), [action, args] as const);
  await page.waitForTimeout(800);
}

async function mark(page: Page, items: { sel: string | Locator; n?: number }[]) {
  const boxes: (Box & { n?: number })[] = [];
  for (const it of items) {
    const loc = typeof it.sel === 'string' ? page.locator(it.sel).first() : it.sel;
    const b = await loc.boundingBox({ timeout: 3000 });
    if (!b) throw new Error('mark: 보이지 않습니다 ' + String(it.sel));
    boxes.push({ ...b, n: it.n });
  }
  await page.evaluate((bs) => {
    for (const b of bs) {
      const r = document.createElement('div');
      r.className = 'manual-mark';
      Object.assign(r.style, { position: 'fixed', left: b.x - 3 + 'px', top: b.y - 3 + 'px', width: b.width + 6 + 'px', height: b.height + 6 + 'px', border: '3px solid #ff5c8a', borderRadius: '6px', zIndex: '99999', pointerEvents: 'none', boxSizing: 'border-box' });
      document.body.appendChild(r);
      if (b.n === undefined) continue;
      const d = document.createElement('div');
      d.className = 'manual-mark';
      d.textContent = String(b.n);
      const x = Math.min(Math.max(b.x + b.width - 12, 2), innerWidth - 26);
      const y = Math.min(Math.max(b.y - 12, 2), innerHeight - 26);
      Object.assign(d.style, { position: 'fixed', left: x + 'px', top: y + 'px', width: '24px', height: '24px', borderRadius: '12px', background: '#ff5c8a', color: '#fff', font: 'bold 14px/24px sans-serif', textAlign: 'center', zIndex: '100000', pointerEvents: 'none' });
      document.body.appendChild(d);
    }
  }, boxes);
}

async function mask(page: Page) {
  const pairs: [string, string][] = [...MASK_HOST.map((h) => [h, DEMO_HOST] as [string, string]), ...MASK_IP.map((ip) => [ip, DEMO_IP] as [string, string])];
  return page.evaluate((rules) => {
    const swap = (s: string) => {
      let out = s;
      for (const [from, to] of rules) {
        const f = from.toLowerCase();
        let low = out.toLowerCase();
        let i = low.indexOf(f);
        while (i !== -1) {
          out = out.slice(0, i) + to + out.slice(i + from.length);
          low = out.toLowerCase();
          i = low.indexOf(f, i + to.length);
        }
      }
      return out;
    };
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = n.nodeValue || '';
      const f = swap(t);
      if (f !== t) n.nodeValue = f;
    }
    const seen: string[] = [document.title];
    for (const el of document.querySelectorAll<HTMLElement>('*')) {
      for (const a of ['placeholder', 'title', 'aria-label', 'value']) {
        const v = el.getAttribute(a);
        if (!v) continue;
        const f = swap(v);
        if (f !== v) el.setAttribute(a, f);
        seen.push(f);
      }
      if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.value) {
        el.value = swap(el.value);
        seen.push(el.value);
      }
    }
    seen.push(document.body.innerText);
    return seen.join('\n').toLowerCase();
  }, pairs);
}

async function shot(page: Page, name: string, clip?: Box) {
  const seen = await mask(page);
  for (const f of [...FORBID, ...MASK_HOST, ...MASK_IP]) {
    expect(seen.includes(f.toLowerCase()), `그림 ${name} 에 개인 정보(${f})가 보입니다`).toBe(false);
  }
  await page.screenshot({ path: `${OUT}/${name}.png`, clip });
  await page.evaluate(() => document.querySelectorAll('.manual-mark').forEach((e) => e.remove()));
}

async function openRail(page: Page, sec: 'agents' | 'bg') {
  await page.locator(`[data-sec="${sec}"]`).first().click();
  await page.waitForTimeout(500);
  const [expandTip, collapseTip] = await page.evaluate(() => ['tip.panel_expand', 'tip.panel_collapse'].map((k) => (window as any).t(k)));
  const expand = page.getByRole('button', { name: expandTip });
  if (await expand.isVisible()) await expand.click();
  await expect(page.getByRole('button', { name: collapseTip }).last()).toBeVisible();
  await page.waitForTimeout(900);
}

async function openRepo(page: Page) {
  await page.request.post(`${BASE}/api/git/repos/pin`, { data: { path: DEMO } });
  await page.click('.sb-tab[data-panel="repo"]');
  await page.locator('#sb-panel-repo .sbl-item', { hasText: 'notes-app' }).first().click();
  await page.waitForSelector('#area .ed-win .ed-side', { timeout: 15000 });
  await page.waitForTimeout(1000);
}

async function activeToolId(page: Page) {
  return (await page.locator('#area .pn.focused .pn-tab.active').getAttribute('data-toolid'))!;
}

async function post(page: Page, url: string, data: object) {
  const r = await page.request.post(`${BASE}${url}`, { data, headers: { 'Content-Type': 'application/json' } });
  expect(r.ok(), `${url}: ${await r.text()}`).toBe(true);
  return r.json();
}

async function openSettings(page: Page, tab: string) {
  await page.click('#settings-btn');
  await expect(page.locator('#area #modal')).toBeVisible();
  await page.locator('#area #modal').getByRole('tab', { name: tab, exact: true }).click();
  await page.waitForTimeout(700);
}

test('01 첫 화면', async ({ page }) => {
  await boot(page);
  await shot(page, '01-first-screen');
});

test('01 터미널 안의 otterminal 명령', async ({ page }) => {
  await boot(page);
  await type(page, 'clear', 'otterminal health');
  await page.waitForTimeout(1500);
  await shot(page, '01-terminal-cli', { x: 200, y: 30, width: 1000, height: 200 });
});

test('02 화면 둘러보기', async ({ page }) => {
  await boot(page);
  await type(page, `cd ${DEMO} && clear && ls`);
  await mark(page, [
    { sel: '.sb-tab[data-panel="windows"]', n: 1 },
    { sel: '#add-window', n: 2 },
    { sel: '#area .pn.focused .pn-tab', n: 3 },
    { sel: '#area .pn.focused .pn-acts', n: 4 },
    { sel: '[data-sec="agents"]', n: 5 },
    { sel: '#settings-btn', n: 6 },
  ]);
  await shot(page, '02-overview');
});

test('02 목록 패널', async ({ page }) => {
  await boot(page);
  await mark(page, [
    { sel: '.sb-tab[data-panel="windows"]', n: 1 },
    { sel: '.sb-tab[data-panel="repo"]', n: 2 },
    { sel: '.sb-tab[data-panel="chat"]', n: 3 },
  ]);
  await shot(page, '02-sidebar-tabs', { x: 0, y: 0, width: 420, height: 140 });
});

test('03 탭과 분할', async ({ page }) => {
  await page.setViewportSize(TAB_ROW);
  await boot(page);
  await type(page, `cd ${DEMO} && clear && ls`);
  await mark(page, [
    { sel: '#area .pn.focused .pn-tab-add', n: 1 },
    { sel: page.locator('#area .pn.focused .pn-split').nth(0), n: 2 },
    { sel: page.locator('#area .pn.focused .pn-split').nth(1), n: 3 },
    { sel: page.locator('#area .pn.focused .pn-acts button').last(), n: 4 },
  ]);
  await shot(page, '03-tab-buttons', { x: 200, y: 0, width: TAB_ROW.width - 200, height: 120 });
  await page.setViewportSize(DESKTOP);
  await remote(page, 'splitV');
  await type(page, `cd ${DEMO} && clear && git log --oneline --graph --all`);
  await shot(page, '03-split');
});

test('03 찾기', async ({ page }) => {
  await boot(page);
  await type(page, `cd ${DEMO} && clear && git log --oneline`);
  await page.click('#m-search-btn');
  await page.waitForTimeout(500);
  await page.keyboard.type('math');
  await page.waitForTimeout(600);
  await shot(page, '03-search');
});

test('03 백그라운드 도구', async ({ page }) => {
  await boot(page);
  await remote(page, 'newTab');
  await type(page, `cd ${DEMO} && clear`, 'detach');
  await page.waitForTimeout(1200);
  await openRail(page, 'bg');
  await shot(page, '03-background');
});

test('04 편집기와 탐색기', async ({ page }) => {
  await boot(page);
  await openRepo(page);
  await page.locator('#area .ed-win .ed-side').getByText('탐색기', { exact: true }).click();
  await page.waitForTimeout(800);
  await page.locator('#area .ed-win').getByText('math.js', { exact: true }).first().click();
  await page.waitForTimeout(1500);
  await shot(page, '04-editor');
});

test('04 메모장', async ({ page }) => {
  const ed = await (await page.request.get(`${BASE}/api/editors`)).json();
  fs.writeFileSync(path.join(ed.notes, '할 일.md'), '# 할 일\n\n- [x] 메모 앱 뼈대\n- [ ] 곱셈 시험 더하기\n- [ ] README 다듬기\n');
  await boot(page);
  await page.click('.sb-tab[data-panel="repo"]');
  await page.locator('#sb-panel-repo .sbl-item', { hasText: '메모장' }).first().click();
  await page.waitForTimeout(1200);
  await page.locator('#area .ed-win').getByText('할 일.md', { exact: true }).first().click();
  await page.waitForTimeout(1500);
  const later = page.getByRole('button', { name: '나중에' });
  if (await later.isVisible()) await later.click();
  await page.waitForTimeout(400);
  await shot(page, '04-notes');
});

test('05 Git 변경과 커밋', async ({ page }) => {
  fs.appendFileSync(path.join(DEMO, 'README.md'), '\n## 쓰는 법\n\nnpm start 로 띄웁니다.\n');
  await boot(page);
  await openRepo(page);
  await page.evaluate(() => {
    const a = (window as any).app;
    a.testing.edSetSide(a.testing.aw(), 'changes');
  });
  await page.waitForTimeout(1500);
  await page.locator('#area .ed-win .ed-side').getByText('README.md', { exact: true }).first().click();
  await page.waitForTimeout(2000);
  await shot(page, '05-changes');
});

test('05 Git 기록', async ({ page }) => {
  await boot(page);
  await openRepo(page);
  await page.evaluate(() => (window as any).app.gitPanel?.selection.openView('history'));
  await page.waitForTimeout(2000);
  await shot(page, '05-history');
});

test('05 Git 계정', async ({ page }) => {
  await boot(page);
  await page.evaluate(async () => {
    const send = async (method: string, act: string, body: object) => {
      const r = await fetch('/api/git-accounts/' + act, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(act + ' ' + r.status);
      return r.json();
    };
    const me = await send('POST', 'add', { label: '개인', email: 'me@example.com' });
    const work = await send('POST', 'add', { label: '회사', email: 'name@work.example.com', color: 'acct-6' });
    for (const a of [me, work]) await send('POST', 'key', { id: a.id, action: 'make' });
    await send('PUT', 'mappings', { folder: '/Users/demo/work', accountId: work.id });
  });
  await openSettings(page, 'Git');
  await expect(page.locator('#gacct-set .gacct-row')).toHaveCount(2);
  await expect(page.locator('#gacct-set .cacct-set-folder')).toHaveCount(1);
  await shot(page, '05-git-accounts');
});

test('06 에이전트 활동', async ({ page }) => {
  for (const d of ['api-server', 'web-client']) fs.mkdirSync(path.join('/tmp/otter-demo', d), { recursive: true });
  await boot(page);
  await type(page, `cd ${DEMO} && clear`, 'sleep 600');
  const ids: string[] = [await activeToolId(page)];
  for (const d of ['api-server', 'web-client']) {
    await remote(page, 'newTab');
    await type(page, `cd /tmp/otter-demo/${d} && clear`);
    ids.push(await activeToolId(page));
  }
  await page.waitForTimeout(800);
  await post(page, '/api/tools/activity/set', { toolId: ids[0], state: 'working', tool: 'Bash', detail: 'npm test' });
  await post(page, '/api/tools/activity/set', { toolId: ids[1], state: 'waiting', tool: 'Edit', detail: 'server.js' });
  await post(page, '/api/tools/activity/set', { toolId: ids[2], state: 'done', tool: '', detail: '' });
  await post(page, '/api/tools/attention/set', { toolId: ids[1], reason: 'signaled' });
  await openRail(page, 'agents');
  await page.waitForTimeout(1200);
  await shot(page, '06-agents');
});

test('07 채팅', async ({ page }) => {
  await boot(page);
  const { room } = await post(page, '/api/chat/create', { name: 'notes-app', purpose: '메모 앱 작업 이야기' });
  const id = room.id ?? room;
  await page.click('.sb-tab[data-panel="chat"]');
  await page.waitForTimeout(800);
  await page.locator('#sb-panel-chat').getByText('notes-app').first().click();
  await page.waitForTimeout(1500);
  const box = page.getByPlaceholder(/Enter 로 보내고/);
  for (const text of ['곱셈 시험을 더했습니다. 검토 부탁드려요.', '**확인했습니다** — math.js 는 그대로 두면 됩니다.']) {
    await box.click();
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
  }
  expect(id).toBeTruthy();
  await page.waitForTimeout(1000);
  await shot(page, '07-chat');
});

for (const [tab, name] of [['화면', '08-display'], ['테마', '08-theme'], ['터미널', '08-terminal'], ['접근', '08-access'], ['간선', '07-edges'], ['Claude', '06-claude-accounts'], ['백업', '08-backup']] as const) {
  test(`08 설정 ${tab}`, async ({ page }) => {
    await page.route('**/api/agent-accounts/installed', (route) => route.fulfill({ json: { codex: true, pi: true } }));
    await boot(page);
    await openSettings(page, tab);
    await shot(page, name);
  });
}

test('06 Codex 계정', async ({ page }) => {
  const now = Math.floor(Date.now() / 1000);
  const win = (pct: number, inSec: number) => ({ pct, resetsAt: now + inSec, resetsInSec: inSec, level: pct >= 90 ? 'critical' : pct >= 70 ? 'warn' : '' });
  const account = (id: string, email: string, alias: string, color: string, five: number, week: number) => ({
    id, email, alias, color, active: id === 'c1', disabled: false, priority: 0,
    usage: { status: 'ok', ageSeconds: 10, windows: { fiveHour: win(five, 7800), sevenDay: win(week, 368000) } },
  });
  const ranges = { alias: { min: 1, max: 24 } };
  const codex = {
    activeId: 'c1', ranges, autoswitch: { enabled: false, status: 'off' },
    accounts: [account('c1', 'me@example.com', '개인', 'acct-3', 34, 72), account('c2', 'team@example.com', '팀', 'acct-6', 5, 10)],
  };
  const all = { codex, pi: { activeId: '', accounts: [], ranges } };
  const replies: Record<string, unknown> = {
    installed: { codex: true, pi: true },
    mappings: { folders: {}, tabs: {} },
    history: { entries: [] },
    autoswitch: {
      settings: { enabled: false, threshold: 90, intervalSeconds: 60, cooldownSeconds: 300, hysteresisPct: 10, strategy: 'best', unhealthyTicks: 3 },
      state: { status: 'off', quarantined: [] },
    },
  };
  await page.route('**/api/agent-accounts**', (route) => {
    const url = new URL(route.request().url());
    const act = url.pathname.split('/api/agent-accounts')[1].replace('/', '');
    return route.fulfill({ json: act ? replies[act] ?? {} : url.searchParams.get('agent') ? codex : all });
  });
  await page.routeWebSocket(/\/channel(\?|$)/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => server.send(m));
    server.onMessage((m) => {
      const f = typeof m === 'string' ? JSON.parse(m) : null;
      ws.send(f?.t === 'full' && f.topic === 'agent.accounts' ? JSON.stringify({ ...f, data: all }) : m);
    });
  });
  await boot(page);
  await openSettings(page, 'Codex');
  await expect(page.locator('#cacct-set-codex .cacct-set-row')).toHaveCount(2);
  await shot(page, '06-codex-accounts');
});

test('09 휴대폰 터미널', async ({ browser }) => {
  const page = await phone(browser);
  await type(page, `cd ${DEMO} && clear && ls`);
  await mark(page, [{ sel: '[aria-label="Toggle keyboard"]', n: 1 }, ...['windows', 'repo', 'chat', 'agents'].map((tab, i) => ({ sel: `#m-bottom-bar .m-bb-btn[data-m-tab="${tab}"]`, n: i + 2 }))]);
  await shot(page, '09-phone');
});

test('09 휴대폰 메뉴', async ({ browser }) => {
  const page = await phone(browser);
  await page.click('#m-bottom-bar .m-bb-btn[data-m-tab="windows"]');
  await page.waitForTimeout(900);
  await shot(page, '09-phone-menu');
});

test('09 휴대폰 작업', async ({ browser }) => {
  const page = await phone(browser);
  const id = (await page.locator('#area .pn.focused .pn-tab.active').getAttribute('data-toolid'))!;
  await type(page, 'sleep 600');
  await post(page, '/api/tools/activity/set', { toolId: id, state: 'working', tool: 'Bash', detail: 'npm test' });
  await page.click('#m-bottom-bar .m-bb-btn[data-m-tab="agents"]');
  await page.waitForTimeout(1200);
  await shot(page, '09-phone-work');
});

test('10 진단', async ({ page }) => {
  await boot(page);
  await type(page, 'clear', 'otterminal doctor 2>/dev/null | tail -n 20');
  await page.waitForTimeout(8000);
  await shot(page, '10-doctor', { x: 200, y: 30, width: 1000, height: 460 });
});
