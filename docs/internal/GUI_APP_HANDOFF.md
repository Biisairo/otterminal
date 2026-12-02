# GUI 판 작업 인계 — 다음 세션 착수 문서

- 작성: 2026-11-29. GUI_APP_SRS 를 구현하던 세션이 맥락 한도로 넘긴다.
- 갱신: 2026-11-30. GUI 판 구현·런처 UI 를 `main` 에 병합했다(worktree·브랜치 `gui-app` 는 지웠다). 이어서 할 일은 §2 다.
- 작업 위치: 저장소 루트(`main`).
- 이 문서와 코드가 다르면 코드가 기준이다.

## 착수 블록 — 이번 세션의 지시 전부 (2026-11-30 판)

1. 이 문서를 끝까지 읽는다. §2.0 을 하려면 `docs/internal/GUI_APP_SRS.md` §3.11(브랜드 그림)과 웹 디자인 토큰(`web/style.css` `:root`, `web/style-kit.css` `.ui-empty`·`.ui-empty-center`)을 읽는다. §2.5 를 하려면 `docs/internal/OTP_HELPER_PORT_SRS.md` 전체를 읽는다.
2. `git status` 로 상태를 확인한다. `main` 이 깨끗해야 한다(직전 커밋 아래 착수 엔벨로프 참조). `docs/internal/TREE_ROOM_LOSS_ANALYSIS.md` 는 **다른 작업의 미추적 파일**이다 — 건드리지 않는다.
3. **첫 일: §2.0 웹 UI 수달 그림.** 규칙은 §2.0 에 확정돼 있다 — 다시 묻지 않는다. 순서: 짧은 SRS(IEEE 29148, `docs/internal/` 에 새 파일) → 시험(RED) → 구현 → 웹 시험·게이트(`scripts/check-*.mjs`, `web/js/test`) 통과.
4. 그다음 §2.2 → §2.3 → §2.4 → §2.5 순서로 한다.
5. **커밋 전에 반드시 사용자에게 확인을 받는다** (§3). 큰 일은 브랜치(또는 worktree)에서 하고, 끝나면 사용자 확인 뒤 병합한다.

## 1. 어디까지 왔나

| 항목 | 상태 | 근거 |
|---|---|---|
| GUI_APP_SRS | 커밋됨 | `7a0071b6` (이후 R-1 결과·crate 경로·FR-GUI-53 개정은 커밋 안 됨) |
| OTP_HELPER_PORT_SRS | 커밋됨 | `5a58f082` |
| `otter-ctl-gui` 순수 로직 | 구현·시험 통과 (커밋 안 됨) | `rust/crates/ctl/gui/src/{entry,settings,theme,seed,form,quote,ansi,lines,font,i18n,elevate,runner,stop,flow,watch}.rs` |
| egui 화면 | **런처**로 개정·구현 (I-11~13): 홈(배너·상태 칸·주 단추·도구 타일)·도구 화면·로그 서랍 | `app.rs`·`style.rs`·`fonts.rs`·`sys.rs` |
| 런처 상태·그림 | 구현·시험 통과 | `launcher.rs` (FR-GUI-21·27~29·100~105) |
| 글자 대비 파생 | 웹 `deriveContrastTokens` 와 55 벡터 일치 | `contrast.rs`, `testdata/contrast_vectors.json`, 생성기 `tools/gen_contrast_vectors.mjs` |
| 브랜드 SVG | `egui_extras`(svg) 로 `web/assets/brand` 를 그린다 | D-GUI-8, `DEPENDENCIES.md`, `deny.toml` 예외 |
| `gui` 액션·진입점 | 구현·시험 통과 | `ctl/cli/src/actions.rs`(`dispatch_gui`·`Launch`·`run_gui`), `options.rs`(`parse_gui`), `help.rs`(`usage_gui`), `cmd/otterminal/src/main.rs` |
| Windows 헬퍼 console 사본 (FR-GUI-16) | 구현·시험 통과 | `shared/runtime/src/pe.rs`, `install_with` |
| 내장 한글 글꼴 | 생성 완료 534KB | `ctl/gui/assets/NotoSansKR-Subset.ttf` + `NotoSansKR-OFL.txt`, 생성기 `ctl/gui/tools/gen_font_subset.py` |
| 테마색 벡터 | 웹과 54종 일치 | `ctl/gui/testdata/theme_color_vectors.json`, 생성기 `ctl/gui/tools/gen_theme_color_vectors.mjs` (2026-12-02 메인색 → 테마색) |

