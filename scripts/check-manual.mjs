#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_IMAGE_BYTES = 400 * 1024;
export const MAX_TOTAL_BYTES = 8 * 1024 * 1024;
const INDEX = 'README.md';
const IMAGES = 'images';
const CHAPTER = /^\d\d-.+\.md$/;
const EXTERNAL = /^[a-z][a-z0-9+.-]*:/i;

function stripCode(text) {
  return text.replace(/^\x60\x60\x60[\s\S]*?^\x60\x60\x60/gm, '').replace(/\x60[^\x60\n]*\x60/g, '');
}

function links(text) {
  const out = [];
  const re = /(!?)\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
  for (const m of stripCode(text).matchAll(re)) out.push({ image: m[1] === '!', target: m[2] });
  return out;
}

export function slug(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

function anchors(text) {
  const seen = new Map();
  const out = new Set();
  for (const m of stripCode(text).matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const base = slug(m[1]);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.add(n === 0 ? base : `${base}-${n}`);
  }
  return out;
}

function mdFiles(dir) {
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
}

export function checkManual(dir) {
  const errs = [];
  const files = mdFiles(dir);
  const read = new Map();
  const text = (p) => {
    if (!read.has(p)) read.set(p, fs.readFileSync(p, 'utf8'));
    return read.get(p);
  };
  const used = new Set();

  if (!files.includes(INDEX)) {
    errs.push(`${INDEX}: 목차 파일이 없습니다`);
  } else {
    const listed = new Set(
      links(text(path.join(dir, INDEX)))
        .filter((l) => !l.image)
        .map((l) => path.normalize(l.target.split('#')[0])),
    );
    for (const f of files.filter((n) => CHAPTER.test(n))) {
      if (!listed.has(f)) errs.push(`${INDEX}: 목차에 ${f} 가 없습니다`);
    }
  }

  for (const f of files) {
    const src = path.join(dir, f);
    for (const l of links(text(src))) {
      if (EXTERNAL.test(l.target)) continue;
      const [rel, frag] = l.target.split('#');
      const dst = rel ? path.resolve(dir, rel) : src;
      if (!fs.existsSync(dst)) {
        errs.push(`${f}: 없는 ${l.image ? '그림' : '파일'}을 가리킵니다: ${l.target}`);
        continue;
      }
      if (l.image) used.add(path.resolve(dst));
      if (frag && dst.endsWith('.md') && !anchors(text(dst)).has(decodeURIComponent(frag))) {
        errs.push(`${f}: 없는 제목을 가리킵니다: ${l.target}`);
      }
    }
  }

  const imgDir = path.join(dir, IMAGES);
  let total = 0;
  if (fs.existsSync(imgDir)) {
    for (const name of fs.readdirSync(imgDir).sort()) {
      const p = path.resolve(imgDir, name);
      const size = fs.statSync(p).size;
      total += size;
      if (!used.has(p)) errs.push(`${IMAGES}/${name}: 어느 장에서도 쓰지 않는 그림입니다`);
      if (size > MAX_IMAGE_BYTES) {
        errs.push(`${IMAGES}/${name}: ${Math.ceil(size / 1024)}KB — 한 장 상한 ${MAX_IMAGE_BYTES / 1024}KB 를 넘습니다`);
      }
    }
  }
  if (total > MAX_TOTAL_BYTES) {
    errs.push(`${IMAGES}/: 합계 ${Math.ceil(total / 1024)}KB — 상한 ${MAX_TOTAL_BYTES / 1024}KB 를 넘습니다`);
  }
  return errs;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dir = path.resolve(process.argv[2] ?? path.join(root, 'docs/manual'));
  const errs = checkManual(dir);
  if (errs.length) {
    for (const e of errs) console.error(`✗ ${e}`);
    process.exit(1);
  }
  const imgs = fs.existsSync(path.join(dir, IMAGES)) ? fs.readdirSync(path.join(dir, IMAGES)) : [];
  console.log(`manual ok (${mdFiles(dir).filter((f) => CHAPTER.test(f)).length}장 · 그림 ${imgs.length}개)`);
}
