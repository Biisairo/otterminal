import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
const src = path.join(root, 'web/assets/brand/otter-01.svg');
const out = path.join(root, 'rust/crates/ctl/gui/assets/icon');
const MAC_PAD = 0.06;
const MAC_BG = '#2e2b31';
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
const ICNS = [['ic11', 32], ['ic12', 64], ['ic07', 128], ['ic13', 256], ['ic08', 256], ['ic14', 512], ['ic09', 512], ['ic10', 1024]];
const PNG_SIZE = 512;

const svg = fs.readFileSync(src, 'utf8');
const uri = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');

async function render(page, size, pad, bg = 'transparent') {
  const inner = Math.round(size * (1 - 2 * pad));
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px;background:${bg};display:flex;align-items:center;justify-content:center"><img src="${uri}" style="width:${inner}px;height:${inner}px;object-fit:contain"></div></body></html>`,
  );
  await page.waitForFunction(() => document.images[0].complete);
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}

function icns(entries) {
  const parts = entries.map(([type, png]) => {
    const h = Buffer.alloc(8);
    h.write(type, 0, 'latin1');
    h.writeUInt32BE(png.length + 8, 4);
    return Buffer.concat([h, png]);
  });
  const body = Buffer.concat(parts);
  const h = Buffer.alloc(8);
  h.write('icns', 0, 'latin1');
  h.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([h, body]);
}

function ico(images) {
  const head = Buffer.alloc(6 + images.length * 16);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(([size, png], i) => {
    const o = 6 + i * 16;
    head[o] = size >= 256 ? 0 : size;
    head[o + 1] = size >= 256 ? 0 : size;
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(png.length, o + 8);
    head.writeUInt32LE(offset, o + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map(([, png]) => png)]);
}

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
fs.mkdirSync(out, { recursive: true });
const macPngs = [];
for (const [type, size] of ICNS) macPngs.push([type, await render(page, size, MAC_PAD, MAC_BG)]);
fs.writeFileSync(path.join(out, 'AppIcon.icns'), icns(macPngs));
const icoPngs = [];
for (const size of ICO_SIZES) icoPngs.push([size, await render(page, size, 0)]);
fs.writeFileSync(path.join(out, 'otterminal.ico'), ico(icoPngs));
fs.writeFileSync(path.join(out, 'otterminal.png'), await render(page, PNG_SIZE, 0));
await browser.close();
console.log('icons →', path.relative(root, out));