시험: `cargo test -p otter-ctl-gui`(84 내외 통과), `-p otter-ctl-cli`(224 통과, Go 골든 포함), `-p otter-shared-runtime`(전부 통과).

## 2. 남은 일 (순서대로)

### 2.0 웹 UI 에 수달 그림 넣기 (새 일, 사용자 결정 2026-11-30)
- 시안: 격리 인스턴스 화면에 그림을 덧입혀 찍었다(코드 변경 없음). 스펙(웹 UI SRS)을 먼저 쓰고 구현한다.
- 바탕: 공용 빈 화면 클래스 `.ui-empty-center`(`style-kit.css`)에 그림 자리를 둔다. 클래스별로 그림만 지정한다.
- 규칙(확정):
  - **메인 화면의 빈 자리**(빈 분할 칸 `.slot-empty-hint`, 편집기 `.ed-empty`, 채팅 창 `.chat-window-empty`)는 **`otter-04`(터미널 든 수달)** 로 통일.
  - **패널의 빈 자리**(Activity 에이전트 없음·백그라운드 도구 없음 `.ag-sec-empty`)는 **`otter-face`**.
  - 터미널 연결 끊김(`.tp-overlay` 의 `.tp-ov-title` 위)은 `otter-14-red` 48px.
  - 설정 ▸ 프로필 맨 위에 `otter-14` 아바타 + 기기 이름·#번호 카드.
  - **`otter-02`(글자 로고 배너)는 배너 자리에만 쓴다.** 빈 화면·아이콘·확인 창에 쓰지 않는다.
  - 일하는 화면(터미널·편집기 본문·Git 목록)과 목록 안 작은 "결과 없음" 줄에는 넣지 않는다.
- 아이디어(미결): 아바타 색을 기기 #번호에서 고르기 — 단 빨강·초록·노랑은 파비콘 상태색과 겹치니 피한다.

### 2.2 검사·게이트
1. `rust/scripts/cross-check.sh x86_64-pc-windows-msvc` 와 `x86_64-unknown-linux-gnu` — `sys.rs` 의 Windows 코드는 아직 한 번도 컴파일되지 않았다.
2. clippy 두 판(호스트)은 통과했다. `cargo deny` 라이선스는 `deny.toml` 예외(epaint_default_fonts·clipboard-win·error-code)로 통과. `DEPENDENCIES.md` 에 eframe·egui_extras·rfd 를 더했다.
   `cargo deny check advisories` 는 `curve25519-dalek 5.0.0`(AVX-512 권고)로 실패한다 — **main 에도 같은 판이라 GUI 와 무관**하다. 따로 올린다.
5. FR-GUI-8 게이트: CLI 판 `cargo tree -p otterminal -e normal` 에 eframe·egui·winit·rfd 가 없음을 검사하는 스크립트(`scripts/check-*.sh` 형식)와 `verify.yml` 연결.

### 2.3 빌드·배포 (FR-GUI-3~7·9)
- `scripts/build.sh --gui`: `--features gui`, Linux 는 `*-unknown-linux-gnu`, 산출물 이름 `-gui` 접미사.
- macOS: `Otterminal.app`(Info.plist: CFBundleExecutable·CFBundleIdentifier `com.otterminal.app`·CFBundleName·CFBundleShortVersionString·NSHighResolutionCapable) → `Otterminal-darwin-<arch>.app.zip`.
- Linux: `otterminal.desktop` 예시(Exec 인자 없음, Terminal=false).
- OFL 라이선스 파일을 산출물에 함께 넣는다.
- `.github/workflows/release.yml` 에 GUI 판 작업을 더한다. 기존 CLI 작업·정적 링크 검사는 그대로.

