import { expect, stubTopic, test, waitForInit } from './fixtures';

// TELEGRAM_BRIDGE_SRS FR-TGB-1·3 — 설정 ▸ Telegram.
//
// 이 스펙은 Telegram 에 요청하지 않는다. token 확인·등록·브리지 동작은 가짜 Bot API 를 쓰는
// Go 시험(Go 기준선 telegram_api_test.go·telegram_wire_test.go)이 잰다. 여기서는 화면이 서고, token 이
// 쓰기 전용으로 보이는지만 본다.

const READY = {
  enabled: true, tokenSet: true, botName: 'good_bot', paired: true, silenceMin: 5, pair: null, link: 'connected',
};

async function stubTelegram(page, initial) {
  let view = { ...initial };
  const sent = [];
  await stubTopic(page, 'telegram', () => view);
  await page.route('**/api/telegram**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (req.method() === 'GET') return route.fulfill({ json: view });
    if (path === '/api/telegram/pair' && req.method() === 'POST') {
      const expires = new Date(Date.now() + 600_000).toISOString();
      view = { ...view, pair: { expires } };
      return route.fulfill({ json: { code: '123456', expires } });
    }
    sent.push(`${req.method()} ${path} ${req.postData() ?? ''}`);
    if (path === '/api/telegram/test') return route.fulfill({ json: { ok: true } });
    if (path === '/api/telegram/alarm-kinds') {
      const { kind, on } = req.postDataJSON();
      const rest = (view.alarmKindsOff ?? []).filter((k) => k !== kind);
      view = { ...view, alarmKindsOff: on ? rest : [...rest, kind] };
    }
    if (path === '/api/telegram/agents') {
      const { agents } = req.postDataJSON();
      view = { ...view, homeAgents: agents };
    }
    return route.fulfill({ json: view });
  });
  return sent;
}

async function openTelegramTab(page) {
  await page.click('#settings-btn');
  await expect(page.locator('#area #modal')).toBeVisible();
  await page.click('button.mtab[data-tab="telegram"]');
  await expect(page.locator('#panel-telegram')).toBeVisible();
  await expect(page.locator('#tg-bot')).not.toHaveText('');
}

