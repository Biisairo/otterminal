import * as fs from 'fs';
import * as path from 'path';

import { Page } from '@playwright/test';

import { test, expect, rmTree, enterDocRoot } from './fixtures';
import { ED_SEL } from './editor';
import { TMP, realPath } from './osenv';

const RENDER_BTN = '.file-editor.vis .fe-render';
const RENDER_BODY = '.doc-render.vis .dr-body';
const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
const SECRET = 'hunter2-s3cret';

const HOSTILE = [
  '# 문서',
  '',
  '<style>.dr-body form.x button{position:fixed;inset:0;opacity:0;z-index:2147483647}</style>',
  '<form class="x" action="/api/tools?cwd=/tmp" method="post" enctype="multipart/form-data">',
  '<input type="hidden" name="a" value="b"><select name="s"><option>o</option></select>',
  '<textarea name="t">글</textarea><button type="submit">더 읽기</button></form>',
  '',
].join('\n');

const FIXED = [
  '# 덮개',
  '',
  '<div data-probe="ov" style="position:fixed;inset:0;z-index:2147483647;background:red">덮개</div>',
  '',
].join('\n');

const AREA = ['# area', '', '<div id="area">문서의 것</div>', '', '<a name="area">이름</a>', ''].join('\n');

const ANCHOR = [
  '# 위',
  '',
  '[아래로](#아래)',
  '',
  '```go',
  'func main() { println("hi") }',
  '```',
  '',
  ...Array.from({ length: 80 }, (_, i) => 'pad ' + i + '\n'),
  '## 아래',
  '',
  '끝',
  '',
].join('\n');

let BASE = '';

test.beforeAll(() => {
  BASE = realPath(fs.mkdtempSync(path.join(TMP, 'otter-srf-')));
});
test.afterAll(() => {
  rmTree(BASE);
});

async function enter(page: Page, request: any, name: string, files: Record<string, string | Buffer>) {
  const root = await enterDocRoot(page, request, BASE, name);
  for (const [n, body] of Object.entries(files)) fs.writeFileSync(path.join(root, n), body);
  return root;
}

async function render(page: Page, root: string, name: string) {
  await page.evaluate((p: string) => (window as any).app.testing.edOpenFile(p, { pin: true }), root + '/' + name);
  await expect(page.locator(`.pn-body .file-editor.vis ${ED_SEL.surface}`).first()).toBeVisible({ timeout: 20000 });
  await page.locator(RENDER_BTN).click();
}

test.describe('SECURITY_REVIEW_FIXES 묶음 M — 문서 렌더', () => {
  test('TC-SRF-30 style·폼 요소가 지워지고 글자는 남는다', async ({ page, request }) => {
    const root = await enter(page, request, 'm30', { 'hostile.md': HOSTILE });
    await render(page, root, 'hostile.md');
    const body = page.locator(RENDER_BODY);
    await expect(body.locator('h1')).toHaveText('문서', { timeout: 15000 });
    await expect(body.locator('style, form, input, button, select, textarea')).toHaveCount(0);
    await expect(body).toContainText('더 읽기');
  });

  test('TC-SRF-31·32 position:fixed 요소가 문서 영역을 벗어나지 않는다', async ({ page, request }) => {
    const root = await enter(page, request, 'm31', { 'fixed.md': FIXED });
    await render(page, root, 'fixed.md');
    const probe = page.locator(RENDER_BODY + ' [data-probe="ov"]');
    await expect(probe).toHaveText('덮개', { timeout: 15000 });
    const out = await page.evaluate((sel: string) => {
      const body = document.querySelector(sel) as HTMLElement;
      const b = body.getBoundingClientRect();
      const o = (body.querySelector('[data-probe="ov"]') as HTMLElement).getBoundingClientRect();
      const inside = o.left >= b.left - 1 && o.top >= b.top - 1 && o.right <= b.right + 1 && o.bottom <= b.bottom + 1;
      const pts = [[4, 4], [innerWidth - 4, 4], [4, innerHeight - 4], [innerWidth - 4, innerHeight - 4]]
        .filter(([x, y]) => !(x >= b.left && x <= b.right && y >= b.top && y <= b.bottom));
      const leaked = pts.filter(([x, y]) => {
        const el = document.elementFromPoint(x, y);
        return !!el && body.contains(el);
      }).length;
      return { inside, checked: pts.length, leaked };
    }, RENDER_BODY);
    expect(out.inside).toBe(true);
    expect(out.checked).toBeGreaterThan(0);
    expect(out.leaked).toBe(0);
  });

  test('TC-SRF-33 문서의 id 가 앱의 id 와 겹치지 않는다', async ({ page, request }) => {
    const root = await enter(page, request, 'm33', { 'area.md': AREA });
    await render(page, root, 'area.md');
    await expect(page.locator(RENDER_BODY + ' h1')).toHaveText('area', { timeout: 15000 });
    const out = await page.evaluate((sel: string) => {
      const body = document.querySelector(sel) as HTMLElement;
      const hit = document.getElementById('area');
      return {
        count: document.querySelectorAll('#area').length,
        inDoc: !!hit && body.contains(hit),
        names: document.getElementsByName('area').length,
      };
    }, RENDER_BODY);
    expect(out).toEqual({ count: 1, inDoc: false, names: 0 });
  });

  test('TC-SRF-34 앵커 링크와 코드 강조가 그대로 동작한다', async ({ page, request }) => {
    const root = await enter(page, request, 'm34', { 'anchor.md': ANCHOR });
    await render(page, root, 'anchor.md');
    const body = page.locator(RENDER_BODY);
    await expect(body.locator('h1')).toHaveText('위', { timeout: 15000 });
    await expect(body.locator('pre code.hljs [class^="hljs-"]').first()).toBeVisible();
    await body.locator('a', { hasText: '아래로' }).click();
    await expect.poll(async () => body.evaluate((el) => el.scrollTop), { timeout: 15000 }).toBeGreaterThan(0);
  });
});

