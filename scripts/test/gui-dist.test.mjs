import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lib = path.join(root, 'scripts/lib/gui-dist.sh');

const sh = (fn, ...args) =>
  spawnSync('bash', ['-c', `. "$0"; ${fn} "$@"`, lib, ...args], { cwd: root, encoding: 'utf8' });
const out = (fn, ...args) => {
  const r = sh(fn, ...args);
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gui-dist-'));
const fakeBin = (dir) => {
  const p = path.join(dir, 'otterminal');
  fs.writeFileSync(p, '#!/bin/sh\necho gui\n', { mode: 0o755 });
  return p;
};
const wsVersion = () =>
  fs.readFileSync(path.join(root, 'rust/Cargo.toml'), 'utf8').match(/^version\s*=\s*"([^"]+)"/m)[1];

test('TC-GUI-15: GUI 판 대상 triple — linux 는 glibc, 나머지는 CLI 판과 같다', () => {
  assert.equal(out('gui_triple', 'linux/amd64'), 'x86_64-unknown-linux-gnu');
  assert.equal(out('gui_triple', 'linux/arm64'), 'aarch64-unknown-linux-gnu');
  assert.equal(out('gui_triple', 'darwin/arm64'), 'aarch64-apple-darwin');
  assert.equal(out('gui_triple', 'darwin/amd64'), 'x86_64-apple-darwin');
  assert.equal(out('gui_triple', 'windows/amd64'), 'x86_64-pc-windows-msvc');
  assert.notEqual(sh('gui_triple', 'plan9/amd64').status, 0);
});

test('TC-GUI-15: GUI 판 산출물 이름', () => {
  assert.equal(out('gui_dist_name', 'linux', 'amd64'), 'otterminal-linux-amd64-gui');
  assert.equal(out('gui_dist_name', 'linux', 'arm64'), 'otterminal-linux-arm64-gui');
  assert.equal(out('gui_dist_name', 'windows', 'amd64'), 'otterminal-windows-amd64-gui.exe');
  assert.equal(out('gui_dist_name', 'darwin', 'arm64'), 'Otterminal-darwin-arm64.app.zip');
  assert.notEqual(sh('gui_dist_name', 'plan9', 'amd64').status, 0);
});

test('TC-GUI-15: build.sh 도움말에 --gui 가 있다', () => {
  const help = execFileSync(path.join(root, 'scripts/build.sh'), ['-h'], { cwd: root, encoding: 'utf8' });
  assert.match(help, /--gui/);
});

test('TC-GUI-16: 번들 구조·Info.plist·OFL', () => {
  const d = tmp();
  const bin = fakeBin(d);
  out('gui_app_bundle', bin, 'v2.0.0', d);
  const app = path.join(d, 'Otterminal.app');
  const exe = path.join(app, 'Contents/MacOS/otterminal');
  assert.deepEqual(fs.readFileSync(exe), fs.readFileSync(bin));
  assert.ok(fs.statSync(exe).mode & 0o111, '실행 권한이 없다');
  const plist = fs.readFileSync(path.join(app, 'Contents/Info.plist'), 'utf8');
  const val = (k) => plist.match(new RegExp(`<key>${k}</key>\\s*<(string|true)/?>([^<]*)`))?.slice(1);
  assert.deepEqual(val('CFBundleExecutable'), ['string', 'otterminal']);
  assert.deepEqual(val('CFBundleIdentifier'), ['string', 'com.otterminal.app']);
  assert.deepEqual(val('CFBundleName'), ['string', 'Otterminal']);
  assert.deepEqual(val('CFBundleShortVersionString'), ['string', '2.0.0']);
  assert.deepEqual(val('CFBundleVersion'), ['string', '2.0.0']);
  assert.deepEqual(val('CFBundlePackageType'), ['string', 'APPL']);
  assert.deepEqual(val('CFBundleInfoDictionaryVersion'), ['string', '6.0']);
  assert.equal(val('NSHighResolutionCapable')?.[0], 'true');
  assert.deepEqual(
    fs.readFileSync(path.join(app, 'Contents/Resources/NotoSansKR-OFL.txt')),
    fs.readFileSync(path.join(root, 'rust/crates/ctl/gui/assets/NotoSansKR-OFL.txt')),
  );
});

