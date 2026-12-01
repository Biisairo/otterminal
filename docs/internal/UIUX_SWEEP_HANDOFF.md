# UI/UX 전수 조사·개선 — 착수 문서 (2판)

- 작성: 2026-12-01. 1판 세션(UIUX-전수조사-1)이 맥락 한도로 넘긴다. 1판의 착수 블록 1~4(범위 확정·인벤토리·띄워서 보기·결함 목록)는 끝났다.
- 작업 위치: 저장소 루트(`main`). 문서와 코드가 다르면 코드가 기준이다.
- 커밋·푸시는 사용자가 위임했다. 커밋 메시지에 AI 서명을 넣지 않는다. 릴리즈는 사용자가 따로 지시할 때만 한다.

## 착수 블록 — 이번 세션의 지시 전부

1. `git status` 로 확인한다. 미추적 `docs/internal/TREE_ROOM_LOSS_ANALYSIS.md` 는 다른 작업의 것 — 건드리지 않는다. 미추적 `e2e/uiux-sweep.spec.ts` 는 **조사용 일회성 스펙**이다(커밋하지 않는다, 일이 다 끝나면 지운다 — §3).
2. 먼저 읽는다: `docs/internal/UIUX_SWEEP_SRS.md`(요구·검증·사용자 결정 D-UXS-1~7 전부), `docs/internal/UIUX_SWEEP_FINDINGS.md`(결함 목록·판정), `e2e/uiux-sweep-fix.spec.ts`(커밋된 회귀 시험 — 묶음마다 describe 하나).
3. 남은 일을 **이 순서로** 한다. 묶음마다 SDD/TDD: 시험을 쓰고 → 고치기 전 코드에서 실패(RED)를 확인하고 → 고치고 → 통과 → 커밋.
   1. **U5 — 데스크톱 편집기 한글 조합 깨짐** (FR-UXS-45, V-UXS-45). 증상(D-UXS-7): 자모가 떨어지거나('ㅎㅏㄴ') 앞 글자가 두 번 들어간다. 시점은 모른다. **재현부터** — 원인을 모른 채 고치지 않는다(§2.1).
   2. **U1 — 모바일 편집기 선택** (FR-UXS-43·44, V-UXS-43·44, mobile-touch 프로젝트 `*-touch.spec.ts`). 증상(D-UXS-6): 길게 눌러도 선택 안 됨 · 손잡이를 끌면 범위가 튐 · 탭한 자리에 커서가 안 감. 재현부터(§2.2).
   3. **묶음 D — 네이티브 런처** (FR-UXS-50~56, V-UXS-50~56). 결함 D1~D8 은 FINDINGS §2 묶음 D. 화면 확인 방법은 §2.3.
   4. **레이아웃 기준선 갱신** — 의도한 변경이다(§2.4). darwin 은 로컬에서 쓰고, linux·win32 는 CI 아티팩트로 합친다.
   5. 게이트 전부(§5) → **푸시** → CI(verify·e2e·win-diag) 세 OS 초록 확인(`gh run watch <id> --interval 60`).
   6. 조사 스펙으로 전 화면을 한 번 더 찍어(ko·en·GitHub Light) 새 결함이 없는지 보고, `e2e/uiux-sweep.spec.ts` 를 지운다. 사용자에게 끝을 보고한다(문서·코드 어긋남 목록 포함, §6).

## 1. 지금 상태 — 끝난 것

| 커밋 | 내용 |
|---|---|
| 78162deb | 묶음 A(FR-UXS-1·2: `html:lang(ko) body{word-break:keep-all;overflow-wrap:break-word}`, 안내문 `**`→`<b>` + `data-i18n-html`) + U2~U4(키바 지우기 아이콘 `trash`→`trash-2`, 매크로 수정 `keybarEditMacro`·연필 아이콘 `pencil` 추가(ICON_SET_SRS 표·icon-set.test 갱신), 초기화는 확인창 뒤 매크로까지 지움(FR-UXF-95 개정)). SRS·FINDINGS 첫 커밋 |
| cc9a57f4 | 묶음 B(FR-UXS-10~16): diff 도구 줄 컨테이너 질의(뷰 < 760px 면 ⋯ 로 접음), 충돌 조작 바 `flex-wrap`, `#add-group{flex:0 0 auto}`, 워크트리·서브모듈 빈 안내를 목록 앞 + `ui-empty`, Run 머리 i18n(`runs.state`·`runs.isolation`)·목적 툴팁, Claude 자동 전환 격자 |
| 51ad21df | 묶음 C(FR-UXS-20~22): 모바일에서 `#agents-handle.open` 이 흐름에 서서 6px 넘치던 것, 모바일 테마 미리보기를 목록 아래로, 모바일 입력 `text-overflow:ellipsis` |
| c7196a51 | 묶음 E(FR-UXS-30~37): 채팅 말풍선(내 글 오른쪽, 최대 폭 = 칸, `.chat-log` 세로 flex, FR-CUX-4 폐기), 모바일 참가자 시트(`.chat-people-btn`·`.chat-people-close`·EscapeStack), 목적 툴팁 |

