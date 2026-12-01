import { Page } from '@playwright/test';

import { test, expect } from './fixtures';
import { VIEW, PNG_B64, GONE, openImageRoom, pngFile } from './chat-image-fx';

// CHAT_IMAGE_SRS 묶음 W — 채팅 이미지의 웹 화면 (V-CIM-8 · V-CIM-9).
//
// 채팅 상태와 /api/chat 은 가짜다. 이미지 올리기는 참조를 돌려주고, 받기는 PNG 바이트를 준다.

async function fire(page: Page, sel: string, kind: 'paste' | 'drop', names: string[]) {
  await page.evaluate(({ sel, kind, names, b64 }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    for (const n of names) dt.items.add(new File([bytes], n, { type: n.endsWith('.txt') ? 'text/plain' : 'image/png' }));
    const el = document.querySelector(sel)!;
    if (kind === 'paste') el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    else {
      el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }
  }, { sel, kind, names, b64: PNG_B64 });
}

const chips = (page: Page) => page.locator(VIEW + ' .chat-chip');

test('V-CIM-8 붙여넣기·끌어다 놓기·첨부 단추로 칩이 서고, 빼기가 되며, 5번째는 들어가지 않는다', async ({ page }) => {
  await openImageRoom(page);
  await fire(page, VIEW + ' .chat-input', 'paste', ['a.png']);
  await expect(chips(page)).toHaveCount(1);
  await fire(page, VIEW + ' .chat-log', 'drop', ['b.png', 'note.txt']);
  await expect(chips(page)).toHaveCount(2);
  await page.locator(VIEW + ' .chat-attach-input').setInputFiles([pngFile('c.png'), pngFile('d.png'), pngFile('e.png')]);
  await expect(chips(page)).toHaveCount(4);
  await expect(page.locator('.toast').last()).toContainText('4');
  await expect(chips(page).first().locator('img')).toHaveAttribute('src', /^blob:/);
  await chips(page).first().locator('.chat-chip-remove').click();
  await expect(chips(page)).toHaveCount(3);
});

test('V-CIM-9 보내면 올린 참조가 실리고, 말풍선에 원본이 서며, 누르면 보기 창이 열리고 Esc 로 닫힌다', async ({ page }) => {
  const seen = await openImageRoom(page);
  await page.locator(VIEW + ' .chat-attach-input').setInputFiles([pngFile('a.png'), pngFile('b.png')]);
  await expect(chips(page)).toHaveCount(2);
  const input = page.locator(VIEW + ' .chat-input');
  await input.fill('스크린숏');
  await input.press('Enter');
  await expect.poll(() => seen.sends.length).toBe(1);
  expect(seen.uploads).toHaveLength(2);
  expect(seen.uploads[0]).toContain('name="room"');
  expect(seen.uploads[0]).toContain('name="file"');
  expect(seen.sends[0]).toMatchObject({ room: 'r1', text: '스크린숏', images: ['0'.repeat(31) + '1', '0'.repeat(31) + '2'] });
  await expect(chips(page)).toHaveCount(0);
  await expect(input).toHaveValue('');
  const imgs = page.locator(VIEW + ' .chat-msg .chat-imgs img');
  await expect(imgs).toHaveCount(2);
  await expect(page.locator(VIEW + ' .chat-msg .chat-imgs')).toHaveClass(/\bn2\b/);
  await expect.poll(() => imgs.first().evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBe(1);
  const same = await imgs.first().evaluate(async (e, b64) => {
    const buf = new Uint8Array(await (await fetch((e as HTMLImageElement).src)).arrayBuffer());
    return btoa(String.fromCharCode(...buf)) === b64;
  }, PNG_B64);
  expect(same).toBe(true);
  await imgs.first().click();
  const viewer = page.locator('.chat-img-view');
  await expect(viewer.locator('img')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
});

test('V-CIM-9 이미지만 있어도 보내고, 글이 비면 글 칸을 그리지 않는다', async ({ page }) => {
  const seen = await openImageRoom(page);
  await page.locator(VIEW + ' .chat-attach-input').setInputFiles([pngFile('a.png')]);
  await page.locator(VIEW + ' .chat-input').press('Enter');
  await expect.poll(() => seen.sends.length).toBe(1);
  expect(seen.sends[0]).toMatchObject({ room: 'r1', text: '', images: ['0'.repeat(31) + '1'] });
  const msg = page.locator(VIEW + ' .chat-msg').last();
  await expect(msg.locator('.chat-imgs img')).toHaveCount(1);
  await expect(msg.locator('.chat-imgs')).toHaveClass(/\bn1\b/);
  await expect(msg.locator('.chat-msg-text')).toHaveCount(0);
});

test('V-CIM-9 올리기가 하나라도 실패하면 보내지 않고 사유를 알리며 칩을 남긴다', async ({ page }) => {
  const seen = await openImageRoom(page, { failUpload: true });
  await page.locator(VIEW + ' .chat-attach-input').setInputFiles([pngFile('a.png')]);
  await page.locator(VIEW + ' .chat-input').press('Enter');
  await expect(page.locator('.toast').last()).toContainText('10 MiB');
  expect(seen.sends).toHaveLength(0);
  await expect(chips(page)).toHaveCount(1);
});

test('V-CIM-9 받은 글의 원본을 받지 못하면 자리 글을 그린다', async ({ page }) => {
  await openImageRoom(page);
  await page.evaluate((gone) => {
    const app = (window as any).app;
    app.chat._onChatMessage({ msg: { id: 'm1', room: 'r1', from: 'BBBB-x', fromLabel: 'linux/reviewer', fromKind: 'agent', text: '봐 주세요', at: Date.now(),
      images: [{ id: gone, node: 'BBBB', mime: 'image/png', size: 70, w: 1, h: 1, sha256: '0'.repeat(64) }] } });
  }, GONE);
  await expect(page.locator(VIEW + ' .chat-msg .chat-img-gone')).toHaveText('이미지를 받을 수 없습니다');
});