### 2.4 문서
- `README.md`·`docs/external/getting-started.md`·`docs/external/commands.md` 에 GUI 판과 `gui` 액션을 쓴다(ASD-STE100 완화 + fluent-korean).
- GUI_APP_SRS 정리: R-1 을 "조사 결과 낮음 — 헬퍼는 기동마다 재설치되고 내용 비교로 낡음을 보지 않는다(`runtime::install`·`paths.rs:148`)" 로 고치고, FR-GUI-23 미리보기가 실제 실행 파일 전체 경로를 쓰는 것을 반영한다.
- GUI 문구 표의 `font.missing` 키는 쓰이지 않는다(I-9 로 내장 글꼴이 대신한다) — 지운다.

### 2.5 OTP 도우미 이식 (`OTP_HELPER_PORT_SRS` 전체)
- Spec → Test(RED) → Code 순서. TC-OHP-1~12.
- Windows 현재 사용자 SID 조회는 지금 `ctl/gui/src/sys.rs` 의 `win::current_user_sid` 에 있다. privhelper 도 필요하므로 `otter-shared-platform` 으로 옮기고 GUI 가 그것을 쓰게 한다.
- `privhelper::SUPPORTED` 는 이미 `pub` 로 내보냈다(GUI 가 본다). 이식이 끝나면 세 OS 에서 true.
- GUI 는 이미 `otp install|uninstall --for-uid <n>`(unix) / `--for-sid <SID> --hold`(Windows) 를 넘긴다(`elevate::installer_args`). privhelper 쪽이 이 인자를 받게 구현한다.

## 3. 변하지 않는 규약

- **커밋**: CLAUDE.md "커밋은 사용자 확인 후에만". 커밋 메시지에 AI 서명 금지.
- SDD+TDD: 중·대 규모는 스펙 → 시험(RED 확인) → 구현.
- 상수 하드코딩 금지, 이름 있는 상수로.
- 심볼 탐색은 LSP → Serena → grep. (이 세션에서는 rust-analyzer 가 재시작 한도를 넘겨 죽어 있었다.)
- 새 외부 crate 는 `rust/DEPENDENCIES.md` 와 루트 `Cargo.toml` 을 같은 커밋에서.
- 프로세스 축 게이트 `scripts/check-pkg-axis.sh`: `ctl/gui → domain/git/core` 예외를 근거와 함께 등록해 두었다.
- 결정 표를 바꾸면 `cargo run -q --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions` 로 `decisions.md` 를 다시 만든다.

## 4. 유효한 사용자 결정

GUI_APP_SRS §1.5 I-1~I-10, OTP_HELPER_PORT_SRS §1.5 I-1~I-2 가 전부다. 그 뒤에 더해진 것:
- Q-1 앱 아이콘: 이번 범위에서 뺀다.
- 2026-11-29: **`--foreground` 서버만 GUI 를 닫으면 함께 정지한다. 그 밖의 실행(일반 액션·`start` 배경 서버·권한 상승)은 GUI 를 닫아도 계속 돈다.** 닫기 확인 창은 서버 콘솔이 돌 때만 뜬다 (FR-GUI-53 개정, `app.rs` 반영됨).
- 2026-11-29: UI 는 `/unslop` 을 반복해 otterminal 톤에 맞춘다.

## 5. 값을 치르고 배운 것

