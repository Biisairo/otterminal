#!/usr/bin/env node
/**
 * 렌더러 공유 확인 (성능 이슈 5.5, FR-ACT-5).
 *
 * 같은 Chrome 프로필에서 `--app` 창과 일반 탭이 같은 사이트(같은 호스트, 포트는 달라도 같은 사이트다)를 열 때,
 * 두 화면이 렌더러 메인 스레드를 나눠 쓰는지 잰다. 한쪽(A)에서 메인 스레드를 BUSY_MS 동안 잡고, 그동안 다른 쪽(B)의
 * 타이머가 얼마나 늦는지 본다. 나눠 쓰면 B 의 지연이 BUSY_MS 가까이 된다.
 *
 * 사용: node scripts/perf/renderer-share.mjs [--browser chrome|chromium] [--port 60600]
 */
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { chromium } from '@playwright/test';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const PORT = +arg('port', 60600);
const BROWSER = arg('browser', 'chrome');
const BUSY_MS = 1500;
const TICK_MS = 10;
const SETTLE_MS = 1000;
const PAGE = '<!doctype html><title>share</title><body>share</body>';

const server = createServer((_q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(PAGE); });
await new Promise((res) => server.listen(PORT, '127.0.0.1', res));
const url = (p) => `http://127.0.0.1:${p}/`;
const profile = mkdtempSync(join(tmpdir(), 'pf5-share-'));

/** A 를 BUSY_MS 잡는 동안 B 의 타이머가 가장 늦은 정도(ms). */
async function delayWhileBusy(a, b) {
  await b.evaluate((tick) => {
    window.__lag = 0;
    let prev = performance.now();
    window.__t = setInterval(() => { const now = performance.now(); window.__lag = Math.max(window.__lag, now - prev - tick); prev = now; }, tick);
  }, TICK_MS);
  await new Promise((r) => setTimeout(r, SETTLE_MS));
  await b.evaluate(() => { window.__lag = 0; });
  await a.evaluate((ms) => { const end = performance.now() + ms; while (performance.now() < end); }, BUSY_MS);
  await new Promise((r) => setTimeout(r, SETTLE_MS));
  return b.evaluate(() => { clearInterval(window.__t); return Math.round(window.__lag); });
}

const ctx = await chromium.launchPersistentContext(profile, {
  channel: BROWSER === 'chrome' ? 'chrome' : 'chromium',
  headless: false,
  args: [`--app=${url(PORT)}`],
});
const result = { browser: BROWSER, busyMs: BUSY_MS };
const app = ctx.pages()[0] || (await ctx.waitForEvent('page'));
await app.waitForLoadState();
const tab = await ctx.newPage();
await tab.goto(url(PORT));
result.appWindowVsTabSameOrigin = await delayWhileBusy(app, tab);
const other = await ctx.newPage();
await other.goto(`http://localhost:${PORT}/`);
result.appWindowVsTabOtherSite = await delayWhileBusy(app, other);
console.log(JSON.stringify(result));
await ctx.close();
server.close();
rmSync(profile, { recursive: true, force: true });
