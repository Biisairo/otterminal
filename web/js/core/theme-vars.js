/**
 * Remote Terminal — 테마 변수 계산·적용
 *
 * OPTIMIZE_REFACTOR_SRS FR-OPT-11-6 (FEC-24): 옛 helpers.js 에서 주제별로 갈라 왔다. 본문은
 * 바꾸지 않았다. `web/bundles.txt` 가 옛 helpers.js 자리에 같은 순서로 싣는다.
 */

// ── Theme helpers ──

const UI_LABELS={
  bg:t('html.theme_ui_bg'),sidebarBg:t('html.theme_ui_sidebar'),border:t('html.theme_ui_border'),
  accent:t('html.theme_ui_accent'),accent2:t('html.theme_ui_accent2'),
  text:t('html.theme_ui_text'),textMuted:t('html.theme_ui_muted'),textBright:t('html.theme_ui_bright'),textDim:t('html.theme_ui_dim'),
  danger:t('html.theme_ui_danger'),accentBorder:t('html.theme_ui_accent_bd'),
};
// UX_AUDIT_FIX_SRS §3.5.1: ANSI 색 이름은 영어로 남는다.
const TERM_ANSI_LABELS={
  black:'Black',red:'Red',green:'Green',yellow:'Yellow',blue:'Blue',magenta:'Magenta',cyan:'Cyan',white:'White',
  brightBlack:'BrBlk',brightRed:'BrRed',brightGreen:'BrGrn',brightYellow:'BrYlw',
  brightBlue:'BrBlu',brightMagenta:'BrMag',brightCyan:'BrCyn',brightWhite:'BrWht',
};
const TERM_LABELS={background:t('html.theme_term_bg'),foreground:t('html.theme_term_fg'),cursor:t('html.theme_term_cursor'),selectionBackground:t('html.theme_term_select'),...TERM_ANSI_LABELS};

function hexToRgba(hex,a){const r=parseInt(hex.slice(1,3),16),g=parseInt(hex.slice(3,5),16),b=parseInt(hex.slice(5,7),16);return`rgba(${r},${g},${b},${a})`}
// 알림 강조색: 팔레트(테마 terminal 색) 중 accent(포커스)와 가장 대비되는 색을 고른다.
// 색을 하드코딩하지 않고, accent 가 노랑/주황인 테마에서도 포커스와 겹치지 않게 한다(FR-PAN-10).
function pickAttnColor(theme){
  const T=theme.terminal||{};
  // WORDING_COLOR_SRS FR-WRD-36: 최후 폴백도 **테마 안**이다.
  //   이전 동작: `'#e0af68'`(Tokyo Night 의 yellow) — 팔레트가 없는 테마에서
  //             54종과 무관한 한 색이 섰다
  //   새  동작: 그 테마의 `accent` 로 떨어진다
  //   이유:     닿는 일이 드문 자리여도 색이 테마 밖으로 나가면 게이트가 재는
  //             면적이 줄고, 그 자리는 다음에 또 는다
  const fallback=T.brightYellow||T.yellow||(theme.ui&&theme.ui.accent);
  // REFACTOR3_FE_REST1_SRS FR-FR1-1 (FC-03, 사용자 결정 Q1): 거리는 `colorDistance`(redmean) 하나다.
  //   이전 동작: 제곱 RGB 거리 — `pickAccent2` 는 redmean 이라 한 계산에 두 거리가 섞였다
  //   새  동작: redmean. 내장 54종 중 Ayu Mirage 의 알림색이 #dfbfff → #95e6cb (SRS §5)
  //   이유:     알림색과 실행 중 색이 같은 "멀다" 로 서로를 피한다
  const acc=theme.ui&&theme.ui.accent;
  const cands=[T.brightYellow||T.yellow,T.brightMagenta||T.magenta,T.brightCyan||T.cyan,T.brightGreen||T.green].filter(Boolean);
  if(!hexRgb(acc)||!cands.length) return fallback;
  let best=cands[0],bestD=-1;
  for(const c of cands){if(!hexRgb(c))continue;const d=colorDistance(c,acc);if(d>bestD){bestD=d;best=c}}
  return best;
}