- 판정으로 결함이 아니게 된 것: B3(탭 줄은 이미 스크롤+흐림), B7 측정(오탐 — 정렬만 다듬음), E5(조사 스펙이 답장 단추를 눌렀음). FINDINGS 에 적었다.
- **아직 푸시하지 않았다.** 로컬 커밋 넷이 origin/main 보다 앞서 있다. 레이아웃 기준선이 바뀌므로 기준선 갱신과 함께 푸시한다(§2.4).
- 묶음마다 `make lint`·`make typecheck`·`npm run unit`(2106 통과)·`check-e2e-waits`·`check-e2e-private` 는 첫 묶음 때 돌려 초록이었다. 이후 묶음은 해당 e2e 와 기존 채팅 e2e(15건)만 돌렸다 — 푸시 전 게이트 전부를 다시 돈다.

## 2. 남은 일의 단서 (1판 세션이 조사한 것)

### 2.1 U5 한글 조합
- 편집기 키 처리(`web/js/ui/file-editor-keys.js`·`web/js/ui/input-binding.js`)는 수식키 조합만 잡는다. `isComposing` 검사는 없지만 조합 키를 직접 막지도 않는다.
- 의심 경로: (1) `file-editor-keys.js` 의 `focusin` 처리기가 편집기 안 포커스마다 `this.ed._view.focus()` 를 부른다, (2) 저장 응답·파일 감시(`core/editor-watch.js`·`editor-sync.js`)가 조합 중 문서를 다시 적재, (3) dirty-diff·LSP 표시 갱신 dispatch, (4) `drawSelection`(`ui/cm-setup.js:102`).
- 재현 수단: CDP `Input.imeSetComposition`(`page.context().newCDPSession(page)`) → `Input.insertText`. 편집기 열기는 `e2e/fixtures.ts` 의 `enterDocRoot`·`openDocFile`, 문서 읽기는 `edT.text(edT.of(v))`(`e2e/editor.ts`). 터미널 쪽 IME 시험(`e2e/ime-order.spec.ts`·`mobile-tui-input.spec.ts`)이 이벤트 순서를 짜는 예다.
- 먼저 아무 방해 없는 조합이 되는지 보고, 그다음 조합 도중 저장·바깥 파일 변경·포커스 이동을 일으켜 본다. 재현이 안 되면 사용자에게 OS·브라우저·IME(macOS 기본/구름 등)와 재현 절차를 한 번에 하나씩 묻는다.

### 2.2 U1 모바일 편집기 선택
- 전역 `body{user-select:none}`, 예외 목록에 `.cm-editor` 가 있다(`web/style.css` 266~281). `style-mobile.css:51` 의 `body.mobile .tp{touch-action:none}` 이 편집기를 덮는지 먼저 본다. 모바일에서 편집기 위 터치 처리(길게 누르기 메뉴 `mobile-sheets.js` `_initLongPress`)가 길게 누르기를 가로채는지도 본다.
- Playwright 터치는 `mobile-touch` 프로젝트(Pixel 7, `hasTouch`)에서만 된다. 길게 누르기·끌기는 CDP `Input.dispatchTouchEvent` 로 짠다.

### 2.3 묶음 D 런처 — 화면 보는 법(1판이 실제로 쓴 방법)
- eframe `EFRAME_SCREENSHOT_TO` 는 이 환경에서 **0바이트**를 낸다(첫 프레임 창 크기 0). 대신: 임시 예제 `rust/crates/ctl/gui/examples/sweep.rs`(`fn main(){std::process::exit(otter_ctl_gui::run())}`) + `app.rs` 임시 패치(`GuiApp::new` 끝에서 환경변수 `SWEEP_ACTION=<n>`→`open_tool(ActionId::ALL[n])`, `SWEEP_DRAWER`→`drawer_open=true`, `SWEEP_LOCALE`→`locale`, `run()` 의 `with_inner_size` 를 `SWEEP_SIZE=WxH` 로, `persist_window:false`)를 하고 `cargo build -p otter-ctl-gui --example sweep`.
- 창을 찍는 법: JXA 로 창 번호를 찾고(`CGWindowListCopyWindowInfo`, 소유자 이름 `sweep`, layer 0) `screencapture -x -o -l<id> out.png`, 끝나면 `pkill -f target/debug/examples/sweep`. **임시 패치는 반드시 되돌린다**(`git checkout -- rust/crates/ctl/gui/Cargo.toml rust/crates/ctl/gui/src/app.rs`, 예제 폴더 삭제).
- 1판 스크린숏은 `/tmp/otter-uiux-sweep/gui/`(남아 있으면 참고). 결함 자리: 홈 토글 행(`app.rs` `home`·`options_menu`), 폼 이름 칸 `LABEL_WIDTH: f32 = 80.0`·`SHORT_FIELD_WIDTH 120`(`app.rs` 상단 상수, `form_section`·`path_field`·`common_section`), 체크박스 설명 줄바꿈 없음, 검증 오류가 CLI 의 한국어 문구(백업·복원), 명령 미리보기 줄바꿈.
- 순수 계산(이름 칸 폭 등)을 함수로 빼서 `rust/crates/ctl/gui/src/tests/` 에 단위 시험을 둔다(V-UXS-50~56). 화면은 위 방법으로 ko·en × 480·440 을 다시 찍어 눈으로 확인한다.

