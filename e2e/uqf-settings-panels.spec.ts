import { test, expect, waitForInit } from './fixtures';

const JSON_HEADERS = { 'Content-Type': 'application/json' };

async function openTab(page: any, tab: string) {
  if (!(await page.locator('#area #modal').isVisible())) await page.click('#settings-btn');
  await expect(page.locator('#area #modal')).toBeVisible();
  await page.click(`#modal .mtab[data-tab="${tab}"]`);
  await expect(page.locator('#panel-' + tab)).toBeVisible();
}

const put = (request: any, path: string, data: unknown) => request.put(path, { headers: JSON_HEADERS, data });
const config = async (request: any) => (await request.get('/api/sandbox/config')).json();
const mounts = (page: any) => page.locator('#sbx-mounts .sbx-mount');

test.describe('샌드박스 (FR-UQF-128·147·157)', () => {
  test.beforeEach(async ({ request, page }) => {
    await put(request, '/api/sandbox/config', {});
    await waitForInit(page);
  });
  test.afterEach(async ({ request }) => { await put(request, '/api/sandbox/config', {}) });

  test('마운트는 저장 → 다시 읽기 → 다른 값 저장을 지나도 남는다', async ({ page, request }) => {
    await openTab(page, 'sandbox');
    await page.fill('#sbx-image', 'node:22');
    await page.click('#sbx-mount-add');
    await page.click('#sbx-mount-add');
    await mounts(page).nth(0).locator('.sbx-host').fill('~/.ssh');
    await mounts(page).nth(0).locator('.sbx-cont').fill('/root/.ssh');
    await mounts(page).nth(0).locator('.sbx-flag input').nth(0).check();
    await mounts(page).nth(1).locator('.sbx-host').fill('/data');
    await mounts(page).nth(1).locator('.sbx-cont').fill('/d');
    await mounts(page).nth(1).locator('.sbx-flag input').nth(1).check();
    await page.click('#sbx-save');
    await expect(page.locator('#sbx-status')).toHaveText('저장했습니다');

    await waitForInit(page, { readyFor: { selector: '#area #modal' } });
    await openTab(page, 'sandbox');
    await expect(mounts(page)).toHaveCount(2);
    await expect(mounts(page).nth(0).locator('.sbx-host')).toHaveValue('~/.ssh');
    await expect(mounts(page).nth(0).locator('.sbx-cont')).toHaveValue('/root/.ssh');
    await expect(mounts(page).nth(0).locator('.sbx-flag input').nth(0)).toBeChecked();
    await expect(mounts(page).nth(0).locator('.sbx-flag input').nth(1)).not.toBeChecked();
    await expect(mounts(page).nth(1).locator('.sbx-flag input').nth(1)).toBeChecked();
    await expect(page.locator('#sbx-save')).toBeDisabled();

    await page.fill('#sbx-ports', '3000, 5173-5180');
    await page.click('#sbx-save');
    await expect(page.locator('#sbx-status')).toHaveText('저장했습니다');
    expect(await config(request)).toEqual({
      mounts: [
        { host: '~/.ssh', container: '/root/.ssh', readonly: true },
        { host: '/data', container: '/d', scratch: true },
      ],
      dev: { image: 'node:22', ports: ['3000', '5173-5180'] },
    });
  });

  test('틀린 포트는 저장하지 않고 칸과 이유를 보인다', async ({ page, request }) => {
    await openTab(page, 'sandbox');
    await page.fill('#sbx-image', 'node:22');
    for (const bad of ['abc', '99999', '0', '5180-5173']) {
      await page.fill('#sbx-ports', '3000, ' + bad);
      await page.click('#sbx-save');
      await expect(page.locator('#sbx-status')).toContainText(bad);
      await expect(page.locator('#sbx-status')).toHaveClass(/err/);
      await expect(page.locator('#sbx-ports')).toHaveAttribute('aria-invalid', 'true');
    }
    expect(await config(request)).toEqual({});
    await page.fill('#sbx-ports', '3000');
    await expect(page.locator('#sbx-ports')).not.toHaveAttribute('aria-invalid', 'true');
    await page.click('#sbx-save');
    await expect(page.locator('#sbx-status')).toHaveText('저장했습니다');
    const direct = await put(request, '/api/sandbox/config', { dev: { image: 'i', ports: ['abc'] } });
    expect(direct.status()).toBe(400);
  });

  test('이미지 없이 포트만 적으면 이유를 말하고, 반쪽 마운트는 그 줄을 짚는다', async ({ page }) => {
    await openTab(page, 'sandbox');
    await page.fill('#sbx-ports', '3000');
    await page.click('#sbx-save');
    await expect(page.locator('#sbx-status')).toContainText('dev 이미지');
    await expect(page.locator('#sbx-image')).toHaveAttribute('aria-invalid', 'true');
    await page.fill('#sbx-ports', '');
    await page.click('#sbx-mount-add');
    await mounts(page).nth(0).locator('.sbx-host').fill('/data');
    await page.click('#sbx-save');
    await expect(page.locator('#sbx-status')).toContainText('1번째 줄');
    await expect(page.locator('#sbx-status')).not.toContainText('map[');
    await expect(mounts(page).nth(0).locator('.sbx-cont')).toHaveAttribute('aria-invalid', 'true');
  });
});

