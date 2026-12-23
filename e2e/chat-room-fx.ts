import { Page } from '@playwright/test';

import { expect, waitForInit, stubTopic } from './fixtures';

export const ME = 'AAAA-me';
export const VIEW = '#area .chat-view.vis';
export const LIST = '#sb-panel-chat';

export const person = (id: string, label: string, kind = 'agent') => ({ id, label, kind, node: id.slice(0, id.lastIndexOf('-')), online: true });
export const USER = person(ME, 'mac/User', 'user');
export const BOT = person('AAAA-b', 'mac/builder');

export const room = (id: string, name: string, more: object = {}) =>
  ({ id, kind: 'group', name, purpose: '', joined: true, members: 2, notify: 'called', people: [USER, BOT], ...more });

export const post = (id: string, text: string, more: object = {}) =>
  ({ id, room: 'r1', from: BOT.id, fromLabel: BOT.label, fromKind: 'agent', text, at: Date.now(), ...more });

type Reply = { status?: number; code?: string; body?: object };
export type Rig = { st: any; posts: { op: string; body: any }[]; history: Record<string, object[]>; reply: Record<string, Reply> };

export async function openChat(page: Page, opts: { mobile?: boolean; rooms?: any[]; online?: object; history?: Record<string, object[]> } = {}): Promise<Rig> {
  const st: any = { me: { id: ME, label: 'mac/User' }, helper: false, rooms: opts.rooms || [room('r1', '#ops')], online: opts.online || { nodes: [], participants: [] } };
  const rig: Rig = { st, posts: [], history: opts.history || {}, reply: {} };
  await stubTopic(page, 'chat', () => st);
  await page.route('**/api/chat**', (route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(st) });
    const op = new URL(req.url()).pathname.split('/').pop() || '';
    const body = req.postDataJSON();
    rig.posts.push({ op, body });
    const set = rig.reply[op];
    const headers: Record<string, string> = set?.code ? { 'X-Error-Code': set.code } : {};
    const out = set?.body || (op === 'history' ? { messages: rig.history[body.room] || [] } : { ok: true });
    return route.fulfill({ status: set?.status || 200, contentType: 'application/json', headers, body: JSON.stringify(out) });
  });
  if (opts.mobile) {
    await waitForInit(page, { mode: 'mobile', viewport: { width: 390, height: 844 } });
    await page.waitForSelector('body.mobile');
    await page.locator('#m-bottom-bar .m-bb-btn[data-m-tab="chat"]').click();
  } else {
    await waitForInit(page);
    await page.locator('#sb-tabs .sb-tab[data-panel="chat"]').click();
  }
  await expect(page.locator(LIST + ' .chat-new')).toBeVisible();
  return rig;
}

export async function enterRoom(page: Page, id = 'r1') {
  await page.locator(`${LIST} .chat-room:not(.chat-mine)[data-room="${id}"]`).click();
  await expect(page.locator(VIEW + ' .chat-input')).toBeVisible();
}

export const arrive = (page: Page, msg: object) => page.evaluate((m) => (window as any).app.chat._onChatMessage({ msg: m }), msg);
