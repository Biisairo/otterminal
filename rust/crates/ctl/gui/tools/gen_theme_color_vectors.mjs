// 테마색 변환 고정 벡터 생성기 (GUI_APP_SRS TC-GUI-18).
// 웹의 contrast.js·theme-vars.js 의 themeColorTheme 을 그대로 돌려 기대값을 만든다.
// 사용: node rust/crates/ctl/gui/tools/gen_theme_color_vectors.mjs > rust/crates/ctl/gui/testdata/theme_color_vectors.json
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const vars = read('web/js/core/theme-vars.js');
const start = vars.indexOf('const TC_MIN_CHROMA');
const end = vars.indexOf('function getAppliedTheme');
if (start < 0 || end < 0) throw new Error('theme-vars.js 의 테마색 구간을 찾지 못했다');

const ctx = { TOPTS: {} };
vm.createContext(ctx);
vm.runInContext(read('web/js/core/contrast.js'), ctx);
vm.runInContext(read('web/js/core/hsv.js'), ctx);
vm.runInContext(read('web/js/ui/themes.js') + '\n' + read('web/js/ui/themes-catalog.js') + '\n;globalThis.THEMES=THEMES;', ctx);
vm.runInContext(vars.slice(start, end) + '\n;globalThis.themeColorTheme=themeColorTheme;', ctx);

const names = Object.keys(ctx.THEMES);
const hsv = [[0, 0.6, 0.2], [120, 0.3, 0.9], [220, 0.8, 0.5], [45, 0, 0.1], [300, 1, 1], [180, 0.05, 0.97]];
const colors = hsv.map(([h, s, v]) => ctx.hexOfHsv(h, s, v));
const cases = [];
const run = (theme, color) => ctx.themeColorTheme(theme, color);
for (const name of names) {
  const t = ctx.THEMES[name];
  for (const color of [...colors, t.ui.bg.slice(0, 7)]) cases.push({ theme: name, color, out: run(t, color) });
}
for (const color of ['', 'nope', '#12345', '#1a1b2680', '#ABCDEF']) {
  cases.push({ theme: 'Tokyo Night', color, out: run(ctx.THEMES['Tokyo Night'], color) });
}
const alpha = JSON.parse(JSON.stringify(ctx.THEMES['Tokyo Night']));
alpha.ui.bg = '#1a1b2680';
alpha.terminal.selectionBackground = '#33467c99';
cases.push({ custom: alpha, color: '#ff8800', out: run(alpha, '#ff8800') });
const gray = JSON.parse(JSON.stringify(ctx.THEMES['Tokyo Night']));
gray.ui.bg = '#202020';
gray.terminal.background = '#202020';
cases.push({ custom: gray, color: '#334455', out: run(gray, '#334455') });
process.stdout.write(JSON.stringify({ count: names.length, colors, cases }, null, 1) + '\n');
