# SRS: 글꼴 설정 — 터미널·UI 글꼴을 사용자가 고른다 (IEEE 29148 준수)

> **문서 상태**: 승인·구현완료
>
> 근거: `web/js/core/settings-state.js` `fontFamilyValid`·`fontStack`·`applyFontFamilies`, `web/js/core/settings-font.js` `FontRow`, `web/js/test/font-family.test.mjs`(12건), `e2e/font-family.spec.ts`(8건)
>
> **승인**: 2026-12-03 사용자 승인(§1.5 가정 A-1~A-9, D-FNT-6 포함)
>
> **접수**: 2026-12-03. 사용자 요청: "터미널 및 UI 글꼴 변경 기능을 넣어서 2.0.1 로 올리자"
> **관련 문서**: `FONT_SIZE_SETTING_SRS`(글자 크기), `UIUX_OVERHAUL_SRS` FR-TYP-5·6(글꼴 토큰 `--mono`·`--sans`), `SETTINGS_CONTROLS_SRS`, `DOC_SYNC_SRS` FR-DSY-42

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)
사용자가 웹 화면의 글꼴을 두 갈래로 바꾼다. **터미널 글꼴**은 터미널(xterm)·편집기(CodeMirror)·화면 곳곳의 고정폭 글자(`--mono`)를 바꾸고, **UI 글꼴**은 화면 본문(`--sans`)을 바꾼다. 설치된 글꼴은 브라우저가 알려 주면 목록으로 고르고, 알려 주지 않으면 추천 목록과 직접 입력으로 고른다.

### 1.2 범위 (Scope)
- 포함: 서버 설정 두 값, 글꼴 스택 만들기·값 검사 함수, 글꼴 목록(시스템 감지·추천 목록·고정폭 판정), 설정 ▸ Terminal·Display 탭의 글꼴 행(입력칸·목록·미리보기), 즉시 반영, 사용자 문서, 시험
- 비포함: 데스크톱 GUI(egui) 글꼴(D-FNT-1), 웹 글꼴 내려받기, 기기별 저장(D-FNT-4), 굵기·자간·줄 높이 설정, 채팅 본문만 따로 바꾸기

### 1.3 정의 (Definitions)
- **기본 고정폭 스택** `MONO_STACK`: `'Menlo','Consolas','Liberation Mono','Courier New',monospace` (지금 `--mono`·`TOPTS.fontFamily`·`ED_FONT_FAMILY` 가 같은 값을 세 자리에 적고 있다)
- **기본 UI 스택** `SANS_STACK`: `-apple-system,sans-serif` (지금 `--sans`)
- **글꼴 이름**: 글꼴 가족(family) 이름 하나. 예: `D2Coding`, `JetBrains Mono`
- **글꼴 스택**: 글꼴 이름을 큰따옴표로 감싸 기본 스택 앞에 붙인 CSS `font-family` 값. 예: `"D2Coding",'Menlo',…,monospace`
- **시스템 감지**: 브라우저의 Local Font Access API(`window.queryLocalFonts`)로 설치된 글꼴을 읽는 것
- **추천 목록**: 시스템 감지를 쓸 수 없을 때 보여 주는 정해 둔 글꼴 이름 목록(§3.3)
- **고정폭 판정**: 같은 크기에서 `iiiiiiiiii` 와 `WWWWWWWWWW` 의 너비 차가 0.5px 이하이면 고정폭이다

### 1.4 사용자 결정 (2026-12-03)

| # | 결정 |
|---|---|
| D-FNT-1 | 설정은 **두 개**다. `termFontFamily` 는 터미널·편집기·`--mono` 를 함께, `uiFontFamily` 는 `--sans` 를 바꾼다. 데스크톱 GUI 는 이번 범위가 아니다 |
| D-FNT-2 | 고르는 방식은 **시스템 감지가 먼저**다. 브라우저가 지원하지 않거나 사용자가 권한을 거절하면 **추천 목록 + 직접 입력**으로 떨어진다 |
| D-FNT-3 | 목록은 **설치된 글꼴 전부**를 보여 준다. 고정폭 글꼴에는 **고정폭 표시**를 붙인다(터미널·UI 목록 모두) |
| D-FNT-4 | 값은 **서버 설정 한 값**이다. 모든 기기가 같은 이름을 쓰고, 그 글꼴이 없는 기기는 기본 스택으로 떨어진다. 내보내기·가져오기에 포함된다 |
| D-FNT-5 | 화면은 **입력칸 + 목록 단추 + 미리보기 줄**이다 |
| D-FNT-6 | 이 기기에 **설치되지 않은 글꼴**을 설정하면 화면은 **기본 글꼴**로 그린다. 저장값은 그대로 둔다(그 글꼴이 있는 다른 기기는 그 글꼴로 보인다). 입력칸 아래에 "이 기기에 없는 글꼴 — 기본 글꼴로 표시" 안내를 띄운다 |

