import { test, expect, waitForInit } from './fixtures';
import { LIST, VIEW } from './chat-room-fx';
import { cutLine, joinAgent, leave, realRoom, say, terminalWindow, ROW } from './chat-real-fx';

const TEXTS = VIEW + ' .chat-msg .chat-msg-text';

test('FR-UQF-182 끊긴 동안 온 글이 다시 이어지면 제자리에 보인다', async ({ page, request, otterServer }) => {
  const line = await cutLine(page);
  const id = await realRoom(page, request, 'catchup-shown');
  await terminalWindow(page);
  const agent = await joinAgent(page, otterServer.home, id);
  try {
    await page.locator('#sb-tabs .sb-tab[data-panel="chat"]').click();
    await page.locator(`${ROW}[data-room="${id}"]`).click();
    await say(agent, id, '앞 글');
    await expect(page.locator(TEXTS)).toHaveText(['앞 글']);
    line.cut();
    await say(agent, id, '끊긴 동안 1');
    await say(agent, id, '끊긴 동안 2');
    line.mend();
    await expect(page.locator(TEXTS)).toHaveText(['앞 글', '끊긴 동안 1', '끊긴 동안 2'], { timeout: 30_000 });
    await say(agent, id, '뒤 글');
    await expect(page.locator(TEXTS)).toHaveText(['앞 글', '끊긴 동안 1', '끊긴 동안 2', '뒤 글']);
    await expect(page.locator(`${LIST} [data-room="${id}"] .chat-row-n`)).toHaveCount(0);
  } finally {
    agent.proc.kill('SIGTERM');
    await leave(request, id);
  }
});

test('FR-UQF-182·193 보이지 않는 방은 끊긴 동안 온 글과 새로고침 앞의 안 읽은 글을 센다', async ({ page, request, otterServer }) => {
  const line = await cutLine(page);
  const id = await realRoom(page, request, 'catchup-hidden');
  await terminalWindow(page);
  const agent = await joinAgent(page, otterServer.home, id);
  const tab = page.locator('#sb-tabs .sb-tab[data-panel="chat"]');
  const badge = tab.locator('.sb-tab-badge');
  try {
    await say(agent, id, '하나');
    await expect(badge).toHaveText('1');
    line.cut();
    await say(agent, id, '둘');
    line.mend();
    await expect(badge).toHaveText('2', { timeout: 30_000 });
    await expect(tab).toHaveClass(/\battn\b/);

    await waitForInit(page);
    await expect(badge).toHaveText('2');
    await expect(tab).toHaveClass(/\battn\b/);

    await tab.click();
    await page.locator(`${ROW}[data-room="${id}"]`).click();
    await expect(page.locator(TEXTS)).toHaveText(['하나', '둘']);
    await expect(tab).not.toHaveClass(/\battn\b/);
    await terminalWindow(page);
    const history = page.waitForResponse((r) => r.url().endsWith('/api/chat/history'));
    await waitForInit(page);
    await history;
    await say(agent, id, '셋');
    await expect(badge).toHaveText('1');
  } finally {
    agent.proc.kill('SIGTERM');
    await leave(request, id);
  }
});
