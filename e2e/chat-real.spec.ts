import { Page } from '@playwright/test';

import { test, expect, waitForInit, JSON_HDR } from './fixtures';
import { VIEW } from './chat-room-fx';

const ROW = '#sb-panel-chat .chat-room:not(.chat-mine)';

async function realRoom(page: Page, request: any, name: string): Promise<string> {
  const made = await request.post('/api/chat/create', { headers: JSON_HDR, data: { name, purpose: '' } });
  expect(made.status(), await made.text()).toBe(200);
  const id = (await made.json()).room.id as string;
  await waitForInit(page);
  await page.locator('#sb-tabs .sb-tab[data-panel="chat"]').click();
  await page.locator(`${ROW}[data-room="${id}"]`).click();
  await expect(page.locator(VIEW + ' .chat-input')).toBeVisible();
  return id;
}

const leave = (request: any, room: string) => request.post('/api/chat/leave', { headers: JSON_HDR, data: { room } });

async function pick(page: Page, sizes: [number, number][]) {
  await page.evaluate(async ({ sel, sizes }) => {
    const dt = new DataTransfer();
    for (const [i, [w, h]] of sizes.entries()) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d')!;
      for (let x = 0; x < w; x += 16) for (let y = 0; y < h; y += 16) {
        g.fillStyle = `hsl(${(x * 7 + y * 13) % 360} 80% ${30 + ((x + y) % 40)}%)`;
        g.fillRect(x, y, 16, 16);
      }
      const b = await new Promise<Blob>((done) => c.toBlob((x) => done(x!), 'image/png'));
      dt.items.add(new File([b], `p${i}.png`, { type: 'image/png' }));
    }
    document.querySelector(sel)!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, { sel: VIEW + ' .chat-input', sizes });
  await expect(page.locator(VIEW + ' .chat-chip')).toHaveCount(sizes.length);
}

test('FR-UQF-180 웹에서 보낸 이미지가 실제 데몬을 거쳐 대화에 서고 미리보기가 함께 실린다', async ({ page, request }) => {
  const id = await realRoom(page, request, 'real-image');
  try {
    await pick(page, [[1, 1], [800, 500], [1600, 1200]]);
    const sent = page.waitForResponse((r) => r.url().endsWith('/api/chat/send'));
    await page.locator(VIEW + ' .chat-input').press('Enter');
    const res = await sent;
    expect(res.status(), await res.text()).toBe(200);
    const images = (await res.json()).msg.images as { thumb?: string }[];
    expect(images).toHaveLength(3);
    for (const im of images) {
      expect(im.thumb).toMatch(/^data:image\/png;base64,/);
      expect(im.thumb!.length).toBeLessThanOrEqual(512);
    }
    await expect(page.locator(VIEW + ' .chat-msg .chat-imgs img')).toHaveCount(3);
    await expect(page.locator(VIEW + ' .chat-chip')).toHaveCount(0);
    await expect(page.locator('.toast.err')).toHaveCount(0);
  } finally {
    await leave(request, id);
  }
});

test('FR-UQF-180 옛 화면이 큰 미리보기를 올려도 미리보기만 빠지고 글은 간다', async ({ page, request }) => {
  const id = await realRoom(page, request, 'real-old-thumb');
  try {
    const out = await page.evaluate(async (room) => {
      const c = document.createElement('canvas');
      c.width = c.height = 4;
      const b = await new Promise<Blob>((done) => c.toBlob((x) => done(x!), 'image/png'));
      const fd = new FormData();
      fd.append('room', room);
      fd.append('thumb', 'data:image/webp;base64,' + 'A'.repeat(4000));
      fd.append('file', b, 'a.png');
      const ref = await (await fetch('/api/chat/image', { method: 'POST', body: fd })).json();
      const r = await fetch('/api/chat/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ room, text: '', images: [ref.id] }) });
      return { status: r.status, body: await r.json() };
    }, id);
    expect(out.status, JSON.stringify(out.body)).toBe(200);
    expect(out.body.msg.images[0].thumb).toBeUndefined();
  } finally {
    await leave(request, id);
  }
});

test('FR-UQF-189 너무 긴 글과 너무 잦은 글은 까닭을 문장으로 알리고 쓴 글이 남는다', async ({ page, request }) => {
  const id = await realRoom(page, request, 'real-limits');
  try {
    const input = page.locator(VIEW + ' .chat-input');
    const long = '가'.repeat(6000);
    await input.fill(long);
    await input.press('Enter');
    await expect(page.locator('.toast.err').last()).toContainText('16 KiB');
    await expect(input).toHaveValue(long);
    for (let i = 0; i < 30; i++) await request.post('/api/chat/send', { headers: JSON_HDR, data: { room: id, text: 'n' + i } });
    await input.fill('한 번 더');
    await input.press('Enter');
    const toast = page.locator('.toast.err').last();
    await expect(toast).toContainText('1분에 30개');
    await expect(toast).not.toContainText('rate_limited');
    await expect(input).toHaveValue('한 번 더');
  } finally {
    await leave(request, id);
  }
});