### 1.5 가정 (Assumptions) — 승인 때 확인한다
- **A-1 (중요)**: 설정 하나에 **글꼴 이름 하나**만 받는다(쉼표로 여러 개를 적지 않는다). 대체 글꼴은 늘 기본 스택이다
- **A-2 (중요)**: 값 검사 — 앞뒤 공백을 걷고, 길이 1~64자, 글자 `" \ ; { } < > ,` 와 제어 문자가 없어야 한다. 어긋나면 그 값은 `""`(기본)로 읽는다. 입력칸은 어긋난 동안 오류 표시를 하고 저장하지 않는다
- **A-3**: 바꾼 값은 **치는 대로 곧바로** 화면에 닿는다(지금 열린 터미널·편집기·Diff 모두). 저장은 글자 크기 행과 같이 미뤄서 한 번 보내고, 입력칸을 떠날 때 곧바로 보낸다
- **A-4**: 추천 목록 가운데 **이 기기에 없는 글꼴은 숨긴다**. 설치 여부는 너비 비교로 잰다(그 글꼴로 잰 너비가 `monospace`·`sans-serif` 두 대체 글꼴과 모두 같으면 없는 것이다)
- **A-5**: 목록은 이름순이다. 입력칸의 글자로 목록을 거른다(대소문자 무시, 부분 일치). 목록의 각 줄은 그 글꼴로 이름을 그린다
- **A-6**: 권한 창은 **목록 단추를 누를 때만** 뜬다(브라우저 규칙: 사용자 동작이 있어야 한다). 한 번 읽은 목록은 페이지가 살아 있는 동안 다시 읽지 않는다
- **A-7**: 미리보기 줄은 `AaBbCc 0O1lI 가나다 {}[]` 를 지금 입력칸의 스택과 그 설정의 글자 크기로 그린다
- **A-8**: 터미널 글꼴이 바뀌면 칸 크기(cols·rows)를 다시 맞춘다(글자 크기를 바꿀 때와 같은 길)
- **A-9**: 데스크톱 GUI 의 설정 파서는 모르는 키를 무시하므로 손대지 않는다

## 2. 현황 (Current State)
- 글자 **크기**만 설정이 있다: `termFontSize`·`uiFontSize`·`chatFontSize`(`web/js/core/settings-schema.js`)
- 고정폭 스택이 세 자리에 같은 리터럴로 있다: `web/style.css` `--mono`, `web/js/core/constants-term.js` `TOPTS.fontFamily`, `web/js/core/constants-editor.js` `ED_FONT_FAMILY`
- `scripts/check-font-family.mjs`(make gates)가 CSS 의 `font-family` 를 `var(--mono)`·`var(--sans)`·`inherit` 로만 허용한다 — 글꼴을 토큰 두 개만 바꾸면 화면 전체가 따라오는 구조가 이미 서 있다
- 편집기 글꼴은 `cm-setup.js` 의 테마에 고정돼 있어 바꾸려면 Compartment 가 필요하다

## 3. 요구 (Requirements)

### 3.1 설정
**FR-FNT-1** — 서버 설정에 `termFontFamily`(`where`: `Terminal ▸ 터미널 글꼴`)와 `uiFontFamily`(`where`: `Display ▸ UI 글꼴`)를 둔다. 둘 다 `type: "string"`, 기본 `""`(= 기본 스택).

**FR-FNT-2** — `fontFamilyValid(name)` 은 A-2 규칙을 따른다. 블롭에서 읽은 값이 어긋나면 `""` 로 얹는다.

**FR-FNT-3** — `fontStack(name, base)` 는 `name` 이 유효하면 `"name",base`, 아니면 `base` 를 돌려준다.

### 3.2 반영
**FR-FNT-4** — `termFontFamily` 를 얹으면: `--mono` 앞자리 변수 `--font-mono-user` 에 `"이름",` 을 넣어 `--mono` 가 스택이 되게 하고(`style.css` 의 `--mono:var(--font-mono-user,)<기본 스택>`), 살아 있는 모든 터미널의 `fontFamily` 를 바꾼 뒤 칸 크기를 다시 맞추고(A-8), 열린 편집기·Diff 의 글꼴 Compartment 를 다시 설정한다. 새로 여는 터미널·편집기·기록 보기도 이 스택으로 선다. 편집기는 `var(--mono)` 를 읽으므로 글꼴 Compartment 를 다시 설정해 글자 너비를 다시 재게 한다.