### 2.4 레이아웃 기준선 (V-LAY-1)
- 묶음 A 뒤 로컬 대조: 값 차이 0, **새 키만 생김**(키바 확인창·취소 단추 등) → 드리프트 80 > 기준 40 으로 진다. 묶음 B·C·E 도 새 키·값 변경을 만들었을 것이다.
- 갱신: `LAYOUT_BASELINE=write npx playwright test e2e/ui-layout-defaults.spec.ts --project chromium -g "V-LAY-1 "` 로 darwin 을 쓰고, `docs/internal/UI_LAYOUT_DEFAULTS_SRS.md` §9 의 `드리프트:` 줄을 확인한다. 푸시 뒤 linux·win32 는 CI 실패 아티팩트의 `test-results/ui-layout.<판>.json` 을 **새 값 ∪ 옛 기준선에만 있는 키**(단, 옛 기준선에만 있는 키 가운데 스펙의 `EXPECTED_DIFF` 면제 패턴에 걸리는 것은 버린다 — 남기면 이름이 바뀐 새 키와 함께 면제 수가 늘어 게이트 40 을 넘는다, 0d0065a6) 로 합쳐 커밋한다.

## 3. 조사용 스펙 `e2e/uiux-sweep.spec.ts` (커밋하지 않음)
- 묶음 S1~S7(데스크톱), M1~M4(모바일). 결과는 `/tmp/otter-uiux-sweep/<ko|en|ko-GitHubLight>/<화면>@<폭>.png` 와 `findings.jsonl`(측정: offscreen·clip-no-ellipsis·ellipsis·spill·wrap·ko-midword-break·overlap).
- 실행: `SWEEP_LOCALE=en SWEEP_THEME='GitHub Light' E2E_PORT_BASE=62500 npx playwright test e2e/uiux-sweep.spec.ts --project chromium --retries 0 --reporter line --workers 1 --output /tmp/pw-out-x`. 한 회차 약 1.2분.

## 4. 값을 치르고 배운 것

- **Playwright 를 다시 돌리면 `test-results/` 가 지워진다.** 조사 산출물은 `/tmp` 에 둔다. `--output` 도 `/tmp` 로.
- **e2e 회차를 동시에 둘 이상 돌리지 않는다.** 서버 빌드가 겹치고(ENOENT) 전역 정리가 다른 회차의 데몬을 치워 `otterServer` 가 null 이 된다. 차례대로 돈다.
- RED 확인은 `git stash push -- web/` → 시험 → `git stash pop`. 서버 바이너리가 웹 자산을 품으므로 global-setup 이 다시 빌드한다(한 회차 2분 안팎).
- 아이콘 이름 검사(TC-ICN-6)는 `icon:'이름'` 글자만 본다 — 이름을 변수로 넘기면 빠진다(U2 가 그렇게 숨었다). 아이콘 이름은 상수 객체(예: `KEYBAR_ROW_ICON`)에 두고 `ICON_CONSTS` 에 더한다.
- 컨테이너 질의 안의 규칙은 키트의 `label.ui-btn` 등과 특이도 싸움에서 질 수 있다 — 조상 클래스를 한 번 더 붙인다(`.git-diff-bar :is(...)`).
- 모바일 설정 탭은 설정 묶음이 늦게 실려 첫 클릭이 먹지 않을 수 있다 — `toPass` 로 다시 누르고 `#panel-<탭>` 이 보이는지 본다.
- 판정식으로 커밋을 걸 때 정규식을 좁게 쓰지 않는다(묶음 E 에서 '4 failed' 를 놓쳤다).

