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
const iconDir = path.join(root, 'rust/crates/ctl/gui/assets/icon');
const pngSize = (b) => [b.readUInt32BE(16), b.readUInt32BE(20)];
const wsVersion = () =>
  fs.readFileSync(path.join(root, 'rust/Cargo.toml'), 'utf8').match(/^version\s*=\s*"([^"]+)"/m)[1];

test('TC-GUI-26: GUI 판 대상 triple — linux 는 glibc, 나머지는 CLI 판과 같다', () => {
  assert.equal(out('gui_triple', 'linux/amd64'), 'x86_64-unknown-linux-gnu');
  assert.equal(out('gui_triple', 'linux/arm64'), 'aarch64-unknown-linux-gnu');
  assert.equal(out('gui_triple', 'darwin/arm64'), 'aarch64-apple-darwin');
  assert.equal(out('gui_triple', 'darwin/amd64'), 'x86_64-apple-darwin');
  assert.equal(out('gui_triple', 'windows/amd64'), 'x86_64-pc-windows-msvc');
  assert.notEqual(sh('gui_triple', 'plan9/amd64').status, 0);
});

test('TC-GUI-26: GUI 판 산출물 이름', () => {
  assert.equal(out('gui_dist_name', 'linux', 'amd64'), 'Otterminal-linux-x86_64.AppImage');
  assert.equal(out('gui_dist_name', 'linux', 'arm64'), 'Otterminal-linux-aarch64.AppImage');
  assert.equal(out('gui_dist_name', 'windows', 'amd64'), 'Otterminal-windows-amd64.exe');
  assert.equal(out('gui_dist_name', 'darwin', 'arm64'), 'Otterminal-darwin-arm64.app.zip');
  assert.equal(out('gui_dist_name', 'darwin', 'universal'), 'Otterminal-darwin-universal.app.zip');
  assert.notEqual(sh('gui_dist_name', 'linux', 'universal').status, 0);
  assert.notEqual(sh('gui_dist_name', 'plan9', 'amd64').status, 0);
});

test('TC-GUI-26: build.sh 도움말에 --gui 가 있다', () => {
  const help = execFileSync(path.join(root, 'scripts/build.sh'), ['-h'], { cwd: root, encoding: 'utf8' });
  assert.match(help, /--gui/);
});

test('TC-GUI-37: 기본은 macOS·Windows 앱, Linux CLI. --cli·--gui 가 이긴다', () => {
  assert.equal(out('build_kind', 'darwin', '', ''), 'app');
  assert.equal(out('build_kind', 'windows', '', ''), 'app');
  assert.equal(out('build_kind', 'linux', '', ''), 'cli');
  for (const os of ['darwin', 'windows', 'linux']) {
    assert.equal(out('build_kind', os, '1', ''), 'cli', os);
    assert.equal(out('build_kind', os, '', '1'), 'app', os);
  }
  const help = execFileSync(path.join(root, 'scripts/build.sh'), ['-h'], { cwd: root, encoding: 'utf8' });
  assert.match(help, /--cli/);
});

test('TC-GUI-39: 서버만 필요한 빌드는 --cli 를 준다', () => {
  const e2e = fs.readFileSync(path.join(root, '.github/workflows/e2e.yml'), 'utf8');
  assert.match(e2e, /BINARY="\$\(basename "\$OTTER_E2E_PREBUILT_BIN"\)" scripts\/build\.sh --cli/);
  const v = fs.readFileSync(path.join(root, '.github/workflows/verify.yml'), 'utf8');
  assert.match(v, /BINARY=otterminal\.exe scripts\/build\.sh --cli/);
  assert.match(v, /run: scripts\/build\.sh --cli/);
  for (const f of ['scripts/perf-probe.sh', 'scripts/verify-isolated.sh'])
    assert.match(fs.readFileSync(path.join(root, f), 'utf8'), /scripts\/build\.sh --cli/, f);
});

test('TC-GUI-40: 앱으로 CLI 를 부르는 법이 안내에 있다', () => {
  for (const f of ['README.md', '.github/workflows/release.yml']) {
    const s = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(s.includes('Otterminal.app/Contents/MacOS/otterminal'), f);
    assert.ok(s.includes('Out-Host'), f);
  }
});