**FR-FNT-5** — `uiFontFamily` 를 얹으면 `--font-sans-user` 에 `"이름",` 을 넣어 `--sans` 가 스택이 되게 한다.

**FR-FNT-6** — 값이 `""` 이면 앞자리 변수를 걷어(`:root` 의 `initial`) `style.css` 의 정본 값으로 돌아가고, 터미널·편집기는 `MONO_STACK` 으로 돌아간다. 두 설정이 모두 `""` 이면 화면은 이 기능 이전과 같다.

**FR-FNT-6b** — 설정한 글꼴이 이 기기에 설치되지 않았으면 화면은 기본 스택으로 그려진다(스택의 대체 글꼴이 보장한다). 저장값은 바꾸지 않는다(D-FNT-6).

**FR-FNT-7** — 기본 고정폭 스택의 JS 쪽 리터럴은 **한 자리**(`MONO_STACK`)로 모은다. `TOPTS.fontFamily`·`ED_FONT_FAMILY` 는 그것을 읽는다.

### 3.3 글꼴 목록
**FR-FNT-8** — 목록 단추를 누르면 `window.queryLocalFonts` 가 있을 때 그것을 부른다. 결과를 가족 이름으로 중복 없이 모은다. API 가 없거나, 거절되거나, 빈 목록이면 추천 목록을 쓴다(D-FNT-2).

**FR-FNT-9** — 추천 목록(이름순으로 보여 준다):
- 고정폭: `SF Mono`, `Menlo`, `Consolas`, `Cascadia Code`, `Cascadia Mono`, `JetBrains Mono`, `Fira Code`, `D2Coding`, `Source Code Pro`, `Ubuntu Mono`, `DejaVu Sans Mono`, `Noto Sans Mono`, `Liberation Mono`
- 비례: `Pretendard`, `Apple SD Gothic Neo`, `Noto Sans KR`, `Malgun Gothic`, `Nanum Gothic`, `Segoe UI`, `Helvetica Neue`, `Inter`, `Roboto`, `Arial`
- 두 목록 모두 터미널·UI 행 양쪽에 보여 준다(D-FNT-3). 이 기기에 없는 글꼴은 숨긴다(A-4)

**FR-FNT-10** — 각 글꼴은 고정폭 판정(§1.3)을 거쳐 고정폭이면 `고정폭`(en `Monospace`) 표시를 붙인다.

**FR-FNT-11** — 목록은 입력칸 아래에 펼쳐지는 팝업이다(설정 창 높이를 늘리지 않는다). 단추로 열면 전체를 보이고 지금 값을 표시하며, 입력칸에 글자를 치면 그 글자로 거른다(A-5, UX_QA_FIX_SRS FR-UQF-155 — 이전: 열 때부터 지금 값으로 걸렀다). 줄을 누르면 그 이름이 입력칸에 들어가 곧바로 반영된다. Esc·바깥 클릭·목록 밖에서의 휠·터치 스크롤·창 크기 변경으로 닫힌다(코드가 일으킨 스크롤로는 닫히지 않는다 — 열리자마자 닫힌 실측이 있다). 화살표·Enter 로도 고를 수 있다.

### 3.4 화면
**FR-FNT-12** — 설정 ▸ Terminal 탭의 `터미널 글자 크기` 행 위에 `터미널 글꼴` 행, 설정 ▸ Display 탭의 `UI 글자 크기` 행 위에 `UI 글꼴` 행을 둔다. 행은 입력칸(빈 칸의 자리표시 = `기본`) · 목록 단추 · 미리보기 줄 · 도움말 한 줄이다.

**FR-FNT-13** — 입력칸을 비우면 기본으로 돌아간다(별도 초기화 단추를 두지 않는다).

**FR-FNT-13b** — 입력칸의 이름이 유효하지만 이 기기에 설치되지 않았으면(A-4 의 너비 비교) 입력칸 아래에 `이 기기에 없는 글꼴 — 기본 글꼴로 표시`(en `Not installed on this device — showing the default font`) 안내를 띄운다. 설치돼 있거나 빈 값이면 숨긴다. 설정 창을 열 때와 입력할 때마다 다시 잰다.

**FR-FNT-14** — 화면 문구는 ko·en 둘 다 둔다. 화면에서만 쓰는 문구는 설정 조각 로케일 파일에 둔다(부팅 JS 상한).

