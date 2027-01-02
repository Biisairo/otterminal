import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';

import { test, expect, waitForInit, stubTopic } from './fixtures';

const acct = (id: string, label: string, over = {}) => ({ id, label, name: 'Kim', email: id + '@x.com', username: 'kim', hosts: ['github.com'],
  color: 'acct-3', publicKey: '', hasPassword: false, hasGhToken: false, ...over });

function mock() {
  return { book: { defaultId: 'a1', accounts: [acct('a1', '개인', { publicKey: 'ssh-ed25519 AAAA a1' }), acct('a2', '회사')], folders: {}, tabs: {} } as any, sent: [] as any[] };
}

async function install(page: any, st: ReturnType<typeof mock>) {
  await stubTopic(page, 'git.accounts', () => st.book);
  await page.route('**/api/git-accounts**', async (route: any) => {
    const req = route.request();
    const act = new URL(req.url()).pathname.replace('/api/git-accounts', '').replace(/^\//, '');
    const body = req.postData() ? JSON.parse(req.postData()) : {};
    const json = (data: any) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    if (act === 'resolve') return json({ source: 'none', path: new URL(req.url()).searchParams.get('cwd') });
    if (req.method() === 'GET') return json(st.book);
    st.sent.push([act, body]);
    if (act === 'mappings') {
      const m = body.toolId ? st.book.tabs : st.book.folders;
      if (body.accountId) m[body.toolId || body.folder] = body.accountId; else delete m[body.toolId || body.folder];
      return json(st.book);
    }
    if (act === 'secret') st.book.accounts.find((a: any) => a.id === body.id)[body.kind === 'gh' ? 'hasGhToken' : 'hasPassword'] = !!body.value;
    if (act === 'add') return json(acct('a9', body.label));
    if (act === 'key') return json(acct('a9', 'New', { publicKey: 'ssh-ed25519 NEW' }));
    if (act === 'default-host') st.book.defaultHost = body.host;
    if (act === 'default') st.book.defaultId = body.id;
    return json({});
  });
}

test('V-GAC-8: 설정에서 계정을 더하고 비밀번호·키·기본·폴더를 다룬다', async ({ page }) => {
  const st = mock();
  await install(page, st);
  await waitForInit(page);
  await page.click('#settings-btn');
  await page.click('button.mtab[data-tab="git"]');
  const root = page.locator('#gacct-set');
  const row = (id: string) => root.locator('.gacct-row[data-id="' + id + '"]');
  await expect(root.locator('.gacct-row')).toHaveCount(2);
  await expect(row('a1')).toContainText('SSH');
  await expect(row('a1').locator('.gacct-default')).toHaveCount(0);
  await row('a2').locator('.gacct-default').click();
  await expect(row('a2').locator('.gacct-default-mark')).toBeVisible();

  await root.locator('[data-key="defaultHost"]').fill('git.corp');
  await root.locator('[data-key="defaultHost"]').press('Tab');
  await expect.poll(() => st.sent.at(-1)).toEqual(['default-host', { host: 'git.corp' }]);
  await expect(root.locator('[data-key="defaultHost"]')).toHaveValue('git.corp');

  const box = page.locator('.gacct-dialog'), field = (key: string) => box.locator('[data-key="' + key + '"]');
  await root.locator('.gacct-open-add').click();
  await expect(box.locator('input:visible, textarea:visible')).toHaveCount(3);
  await box.locator('.gacct-save').click();
  await expect(page.locator('.toast').filter({ hasText: /계정 이름과 이메일|account name and an email/ })).toBeVisible();
  await field('label').fill('Lee');
  await field('email').fill('lee@x.com');
  await box.locator('input[type="file"]').setInputFiles({ name: 'id', mimeType: 'text/plain', buffer: Buffer.from('PRIV\n') });
  await expect(field('key')).toHaveValue('PRIV\n');
  await box.locator('[data-way="https"]').click();
  await expect(field('key')).toBeHidden();
  await expect(field('password')).toHaveAttribute('type', 'password');
  await box.locator('.gacct-save').click();
  await expect(page.locator('.toast').filter({ hasText: /비밀번호나 토큰|password or a token/ })).toBeVisible();
  await field('username').fill('lee');
  await field('password').fill('pw');
  await box.locator('[data-way="ssh"]').click();
  await expect(field('password')).toBeHidden();
  await box.locator('summary').click();
  await field('hosts').fill('a.com, b.com');
  await box.locator('.gacct-save').click();
  await expect.poll(() => st.sent.at(-1)).toEqual(['add', { label: 'Lee', email: 'lee@x.com', hosts: ['a.com', 'b.com'], key: 'PRIV\n' }]);
  await root.locator('.gacct-open-add').click();
  await box.locator('[data-way="https"]').click();
  await field('label').fill('Web');
  await field('email').fill('web@x.com');
  await field('password').fill('pw');
  await box.locator('.gacct-save').click();
  await expect.poll(() => st.sent.at(-1)).toEqual(['add', { label: 'Web', email: 'web@x.com', password: 'pw' }]);
  await expect(box).toHaveCount(0);

  await row('a2').locator('.gacct-edit').click();
  await field('email').fill('new@x.com');
  await box.locator('[data-way="https"]').click();
  await field('password').fill('tok');
  await box.locator('.gacct-save').click();
  await expect(box).toHaveCount(0);
  expect(st.sent.slice(-2)).toEqual([
    ['item', { id: 'a2', name: 'Kim', email: 'new@x.com', label: '회사', username: 'kim', hosts: ['github.com'] }],
    ['secret', { id: 'a2', kind: 'password', value: 'tok' }]]);
  await expect(row('a2')).toContainText(/비밀번호|Password/);

  await root.locator('.gacct-open-add').click();
  await field('label').fill('New');
  await field('email').fill('n@x.com');
  await box.locator('.gacct-save').click();
  await expect.poll(() => st.sent.at(-1)).toEqual(['key', { id: 'a9', action: 'make' }]);
  await expect(field('publicKey')).toHaveValue('ssh-ed25519 NEW');
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await root.locator('.cacct-set-link input').fill('/work');
  await root.locator('.cacct-set-link select').selectOption('a2');
  await root.locator('.cacct-set-link-btn').click();
  await expect.poll(() => st.sent.at(-1)).toEqual(['mappings', { folder: '/work', accountId: 'a2' }]);
  await expect(root.locator('.cacct-set-folder')).toContainText('회사');
});

test('V-GAC-3: 진짜 탭의 git 이 폴더·탭·기본 계정을 바로 따른다', async ({ page }) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'gacct-')));
  const [work, other] = ['work', 'other'].map((d) => join(root, d));
  for (const d of [work, other]) {
    mkdirSync(d);
    execFileSync('git', ['init', '-q', d]);
    execFileSync('git', ['-C', d, 'config', 'user.email', 'repo@local']);
  }
  await waitForInit(page);
  const api = (method: string, act: string, body: any) => page.evaluate(async ([m, a, b]) => {
    const r = await fetch('/api/git-accounts/' + a, { method: m, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    if (!r.ok) throw new Error(a + ' ' + r.status + ' ' + (await r.text()));
    return r.json();
  }, [method, act, body] as [string, string, any]);
  const toolId = await page.locator('#area .pn.focused .pn-tab.active').getAttribute('data-toolid');
  const screen = () => page.evaluate(() => {
    const b = (window as any).app.tool.search.focusedTerminal()?.term?.buffer.active;
    let s = '';
    for (let i = 0; b && i < b.length; i++) s += b.getLine(i).translateToString(true);
    return s;
  });
  let n = 0;
  const email = async (dir: string, want: string) => {
    const mark = 'M' + ++n;
    const text = 'printf "' + mark + '=%s;\\n" "$(git -C \'' + dir + '\' config user.email)"';
    await page.evaluate(([id, t]) => fetch('/api/tools/input', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, text: t, execute: true }) }), [toolId, text]);
    await expect.poll(screen, { timeout: 15000 }).toContain(mark + '=' + want + ';');
  };
  await email(work, 'repo@local');
  const made: string[] = [];
  try {
    for (const name of ['base', 'work', 'tab']) made.push((await api('POST', 'add', { label: name, email: name + '@acct' })).id);
    await api('PUT', 'mappings', { folder: work, accountId: made[1] });
    await email(work, 'work@acct');
    await email(other, 'base@acct');
    await api('PUT', 'mappings', { toolId, accountId: made[2] });
    await email(work, 'tab@acct');
  } finally {
    for (const id of made) await api('POST', 'remove', { id });
  }
  await email(work, 'repo@local');
});

