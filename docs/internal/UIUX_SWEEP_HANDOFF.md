# UI/UX 전수 조사·개선 — 착수 문서 (1판)

- 작성: 2026-12-01. CI 초록 작업을 끝낸 세션(CI-초록-4)이 새 일을 넘긴다.
- 작업 위치: 저장소 루트(`main`). 문서와 코드가 다르면 코드가 기준이다.
- 커밋·푸시는 사용자가 위임했다("알아서 커밋 푸시해", 2026-11-30). 커밋 메시지에 AI 서명을 넣지 않는다. 릴리즈는 사용자가 따로 지시할 때만 한다.

## 착수 블록 — 이번 세션의 지시 전부

사용자 지시(원문): *"ui/ux 를 데스크탑이든 모바일이든 별로인 부분을 전수 조사하고 해당 uiux 개선을 할거야. 실제로 사용하는 프로그램이기 때문에 제대로 확인해서 개행이라던지, overflow 라던지, 꼼꼼히 확인해야해. 모든 gui 화면에 대해서 진행해."*

1. `git status` 로 확인한다. `docs/internal/TREE_ROOM_LOSS_ANALYSIS.md` 는 다른 작업의 미추적 파일이다. 건드리지 않는다.
2. **범위를 먼저 확정한다(사용자에게 한 번 묻는다).** "모든 GUI 화면" 에는 둘이 있다.
   - **웹 GUI** (`web/`, 브라우저 앱) — 데스크톱 폭과 모바일 폭(모바일 화면은 따로 있다: `style-mobile.css`, `MOBILE_UX_OVERHAUL_SRS`). 이것이 본체다.
   - **네이티브 런처** (`rust/crates/ctl/gui`, egui — `GUI_APP_SRS`·`GUI_APP_HANDOFF`). 권장: 포함한다. 화면 수가 적다.
   권장 답과 함께 묻고, 답을 받은 뒤 진행한다.
3. **화면 목록(인벤토리)부터 만든다.** 화면 × 상태 × 폭 표다. 빠뜨리지 않는 것이 이 일의 핵심이다 — §2 의 출처로 센다.
4. **실제로 띄워서 본다.** 코드만 읽고 판정하지 않는다. 화면마다 스크린숏을 찍고 눈으로 본다(§3 방법). 결함은 표에 적는다: 화면 · 폭 · 재현 절차 · 증상(스크린숏 경로) · 심각도.
5. 결함을 묶음으로 나눠 사용자에게 보인 뒤 고친다. 이 일은 중·대 규모다 — 인터뷰 → SRS(IEEE 29148, 묶음마다 또는 한 장) → 시험 → 구현. 시각 결함은 **e2e 로 먼저 재현**(오버플로·줄바꿈은 DOM 측정으로 단정할 수 있다)한 뒤 고친다.
6. 고친 것은 모아서 커밋·푸시하고 CI(verify·e2e·win-diag)가 세 OS 에서 초록인지 본다. 레이아웃 기준선(`e2e/baseline/ui-layout.*.json`)이 바뀌면 의도한 변경으로 갱신한다(§4).

## 1. 지금 상태
- **v2.0.1 발행 완료**(2026-11-30, 태그 v2.0.1, 바이너리 5종·서명). v2.0.0 태그는 게이트에서 멈춰 배포되지 않았다.
- 마지막 코드 커밋 bb543ec0. 그 커밋의 상시 CI(verify·e2e·win-diag)가 세 OS 모두 초록이었다.
- CI 초록 작업은 끝났다(`CI_GREEN_HANDOFF.md` 5판 + 그 뒤 커밋들: eda4eee5 git signature 작업 표식, 887ed5da W4, 81b37906 서버에 묻는 메뉴 대기, 65e21e3d SR8, bb543ec0 GUI 설정 감시).

## 2. 화면 목록의 출처 (빠짐 없이 세기 위해)
- 웹 화면 코드: `web/js/` (core·ui·git·…), CSS 는 `web/style-*.css` 23장 — 파일 하나가 대체로 화면 하나다(`style-git*.css`·`style-chat.css`·`style-run-view.css`·`style-modal.css`·`style-mobile.css`·`style-status.css`·`style-sidebar.css`·`style-activity.css`·`style-editor*.css`·`style-docrender.css` …).
- 레이아웃 스냅숏 시험이 이미 화면을 돈다: `e2e/ui-layout-defaults.spec.ts`(키 2,700여 개 — 키 이름이 곧 화면·요소 목록이다. `e2e/baseline/ui-layout.darwin.json` 의 키 접두를 세면 화면 목록이 나온다).
- 툴팁 시험이 모든 버튼·모달·조건부 표면을 돈다: `e2e/tooltips.spec.ts`(묶음 A~C — 모달·옵션 다이얼로그·hunk 툴바 등을 **띄우는 법**이 거기 있다).
- 기존 UX 문서(겹치는 결정을 다시 하지 않게 먼저 훑는다): `UX_AUDIT_FIX_SRS`, `UIUX_OVERHAUL_SRS`, `UI_POLISH_SRS`, `WEB_GUI_UNSLOP_SRS`, `MOBILE_UX_OVERHAUL_SRS`, `UX_BATCH5·11~14_SRS`, `UX_REMAINING_2026-11-20.md`(남은 UX 목록 — 먼저 본다), `DESIGN_TOKENS_SRS`(간격 8단계 2·4·6·8·10·12·16·24px), `UI_KIT_SRS`·`KIT_COMPONENTS_SRS`(키트 — 화면이 직접 만들지 않고 키트를 쓴다), `PANEL_*_SRS`, `docs/internal/design/`.
- 네이티브 런처: `GUI_APP_SRS`, `rust/crates/ctl/gui/src`.