test.describe('Telegram 설정', () => {
  test('패널이 서고, token 칸은 비밀번호 칸이며 비어 있다', async ({ page }) => {
    await waitForInit(page);
    await openTelegramTab(page);
    // ISSUE_TREE_CHAT_SRS FR-TGT-1: 채팅 토픽 절이 넷째 절로 선다(기본 꺼짐).
    await expect(page.locator('#panel-telegram .ds-sec')).toHaveCount(4);
    await expect(page.locator('#tg-topics')).not.toBeChecked();
    await expect(page.locator('#tg-enabled')).not.toBeChecked();
    // CHAT_TELEGRAM_UX_SRS V-CTU-33: 켜기 아래에 에이전트 알림 스위치가 있고 기본으로 켜져 있다.
    await expect(page.locator('#tg-alarms')).toBeChecked();
    await expect(page.locator('#tg-token')).toHaveAttribute('type', 'password');
    await expect(page.locator('#tg-token')).toHaveValue('');
    await expect(page.locator('#tg-silence')).toHaveValue('5');
    await expect(page.locator('#tg-pair-box')).toBeHidden();
  });

  test('token 이 없으면 등록 코드를 만들지 않고 이유를 보인다', async ({ page }) => {
    await waitForInit(page);
    await openTelegramTab(page);
    await expect(page.locator('#tg-pair-make')).toBeDisabled();
    await expect(page.locator('#tg-enabled')).toBeDisabled();
    await expect(page.locator('#tg-need-account')).toHaveText('먼저 ① 에서 봇 token 을 저장하세요.');
    await expect(page.locator('#tg-pair-box')).toBeHidden();
  });

  test('단계는 ①~④ 차례이고, 계정이 없으면 ③·④ 를 막는다', async ({ page }) => {
    await stubTelegram(page, { ...READY, paired: false });
    await waitForInit(page);
    await openTelegramTab(page);
    await expect(page.locator('#panel-telegram .ds-sec')).toHaveText(['① 봇', '② 계정', '③ 알림', '④ 채팅 토픽']);
    await expect(page.locator('#tg-pair-make')).toBeEnabled();
    for (const step of ['notify', 'topics']) {
      await expect(page.locator('#tg-step-' + step)).toHaveClass(/is-off/);
      await expect(page.locator('#tg-need-' + step)).toHaveText('먼저 ② 에서 계정을 등록하세요.');
    }
    await expect(page.locator('#tg-alarms')).toBeDisabled();
    await expect(page.locator('#tg-topics')).toBeDisabled();
  });

  test('연결 상태의 이유와 할 일을 맨 위에 보인다', async ({ page }) => {
    await stubTelegram(page, { ...READY, link: 'conflict' });
    await waitForInit(page);
    await openTelegramTab(page);
    await expect(page.locator('#tg-link')).toHaveClass(/err/);
    await expect(page.locator('#tg-link')).toContainText('다른 곳에서 같은 봇을 쓰고 있습니다');
    await expect(page.locator('#panel-telegram')).toContainText('Telegram 에서 답할 수 없으니 PC 에서 답하세요');
    await expect(page.locator('#tg-step-topics')).toContainText('토픽의 지난 대화도 함께 사라집니다');
  });

  test('해제와 token 교체는 확인을 받고, 결과는 바꾼 항목 옆에 보인다', async ({ page }) => {
    const sent = await stubTelegram(page, READY);
    await waitForInit(page);
    await openTelegramTab(page);
    await page.fill('#tg-token', '111:abc');
    await page.click('#tg-token-save');
    await expect(page.locator('.confirm-msg')).toContainText('등록한 계정이 지워집니다');
    await page.keyboard.press('Escape');
    await page.click('#tg-unpair');
    await expect(page.locator('.confirm-msg')).toContainText('허용 계정을 해제하면');
    await page.locator('.confirm-btns button').first().click();
    expect(sent).toEqual([]);
    await page.locator('#tg-kind-done').click();
    await expect(page.locator('#tg-kinds-status')).toHaveText('저장했습니다');
    await expect(page.locator('#tg-token-status')).toHaveText('');
    await page.click('#tg-test');
    await expect(page.locator('#tg-test-status')).toHaveText('보냈습니다. 휴대폰을 확인하세요.');
    expect(sent).toEqual(['PUT /api/telegram/alarm-kinds {"kind":"done","on":false}', 'POST /api/telegram/test {}']);
  });

  test('등록 코드와 함께 봇 열기 링크가 선다', async ({ page }) => {
    await stubTelegram(page, { ...READY, paired: false });
    await waitForInit(page);
    await openTelegramTab(page);
    await page.click('#tg-pair-make');
    await expect(page.locator('#tg-pair-code')).toHaveValue('/pair 123456');
    await expect(page.locator('#tg-pair-acts a')).toHaveAttribute('href', 'https://t.me/good_bot?start=123456');
    await expect(page.locator('#tg-pair-acts button')).toBeVisible();
  });

  test('에이전트 열기는 토픽이 켜져 있을 때만 켜지고, 저장 결과를 옆에 보인다', async ({ page }) => {
    const sent = await stubTelegram(page, { ...READY, chatTopics: true });
    await waitForInit(page);
    await openTelegramTab(page);
    const sw = page.locator('#tg-agents');
    await expect(sw).toBeEnabled();
    await expect(sw).not.toBeChecked();
    await expect(page.locator('#tg-step-topics')).toContainText('claude 는 처음 열 때 이 폴더를 신뢰할지 묻습니다');
    await sw.click();
    await expect(page.locator('#tg-agents-status')).toHaveText('저장했습니다');
    await expect(sw).toBeChecked();
    await sw.click();
    await expect(sw).not.toBeChecked();
    expect(sent).toEqual(['PUT /api/telegram/agents {"agents":true}', 'PUT /api/telegram/agents {"agents":false}']);
  });

  test('토픽이 꺼져 있으면 에이전트 열기를 켤 수 없다', async ({ page }) => {
    await stubTelegram(page, { ...READY, chatTopics: false });
    await waitForInit(page);
    await openTelegramTab(page);
    await expect(page.locator('#tg-agents')).toBeDisabled();
    await expect(page.locator('#tg-agents')).not.toBeChecked();
  });

  test('토픽이 꺼져도 켜 둔 에이전트 열기는 끌 수 있다', async ({ page }) => {
    await stubTelegram(page, { ...READY, chatTopics: false, homeAgents: true });
    await waitForInit(page);
    await openTelegramTab(page);
    await expect(page.locator('#tg-agents')).toBeEnabled();
    await page.locator('#tg-agents').click();
    await expect(page.locator('#tg-agents')).not.toBeChecked();
    await expect(page.locator('#tg-agents')).toBeDisabled();
  });

  test('저장하지 못하면 스위치를 되돌리고 이유를 보인다', async ({ page }) => {
    await stubTelegram(page, { ...READY, chatTopics: true });
    await page.route('**/api/telegram/agents', (route) => route.fulfill({
      status: 409, headers: { 'X-Error-Code': 'telegram_agents_need_topics' }, json: { message: 'x' },
    }));
    await waitForInit(page);
    await openTelegramTab(page);
    await page.locator('#tg-agents').click();
    await expect(page.locator('#tg-agents-status')).toContainText('채팅 토픽을 먼저 켜세요');
    await expect(page.locator('#tg-agents')).not.toBeChecked();
  });

  test('영어 화면에서도 스위치와 안내가 영어로 선다', async ({ page, request }) => {
    const saved = await (await request.get('/api/settings')).json();
    await request.put('/api/settings', { data: { ...saved, locale: 'en' } });
    await stubTelegram(page, { ...READY, chatTopics: true });
    await waitForInit(page);
    await openTelegramTab(page);
    await expect(page.locator('#tg-step-topics')).toContainText('Open agents from Telegram');
    await expect(page.locator('#tg-step-topics')).toContainText('claude asks whether you trust this folder');
    await request.put('/api/settings', { data: saved });
  });
});
