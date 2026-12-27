import { Page } from '@playwright/test';

import { chatMcp, Rpc } from './chat-mcp';
import { expect, hermeticEnv, waitForInit, waitShellReady, JSON_HDR } from './fixtures';
import { VIEW } from './chat-room-fx';

export const ROW = '#sb-panel-chat .chat-room:not(.chat-mine)';

export async function realRoom(page: Page, request: any, name: string): Promise<string> {
  const made = await request.post('/api/chat/create', { headers: JSON_HDR, data: { name, purpose: '' } });
  expect(made.status(), await made.text()).toBe(200);
  const id = (await made.json()).room.id as string;
  await waitForInit(page);
  await page.locator('#sb-tabs .sb-tab[data-panel="chat"]').click();
  await page.locator(`${ROW}[data-room="${id}"]`).click();
  await expect(page.locator(VIEW + ' .chat-input')).toBeVisible();
  return id;
}

export const leave = (request: any, room: string) => request.post('/api/chat/leave', { headers: JSON_HDR, data: { room } });

export async function terminalWindow(page: Page) {
  await page.locator('#sb-tabs .sb-tab[data-panel="windows"]').click();
  await page.locator('#windows .si').first().click();
}

let sessions = 0;

export async function joinAgent(page: Page, home: string, room: string): Promise<Rpc> {
  await waitShellReady(page);
  const tool: string = await page.evaluate(() => (window as any).app.testing.focusedTerminal().id);
  const env = { ...hermeticEnv(), OTTERMINAL_HOME: home, OTTERMINAL_TOOL_HOME: home + '/tool-home' };
  const agent = chatMcp(env, tool, 'chat-real-' + ++sessions);
  await expect.poll(async () => (await agent.call('chat_join', { room })).err, { timeout: 15_000 }).toBe(false);
  return agent;
}

export async function say(agent: Rpc, room: string, text: string) {
  const r = await agent.call('chat_send', { room, text });
  expect(r.err, JSON.stringify(r.body)).toBe(false);
}

export async function cutLine(page: Page) {
  let down = false;
  const live = new Set<() => void>();
  await page.routeWebSocket(/\/channel(\?|$)/, (ws) => {
    if (down) { ws.close(); return }
    const server = ws.connectToServer();
    live.add(() => { ws.close(); server.close() });
  });
  return {
    cut: () => { down = true; for (const f of live) f(); live.clear() },
    mend: () => { down = false },
  };
}