test('TC-GUI-27: 번들 구조·Info.plist·OFL', () => {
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
  assert.deepEqual(val('CFBundleIconFile'), ['string', 'AppIcon']);
  assert.deepEqual(val('LSMinimumSystemVersion'), ['string', '11.0']);
  assert.deepEqual(val('LSApplicationCategoryType'), ['string', 'public.app-category.developer-tools']);
  const copy = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8').split('\n').find((l) => l.startsWith('Copyright'));
  assert.deepEqual(val('NSHumanReadableCopyright'), ['string', copy]);
  assert.deepEqual(fs.readFileSync(path.join(app, 'Contents/Resources/AppIcon.icns')), fs.readFileSync(path.join(iconDir, 'AppIcon.icns')));
  assert.deepEqual(
    fs.readFileSync(path.join(app, 'Contents/Resources/NotoSansKR-OFL.txt')),
    fs.readFileSync(path.join(root, 'rust/crates/ctl/gui/assets/NotoSansKR-OFL.txt')),
  );
});

test('TC-GUI-27: 빈 판은 워크스페이스 판이다', () => {
  const d = tmp();
  out('gui_app_bundle', fakeBin(d), '', d);
  const plist = fs.readFileSync(path.join(d, 'Otterminal.app/Contents/Info.plist'), 'utf8');
  assert.match(plist, new RegExp(`<key>CFBundleShortVersionString</key>\\s*<string>${wsVersion().replace(/\./g, '\\.')}</string>`));
});

test('TC-GUI-27: 없는 바이너리는 실패하고 번들을 남기지 않는다', () => {
  const d = tmp();
  const r = sh('gui_app_bundle', path.join(d, 'none'), 'v2.0.0', d);
  assert.notEqual(r.status, 0);
  assert.equal(fs.existsSync(path.join(d, 'Otterminal.app')), false);
});