test.describe('접근 (FR-UQF-131·139·157)', () => {
  const reset = (request: any, enabled = false, entries: unknown[] = []) =>
    put(request, '/api/access', { enabled, entries, hosts: [] });
  test.afterEach(async ({ request }) => { await reset(request) });

  test('틀린 줄을 화면의 말로 짚는다', async ({ page, request }) => {
    await reset(request);
    await waitForInit(page);
    await openTab(page, 'access');
    await expect(page.locator('#acl-you')).not.toHaveText('');
    await page.click('#acl-add');
    await page.click('#acl-add');
    await page.locator('#acl-list .acl-value').nth(0).fill('10.0.0.1');
    await page.locator('#acl-list .acl-value').nth(1).fill('999.1.1.1');
    await page.click('#acl-save');
    await expect(page.locator('#acl-status')).toContainText('2번째 줄');
    await expect(page.locator('#acl-status')).not.toContainText('entries[');
    await expect(page.locator('#acl-list .acl-value').nth(1)).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#acl-list .acl-value').nth(0)).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('갈래를 누르지 않고 찾아도 서버의 값이 보인다', async ({ page, request }) => {
    await reset(request, true, [{ id: 'a', value: '10.0.0.0/8', enabled: true }]);
    await waitForInit(page);
    await page.click('#settings-btn');
    await expect(page.locator('#area #modal')).toBeVisible();
    await page.fill('#modal-search', '허용 목록');
    await expect(page.locator('#panel-access')).toBeVisible();
    await expect(page.locator('#acl-enabled')).toBeChecked();
    await page.fill('#modal-search', '밑줄');
    await expect(page.locator('#lsp-diag')).toBeChecked();
    await page.fill('#modal-search', '포트');
    await expect(page.locator('#srv-now')).not.toHaveText('');
  });

  test('읽는 동안에는 값 자리를 비우고 읽는 중이라고 적는다', async ({ page, request }) => {
    await reset(request, true);
    await waitForInit(page);
    let release = () => {};
    const gate = new Promise<void>((r) => { release = r });
    await page.route('**/api/access', async (route) => { await gate; await route.continue() });
    await page.click('#settings-btn');
    await page.fill('#modal-search', '허용 목록');
    await expect(page.locator('#panel-access .sts-head')).toContainText('읽는 중');
    await expect(page.locator('#acl-enabled')).toBeHidden();
    release();
    await expect(page.locator('#acl-enabled')).toBeVisible();
    await expect(page.locator('#acl-enabled')).toBeChecked();
    await expect(page.locator('#panel-access .sts-head')).not.toContainText('읽는 중');
  });

  test('저장하지 않은 수정은 다른 갈래에 다녀와도 남고 목록에 표시된다', async ({ page, request }) => {
    await reset(request);
    await waitForInit(page);
    await openTab(page, 'access');
    await expect(page.locator('#acl-you')).not.toHaveText('');
    await page.click('#acl-add');
    await page.locator('#acl-list .acl-value').fill('10.9.9.9');
    await openTab(page, 'server');
    await expect(page.locator('#srv-now')).not.toHaveText('');
    await expect(page.locator('.mtab[data-tab="access"]')).toHaveClass(/mtab-dirty/);
    await page.fill('#srv-port', '61999');
    await openTab(page, 'profile');
    await expect(page.locator('#pf-fp')).not.toHaveText('');
    await page.fill('#pf-name', 'uqf-edit');
    await openTab(page, 'access');
    await expect(page.locator('#acl-list .acl-value')).toHaveValue('10.9.9.9');
    await openTab(page, 'server');
    await expect(page.locator('#srv-port')).toHaveValue('61999');
    await openTab(page, 'profile');
    await expect(page.locator('#pf-name')).toHaveValue('uqf-edit');
    await openTab(page, 'access');
    await page.click('#acl-save');
    await expect(page.locator('#acl-status')).toHaveText('저장했습니다');
    await expect(page.locator('.mtab[data-tab="access"]')).not.toHaveClass(/mtab-dirty/);
  });
});