// UX_AUDIT_FIX_SRS FR-UXF-126 (D-42): `accent2`(실행 중 색)의 파생. 명시값이 없는 테마(사용자 정의,
// 테마색 변환 결과)에 닿는다. 후보 중 배경 대비 3:1 을 넘는 색에서 accent·알림색·danger 와의 최소
// 거리가 가장 큰 것 — 넘는 것이 없으면 거리로 고른 색을 3:1 까지 끌어올린다.
//   이전 동작: 넘는 것이 없으면 대비 조건 없이 고른 색 그대로
//   새  동작: 그 색을 `liftContrast` 로 3:1 까지 (포커스 링과 같은 방식)
//   이유:     메인색 변환 실측(THEME_SEED_COLOR_SRS FR-SEED-14)에서 Everforest Light 가 8 색상 모두
//             2.5~2.95 였다 — 링이 보이지 않는다. 사용자가 직접 고른 값은 여전히 끌어올리지 않는다(D-42)
const ACCENT2_KEYS=['blue','magenta','cyan','green','yellow','brightBlue','brightMagenta','brightCyan','brightGreen','brightYellow'];
function pickAccent2(theme){
  const ui=theme.ui, T=theme.terminal||{};
  const cands=ACCENT2_KEYS.map(k=>T[k]).filter(c=>hexRgb(c));
  if(!cands.length) return ui.accent;
  const avoid=[ui.accent,pickAttnColor(theme),ui.danger].filter(Boolean);
  const score=c=>Math.min(...avoid.map(x=>colorDistance(c,x)));
  const readable=cands.filter(c=>[ui.bg,ui.sidebarBg].every(bg=>!bg||contrastRatio(c,bg)>=CONTRAST_FLOORS.ui));
  const pool=readable.length?readable:cands;
  const best=pool.reduce((b,c)=>score(c)>score(b)?c:b);
  if(readable.length) return best;
  return liftContrast(best,pickContrastAnchor(ui,theme.mode),[ui.bg,ui.sidebarBg].filter(Boolean),CONTRAST_FLOORS.ui).color;
}

const TC_MIN_CHROMA=.005;
const TC_POLARITY_L=.56;
const TC_FLIP_MEANING=.58;
const TC_KEEP_CAP=4.5;
const TC_KEEP_STEPS=16;
const TC_MEANING_MIN_C=.03;
const TC_HUE_RANGE=15;
const TC_HUE_STEP=5;
const TC_OPT_L_COUNT=100;
const TC_OPT_REACH=.65;
const TC_OPT_ITERS=6;
const TC_OPT_DEV_W=.05;
const TC_OPT_EPS=1e-9;
const TC_OPT_KEEP_C=.5;
const TC_ANSI_NEUTRAL_KEYS=['black','white','brightBlack','brightWhite'];
const TC_ANSI_GROUPS=[['red','green','yellow','blue','magenta','cyan'],
  ['brightRed','brightGreen','brightYellow','brightBlue','brightMagenta','brightCyan']];
const TC_TEXT_UI_KEYS=['text','textMuted','textBright','textDim'];
const TC_TEXT_TERM_KEYS=['foreground','cursor','selectionForeground'];
const TC_THEME_UI_KEYS=['bg','sidebarBg','border','accent','text','textMuted','textBright','textDim','accentBorder'];
const TC_THEME_TERM_KEYS=['background','foreground','cursor','cursorAccent','selectionBackground','selectionForeground'];
const TC_MEANING_TERM_KEYS=['black','red','green','yellow','blue','magenta','cyan','white',
  'brightBlack','brightRed','brightGreen','brightYellow','brightBlue','brightMagenta','brightCyan','brightWhite'];
const TC_HEX_RE=/^#[0-9a-fA-F]{6}$/;
const THEME_BG_HUE={'GitHub Light':250,'Ayu Light':250,'One Light':277,'Tomorrow Night':258,'Gruvbox Dark':70,
  'Gruvbox Material':67,'Vitesse Light':115,'Vitesse Dark':93,'Zenburn':107,'Panda Syntax':273,'VSCode Dark+':66,
  'VSCode Dark Modern':71,'Vesper':241,'Apprentice':16,'Tomorrow Night Eighties':69,'Quiet Light':88};
