import { Page } from '@playwright/test';

import { test, expect, waitForInit, JSON_HDR } from './fixtures';
import { VIEW } from './chat-room-fx';
import { joinAgent, leave, realRoom, say, terminalWindow, ROW } from './chat-real-fx';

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

test('FR-UQF-184 연결이 끝난 에이전트의 지난 글은 새로고침 뒤에도 그 이름이다', async ({ page, request, otterServer }) => {
  const id = await realRoom(page, request, 'real-gone');
  await terminalWindow(page);
  const agent = await joinAgent(page, otterServer.home, id);
  try {
    await say(agent, id, '남길 글');
    await page.locator('#sb-tabs .sb-tab[data-panel="chat"]').click();
    await page.locator(`${ROW}[data-room="${id}"]`).click();
    const name = page.locator(VIEW + ' .chat-msg .chat-msg-name');
    await expect(name).toHaveCount(1);
    const label = await name.textContent();
    const people = page.locator(VIEW + ' .chat-people .chat-person');
    await expect(people).toHaveCount(2);
    agent.proc.kill('SIGTERM');
    await expect(people).toHaveCount(1);
    await terminalWindow(page);
    await waitForInit(page);
    await page.locator('#sb-tabs .sb-tab[data-panel="chat"]').click();
    await page.locator(`${ROW}[data-room="${id}"]`).click();
    await expect(name).toHaveText(label!);
    await expect(page.locator(VIEW + ' .chat-msg .chat-msg-kind')).toHaveText('에이전트');
  } finally {
    agent.proc.kill('SIGTERM');
    await leave(request, id);
  }
});

test('FR-UQF-191 노드 이름을 바꾸면 채팅의 사람 이름도 바로 바뀐다', async ({ page, request }) => {
  const id = await realRoom(page, request, 'real-rename');
  const put = async (name: string) => {
    const now = await request.get('/api/profile');
    const r = await request.put('/api/profile', { headers: { ...JSON_HDR, 'If-Match': now.headers().etag }, data: { name } });
    expect(r.status(), await r.text()).toBe(200);
    return (await now.json()).name as string;
  };
  const me = page.locator(VIEW + ' .chat-people .chat-person.human');
  const before = await put('감마');
  try {
    await expect(me).toHaveAttribute('title', /^감마\/User · /);
  } finally {
    await put(before);
    await leave(request, id);
  }
});
