import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { MAX_IMAGE_BYTES, MAX_TOTAL_BYTES, checkManual } from '../check-manual.mjs';

const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

function manual(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manual-'));
  for (const [rel, body] of Object.entries(files)) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, body);
  }
  return dir;
}

const good = () => ({
  'README.md': '# 설명서\n\n- [설치](./01-install.md)\n- [화면](02-screen.md#레일과-목록-패널)\n',
  '01-install.md': '# 설치\n\n## 앱 받기\n\n![런처](images/01-launcher.png)\n\n[다음](./02-screen.md) · [위로](#앱-받기)\n',
  '02-screen.md': '# 화면\n\n## 레일과 목록 패널\n\n![레일](./images/02-rail.png)\n',
  'images/01-launcher.png': PNG,
  'images/02-rail.png': PNG,
});

test('TC-MAN-1: 바른 설명서는 통과한다', () => {
  assert.deepEqual(checkManual(manual(good())), []);
});

test('TC-MAN-1: 없는 그림을 가리키면 잡는다', () => {
  const f = good();
  delete f['images/02-rail.png'];
  const errs = checkManual(manual(f));
  assert.equal(errs.length, 1, errs.join('\n'));
  assert.match(errs[0], /02-screen\.md.*images\/02-rail\.png/);
});

test('TC-MAN-1: 쓰이지 않는 그림을 잡는다', () => {
  const errs = checkManual(manual({ ...good(), 'images/99-unused.png': PNG }));
  assert.equal(errs.length, 1, errs.join('\n'));
  assert.match(errs[0], /99-unused\.png/);
});

test('TC-MAN-1: 깨진 파일 링크와 제목 링크를 잡는다', () => {
  const f = good();
  f['02-screen.md'] += '\n[없는 장](./03-terminal.md) · [없는 제목](./01-install.md#없는-제목)\n';
  const errs = checkManual(manual(f));
  assert.equal(errs.length, 2, errs.join('\n'));
  assert.ok(errs.some((e) => e.includes('03-terminal.md')));
  assert.ok(errs.some((e) => e.includes('#없는-제목')));
});

test('TC-MAN-1: 바깥 링크는 검사하지 않는다', () => {
  const f = good();
  f['01-install.md'] += '\n[릴리스](https://github.com/x/y/releases) [메일](mailto:a@b.c)\n';
  assert.deepEqual(checkManual(manual(f)), []);
});

test('TC-MAN-1: 코드 블록 안의 링크 꼴은 링크가 아니다', () => {
  const f = good();
  f['01-install.md'] += '\n\x60\x60\x60\n[a](./nope.md)\n\x60\x60\x60\n\n\x60[b](./nope2.md)\x60\n';
  assert.deepEqual(checkManual(manual(f)), []);
});

test('TC-MAN-1: 큰 그림과 합계 상한을 잡는다', () => {
  const f = good();
  f['images/01-launcher.png'] = Buffer.alloc(MAX_IMAGE_BYTES + 1);
  const errs = checkManual(manual(f));
  assert.equal(errs.length, 1, errs.join('\n'));
  assert.match(errs[0], /01-launcher\.png/);

  const g = good();
  const n = Math.ceil(MAX_TOTAL_BYTES / MAX_IMAGE_BYTES) + 1;
  for (let i = 0; i < n; i++) {
    g[`images/50-big-${i}.png`] = Buffer.alloc(MAX_IMAGE_BYTES);
    g['02-screen.md'] += `![큰](images/50-big-${i}.png)\n`;
  }
  const errs2 = checkManual(manual(g));
  assert.equal(errs2.length, 1, errs2.join('\n'));
  assert.match(errs2[0], /합계/);
});

test('TC-MAN-1: 목차에 없는 장을 잡는다', () => {
  const f = good();
  f['03-terminal.md'] = '# 터미널\n';
  const errs = checkManual(manual(f));
  assert.equal(errs.length, 1, errs.join('\n'));
  assert.match(errs[0], /03-terminal\.md/);
});

test('TC-MAN-1: 목차 파일이 없으면 잡는다', () => {
  const f = good();
  delete f['README.md'];
  const errs = checkManual(manual(f));
  assert.ok(errs.some((e) => e.includes('README.md')), errs.join('\n'));
});

test('TC-MAN-1: 같은 제목이 둘이면 두 번째는 -1 이 붙는다', () => {
  const f = good();
  f['02-screen.md'] += '\n## 레일과 목록 패널\n\n[둘째](#레일과-목록-패널-1)\n';
  assert.deepEqual(checkManual(manual(f)), []);
});