const THEME_COLOR_RE=/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;
const THEME_BASE_NAME='Tokyo Night';

/**
 * REFACTOR3_DEFECTS_SRS FR-RD3-1·2: 저장된 사용자 정의 테마는 색만 받는다. 미리보기가 값을
 * `innerHTML` 의 `style="…"` 에 넣으므로 색이 아닌 값은 마크업이 된다. 빠진 칸은 기본 테마 값이다.
 */
function sanitizeCustomTheme(theme){
  if(!theme||typeof theme!=='object'||Array.isArray(theme)) return null;
  const base=THEMES[THEME_BASE_NAME];
  const pick=(src,def)=>{
    const out={...def};
    if(src&&typeof src==='object') for(const [k,v] of Object.entries(src)) if(typeof v==='string'&&THEME_COLOR_RE.test(v)) out[k]=v;
    return out;
  };
  return {mode:theme.mode==='light'?'light':'dark',ui:pick(theme.ui,base.ui),terminal:pick(theme.terminal,base.terminal)};
}
const TC_SWATCH_STEP=45;

function hueDelta(a,b){return ((b-a+540)%360)-180}

function themeBgHue(theme){
  const b=oklchOf(theme.ui.bg.slice(0,7));
  if(b.C>=TC_MIN_CHROMA) return b.h;
  for(const n in THEME_BG_HUE){
    const c=THEMES[n];
    if(c&&c.ui.bg===theme.ui.bg&&c.ui.accent===theme.ui.accent) return THEME_BG_HUE[n];
  }
  return (oklchOf(theme.ui.accent.slice(0,7)).h+180)%360;
}

function tcMapL(L,ref0,ref1,flipK){
  const d=L-ref0;
  if(!d) return ref1;
  const side=Math.sign(d);
  const flip=(ref0<TC_POLARITY_L)!==(ref1<TC_POLARITY_L);
  const to=flip?-side:side;
  const room0=side>0?1-ref0:ref0, room1=to>0?1-ref1:ref1;
  if(!flip) return ref1+to*Math.abs(d)*Math.min(1,room1/room0);
  const k=flipK?(ref1<TC_POLARITY_L?1/flipK:flipK):1;
  return ref1+to*room1*Math.min(1,Math.abs(d)/room0*k);
}

function tcMove(val,ref0,ref1,hue,dC,hB,flipK){
  if(typeof val!=='string'||!THEME_COLOR_RE.test(val)) return val;
  const o=oklchOf(val.slice(0,7));
  const h=hue(o.C<TC_MIN_CHROMA?hB:o.h);
  return hexOfOklch(tcMapL(o.L,ref0,ref1,flipK),Math.max(0,o.C+dC),((h%360)+360)%360)+val.slice(7);
}

function tcKeep(val,bg0,bg1,cap){
  if(typeof val!=='string'||!THEME_COLOR_RE.test(val)||!TC_HEX_RE.test(bg0)||!TC_HEX_RE.test(bg1)) return val;
  const c=val.slice(0,7);
  const floor=Math.min(contrastRatio(c,bg0),cap);
  if(contrastRatio(c,bg1)>=floor) return val;
  const o=oklchOf(c), Lb=oklchOf(bg1).L, up=Lb<TC_POLARITY_L;
  const at=L=>hexOfOklch(L,o.C,o.h);
  let near=up?Math.max(o.L,Lb):Math.min(o.L,Lb), far=up?1:0;
  if(contrastRatio(at(far),bg1)>=floor){
    for(let i=0;i<TC_KEEP_STEPS;i++){const mid=(near+far)/2;if(contrastRatio(at(mid),bg1)>=floor) far=mid; else near=mid;}
  }
  return at(far)+val.slice(7);
}