test('V-GAC-8: 탭에서 git 계정을 지정한다', async ({ page }) => {
  const st = mock();
  await install(page, st);
  await waitForInit(page);
  const tab = page.locator('#area .pn.focused .pn-tab.active');
  const toolId = await tab.getAttribute('data-toolid');
  await tab.click({ button: 'right' });
  await page.locator('.ui-menu.tab-menu .ui-menu-item[data-id="acct-git"]').click();
  await expect(page.locator('.ui-menu.cacct-pick-menu')).toContainText(/다음 git|next git/);
  await page.locator('.ui-menu.cacct-pick-menu .ui-menu-item[data-id="acct:a2"]').click();
  await expect.poll(() => st.sent.at(-1)).toEqual(['mappings', { toolId, accountId: 'a2' }]);
});

test('V-GAC-12: 폴더 경로는 칸 아래에 후보를 보이고 물결표로도 연결한다', async ({ page }) => {
  const st = mock();
  await install(page, st);
  await page.route('**/api/fs/list**', (route: any) => route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ entries: [{ name: 'proj', dir: true }, { name: 'docs', dir: true }], offset: 0, total: 2, truncated: false }) }));
  await waitForInit(page);
  const cwd = await page.evaluate(() => (window as any).app.testing.edTermCwd());
  expect(cwd).not.toBe('');
  await page.click('#settings-btn');
  await page.click('button.mtab[data-tab="git"]');
  const link = page.locator('#gacct-set .cacct-set-link');
  const input = link.locator('input');
  const list = link.locator('.path-suggest');
  const items = list.locator('.path-suggest-item');
  await expect(list).toBeAttached();
  const pick = link.locator('select');
  const before = (await pick.boundingBox())!;
  await input.click();
  await expect(items.first()).toHaveText(cwd);
  const [box, pop] = [(await input.boundingBox())!, (await list.boundingBox())!];
  expect(pop.y).toBeGreaterThanOrEqual(box.y + box.height);
  expect(Math.abs(pop.x - box.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(pop.width - box.width)).toBeLessThanOrEqual(1);
  expect(await pick.boundingBox()).toEqual(before);
  await input.fill('~/pr');
  const proj = '~' + sep + 'proj';
  await expect(items).toHaveText([proj]);
  await input.press('Tab');
  await expect(input).toHaveValue(proj);
  await pick.selectOption('a2');
  await link.locator('.cacct-set-link-btn').click();
  await expect.poll(() => st.sent.at(-1)).toEqual(['mappings', { folder: proj, accountId: 'a2' }]);
});