test('TC-GUI-28: zip 의 최상위는 Otterminal.app 이다', () => {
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

test('TC-GUI-31: 아이콘 생성물', () => {
  const icns = fs.readFileSync(path.join(iconDir, 'AppIcon.icns'));
  assert.equal(icns.toString('latin1', 0, 4), 'icns');
  assert.equal(icns.readUInt32BE(4), icns.length);
  const types = [];
  for (let o = 8; o < icns.length; o += icns.readUInt32BE(o + 4)) types.push(icns.toString('latin1', o, o + 4));
  for (const t of ['ic07', 'ic08', 'ic09', 'ic10']) assert.ok(types.includes(t), `icns 에 ${t} 가 없다`);
  const ico = fs.readFileSync(path.join(iconDir, 'otterminal.ico'));
  assert.deepEqual([ico.readUInt16LE(0), ico.readUInt16LE(2)], [0, 1]);
  const n = ico.readUInt16LE(4);
  const sizes = [];
  for (let i = 0; i < n; i++) sizes.push(ico[6 + i * 16] || 256);
  assert.deepEqual(sizes.sort((a, b) => a - b), [16, 24, 32, 48, 64, 128, 256]);
  const png = fs.readFileSync(path.join(iconDir, 'otterminal.png'));
  assert.equal(png.toString('latin1', 1, 4), 'PNG');
  assert.deepEqual(pngSize(png), [512, 512]);
});

test('TC-GUI-34: AppDir 구조와 .desktop', () => {
  const d = tmp();
  const dir = path.join(d, 'AppDir');
  out('gui_appdir', fakeBin(d), 'v2.0.0', dir);
  for (const f of ['AppRun', 'otterminal.desktop', 'otterminal.png', 'usr/bin/otterminal', 'usr/share/licenses/otterminal/NotoSansKR-OFL.txt'])
    assert.ok(fs.existsSync(path.join(dir, f)), `없다: ${f}`);
  assert.ok(fs.statSync(path.join(dir, 'AppRun')).mode & 0o111);
  const lines = fs.readFileSync(path.join(dir, 'otterminal.desktop'), 'utf8').split('\n');
  assert.equal(lines[0], '[Desktop Entry]');
  for (const l of ['Type=Application', 'Exec=otterminal', 'Icon=otterminal', 'Terminal=false']) assert.ok(lines.includes(l), l);
  assert.ok(lines.some((l) => l.startsWith('Name=')));
});

test('TC-GUI-34: AppRun 은 고정된 자리로 복사해 인자 그대로 실행하고, 같으면 다시 복사하지 않는다', () => {
  const d = tmp();
  const dir = path.join(d, 'AppDir');
  const bin = path.join(d, 'otterminal');
  fs.writeFileSync(bin, '#!/bin/sh\nprintf "%s|" "$0" "$@"\n', { mode: 0o755 });
  out('gui_appdir', bin, 'v2.0.0', dir);
  const xdg = path.join(d, 'xdg');
  const run = () => execFileSync(path.join(dir, 'AppRun'), ['start', 'a b'], { env: { ...process.env, XDG_DATA_HOME: xdg }, encoding: 'utf8' });
  const dest = path.join(xdg, 'otterminal/app/2.0.0/otterminal');
  assert.equal(run(), `${dest}|start|a b|`);
  const m1 = fs.statSync(dest).mtimeMs;
  assert.equal(run(), `${dest}|start|a b|`);
  assert.equal(fs.statSync(dest).mtimeMs, m1, '같은 내용인데 다시 복사했다');
});

test('TC-GUI-35: Windows 리소스 원본은 아이콘과 판 정보를 담고, build.rs 는 windows·gui 에서만 넣는다', () => {
  const rc = fs.readFileSync(path.join(root, 'rust/crates/cmd/otterminal/windows/otterminal.rc.in'), 'utf8');
  assert.match(rc, /ICON\s+"@ICON@"/);
  assert.match(rc, /VERSIONINFO/);
  assert.match(rc, /"ProductName",\s*"Otterminal"/);
  assert.match(rc, /"FileDescription",\s*"Otterminal"/);
  assert.match(rc, /@VERSION@/);
  const b = fs.readFileSync(path.join(root, 'rust/crates/cmd/otterminal/build.rs'), 'utf8');
  assert.match(b, /CARGO_CFG_TARGET_OS/);
  assert.match(b, /cfg\(feature = "gui"\)/);
  const toml = fs.readFileSync(path.join(root, 'rust/crates/cmd/otterminal/Cargo.toml'), 'utf8');
  assert.match(toml, /gui = \[[^\]]*"dep:embed-resource"/);
  assert.match(toml, /embed-resource = \{ workspace = true, optional = true \}/);
});

test('TC-GUI-30: release.yml 이 GUI 판을 빌드하고 발행한다', () => {
  const y = fs.readFileSync(path.join(root, '.github/workflows/release.yml'), 'utf8');
  for (const s of [
    'scripts/build.sh --os darwin --arch universal',
    'scripts/build.sh --gui --os linux --arch ${{ matrix.arch }}',
    'scripts/build.sh --os windows --arch amd64',
  ]) assert.ok(y.includes(s), `없다: ${s}`);
  const pub = y.slice(y.indexOf('  publish:'));
  for (const a of [
    'Otterminal-darwin-universal.app.zip',
    'Otterminal-linux-x86_64.AppImage', 'Otterminal-linux-aarch64.AppImage', 'Otterminal-windows-amd64.exe',
    'otterminal-linux-amd64', 'otterminal-linux-arm64',
    'NotoSansKR-OFL.txt',
  ]) assert.ok(pub.includes(a), `발행 목록에 없다: ${a}`);
  const expected = pub.slice(pub.indexOf('expected=('), pub.indexOf(')', pub.indexOf('expected=(')));
  for (const gone of ['otterminal-darwin-arm64', 'otterminal-darwin-amd64', 'otterminal-windows-amd64.exe'])
    assert.ok(!expected.includes(gone + ' ') && !expected.includes(gone + '\n') && !expected.endsWith(gone), `TC-GUI-38: CLI 전용 애셋이 남았다: ${gone}`);
  for (const job of ['  build-darwin:', '  build-windows:']) assert.ok(!y.includes(job), `TC-GUI-38: CLI 판 작업이 남았다: ${job}`);
  for (const job of ['build-gui-darwin:', 'build-gui-linux:', 'build-gui-windows:'])
    assert.ok(pub.match(/needs: \[([^\]]*)\]/)[1].includes(job.slice(0, -1)), `publish 가 ${job} 를 기다리지 않는다`);
  assert.match(y, /statically linked\|static-pie linked/);
  for (const s of ['appimagetool/releases/download/1.9.1/', 'type2-runtime/releases/download/20251108/', 'sha256sum -c'])
    assert.ok(y.includes(s), `고정된 도구 받기가 없다: ${s}`);
});