function tcMeaning(val,bg0,bg1,ref0,ref1,dC,hB){
  if(typeof val!=='string'||!THEME_COLOR_RE.test(val)) return val;
  if(oklchOf(val.slice(0,7)).C<TC_MEANING_MIN_C) return tcKeep(val,bg0,bg1,TC_KEEP_CAP);
  return tcMove(val,ref0,ref1,h=>h,dC,hB,TC_FLIP_MEANING);
}

function tcLab(hex){
  const o=oklchOf(hex.slice(0,7)), r=o.h*Math.PI/180;
  return [o.L,o.C*Math.cos(r),o.C*Math.sin(r)];
}

function tcDist(a,b){const x=a[0]-b[0],y=a[1]-b[1],z=a[2]-b[2];return Math.sqrt(x*x+y*y+z*z)}

function tcRatio(x,y){return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}

const TC_OPT_CANDS=new Map();
function tcCandidates(hex){
  const hit=TC_OPT_CANDS.get(hex);
  if(hit) return hit;
  const o=oklchOf(hex), list=[];
  for(let d=-TC_HUE_RANGE;d<=TC_HUE_RANGE;d+=TC_HUE_STEP){
    for(let i=0;i<=TC_OPT_L_COUNT;i++){
      const c=hexOfOklch(i/TC_OPT_L_COUNT,o.C,((o.h+d)%360+360)%360);
      const lab=tcLab(c);
      list.push({hex:c,lab,lum:relLuminance(c),C:Math.sqrt(lab[1]*lab[1]+lab[2]*lab[2])});
    }
  }
  TC_OPT_CANDS.set(hex,list);
  return list;
}

function tcOptimize(keys,orig,start,bg0,bg1){
  const lb=relLuminance(bg1);
  const target=Math.min(TC_KEEP_CAP,TC_OPT_REACH*Math.max(tcRatio(1,lb),tcRatio(0,lb)));
  const n=keys.length;
  const startLab=keys.map(k=>tcLab(start[k]));
  const pools=keys.map(k=>{
    const hex=orig[k].slice(0,7), all=tcCandidates(hex);
    const floor=Math.min(contrastRatio(hex,bg0),target), minC=oklchOf(hex).C*TC_OPT_KEEP_C;
    const lit=all.filter(c=>tcRatio(c.lum,lb)>=floor);
    const vivid=lit.filter(c=>c.C>=minC);
    if(vivid.length) return vivid;
    if(lit.length) return [lit.reduce((a,b)=>b.C>a.C?b:a)];
    return [all.reduce((a,b)=>tcRatio(b.lum,lb)>tcRatio(a.lum,lb)?b:a)];
  });
  const cur=pools.map((p,i)=>p.reduce((a,b)=>tcDist(b.lab,startLab[i])<tcDist(a.lab,startLab[i])?b:a));
  const devOf=(c,i)=>tcDist(c.lab,startLab[i]);
  for(let it=0;it<TC_OPT_ITERS;it++){
    let changed=false;
    for(let i=0;i<n;i++){
      let rest=n<2?0:Infinity, devRest=0;
      for(let a=0;a<n;a++){
        if(a===i) continue;
        devRest+=devOf(cur[a],a);
        for(let b=a+1;b<n;b++) if(b!==i) rest=Math.min(rest,tcDist(cur[a].lab,cur[b].lab));
      }
      const scoreOf=c=>{
        let m=rest;
        for(let a=0;a<n;a++) if(a!==i) m=Math.min(m,tcDist(c.lab,cur[a].lab));
        return m-TC_OPT_DEV_W*(devRest+devOf(c,i))/n;
      };
      let best=cur[i], bs=scoreOf(cur[i]);
      for(const c of pools[i]){const s=scoreOf(c);if(s>bs+TC_OPT_EPS){bs=s;best=c}}
      if(best!==cur[i]){cur[i]=best;changed=true}
    }
    if(!changed) break;
  }
  const out={};
  keys.forEach((k,i)=>{out[k]=cur[i].hex+orig[k].slice(7)});
  return out;
}