### 4.1 CI 초록 작업에서 넘어온 것 (1판 §4)
- **e2e 경로는 `osenv` 로만**(`appJoin`·`cssPath`·`TMP`·`realPath`), 셸 명령은 `nodeScriptCmd`. Windows 도구 셸은 pwsh 다.
- **편집기 높이를 재는 시험은 LSP 설치 제안 띠를 뺀다**(`/api/lsp/status` → `{servers: []}`). 띠가 서면 `.cm-editor` 가 그 높이만큼 내려가고 줄어든다(CI 에서 638→603). UI 조사 때도 띠가 있는 상태·없는 상태를 둘 다 본다 — 띠 자체가 조사 대상이다.
- **서버에 묻는 메뉴**는 답이 50ms 넘게 늦으면 '확인하는 중…' 으로 먼저 그리고 다시 그린다(SERVER_DRIVEN_ACTIONS_SRS FR-SDA-5). 메뉴 스크린숏은 답이 온 뒤에 찍는다(`fixtures.openRowMenu` 가 기다린다).
- **레이아웃 기준선**: `ui-layout-defaults` 는 지금 값을 `test-results/ui-layout.<판>.json` 에 남긴다. linux·win32 기준선은 CI 아티팩트에서 받아 **새 값 ∪ 옛 기준선에만 있는 키**(단, 옛 기준선에만 있는 키 가운데 스펙의 `EXPECTED_DIFF` 면제 패턴에 걸리는 것은 버린다 — 남기면 이름이 바뀐 새 키와 함께 면제 수가 늘어 게이트 40 을 넘는다, 0d0065a6) 로 합친다. darwin 은 로컬에서 `WRITE` 로 뜬다(스펙 안의 방법을 본다). 의도한 UI 변경이면 세 판을 다 갱신한다.
- 감시는 등록 순간부터의 변경만 알린다(FR-ELR-66 개정). 실패 메시지에 진단값을 실으면 한 회차로 원인이 갈린다.
- CI 대기는 `gh run watch <id> --interval 60`. e2e 한 회차 약 23분.
- `gh run rerun` 은 관리자 권한이 없어 못 한다 — 흔들림으로 릴리즈 게이트가 멈추면 사용자에게 다시 돌려 달라고 한다.

## 5. 변하지 않는 규약
- CLAUDE.md: 중·대 규모는 인터뷰 → SRS(IEEE 29148) → 시험 → 구현. 결정이 갈리면 질문은 한 번에 하나, 권장 답과 함께. 동작이 바뀌면 이전/새/이유를 기록한다.
- 화면은 키트(`UIKit`)와 디자인 토큰을 쓴다. 색·간격을 하드코딩하지 않는다. 툴팁은 영어(FR-TIP-2), 화면 글자는 i18n 카탈로그(`web/js/i18n/ko.js`·`en.js`).
- 게이트: `make gates`(로컬 `check-server-target.sh` 하나는 다른 작업 때문에 진다 — CI 에는 없다), `make lint`, `make typecheck`, `npm run unit`, `node scripts/check-e2e-waits.mjs`, `scripts/check-e2e-private.sh`, Rust 는 `cargo fmt --all --check`·clippy.


## 5. 변하지 않는 규약
- CLAUDE.md: 중·대 규모는 인터뷰 → SRS(IEEE 29148) → 시험 → 구현. 결정이 갈리면 질문은 한 번에 하나, 권장 답과 함께. 동작이 바뀌면 이전/새/이유를 기록한다.
- 화면은 키트(`UIKit`)와 디자인 토큰을 쓴다. 색·간격을 하드코딩하지 않는다. 툴팁은 영어(FR-TIP-2), 화면 글자는 i18n 카탈로그(`web/js/i18n/ko.js`·`en.js`).
- 게이트: `make gates`(로컬 `check-server-target.sh` 하나는 다른 작업 때문에 진다 — CI 에는 없다), `make lint`, `make typecheck`, `npm run unit`, `node scripts/check-e2e-waits.mjs`, `scripts/check-e2e-private.sh`, Rust 는 `cargo fmt --all --check`·clippy.


## 6. 보고해 둘 것 (작업이 끝나면 사용자에게)

- 1판 §6 에서 이어짐: 로컬 `make gates` 의 `scripts/check-server-target.sh` 가 `rust/crates/ctl/gui/src/launcher.rs:156` 에서 진다(커밋 729865ed). CI 에는 없는 검사다.
- 문서·코드 어긋남(1판 세션이 본 것): `ISSUE_TREE_CHAT_SRS` FR-CUX-4 는 폐기로 표시했다. `UX_AUDIT_FIX_SRS` FR-UXF-95 본문은 아직 옛 동작(매크로 남김)을 적고 있다 — UIUX_SWEEP_SRS §5 변경 기록이 개정을 적었다. 사용자가 고르면 FR-UXF-95 본문에도 개정 표시를 단다.