test.describe('서버 (FR-UQF-135·136·137·158)', () => {
  test.beforeEach(async ({ page, request }) => {
    await put(request, '/api/access', { enabled: false, entries: [], hosts: [] });
    await waitForInit(page);
    await openTab(page, 'server');
    await expect(page.locator('#srv-now')).not.toHaveText('');
  });

  test('바꾼 것이 없으면 적용이 꺼져 있고, 틀린 포트는 묻기 전에 막는다', async ({ page }) => {
    await expect(page.locator('#srv-apply')).toBeDisabled();
    for (const bad of ['', '0', '-1', '70000', '1023', '1500.5']) {
      await page.fill('#srv-port', bad);
      await expect(page.locator('#srv-apply')).toBeEnabled();
      await page.click('#srv-apply');
      await expect(page.locator('#srv-status')).toContainText('1024~65535');
      await expect(page.locator('#srv-port')).toHaveAttribute('aria-invalid', 'true');
      await expect(page.locator('.confirm-overlay')).toHaveCount(0);
    }
  });

  test('expose 를 켤 때 위험과 허용 목록 상태를 말하고 접근으로 갈 수 있다', async ({ page }) => {
    await page.check('#srv-expose');
    await page.click('#srv-apply');
    const box = page.locator('.confirm-overlay');
    await expect(box).toContainText('누구나');
    await expect(box).toContainText('허용 목록이 꺼져');
    await box.getByRole('button', { name: '허용 목록 열기' }).click();
    await expect(page.locator('#panel-access')).toBeVisible();
    await expect(page.locator('.confirm-overlay')).toHaveCount(0);
  });

  test('껐다 켠 뒤의 경고가 끈 뒤에 남거나 다음 오류를 덮지 않는다', async ({ page, request }) => {
    let expose = false;
    await page.route('**/api/server/bind', async (route) => {
      const real = await (await request.get('/api/server/bind')).json();
      if (route.request().method() === 'GET') { await route.fulfill({ json: { ...real, expose } }); return }
      const body = route.request().postDataJSON();
      if (body.port) {
        await route.fulfill({ status: 409, contentType: 'text/plain', body: '그 포트를 다른 프로세스가 쓰고 있습니다' });
        return;
      }
      expose = body.expose;
      await route.fulfill({ json: { ...real, expose, ...(expose ? { warning: '인증이 없습니다' } : {}) } });
    });
    const apply = async () => {
      await page.click('#srv-apply');
      await page.locator('.confirm-overlay .confirm-ok').click();
    };
    await page.check('#srv-expose');
    await apply();
    await expect(page.locator('#srv-status')).toContainText('인증이 없습니다');
    await page.uncheck('#srv-expose');
    await apply();
    await expect(page.locator('#srv-status')).toHaveText('저장했습니다');
    await page.fill('#srv-port', '61998');
    await apply();
    await expect(page.locator('#srv-status')).toContainText('다른 프로세스가 쓰고');
  });
});

test('데스크톱 알림이 차단됐으면 켜지지 않고 푸는 법을 보인다 (FR-UQF-142)', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => (window as any).__perm || 'denied' });
  });
  await waitForInit(page);
  await openTab(page, 'notify');
  await expect(page.locator('#attn-desktop')).not.toBeChecked();
  await expect(page.locator('#attn-denied')).toBeVisible();
  await page.locator('#attn-desktop').click();
  await expect(page.locator('#attn-desktop')).not.toBeChecked();
  await expect(page.locator('#attn-denied')).toContainText('사이트 설정');
  await page.evaluate(() => { (window as any).__perm = 'granted' });
  await openTab(page, 'display');
  await openTab(page, 'notify');
  await expect(page.locator('#attn-denied')).toBeHidden();
  await expect(page.locator('#attn-desktop')).toBeChecked();
});

test('Telegram 저장이 실패하면 스위치가 서버 값으로 돌아간다 (FR-UQF-146)', async ({ page }) => {
  const view = { tokenSet: true, enabled: true, paired: true, botName: 'qa', alarmsOff: false, silenceMin: 0, link: 'connected' };
  await page.route('**/api/telegram', (r) => r.fulfill({ json: view }));
  for (const p of ['enabled', 'alarms']) await page.route('**/api/telegram/' + p, (r) => r.fulfill({ status: 502, body: 'bad gateway' }));
  await waitForInit(page);
  await openTab(page, 'telegram');
  for (const id of ['tg-enabled', 'tg-alarms']) {
    await expect(page.locator('#' + id)).toBeChecked();
    await page.locator('#' + id).click();
    await expect(page.locator('#' + id + '-status')).toHaveClass(/err/);
    await expect(page.locator('#' + id)).toBeChecked();
  }
});