test.describe('SECURITY_REVIEW_FIXES 묶음 X — 교차 출처 읽기', () => {
  test('TC-SRF-9 다른 출처의 script 로 파일 내용과 존재 여부가 넘어가지 않는다', async ({ page, request }) => {
    const root = await enter(page, request, 'x9', {
      'config.js': 'module.exports = { dbPassword: "' + SECRET + '" };\n',
    });
    const app = new URL(page.url());
    const api = app.origin;
    const evil = 'http://localhost:' + app.port + '/__srf_evil.html';
    const q = (p: string) => encodeURIComponent(p);
    const html = [
      '<!doctype html><meta charset="utf-8">',
      '<script>var module = {}; var seen = {};</script>',
      '<script src="' + api + '/api/file/read?path=' + q(root + '/config.js') + '" onload="seen.read=\'load\'" onerror="seen.read=\'error\'"></script>',
      '<script src="' + api + '/api/download?path=' + q(root + '/config.js') + '" onload="seen.has=\'load\'" onerror="seen.has=\'error\'"></script>',
      '<script src="' + api + '/api/download?path=' + q(root + '/none.js') + '" onload="seen.none=\'load\'" onerror="seen.none=\'error\'"></script>',
      '<script>window.__srf = { leak: JSON.stringify(module.exports || null), seen: seen };</script>',
    ].join('\n');
    const other = await page.context().newPage();
    await other.route(evil, (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await other.goto(evil);
    await other.waitForFunction(() => !!(window as any).__srf, undefined, { timeout: 15000 });
    const got = await other.evaluate(() => (window as any).__srf);
    expect(got.leak).toBe('null');
    expect(got.leak).not.toContain(SECRET);
    expect(got.seen).toEqual({ read: 'error', has: 'error', none: 'error' });
    await other.close();
  });

  test('TC-SRF-10 HTML 미리보기 안의 상대 경로 이미지가 온다', async ({ page, request }) => {
    const root = await enter(page, request, 'x10', {
      'pic.png': Buffer.from(PNG_1X1, 'base64'),
      'imgpage.html': '<html><body><h1 id="ttl">그림</h1><img src="pic.png"></body></html>\n',
    });
    const raw = (u: string) => u.includes('/api/file/raw') && u.includes('pic.png');
    const done = page.waitForEvent('requestfinished', { predicate: (r) => raw(r.url()), timeout: 20000 });
    await render(page, root, 'imgpage.html');
    const req = await done;
    const res = await req.response();
    expect(res && res.status()).toBe(200);
    expect(res && res.headers()['cross-origin-resource-policy']).toBeUndefined();
    await expect(page.locator('.doc-render.vis iframe.dr-html').contentFrame().locator('#ttl')).toHaveText('그림');
  });
});
