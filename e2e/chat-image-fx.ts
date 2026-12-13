import { Page } from '@playwright/test';

import { expect, waitForInit, stubTopic } from './fixtures';

// CHAT_IMAGE_SRS 묶음 W 의 e2e 받침 — 가짜 채팅 상태와 /api/chat/image.

const ME = 'AAAA-me';
export const VIEW = '#area .chat-view.vis';
export const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
export const GONE = 'f'.repeat(32);

type Seen = { sends: any[]; uploads: string[] };

export async function openImageRoom(page: Page, opts: { mobile?: boolean; failUpload?: boolean } = {}): Promise<Seen> {
  const me = { id: ME, label: 'mac/User', kind: 'user', node: 'AAAA', online: true };
  const st = {
    me: { id: ME, label: 'mac/User' }, helper: false,
    rooms: [{ id: 'r1', kind: 'group', name: '#ops', purpose: '', joined: true, members: 1, notify: 'called', people: [me] }],
    online: { nodes: [], participants: [] },
  };
  const seen: Seen = { sends: [], uploads: [] };
  let n = 0;
  const refs = new Map<string, object>();
  await stubTopic(page, 'chat', () => st);
  await page.route('**/api/chat**', (route) => {
    const req = route.request();
    let out: object = req.method() === 'GET' ? st : {};
    if (req.method() === 'POST' && req.url().endsWith('/send')) {
      const body = req.postDataJSON();
      seen.sends.push(body);
      out = { ok: true, msg: { id: 's' + seen.sends.length, room: 'r1', from: ME, fromLabel: 'mac/User', fromKind: 'user', text: body.text,
        at: Date.now(), images: (body.images || []).map((id: string) => refs.get(id)) } };
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  await page.route('**/api/chat/image**', (route) => {
    const req = route.request();
    if (req.method() === 'POST') {
      const body = req.postDataBuffer()?.toString('latin1') || '';
      seen.uploads.push(body);
      if (opts.failUpload) {
        return route.fulfill({ status: 413, contentType: 'application/json', headers: { 'X-Error-Code': 'chat_image_too_large' },
          body: JSON.stringify({ message: 'image_too_large' }) });
      }
      n++;
      const id = String(n).padStart(32, '0');
      const ref = { id, node: 'AAAA', mime: 'image/png', size: 70, w: 1, h: 1, sha256: '0'.repeat(64) };
      refs.set(id, ref);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ref) });
    }
    const u = new URL(req.url());
    if (u.searchParams.get('id') === GONE) {
      return route.fulfill({ status: 410, contentType: 'application/json', headers: { 'X-Error-Code': 'chat_image_gone' }, body: '{}' });
    }
    return route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(PNG_B64, 'base64') });
  });
  if (opts.mobile) {
    await waitForInit(page, { mode: 'mobile', viewport: { width: 390, height: 844 } });
    await page.waitForSelector('body.mobile');
    await page.locator('#m-bottom-bar .m-bb-btn[data-m-tab="windows"]').click();
  } else {
    await waitForInit(page);
    await page.locator('#sb-tabs .sb-tab[data-panel="chat"]').click();
  }
  await page.locator('#sb-panel-chat .chat-room:not(.chat-mine)[data-room="r1"]').click();
  await expect(page.locator(VIEW + ' .chat-title')).toHaveText('#ops');
  return seen;
}

export const pngFile = (name: string) => ({ name, mimeType: 'image/png', buffer: Buffer.from(PNG_B64, 'base64') });