function tcTransform(theme,color,optimize){
  const out=JSON.parse(JSON.stringify(theme));
  if(typeof color!=='string'||!TC_HEX_RE.test(color)) return out;
  const T=color.toLowerCase();
  if(T===String(theme.ui.bg).slice(0,7).toLowerCase()) return out;
  const B=oklchOf(theme.ui.bg.slice(0,7)), tgt=oklchOf(T), hB=themeBgHue(theme);
  const D=tgt.C<TC_MIN_CHROMA?0:hueDelta(hB,tgt.h), dC=tgt.C-B.C;
  const rot=h=>h+D;
  const uiBg0=String(theme.ui.bg).slice(0,7);
  for(const k of TC_THEME_UI_KEYS) if(k in out.ui&&!TC_TEXT_UI_KEYS.includes(k)) out.ui[k]=tcMove(out.ui[k],B.L,tgt.L,rot,dC,hB);
  for(const k of TC_TEXT_UI_KEYS) if(k in out.ui) out.ui[k]=tcKeep(out.ui[k],uiBg0,T,TC_KEEP_CAP);
  out.ui.danger=tcMeaning(out.ui.danger,uiBg0,T,B.L,tgt.L,dC,hB);
  out.ui.bg=T+String(theme.ui.bg).slice(7);
  delete out.ui.accent2;
  const M=out.terminal;
  if(M){
    const bg0=theme.terminal.background;
    const ok=typeof bg0==='string'&&THEME_COLOR_RE.test(bg0);
    if('background' in M) M.background=tcMove(M.background,B.L,tgt.L,rot,dC,hB);
    const r0=ok?oklchOf(bg0.slice(0,7)).L:B.L, r1=ok?oklchOf(M.background.slice(0,7)).L:tgt.L;
    const tb0=ok?bg0.slice(0,7):uiBg0, tb1=ok?M.background.slice(0,7):T;
    for(const k of TC_THEME_TERM_KEYS) if(k!=='background'&&k in M&&!TC_TEXT_TERM_KEYS.includes(k)) M[k]=tcMove(M[k],r0,r1,rot,dC,hB);
    for(const k of TC_TEXT_TERM_KEYS) if(k in M) M[k]=tcKeep(M[k],tb0,tb1,TC_KEEP_CAP);
    for(const k of TC_MEANING_TERM_KEYS) if(k in M) M[k]=TC_ANSI_NEUTRAL_KEYS.includes(k)?tcKeep(M[k],tb0,tb1,TC_KEEP_CAP):tcMeaning(M[k],tb0,tb1,r0,r1,dC,hB);
    if(optimize){
      const src=theme.terminal;
      for(const group of TC_ANSI_GROUPS){
        const keys=group.filter(k=>typeof src[k]==='string'&&THEME_COLOR_RE.test(src[k])&&oklchOf(src[k].slice(0,7)).C>=TC_MEANING_MIN_C);
        if(keys.length) Object.assign(M,tcOptimize(keys,src,M,tb0,tb1));
      }
    }
  }
  return out;
}

function themeColorTheme(theme,color){return tcTransform(theme,color,true)}

function themeColorUi(theme,color){return tcTransform(theme,color,false)}

function getAppliedTheme(){return themeColorTheme(getCurrentTheme(),themeColor)}