test('TC-GUI-16: 빈 판은 워크스페이스 판이다', () => {
  const d = tmp();
  out('gui_app_bundle', fakeBin(d), '', d);
  const plist = fs.readFileSync(path.join(d, 'Otterminal.app/Contents/Info.plist'), 'utf8');
  assert.match(plist, new RegExp(`<key>CFBundleShortVersionString</key>\\s*<string>${wsVersion().replace(/\./g, '\\.')}</string>`));
});

test('TC-GUI-16: 없는 바이너리는 실패하고 번들을 남기지 않는다', () => {
  const d = tmp();
  const r = sh('gui_app_bundle', path.join(d, 'none'), 'v2.0.0', d);
  assert.notEqual(r.status, 0);
  assert.equal(fs.existsSync(path.join(d, 'Otterminal.app')), false);
});

test('TC-GUI-17: zip 의 최상위는 Otterminal.app 이다', () => {
  const d = tmp();
  out('gui_app_bundle', fakeBin(d), 'v2.0.0', d);
  const zip = path.join(d, 'Otterminal-darwin-arm64.app.zip');
  out('gui_app_zip', path.join(d, 'Otterminal.app'), zip);
  const x = path.join(d, 'x');
  fs.mkdirSync(x);
  execFileSync('unzip', ['-q', zip, '-d', x]);
  assert.deepEqual(fs.readdirSync(x).filter((n) => !n.startsWith('__MACOSX')), ['Otterminal.app']);
  assert.ok(fs.statSync(path.join(x, 'Otterminal.app/Contents/MacOS/otterminal')).mode & 0o111);
});

test('TC-GUI-18: .desktop 은 인자 없이 GUI 판을 부르고 터미널을 열지 않는다', () => {
  const lines = out('gui_desktop_entry').split('\n');
  assert.equal(lines[0], '[Desktop Entry]');
  assert.ok(lines.includes('Type=Application'));
  assert.ok(lines.includes('Exec=otterminal-gui'));
  assert.ok(lines.includes('Terminal=false'));
  assert.ok(lines.some((l) => l.startsWith('Name=')));
});

test('TC-GUI-19: release.yml 이 GUI 판을 빌드하고 발행한다', () => {
  const y = fs.readFileSync(path.join(root, '.github/workflows/release.yml'), 'utf8');
  for (const s of [
    'scripts/build.sh --gui --os darwin --arch arm64',
    'scripts/build.sh --gui --os darwin --arch amd64',
    'scripts/build.sh --gui --os linux --arch ${{ matrix.arch }}',
    'scripts/build.sh --gui --os windows --arch amd64',
  ]) assert.ok(y.includes(s), `없다: ${s}`);
  const pub = y.slice(y.indexOf('  publish:'));
  for (const a of [
    'Otterminal-darwin-arm64.app.zip', 'Otterminal-darwin-amd64.app.zip',
    'otterminal-linux-amd64-gui', 'otterminal-linux-arm64-gui', 'otterminal-windows-amd64-gui.exe',
    'otterminal.desktop', 'NotoSansKR-OFL.txt',
  ]) assert.ok(pub.includes(a), `발행 목록에 없다: ${a}`);
  for (const job of ['build-gui-darwin:', 'build-gui-linux:', 'build-gui-windows:'])
    assert.ok(pub.match(/needs: \[([^\]]*)\]/)[1].includes(job.slice(0, -1)), `publish 가 ${job} 를 기다리지 않는다`);
  assert.match(y, /statically linked\|static-pie linked/);
});
