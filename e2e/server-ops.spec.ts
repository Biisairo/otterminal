import { test, expect, waitForInit, JSON_HDR, stubTopic, closeSettings } from './fixtures';

const VIEW = {
  enabled: true, current: 'v1.0.0', latest: 'v9.9.9', newer: true, failed: false,
  link: 'https://example.invalid/rel/v9.9.9',
  install: { ok: true }, restart: { ok: true, log: '/h/restart.log' },
};

async function openServer(page: any, view: unknown) {
  await stubTopic(page, 'update', view);
  await page.route('**/api/snapshot?*', async (route: any) => {
    const res = await route.fetch();
    const body = await res.json();
    delete body.update;
    await route.fulfill({ response: res, body: JSON.stringify(body) });
  });
  const posts: string[] = [];
  for (const path of ['/api/update/check', '/api/update/install', '/api/server/restart']) {
    await page.route('**' + path, (route: any) => {
      posts.push(path);
      return route.fulfill({ status: 202, headers: JSON_HDR, body: JSON.stringify(view) });
    });
  }
  await waitForInit(page);
  await page.click('#settings-btn');
  await page.click('button.mtab[data-tab="server"]');
  return posts;
}

test.describe('Server settings: update and restart', () => {
  test('shows the version and asks before it installs or restarts', async ({ page }) => {
    const posts = await openServer(page, VIEW);
    await expect(page.locator('#srv-version')).toHaveText('v1.0.0');
    await expect(page.locator('#srv-upd-state')).toContainText('v9.9.9');

    await page.click('#srv-upd-check');
    await expect.poll(() => posts).toEqual(['/api/update/check']);

    await page.click('#srv-upd-install');
    await page.click('.confirm-cancel');
    await page.click('#srv-restart');
    await page.click('.confirm-cancel');
    expect(posts).toEqual(['/api/update/check']);

    await page.click('#srv-upd-install');
    await page.click('.confirm-ok');
    await expect.poll(() => posts).toEqual(['/api/update/check', '/api/update/install']);
    await page.click('#srv-restart');
    await page.click('.confirm-ok');
    await expect.poll(() => posts.at(-1)).toBe('/api/server/restart');
    await closeSettings(page);
  });

  test('says why it cannot install or restart', async ({ page }) => {
    await openServer(page, {
      ...VIEW,
      install: { ok: false, reason: 'not_writable' },
      restart: { ok: false, reason: 'kills_daemon', log: '' },
    });
    await expect(page.locator('#srv-upd-install')).toBeDisabled();
    await expect(page.locator('#srv-upd-again')).toBeDisabled();
    await expect(page.locator('#srv-upd-why')).toBeVisible();
    await expect(page.locator('#srv-restart')).toBeDisabled();
    await expect(page.locator('#srv-restart-why')).toContainText('otterminal service install');
    await closeSettings(page);
  });

  test('says an installed version runs after a restart', async ({ page }) => {
    await openServer(page, { ...VIEW, install: { ok: true, installed: 'v9.9.9' } });
    await expect(page.locator('#srv-upd-state')).toContainText('v9.9.9');
    await expect(page.locator('#srv-upd-install')).toBeHidden();
    await expect(page.locator('#srv-restart')).toBeEnabled();
    await closeSettings(page);
  });

  test('hides the rows when the server has no update check', async ({ page }) => {
    await openServer(page, { $http: 503, body: { error: 'update check unavailable' } });
    for (const id of ['#srv-version-row', '#srv-upd-row', '#srv-restart-row']) {
      await expect(page.locator(id)).toBeHidden();
    }
    await closeSettings(page);
  });
});