### 3.5 품질
**FR-FNT-15** — 목록·고정폭 판정·팝업 코드는 지연 묶음 `[settings]` 에 둔다. 부팅 묶음에는 값 검사·스택 함수와 반영 코드만 둔다. 부팅 JS 상한(NFR-PRF-12, 1,151,500 B)을 넘지 않는다.

**FR-FNT-16** — `docs/external/features.md` 의 표시 설정·터미널 설정 절에 두 행을 더한다(`check-settings-docs.sh`). CLI 정답 자료 시험의 Go 이후 설정 목록(`rust/crates/ctl/cli/src/tests/golden.rs` `POST_GO_SETTINGS`)에 두 키를 더한다(정답 자료는 Go 출력 그대로 둔다).

**FR-FNT-17** — 설정 창 Terminal·Display 탭이 기본 창(1280×720)에서 넘치는지 잰다. 레이아웃 기준선이 바뀌면 다시 뜬다.
  - 실측(2026-12-03, 1280×720): 두 탭은 이 기능 전부터 세로로 스크롤되는 탭이다. 구현 뒤 `.modal-body` scrollHeight / clientHeight = Display 1,453 / 523, Terminal 1,712 / 523. 늘어난 높이는 행 하나당 약 120px 이다
  - darwin 기준선(`e2e/baseline/ui-layout.darwin.json`)을 다시 떴다. linux·win32 는 CI 아티팩트로 받는다(R-3)

## 4. 검증 (Verification)

| 요구 | 방법 |
|---|---|
| FR-FNT-1·16 | 스키마 단위 시험(기존 키 집합 시험이 새 키를 강제), `make gates`(settings-docs·font-family), Rust `settingsschema`·CLI 정답 자료 시험 |
| FR-FNT-2·3 | 단위 시험 `web/js/test/font-family.test.mjs`: 유효한 이름, 공백 걷기, 빈 값, 65자, 금지 글자 각각, 제어 문자, 숫자·null·undefined |
| FR-FNT-4~7 | 단위 시험: 얹으면 `--mono`/`--sans` 가 스택, `""` 면 걷힘, 터미널 `applyFontFamily` 가 값이 같으면 아무 일도 하지 않음. e2e `e2e/font-family.spec.ts`: 입력 → `--mono` 계산값·xterm `options.fontFamily`·편집기 `.cm-scroller` 글꼴 확인, 새로고침 뒤 유지, 비우면 원래대로 |
| FR-FNT-8~11 | 단위 시험: 중복 제거·정렬·거르기, 가짜 측정기로 고정폭 판정·설치 판정. e2e: `queryLocalFonts` 를 가짜로 심어 목록·고정폭 표시 확인, 지워서 추천 목록으로 떨어짐 확인, 거절(예외)도 같은 길 |
| FR-FNT-6b·13b | 단위 시험: 가짜 측정기로 설치 판정. e2e: 없는 이름(`NoSuchFont-Otter`)을 넣으면 안내가 보이고 저장값은 그 이름, 터미널은 기본 스택 글꼴로 그려짐(칸 너비가 기본과 같음) |
| FR-FNT-12~14 | e2e: 두 탭에 행이 있고 미리보기가 입력을 따름. i18n 키 시험 |
| FR-FNT-15 | `node scripts/check-boot-bytes.mjs` |
| FR-FNT-17 | `.modal-body` scrollHeight 측정, `e2e/ui-layout-defaults.spec.ts` |

## 5. 리스크
- **R-1 (MEDIUM)**: 고정폭이 아닌 글꼴을 터미널에 고르면 글자 칸이 어긋난다 — 고정폭 표시로 알리고 막지는 않는다(D-FNT-3)
- **R-2 (LOW)**: 서버 한 값이라 한 기기에만 있는 글꼴은 다른 기기에서 기본 스택으로 보인다(D-FNT-4, 의도한 동작)
- **R-3 (MEDIUM)**: 레이아웃 기준선(linux·win32)은 로컬에서 뜰 수 없다 — CI 아티팩트로 받는다
- **R-4 (LOW)**: `queryLocalFonts` 는 Chromium 전용이다. Safari·Firefox·모바일은 추천 목록으로 떨어진다

## 6. 이전 동작 / 새 동작 / 이유
- 이전: 글꼴은 고정이다(고정폭 Menlo 계열, UI `-apple-system`)
- 새: 두 설정으로 바꿀 수 있다. 비워 두면 이전과 같다
- 이유: 사용자 요청(2026-12-03)

## 7. 비목표
데스크톱 GUI 글꼴, 웹 글꼴 내려받기, 기기별 글꼴, 쉼표로 여러 글꼴 적기, 굵기·합자(ligature) 설정