// `hexRgb`·`mixHex` 는 **`core/contrast.js` 로 옮겼다** (DESIGN_TOKENS_SRS
// FR-TOK-14 / D-TOK-5). 게이트와 런타임이 같은 파생을 부르려면 그 계산이 의존 0
// 인 파일에 있어야 하고, 고전 스크립트는 전역을 공유하므로 여기 사본을 남기면
// 뒤가 앞을 덮는다 (M6 §4-A-2). `contrast.js` 가 이 파일 앞에 실린다.
const BORDER_STRONG_MIX=.35;
// EDITOR_LINK_LSP_SRS FR-ELS-57: `--text-dim` 은 팔레트 dim 을 text 쪽으로 이만큼 옮긴다. 팔레트 dim 은 많은
// 테마에서 `--border` 와 같아 스크롤바 손잡이·스위치 손잡이가 보이지 않았다 (2026-11-03 사용자 보고).
const TEXT_DIM_LIFT=.3;
// UIUX_OVERHAUL_SRS FR-HIE-1: 경계의 아래 단. `--border-strong` 이 text 쪽으로
// 가듯 이쪽은 bg 쪽으로 간다 — 사다리의 방향이 하나여야 "선 하나가 위계 하나"
// (§3.3 원칙 2)가 선다. 값이 `.35` 보다 큰 것은 거리가 달라서다: border→text 는
// 멀고 border→bg 는 가깝다. 실측(54종)에서 `--border` 의 대비 1.09~1.74 가
// 1.05~1.39 로 내려간다 — 행 사이는 속삭이고 칸의 경계가 말한다.
const BORDER_WEAK_MIX=.45;
// SLOT_TITLE_BOUNDARY_SRS FR-STB-21·22: 슬롯 경계색. `--border-strong` 과 같은
// 방식이되 섞는 상대가 accent 다 — border 쪽은 "이것은 경계다", accent 쪽은 "이
// 경계는 주목을 요구한다" 는 뜻이다. terminal(ANSI) 팔레트에서 뽑지 않는 이유는
// 그 색들이 터미널 텍스트를 위해 고른 것이지 UI 조화를 위해 고른 것이 아니어서다.
// 값을 바꿀 때는 border·accent·bg 세 축의 거리를 함께 확인한다 (FR-STB-23).
const SLOT_EDGE_MIX=.55;

/**
 * SYSTEM_THEME_FOLLOW_SRS FR-STF-6: 맵 **계산**은 적용과 분리된다 — 반대 모드의
 * 슬롯은 화면에 닿지 않고 계산돼 캐시로만 간다 (FR-STF-5).
 */