- **egui 0.37 API**: `App::update` 가 아니라 `App::ui(&mut self, ui: &mut egui::Ui, frame)`. 패널은 `egui::Panel::left/right/top/bottom(id).show(ui, …)`(`SidePanel` 아님, `show_inside` 는 deprecated). `Id::new` deprecated → `Id::unique`. `ctx.set_visuals_of(Theme, v)` 로 다크·라이트 둘 다에 같은 값을 넣어야 시스템 테마 전환에 덮이지 않는다. 확인은 `~/.cargo/registry/src/*/egui-0.37.0/src` 를 직접 읽는다.
- egui 는 crate 의존이 아니라 `use eframe::egui;` 로 쓴다.
- 테마 이름은 JS 원문에 유니코드 이스케이프(백슬래시 u + 4자리 hex)로 적힌 것이 있다(Cobalt²) — `theme::unescape_js` 가 푼다.
- Python `euc_kr` 코덱은 KS X 1001 밖 음절도 8바이트 조합형으로 인코딩한다 — 2바이트만 골라야 2,350자다.
- Windows `new_group`(Job Object)을 쓰면 `start` 가 띄운 배경 서버까지 GUI 와 함께 죽는다 — 실행기는 그룹을 쓰지 않고 pid 로만 끝낸다.
- Go 골든 시험(`ctl/cli/src/tests/golden.rs`)은 도움말을 바이트 비교한다. Go 이후 액션은 `POST_GO_ACTIONS` 로 빼고 비교한다.
- 웹 settings: `themeFollowSystem` 이 켜지면 `customTheme` 은 무시된다. 라이트 슬롯 대체는 `GitHub Light`.
- 셸에서 `cd rust` 를 쓰면 세션 작업 디렉터리가 바뀐다 — `.cwd()` 로 실행할 것.
- (2026-11-30) **GUI 화면 확인**: 검증용 `screenshot-check` feature 는 지웠다. 다시 필요하면 `otter-ctl-gui` 에 `screenshot-check = ["eframe/__screenshot"]` 를 잠시 더하고 `EFRAME_SCREENSHOT_TO=/tmp/x.png` 로 실행한다. **첫 프레임만** 찍히므로 확인 창·메뉴는 보이지 않는다. 상태는 `GuiApp::new` 의 `app.check_health()` 를 `app.status.health_done(Some(0))` 등으로 잠시 바꿔 찍는다.
- (2026-11-30) **웹 화면 시안·확인**: 사용 중인 서버(58146)에 붙지 않는다. 새 탭에서 `otterminal start --isolated --foreground` 로 격리 인스턴스를 띄우고(포트는 로그의 `127.0.0.1:<port>`), 저장소의 `node_modules/playwright` 로 찍는다. 끝나면 **격리 데몬(`otterminal d`, `OTTERMINAL_HOME=…/otterminal-iso-*`)이 남으니** `ps -E` 로 홈을 확인해 그것만 끝낸다. 지난 시안 스크립트·이미지는 `/tmp/otter-webmock/`(`art.js` 가 클래스별 그림 지정의 초안이다).
- (2026-11-30) 빈 분할 칸(`.slot-empty-hint`)은 칸을 늘려도 기존 창이 반복돼 실제로 띄우기 어렵다 — 시험은 DOM 단위로 한다.
- (2026-11-30) 연결 끊김 화면은 서버가 멈춘 뒤라 `assets/` 그림을 못 받는다 — 구현할 때 그 그림은 **미리 읽어 둔 것**(인라인·data URI·선로딩)이어야 한다.
- (2026-11-30) egui `Label` 에 `wrap_mode(Wrap)` 를 주면 LayoutJob 의 `wrap.max_width` 가 덮인다 — 폭을 정한 sub-ui(`allocate_ui`) 안에 넣는다. `UiBuilder::max_rect` 로 겹쳐 그리면 부모 커서가 움직인다 — 겹쳐 그리기는 painter + `ui.interact`.
- (2026-11-30) `cargo deny check advisories` 는 `curve25519-dalek 5.0.0` 권고로 실패한다(main 기존 상태). GUI 와 무관하니 따로 다룬다.
