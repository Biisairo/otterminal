// 대비 파생 고정 벡터 생성기.
// 웹의 contrast.js 의 deriveContrastTokens 와 theme-vars.js 의 혼합 상수를 그대로 돌려 기대값을 만든다.
// 사용: node rust/crates/ctl/gui/tools/gen_contrast_vectors.mjs > rust/crates/ctl/gui/testdata/contrast_vectors.json
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const vars = read('web/js/core/theme-vars.js');
const constant = (name) => {
  const m = vars.match(new RegExp('const ' + name + '=([0-9.]+);'));
  if (!m) throw new Error('theme-vars.js 에서 ' + name + ' 을 찾지 못했다');
  return Number(m[1]);
};
const borderStrongMix = constant('BORDER_STRONG_MIX');
const textDimLift = constant('TEXT_DIM_LIFT');

const ctx = { TOPTS: {} };
vm.createContext(ctx);
vm.runInContext(read('web/js/core/contrast.js') + '\n;globalThis.deriveContrastTokens=deriveContrastTokens;globalThis.mixHex=mixHex;', ctx);
vm.runInContext(read('web/js/ui/themes.js') + '\n' + read('web/js/ui/themes-catalog.js') + '\n;globalThis.THEMES=THEMES;', ctx);

const tokens = (theme) => {
  const ui = theme.ui;
  const aa = ctx.deriveContrastTokens(ui, theme.mode);
  return {
    text: aa.text, textBright: aa.textBright, textMuted: aa.textMuted, textHint: aa.textHint,
    accentText: aa.accentText, dangerText: aa.dangerText, focusRing: aa.focusRing, bgAlt: aa.bgAlt,
    borderStrong: ctx.mixHex(ui.border, ui.text, borderStrongMix),
    textDim: ctx.mixHex(ui.textDim, ui.text, textDimLift),
  };
};

const names = Object.keys(ctx.THEMES);
const cases = names.map((name) => ({ theme: name, out: tokens(ctx.THEMES[name]) }));
const gray = JSON.parse(JSON.stringify(ctx.THEMES['Tokyo Night']));
Object.assign(gray.ui, { bg: '#808080', sidebarBg: '#808080', text: '#8a8a8a', textBright: '#909090', textMuted: '#858585', textDim: '#7a7a7a' });
cases.push({ custom: gray, out: tokens(gray) });
process.stdout.write(JSON.stringify({ count: names.length, borderStrongMix, textDimLift, cases }, null, 1) + '\n');
