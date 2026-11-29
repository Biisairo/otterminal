// 메인색 변환 고정 벡터 생성기 (GUI_APP_SRS TC-GUI-18).
// 웹의 contrast.js·theme-vars.js 의 seedTheme 을 그대로 돌려 기대값을 만든다.
// 사용: node rust/crates/ctl/gui/tools/gen_seed_vectors.mjs > rust/crates/ctl/gui/testdata/seed_vectors.json
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const vars = read('web/js/core/theme-vars.js');
const start = vars.indexOf('const SEED_MIN_CHROMA');
const end = vars.indexOf('/** FR-SEED-9a');
if (start < 0 || end < 0) throw new Error('theme-vars.js 의 메인색 구간을 찾지 못했다');

const ctx = { TOPTS: {} };
vm.createContext(ctx);
vm.runInContext(read('web/js/core/contrast.js'), ctx);
vm.runInContext(read('web/js/ui/themes.js') + '\n' + read('web/js/ui/themes-catalog.js') + '\n;globalThis.THEMES=THEMES;', ctx);
vm.runInContext(vars.slice(start, end) + '\n;globalThis.seedTheme=seedTheme;', ctx);

const names = Object.keys(ctx.THEMES);
const seeds = ['#ff0000', '#22cc88', '#3366ff', '#c0ffee'];
const cases = [];
for (const name of names) {
  for (const seed of seeds) cases.push({ theme: name, seed, out: ctx.seedTheme(ctx.THEMES[name], seed) });
}
for (const seed of ['', 'nope', '#808080', '#12345']) {
  cases.push({ theme: 'Tokyo Night', seed, out: ctx.seedTheme(ctx.THEMES['Tokyo Night'], seed) });
}
const alpha = JSON.parse(JSON.stringify(ctx.THEMES['Tokyo Night']));
alpha.ui.bg = '#1a1b2680';
alpha.terminal.selectionBackground = '#33467c99';
cases.push({ custom: alpha, seed: '#ff8800', out: ctx.seedTheme(alpha, '#ff8800') });
process.stdout.write(JSON.stringify({ count: names.length, cases }, null, 1) + '\n');