## 3. 띄워서 보는 법
- e2e 인프라를 그대로 쓴다: 서버는 워커 픽스처가 띄운다(`playwright.config.ts`, `e2e/global-setup.ts` 가 release 빌드). 단일 스펙: `E2E_PORT_BASE=62500 npx playwright test e2e/<spec> --project chromium --retries 0 --reporter line`. 데스크톱 기본 뷰포트 1280×720, 모바일은 `mobile-touch` 프로젝트(Pixel 7).
- 조사용 스크립트는 일회성 스펙으로 만들어 `page.screenshot` 을 `test-results/` 에 남기고 `Read` 로 본다(한 번에 8장까지 보인다). 폭을 여럿 본다: 1280·1024·768(데스크톱), 390·360(모바일), 그리고 좁은 패널(목록·작업 패널을 끝까지 줄인 상태).
- 기계로 먼저 걸러 낸다: 모든 보이는 요소에서 `scrollWidth > clientWidth`(가로 넘침), 잘린 글자(`text-overflow` 없이 넘침), 한 줄이어야 할 단추·탭의 줄바꿈(높이가 한 줄 높이의 1.5배 초과), 겹침(형제 상자 교차), 뷰포트 밖 요소. 그 목록을 화면별로 모은 뒤 눈으로 확인한다.
- 테마 둘 이상(기본 Tokyo Night·GitHub Light)과 한국어·영어 둘 다 본다 — 영어 문구가 더 길어 넘치는 자리가 다르다.
- 앱 내부 접근은 `app.testing.<이름>` 계약만 쓴다(`scripts/check-e2e-private.sh`). 고정 대기는 게이트(`node scripts/check-e2e-waits.mjs`)에 걸린다 — 근거 주석 없이 `waitForTimeout` 을 쓰지 않는다.
- 브라우저로 사람처럼 볼 때는 `ego-browser` 스킬, 개발 서버로 볼 때는 `run` 스킬도 있다. 사용자에게 화면을 보일 때는 `otterctl open-url`.

## 4. 값을 치르고 배운 것 (CI 초록 작업에서)
- **e2e 경로는 `osenv` 로만**(`appJoin`·`cssPath`·`TMP`·`realPath`), 셸 명령은 `nodeScriptCmd`. Windows 도구 셸은 pwsh 다.
- **편집기 높이를 재는 시험은 LSP 설치 제안 띠를 뺀다**(`/api/lsp/status` → `{servers: []}`). 띠가 서면 `.cm-editor` 가 그 높이만큼 내려가고 줄어든다(CI 에서 638→603). UI 조사 때도 띠가 있는 상태·없는 상태를 둘 다 본다 — 띠 자체가 조사 대상이다.
- **서버에 묻는 메뉴**는 답이 50ms 넘게 늦으면 '확인하는 중…' 으로 먼저 그리고 다시 그린다(SERVER_DRIVEN_ACTIONS_SRS FR-SDA-5). 메뉴 스크린숏은 답이 온 뒤에 찍는다(`fixtures.openRowMenu` 가 기다린다).
- **레이아웃 기준선**: `ui-layout-defaults` 는 지금 값을 `test-results/ui-layout.<판>.json` 에 남긴다. linux·win32 기준선은 CI 아티팩트에서 받아 **새 값 ∪ 옛 기준선에만 있는 키** 로 합친다. darwin 은 로컬에서 `WRITE` 로 뜬다(스펙 안의 방법을 본다). 의도한 UI 변경이면 세 판을 다 갱신한다.
- 감시는 등록 순간부터의 변경만 알린다(FR-ELR-66 개정). 실패 메시지에 진단값을 실으면 한 회차로 원인이 갈린다.
- CI 대기는 `gh run watch <id> --interval 60`. e2e 한 회차 약 23분.
- `gh run rerun` 은 관리자 권한이 없어 못 한다 — 흔들림으로 릴리즈 게이트가 멈추면 사용자에게 다시 돌려 달라고 한다.

## 5. 변하지 않는 규약
- CLAUDE.md: 중·대 규모는 인터뷰 → SRS(IEEE 29148) → 시험 → 구현. 결정이 갈리면 질문은 한 번에 하나, 권장 답과 함께. 동작이 바뀌면 이전/새/이유를 기록한다.
- 화면은 키트(`UIKit`)와 디자인 토큰을 쓴다. 색·간격을 하드코딩하지 않는다. 툴팁은 영어(FR-TIP-2), 화면 글자는 i18n 카탈로그(`web/js/i18n/ko.js`·`en.js`).
- 게이트: `make gates`(로컬 `check-server-target.sh` 하나는 다른 작업 때문에 진다 — CI 에는 없다), `make lint`, `make typecheck`, `npm run unit`, `node scripts/check-e2e-waits.mjs`, `scripts/check-e2e-private.sh`, Rust 는 `cargo fmt --all --check`·clippy.

## 6. 보고해 둔 것 (사용자 결정 대기 — CI 인계에서 이어짐)
- 로컬 `make gates` 의 `scripts/check-server-target.sh` 가 `rust/crates/ctl/gui/src/launcher.rs:156` 에서 진다(커밋 729865ed). CI 에는 없는 검사다.
