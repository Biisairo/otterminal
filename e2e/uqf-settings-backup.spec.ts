import { readFileSync } from 'fs';
import { test, expect, waitForInit } from './fixtures';

const box = (page: any) => page.locator('.confirm-overlay');
const revs = (page: any) => page.locator('#bk-revs .bk-rev');
const workspace = async (request: any) => (await request.get('/api/workspace')).json();
const revision = async (request: any) => (await (await request.get('/api/workspace/revisions')).json()).rev;
const generations = async (request: any) =>
  (await (await request.get('/api/workspace/revisions')).json()).generations;

function tabsOf(node: any): number {
  if (!node) return 0;
  return (node.tabs || []).length + (node.children || []).reduce((n: number, c: any) => n + tabsOf(c), 0);
}

async function openTab(page: any, tab: string) {
  if (!(await page.locator('#area #modal').isVisible())) await page.click('#settings-btn');
  await expect(page.locator('#area #modal')).toBeVisible();
  await page.click(`#modal .mtab[data-tab="${tab}"]`);
  await expect(page.locator('#panel-' + tab)).toBeVisible();
}

async function save(request: any, name: string) {
  const got = await request.get('/api/workspace');
  const cur = await got.json();
  cur.windows[0].name = name;
  const r = await request.put('/api/workspace', { data: cur, headers: { 'If-Match': got.headers().etag } });
  return r.ok() ? Number(r.headers().etag.replace(/\D/g, '')) : 0;
}

const BEFORE = 'uqf-before' + 'x'.repeat(200);

test.describe('창 배치 되돌리기 (FR-UQF-149)', () => {
  test('판마다 현지 시각과 창·탭 수를 보이고, 묻고 나서 되돌린다', async ({ page, request }) => {
    await waitForInit(page);
    await openTab(page, 'backup');
    const first = revs(page).first();
    let gen: any;
    let local = '';
    await expect(async () => {
      const before = await save(request, BEFORE);
      const after = await save(request, 'uqf-after');
      expect(after).toBe(before + 1);
      await expect.poll(async () => {
        const [newest, older] = await generations(request);
        return newest.gen === 1 && newest.bytes > older.bytes + 150;
      }, { timeout: 2000 }).toBe(true);
      await page.click('#bk-revlist');
      gen = (await generations(request))[0];
      local = await page.evaluate((iso: string) => new Date(iso).toLocaleString('ko'), gen.modified);
      await expect(first).toContainText(local, { timeout: 1000 });
      expect(await revision(request)).toBe(after);
    }).toPass({ timeout: 20000 });

    await expect(first).toContainText(/지금|초 전|분 전/);
    const now = await workspace(request);
    const tabs = now.windows.reduce((n: number, w: any) => n + tabsOf(w.layout), 0);
    await expect(first).toContainText(`창 ${now.windows.length}개 · 탭 ${tabs}개`);

    await first.locator('button').click();
    await expect(box(page)).toBeVisible();
    await expect(box(page)).toContainText(local);
    await page.keyboard.press('Escape');
    await expect(box(page)).toHaveCount(0);
    expect((await workspace(request)).windows[0].name).toBe('uqf-after');

    await first.locator('button').click();
    await expect.poll(() => save(request, 'uqf-later')).toBeGreaterThan(0);
    await box(page).locator('.confirm-ok').click();
    await expect.poll(async () => (await workspace(request)).windows[0].name, { timeout: 10000 }).toBe(BEFORE);
  });
});

test.describe('백업에 담는 것 (FR-UQF-150)', () => {
  test('에러 밑줄과 터미널 GPU 도 내보내고, 되돌리면 기본값이 된다', async ({ page }) => {
    await waitForInit(page);
    await openTab(page, 'code');
    await expect(page.locator('#lsp-diag')).toBeChecked();
    await page.click('#lsp-diag');
    expect(await page.evaluate(() => localStorage.getItem('termGpu')), '시험 준비가 끈 값이다').toBe('0');
    await openTab(page, 'backup');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#bk-export')]);
    const env = JSON.parse(readFileSync((await download.path())!, 'utf8'));
    expect(env.local).toMatchObject({ lspDiagnostics: '0', termGpu: '0' });

    await page.click('#bk-reset');
    await Promise.all([page.waitForEvent('load'), page.click('#bk-reset-apply')]);
    await page.waitForSelector('#boot', { state: 'detached', timeout: 15000 });
    await openTab(page, 'code');
    await expect(page.locator('#lsp-diag')).toBeChecked();
  });

  test('담지 않는 갈래의 이름을 적는다', async ({ page }) => {
    await waitForInit(page);
    await openTab(page, 'backup');
    const panel = page.locator('#panel-backup');
    for (const name of ['프로필', '서버', '접근', '간선', 'Telegram', 'Claude', '샌드박스']) {
      await expect(panel).toContainText(name);
    }
    await expect(panel).not.toContainText('설정 전부');
  });
});