function themeVarsOf(theme){
  const ui=theme.ui;
  // 주의 알림색은 팔레트 중 accent(포커스)와 가장 대비되는 색 — 포커스와 겹치지 않게 (FR-PAN-10)
  const attn=pickAttnColor(theme);
  /**
   * DESIGN_TOKENS_SRS FR-TOK-13: 대비 파생은 **여기 한 자리**에서만 일어난다.
   *
   * 팔레트는 정본이므로 고치지 않고(D-TOK-1 / FR-TOK-16), 글자 토큰만 바닥을
   * 넘도록 끌어올린다. 계산은 `core/contrast.js` 가 하고 게이트도 **같은
   * 함수**를 부른다 (D-TOK-5) — 둘이 갈라지면 게이트는 초록인데 화면은 미달이
   * 된다.
   */
  const aa=deriveContrastTokens(ui,theme.mode,attn,theme.terminal);
  /**
   * BOOT_SCREEN_SRS FR-BTS-1 / D-4: 세우는 변수를 **맵으로 한 번에** 만든다.
   *
   * 첫 페인트 선주입(`index.html` 의 head 인라인)이 이 맵을 그대로 다시 세우기
   * 때문이다 — 파생값(`mixHex`·`pickAttnColor`·`deriveContrastTokens`)의 계산은
   * **여기 한 자리**에만 남고, 선주입은 그것을 다시 계산하지 않는다. 그래서
   * 파생 비용이 첫 페인트에 실리지 않는다 (NFR-TOK-2).
   */
  const vars={
    '--bg':ui.bg,
    '--sidebar-bg':ui.sidebarBg,
    // 표 머리·그룹 머리의 표면 (FR-TOK-5). 네 자리가 이것을 읽으면서 정의된
    // 적이 없어 **투명으로 떨어지고 있었다** (`UX-5`).
    '--bg-alt':aa.bgAlt,
    '--border':ui.border,
    '--accent':ui.accent,
    // FR-UXF-124·127: 실행 중 색. 명시값은 그대로 쓴다 — 대비를 끌어올리지 않는다 (D-42).
    '--accent2':ui.accent2||pickAccent2(theme),
    // 글자 넷은 파생이다 (FR-TOK-2·2a). `--text-dim` 은 글자 토큰이 아니라 **경계·채움**용이고
    // (FR-TOK-3 / D-TOK-2), 팔레트 dim 을 text 쪽으로 끌어올린 값이다 (FR-ELS-57).
    '--text':aa.text,
    '--text-muted':aa.textMuted,
    '--text-bright':aa.textBright,
    '--text-hint':aa.textHint,
    '--text-dim':mixHex(ui.textDim,ui.text,TEXT_DIM_LIFT),
    '--danger':ui.danger,
    // 강조색을 **글자로** 쓰는 자리 (FR-TOK-4). 경계·배경으로 쓰는 `--accent`·
    // `--danger`·`--attn` 은 바닥이 다르므로(3:1) 원본 그대로 둔다.
    '--accent-text':aa.accentText,
    '--danger-text':aa.dangerText,
    '--attn-text':aa.attnText,
    '--on-attn':aa.onAttn,
    '--on-accent':aa.onAccent,
    // FR-TOK-25: 포커스 링. 바닥이 3:1 인 것은 글자가 아니라 UI 컴포넌트여서다
    // (WCAG 1.4.11). `--accent` 를 그대로 쓰면 밝은 테마 둘에서 링이 보이지 않는다.
    '--focus-ring':aa.focusRing,
    '--accent-border':ui.accentBorder,
    '--border-weak':mixHex(ui.border,ui.bg,BORDER_WEAK_MIX),
    '--border-strong':mixHex(ui.border,ui.text,BORDER_STRONG_MIX),
    '--slot-edge':mixHex(ui.border,ui.accent,SLOT_EDGE_MIX),
    '--accent-hover':hexToRgba(ui.accent,.1),
    '--accent-active':hexToRgba(ui.accent,.12),
    '--accent-subtle':hexToRgba(ui.accent,.08),
    // DESIGN_TOKENS_SRS FR-TOK-7: 위험 틴트도 파생이다. 종전에는 CSS 11곳에
    // Tokyo Night 의 `rgba(247,118,142,α)` 가 박혀 있어 나머지 53종에서 어긋났다.
    '--danger-subtle':hexToRgba(ui.danger,.12),
    '--danger-strong':hexToRgba(ui.danger,.2),
    '--attn':attn,
    '--attn-subtle':hexToRgba(attn,.16),
    '--attn-glow':hexToRgba(attn,.5),
    /**
     * WORDING_COLOR_SRS FR-WRD-30·31: 백드롭과 그림자도 파생이다.
     *
     *   이전 동작: `style.css` 의 `rgba(0,0,0,.4~.6)` 네 벌이 54종 전부에 걸렸다
     *             — 라이트 **11종**에서 모달 뒤가 60% 검정으로 덮였다
     *   새  동작: 그늘의 색과 알파를 **모드가 가른다**
     *   이유:     `style.css` `:root` 의 `--shadow-*` 주석이 이미 *"테마별 파생이 필요해지면 그때 이
     *             토큰이 applyThemeObj 로 옮겨간다"* 고 예고했다. 이 이주는 그
     *             예고의 실행이지 결정의 번복이 아니다
     *
     * `--shadow-*` 가 **전체 값**(geometry 포함)이라는 사용자 결정(2026-09-13)은
     * 그대로다 — 뜻은 둘이고(붙은 것·떠 있는 것) 그 뜻이 값에 실려 있어야 한다.
     * 그래서 여기서도 색이 아니라 전체 값을 만든다 (FR-WRD-31).
     */
    ...deriveShade(ui,theme.mode),
    ...deriveScrollSlider(theme.mode),
    ...deriveAccountColors(theme.mode),
    // GIT_SRS FR-GIT-119 · CODEMIRROR_MIGRATION_SRS §11.4: Diff 의 추가·삭제 색은 팔레트의 초록·빨강 **그대로**다 —
    // 글자가 아니라 배경에 섞이므로 대비 보정을 받지 않는다(옛 엔진 테마의 diffEditor.* 매핑과 같다). 팔레트가 없으면
    // 전경색이다 — 없는 색을 발명하지 않는다.
    '--diff-add':(theme.terminal||{}).green||ui.text,
    '--diff-del':(theme.terminal||{}).red||ui.text,
  };
  // FR-DRV-13d: 구문 강조색을 **실제로** 터미널 팔레트에서 세운다. 그 주석이
  // 약속한 지 오래인데 파생이 없어 여섯 다 폴백으로 떨어지고 있었다.
  if(aa.syntax) for(const k in aa.syntax) vars['--term-'+k]=aa.syntax[k];
  Object.assign(vars,deriveChatColors(aa.syntax,ui.bg));
  return vars;
}

/** 시스템 모드 — `dark`/`light`. 선주입(`index.html`)이 같은 질의를 읽는다. */
function systemColorMode(){
  return (typeof matchMedia==='function'&&matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light';
}

/**
 * FR-OPT-11-7 (FEC-33): 터미널 검색의 일치 장식. 테마가 바뀔 때만 달라지므로
 * `applyThemeObj` 가 한 번 계산해 `searchDecor` 에 둔다 — 종전에는 키 입력마다
 * `getComputedStyle` 을 세 번 불렀다.
 */
var searchDecor=null;
const SEARCH_DECOR_TINT=.4;
const SEARCH_DECOR_ACTIVE_TINT=.5;
const SEARCH_DECOR_STEP=.05;
const SEARCH_DECOR_CONTRAST=4.5;
function searchTint(term,color,ratio){
  let r=ratio;
  while(r>SEARCH_DECOR_STEP&&contrastRatio(term.foreground,mixHex(term.background,color,r))<SEARCH_DECOR_CONTRAST) r-=SEARCH_DECOR_STEP;
  return mixHex(term.background,color,r);
}
function searchDecorOf(vars,term){
  const accent=vars['--accent'], danger=vars['--danger'];
  return {matchBackground:searchTint(term,accent,SEARCH_DECOR_TINT),matchBorder:vars['--accent-border'],
    activeMatchBackground:searchTint(term,danger,SEARCH_DECOR_ACTIVE_TINT),activeMatchBorder:danger};
}

function applyThemeObj(raw){
  const theme=themeColorTheme(raw,themeColor);
  const ui=theme.ui;
  const vars=themeVarsOf(theme);
  searchDecor=searchDecorOf(vars,theme.terminal);
  const s=document.documentElement.style;
  for(const k in vars) s.setProperty(k,vars[k]);
  // FR-BTS-2: 기록 실패는 다음 부팅의 첫 페인트가 기본값이 된다는 뜻일 뿐이다.
  // FR-STF-5: 추종이 켜져 있으면 **두 슬롯의 맵**을 캐시한다 — 선주입이 시스템
  // 모드로 하나를 고른다. 꺼져 있으면 종전 키 하나이고 스위치 키는 지운다.
  PrefStore.local.setJson(THEME_VARS_KEY,vars);
  if(typeof themeFollowSystem!=='undefined'&&themeFollowSystem&&THEMES[themeNameDark]&&THEMES[themeNameLight]){
    PrefStore.local.set(THEME_FOLLOW_KEY,'1');
    PrefStore.local.setJson(THEME_VARS_KEY+'.dark',themeVarsOf(themeColorTheme(THEMES[themeNameDark],themeColor)));
    PrefStore.local.setJson(THEME_VARS_KEY+'.light',themeVarsOf(themeColorTheme(THEMES[themeNameLight],themeColor)));
  }else PrefStore.local.remove(THEME_FOLLOW_KEY);
  TOPTS.theme=theme.terminal;
  document.getElementById('area').style.background=ui.bg;
  for(const p of app.tools.values()){if(p.term)p.term.options.theme=theme.terminal}
  // PERF 3.4.7: 편집기는 `editor` 묶음이다. 실리기 전에는 다시 칠할 편집기가 없다.
  if(Screens.ready('editor')) FileEditor.applyTheme();
  // FR-GIT-119: 레인 색은 테마 팔레트에서 파생한다 — 테마를 바꾸면 그래프도
  // 따라 바뀐다 (V47).
  // PERF D-30: History 는 git 묶음에 있다. 아직 실리지 않았으면 칠할 목록도 없다.
  if(Screens.ready('git')) GitHistory.applyTheme();
}

function getCurrentTheme(){return customTheme||THEMES[currentThemeName]}
