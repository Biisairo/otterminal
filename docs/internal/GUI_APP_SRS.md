# SRS: GUI 앱 — 옵션 선택 창으로 실행하는 GUI 판 — IEEE 29148

> **문서 상태**: 승인·구현중
> **남은 것**: 문서 정리(GUI_APP_HANDOFF §2.4 의 commands.md·getting-started.md, R-1·FR-GUI-23 반영). 빌드·배포(FR-GUI-3~7·9)는 2026-12-01 에 `scripts/lib/gui-dist.sh`·`build.sh --gui`·`release.yml` 로 들어갔다(TC-GUI-26~30). FR-GUI-8 은 `scripts/check-gui-deps.sh`, 교차 검사는 `check-cross.sh` 가 맡는다
> **작성**: 2026-11-29
> **짝 문서**: [`OTP_HELPER_PORT_SRS`](./OTP_HELPER_PORT_SRS.md) — OTP 도우미의 Linux·Windows 이식. 이 문서의 FR-GUI-60~66 이 그 문서의 설치 인터페이스를 쓴다.

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)

접수한 요구는 다음과 같다.

> 실행을 app, gui 로 하기
> - 실행을 현재처럼 cli 가 아니라 app 으로 만들고 실행 시 옵션 선택 창이 나오게 하여 옵션 선택 후 실행할 수 있도록 하기
> - gui 는 egui 사용
> - gui 테마는 설정 된 터미널 테마 따라가기
> - 그 외에 원래 cli 로 가능한 명령어들 전부 gui 로 넣기
> - cli 실행 및 cli 커맨드 이용은 완전히 막으면안됨. gui 가 없는 환경도 고려.

이 문서는 위 요구를 **GUI 판**이라는 새 배포 형태로 정의한다. GUI 판은 지금 CLI 의 모든 동작을 그대로 지니고, 인자 없이 실행하면 egui 옵션 선택 창을 띄운다.

### 1.2 범위 (Scope)

**포함**

| 묶음 | 내용 |
|---|---|
| **B** 빌드·배포 | Cargo feature `gui`, GUI 판 산출물, macOS `.app`, Linux `.desktop` 예시, 릴리스 CI |
| **E** 진입 | 인자 없음 → GUI, 디스플레이 판정, `gui` 액션, Windows 콘솔 처리 |
| **U** 화면 | 런처 홈·도구 화면·로그 서랍, 위험 액션 확인 |
| **S** 브랜드 그림 | 수달 SVG 의 자리와 상태별 그림 |
| **R** 실행 | 자식 프로세스 실행, 출력 표시, `start --foreground` 서버 콘솔과 정지 |
| **P** 권한 상승 | `otp install`·`uninstall` 의 OS 관리자 암호 창 |
| **T** 테마 | 웹 UI 와 같은 규칙으로 테마 해석, 설정 변경의 실시간 반영 |
| **F** 글꼴 | OS 한글 글꼴 탐색, 없을 때 내장 글꼴 |
| **L** 언어 | `locale` 을 따르는 한국어·영어 GUI 문구 |

**미포함**: §6 비목표. 특히 CLI 출력 번역, OTP 도우미 자체의 이식(짝 문서 소관), 자동 업데이트는 하지 않는다.

### 1.3 정의 (Definitions)

| 용어 | 정의 |
|---|---|
| **CLI 판** | 지금 배포하는 바이너리. `gui` feature 없이 빌드한다. Linux 는 musl 정적 링크다 |
| **GUI 판** | `gui` feature 를 켜고 빌드한 바이너리. CLI 판의 모든 동작에 GUI 를 더한다. Linux 는 glibc 동적 링크다 |
| **액션** | `rust/crates/ctl/cli/src/actions.rs` 의 액션 표 한 행. `otterminal <액션>` 의 첫 인자다 |
| **옵션 폼** | 한 액션의 옵션을 입력하는 GUI 영역. 입력값은 CLI 인자 목록으로 바뀐다 |
| **출력 패널** | 자식 프로세스의 stdout·stderr 를 보여 주는 GUI 영역 |
| **서버 콘솔** | `start --foreground` 로 띄운 서버의 출력을 보여 주는 터미널 모양의 GUI 영역 |
| **디스플레이** | GUI 창을 띄울 수 있는 화면 세션. 판정 규칙은 FR-GUI-11 이다 |
| **적용 테마** | 설정에서 해석해 메인색 변환까지 거친 테마. 웹의 `getAppliedTheme()` 결과와 같다 |
| **홈** | `OTTERMINAL_HOME`. 기본은 `~/.otterminal` 이다 |

### 1.4 참조 (References)

- `rust/crates/cmd/otterminal/src/main.rs` — 실행 파일 진입점(헬퍼·데몬·CLI 분기)
- `rust/crates/ctl/cli/src/actions.rs` — 액션 표와 `dispatch`
- `rust/crates/ctl/cli/src/help.rs`, `options.rs` — 액션별 옵션의 원천
- `web/js/ui/themes.js`, `web/js/ui/themes-catalog.js` — 내장 테마 54종
- `web/js/core/theme-vars.js` — `sanitizeCustomTheme`, `seedTheme`
- `web/js/core/contrast.js` — OKLCH 변환(`oklchOf`, `hexOfOklch`)
- `web/js/core/settings-theme.js` — 시스템 테마 추종 규칙
- `web/js/core/i18n.js` — `I18N_DEFAULT='ko'`, `resolve`
- `rust/DEPENDENCIES.md` — 외부 crate 허용 목록
- `scripts/build.sh`, `.github/workflows/release.yml` — 빌드와 릴리스
- `rust/crates/ctl/privhelper` — `otterminal otp`

### 1.5 착수 전 확정된 결정 (인터뷰)

사용자 인터뷰(2026-11-29)로 정했다. **스펙보다 앞선다.**

| # | 물음 | 답 |
|---|---|---|
| **I-1** | 바이너리 구조 | **CLI 판과 GUI 판을 따로 배포한다.** GUI 판도 CLI 동작을 그대로 한다. Linux GUI 판은 glibc 동적 링크로 egui 를 쓴다 |
| **I-2** | GUI 를 여는 조건 | **인자 없이 실행하면 GUI, 인자가 있으면 CLI.** 디스플레이가 없으면 도움말을 낸다. `gui` 액션도 둔다 |
| **I-3** | 패키징 | **OS 별 앱 형태.** macOS `.app`(zip), Windows GUI subsystem + 부모 콘솔 붙기, Linux 바이너리 + `.desktop` 예시 |
| **I-4** | 테마 | **웹 UI 와 같은 규칙으로 전부 반영한다.** 사용자 정의 테마·시스템 추종·메인색 포함. 실행 중 설정 변경도 반영한다 |
| **I-5** | `start --foreground` | GUI 안에 **터미널 출력 화면**을 띄우고, GUI 에서 멈출 수 있다 |
| **I-6** | `otp` 설치·제거 | 누르면 **OS 를 가리지 않고 관리자 암호 창**이 뜬다 |
| **I-7** | Linux·Windows 의 `otp` | 도우미를 **이번에 함께 이식한다** (짝 문서) |
| **I-8** | Windows 설치 시 비밀 표시 | 권한을 올린 설치 프로세스가 **자기 콘솔 창**에 보인다 (짝 문서) |
| **I-9** | 한글 글꼴 | **OS 글꼴을 먼저 찾고, 없으면 내장 글꼴**을 쓴다 |
| **I-10** | GUI 언어 | GUI 문구는 **`locale` 을 따라 한국어·영어**. CLI 출력은 번역하지 않는다 |
| **I-11** | 화면 형태 (2026-11-30) | **런처다.** 설정 창이 아니라 작은 런처 창이다. 서버 상태와 큰 주 단추가 주인공이고, 나머지 액션은 도구로 물린다 (시안 A). 모양은 웹 토큰 그대로다 — 2026-11-30 WEB_GUI_UNSLOP_SRS D-WGU-2 로 "둥근 스킨" 을 걷었다 |
| **I-12** | 브랜드 그림 (2026-11-30) | **`web/assets/brand` 의 수달 SVG 를 GUI 곳곳에 그린다.** 배너·상태·주 단추·도구·확인 창. egui 공식 확장 `egui_extras`(svg) 를 쓴다 |
| **I-13** | 창 모양 (2026-11-30) | OS 제목줄을 둔다. 스킨은 창 안쪽에서만 그린다 |

---

## 2. 전반 기술 (Overall Description)

### 2.1 현황

- 실행 파일은 하나이고, `main()` 이 argv 로 역할을 가른다. argv[0] 이 헬퍼 이름이면 헬퍼, `d` 나 `otterminald` 면 데몬, 나머지는 제어 CLI 다.
- 인자 없이 실행하면 `dispatch_in` 이 도움말을 stdout 에 내고 0 으로 끝난다.
- 액션은 16개다: `start` `stop` `migrate` `rollback` `window` `backup` `restore` `uninstall` `service` `update` `config` `health` `doctor` `verify` `otp` `version`.
- Linux 배포판은 musl 정적 바이너리다. 릴리스 CI 가 `file` 로 정적 링크를 검사한다(Q-GRM-1). egui 가 쓰는 winit 은 X11·Wayland·GL 라이브러리를 `dlopen` 으로 부르므로 정적 musl 에서는 창을 띄울 수 없다. 그래서 GUI 판의 Linux 대상은 glibc 다(I-1).
- 테마 색 정의는 JS 에만 있다. 바이너리는 `otter-web-assets` 로 이 JS 를 임베드한다. `settingsschema` 시험(`builtin_themes_pass`)이 이미 같은 파일을 정규식으로 읽는다.

### 2.2 구조

```
cmd/otterminal  ──(feature gui)──▶  ctl/gui  (otter-ctl-gui, 새 crate)
      │                                 │
      ▼                                 ├─ 순수 로직: 진입 판정·테마 해석·메인색·폼→인자·
ctl/cli (액션 표·dispatch)               │             ANSI 해석·글꼴 탐색·문구·권한 상승 명령
                                        └─ 화면: eframe/egui
```

- GUI 코드는 새 crate `rust/crates/ctl/gui`(`otter-ctl-gui`) 한곳에 둔다. GUI 는 제어 CLI(④)의 앞단이고 `ctl/cli` 의 파서를 쓰므로 `ctl/` 축이다(`check-pkg-axis.sh`).
- `cmd/otterminal` 은 `gui` feature 가 켜질 때만 이 crate 에 의존한다.
- GUI 는 액션을 **자기 실행 파일의 자식 프로세스**로 실행한다(D-GUI-2). 그래서 액션의 동작 코드는 CLI 와 한 벌이다.

### 2.3 제약

- **C-1** CLI 판의 의존 그래프에 eframe·egui·egui_extras·resvg·winit·rfd 가 들어가지 않는다. CLI 판 Linux 산출물은 지금처럼 정적 링크다.
- **C-2** 새 외부 crate 는 `rust/DEPENDENCIES.md` 와 루트 `Cargo.toml` 의 `[workspace.dependencies]` 를 같은 커밋에서 고친다.
- **C-3** 시간·크기 상수는 이름 있는 상수로 둔다. 하드코딩하지 않는다. 한 crate 만 쓰는 값은 그 crate 의 상수 자리에 둔다.
- **C-4** GUI 판의 CLI 동작은 CLI 판과 바이트 단위로 같다. 단, Windows 의 콘솔 처리(FR-GUI-14~16)는 예외다.
- **C-5** 새 crate 는 `docs/internal/architecture.md` 의 패키지 표에 더한다.

---

## 3. 요구사항 (Specific Requirements)

### 3.1 빌드·배포 (묶음 B)

| ID | 요구 | 등급 |
|---|---|---|
| FR-GUI-1 | `cmd/otterminal` 에 Cargo feature `gui` 를 둔다. 기본값은 꺼짐이다. 켜면 `otter-ctl-gui` 에 의존한다. | 필수 |
| FR-GUI-2 | `gui` 를 끄고 빌드한 바이너리(CLI 판)의 동작과 의존은 이 문서 이전과 같다. 단, 액션 표에 `gui` 행이 더해진다(FR-GUI-13). | 필수 |
| FR-GUI-3 | `scripts/build.sh` 에 `--gui` 옵션을 더한다. 켜면 `--features gui` 로 빌드한다. 대상 triple 은 macOS·Windows 는 CLI 판과 같고, Linux 는 `x86_64-unknown-linux-gnu`·`aarch64-unknown-linux-gnu` 다. 대상을 주지 않으면(호스트 빌드) `./<BINARY>-gui` 를 만들고, macOS 호스트이면 `./Otterminal.app` 도 만든다. 대상 판정·이름·번들·`.desktop` 은 `scripts/lib/gui-dist.sh` 한 자리에 둔다. (**보강 2026-12-01, MOBILE-IME-1**) | 필수 |
| FR-GUI-4 | GUI 판 산출물 이름은 CLI 판 이름 뒤에 `-gui` 를 붙인다. 예: `otterminal-linux-amd64-gui`, `otterminal-windows-amd64-gui.exe`. | 필수 |
| FR-GUI-5 | macOS GUI 판은 `Otterminal.app` 번들로 만들어 `Otterminal-darwin-<arch>.app.zip` 으로 낸다. 번들 실행 파일은 `Contents/MacOS/otterminal` 이고 GUI 판 바이너리 그대로다. `Info.plist` 에는 `CFBundleExecutable`·`CFBundleIdentifier`(`com.otterminal.app`)·`CFBundleName`·`CFBundleShortVersionString`(바이너리 판)·`NSHighResolutionCapable=true` 를 넣는다. Finder 가 앱으로 알아보도록 `CFBundlePackageType=APPL`·`CFBundleInfoDictionaryVersion=6.0`·`CFBundleVersion`(바이너리 판)을 함께 넣는다. 판은 `VERSION` 에서 앞의 `v` 를 뗀 값이고, 비면 `rust/Cargo.toml` 의 워크스페이스 판이다. `codesign` 이 있으면 번들을 ad-hoc 서명(`-s -`)한다 — 서명이 없는 arm64 번들은 macOS 가 실행하지 않는다. (**보강 2026-12-01**) | 필수 |
| FR-GUI-6 | Linux GUI 판과 함께 `otterminal.desktop` 예시를 낸다. `Exec` 는 인자 없이 GUI 판 바이너리를 부르고 `Terminal=false` 다. `Exec` 의 이름은 `otterminal-gui` 다 — 두 아키텍처가 `.desktop` 하나를 함께 쓰므로, 받은 파일을 그 이름으로 `PATH` 에 둔다고 릴리스 노트에 적는다. (**보강 2026-12-01**) | 필수 |
| FR-GUI-7 | 릴리스 CI 에 GUI 판 빌드 작업을 더한다. 대상은 darwin arm64·amd64, linux amd64·arm64(glibc), windows amd64 다. 기존 CLI 판 작업과 정적 링크 검사는 바꾸지 않는다. | 필수 |
| FR-GUI-8 | CI 게이트가 CLI 판의 정상 의존 그래프(`cargo tree -p otterminal -e normal`)에 `eframe`·`egui`·`winit`·`rfd` 가 없음을 검사한다 (C-1). | 필수 |
| FR-GUI-9 | 내장 글꼴(FR-GUI-81)의 OFL 라이선스 고지를 저장소와 GUI 판 산출물에 넣는다. 산출물에서의 자리: macOS 는 `Otterminal.app/Contents/Resources/NotoSansKR-OFL.txt`, Linux·Windows 는 같은 이름의 파일을 산출물 옆에 함께 낸다. (**보강 2026-12-01**) | 필수 |

### 3.1a 더블클릭으로 실행하는 형식 (개정 2026-12-01)

> 사용자 결정(2026-12-01): "셋 다 그냥 더블클릭하면 바로 실행되는 프로그램". 앱 아이콘을 넣는다 — Q-1(아이콘을 범위에서 뺀다)을 뒤집는다.
> 이전: macOS 는 아키텍처마다 `Otterminal-darwin-<arch>.app.zip`, Linux 는 맨 바이너리 `otterminal-linux-<arch>-gui` 와 `otterminal.desktop`, 아이콘 없음.
> 새: 아래 FR-GUI-110~116. 이유: 맨 바이너리는 Linux 파일 관리자에서 더블클릭으로 실행되지 않고, 아이콘이 없으면 Finder·Dock·작업 표시줄에서 앱으로 보이지 않는다.
> FR-GUI-4·5·6·7 의 산출물 이름·형식은 이 절이 앞선다. CLI 판 산출물은 바뀌지 않는다.

| ID | 요구 | 등급 |
|---|---|---|
| FR-GUI-110 | 앱 아이콘의 원본은 `web/assets/brand/otter-01.svg` 다. 생성기 `rust/crates/ctl/gui/tools/gen_app_icons.mjs` 가 `rust/crates/ctl/gui/assets/icon/` 에 `AppIcon.icns`(macOS — 캔버스를 그림의 바탕색 `#2e2b31` 로 꽉 채우고 그림은 6% 안쪽에 둔다. 모서리가 투명하거나 여백이 있으면 macOS 26 이 회색 틀에 가둔다)·`otterminal.ico`(Windows, 16·24·32·48·64·128·256)·`otterminal.png`(512×512, Linux·창 아이콘)을 만든다. 생성물은 저장소에 넣는다. | 필수 |
| FR-GUI-111 | 런처 창은 `otterminal.png` 를 창 아이콘으로 쓴다(`ViewportBuilder::with_icon`). Windows 작업 표시줄·Linux 창 목록에 수달이 보인다. | 필수 |
| FR-GUI-112 | macOS 릴리스 산출물은 arm64·x86_64 를 `lipo` 로 합친 universal `Otterminal.app` 하나이고, 이름은 `Otterminal-darwin-universal.app.zip` 이다. `build.sh --gui --os darwin --arch universal` 이 만든다. `--arch arm64`·`amd64` 는 그 아키텍처만의 번들을 만든다(개발용). | 필수 |
| FR-GUI-113 | `Info.plist` 에 FR-GUI-5 의 키에 더해 `CFBundleIconFile=AppIcon`·`LSMinimumSystemVersion=11.0`·`LSApplicationCategoryType=public.app-category.developer-tools`·`NSHumanReadableCopyright`(LICENSE 의 저작권 줄)를 넣고, `Contents/Resources/AppIcon.icns` 를 둔다. | 필수 |
| FR-GUI-114 | Windows GUI 판 `otterminal-windows-amd64-gui.exe` 에 아이콘(`otterminal.ico`)과 판 정보(VERSIONINFO: ProductName·FileDescription `Otterminal`, 판)를 리소스로 넣는다. `cmd/otterminal` 의 build.rs 가 대상이 windows 이고 `gui` feature 가 켜졌을 때만 넣는다(`embed-resource`). CLI 판은 바뀌지 않는다. | 필수 |
| FR-GUI-115 | Linux GUI 판은 AppImage `Otterminal-linux-<x86_64\|aarch64>.AppImage` 로 낸다. AppDir 은 `AppRun`·`otterminal.desktop`·`otterminal.png`·`usr/bin/otterminal`·`usr/share/licenses/otterminal/NotoSansKR-OFL.txt` 다. 만들 때 appimagetool·type2-runtime 은 판과 sha256 을 고정해 받는다. | 필수 |
| FR-GUI-116 | AppImage 의 `AppRun` 은 `usr/bin/otterminal` 을 `${XDG_DATA_HOME:-$HOME/.local/share}/otterminal/app/<판>/otterminal` 에 복사하고(내용이 같으면 두고) 그것을 인자 그대로 실행한다. 이유: AppImage 안의 경로는 그 AppImage 가 끝나면 사라지는데, 런처가 띄운 배경 서버·데몬은 자기 실행 파일 경로로 다시 뜬다. | 필수 |

### 3.1b 그냥 빌드하면 앱이 나온다 (개정 2026-12-02)

> 사용자 결정(2026-12-02): "그냥 빌드하면 앱이 나와야 한다. CLI 환경의 리눅스를 제외하면 전부 앱이 나와야 한다. 앱으로 CLI 도 부를 수 있어야 한다." CLI 는 앱 경로를 직접 부르는 방식으로 하고(새 파일 없음), 릴리스의 macOS·Windows 는 앱만 낸다.
> 이전: `scripts/build.sh` 는 어디서나 CLI 판을 만들고 GUI 판은 `--gui` 를 줄 때만 만들었다. 릴리스는 macOS·Windows 에도 CLI 전용 파일을 함께 냈다.
> 새: 아래 FR-GUI-120~125. FR-GUI-3·4·7·112·114 의 이름·기본값은 이 절이 앞선다. 이유: GUI 판은 CLI 동작이 같으므로(C-4) macOS·Windows 사용자가 파일을 고를 필요가 없다. Linux 는 화면 없는 서버에서 쓰는 일이 많아 CLI 가 기본이다.

| ID | 요구 | 등급 |
|---|---|---|
| FR-GUI-120 | 호스트 빌드(`scripts/build.sh`)는 macOS·Windows 에서 GUI 판이다. macOS 는 `./$BINARY`(GUI 판)와 그 옆의 `Otterminal.app` 을(`BINARY` 가 경로이면 그 폴더에), Windows 는 `./$BINARY`(GUI 판)을 만든다. Linux 는 CLI 판 `./$BINARY` 다. `--cli` 는 어느 OS 에서나 CLI 판만 만든다. `--gui` 는 Linux 에서도 GUI 판을 만든다. | 필수 |
| FR-GUI-121 | 대상 빌드(`--os`)의 기본은 `darwin` → `Otterminal-darwin-<arch>.app.zip`(`--arch` 를 주지 않으면 `universal`), `windows` → `Otterminal-windows-amd64.exe`(GUI 판, 아이콘·판 정보), `linux` → CLI 판 `otterminal-linux-<arch>` 다. `--gui --os linux` 는 AppImage, `--cli --os darwin\|windows` 는 CLI 판 `otterminal-<os>-<arch>[.exe]` 다. | 필수 |
| FR-GUI-122 | `--all` 은 macOS universal 앱, Windows 앱, Linux CLI 판 둘을 만든다. `--all --gui` 는 Linux AppImage 둘도 만든다. | 필수 |
| FR-GUI-123 | 릴리스는 macOS·Windows 의 CLI 전용 파일을 내지 않는다. 애셋은 `Otterminal-darwin-universal.app.zip`·`Otterminal-windows-amd64.exe`·`otterminal-linux-{amd64,arm64}`·`Otterminal-linux-{x86_64,aarch64}.AppImage`·`NotoSansKR-OFL.txt`·체크섬과 서명이다. Linux CLI 판의 정적 링크 검사는 그대로다. | 필수 |
| FR-GUI-124 | 앱으로 CLI 를 부르는 법을 README·릴리스 노트에 적는다. macOS 는 `/Applications/Otterminal.app/Contents/MacOS/otterminal <액션>` 이다. Windows 앱은 GUI subsystem 이라 셸이 끝나기를 기다리지 않으므로 PowerShell 은 `.\Otterminal-windows-amd64.exe <액션> \| Out-Host`, cmd 는 `start /wait` 로 부른다고 적는다. | 필수 |
| FR-GUI-125 | 서버만 필요한 빌드는 `--cli` 를 쓴다: CI 의 e2e 바이너리 빌드, verify 의 Windows·Linux 런타임 검사, `scripts/perf-probe.sh`·`scripts/verify-isolated.sh`. | 필수 |

### 3.2 진입 (묶음 E)

| ID | 요구 | 등급 |
|---|---|---|
| FR-GUI-10 | GUI 판을 **인자 없이** 실행했고 디스플레이가 있으면 GUI 창을 띄운다. 헬퍼(argv[0])·데몬 분기는 이 판정보다 먼저다 — 지금 순서를 바꾸지 않는다. | 필수 |
| FR-GUI-11 | 디스플레이 판정은 다음과 같다. **Linux**: `WAYLAND_DISPLAY` 나 `DISPLAY` 가 비어 있지 않다. **macOS**: `SSH_CONNECTION`·`SSH_TTY` 가 둘 다 비어 있다. **Windows**: 언제나 있다. 판정 함수는 환경을 인자로 받아 시험할 수 있다. | 필수 |
| FR-GUI-12 | GUI 판을 인자 없이 실행했지만 디스플레이가 없으면 CLI 판과 같게 도움말을 stdout 에 내고 0 으로 끝난다. | 필수 |
| FR-GUI-13 | 액션 표에 `gui` 를 더한다. GUI 판의 `otterminal gui` 는 디스플레이가 있으면 GUI 를 띄우고, 없으면 "디스플레이가 없어 GUI 를 띄울 수 없습니다" 를 stderr 에 내고 1 로 끝난다. CLI 판의 `otterminal gui` 는 "이 판에는 GUI 가 없습니다 — GUI 판(-gui)을 받으세요" 를 stderr 에 내고 1 로 끝난다. `gui --help` 는 사용법을 낸다. | 필수 |
| FR-GUI-14 | Windows GUI 판은 GUI subsystem 으로 빌드한다(`windows_subsystem = "windows"`). CLI 판은 지금처럼 console subsystem 이다. | 필수 |
| FR-GUI-15 | Windows GUI 판이 **인자를 받고** 실행되면, stdout·stderr 가 이미 유효한 핸들(파이프·파일)이 아닐 때만 `AttachConsole(ATTACH_PARENT_PROCESS)` 로 부모 콘솔에 붙고 표준 핸들을 그 콘솔로 다시 연다. 부모 콘솔이 없으면 붙지 않는다. | 필수 |
| FR-GUI-16 | Windows GUI 판이 `$OTTERMINAL_HOME/bin` 에 헬퍼(`otterctl` 등)를 설치할 때는 symlink 대신 **PE 헤더의 subsystem 값을 console(3)로 바꾼 사본**을 쓴다. 셸이 헬퍼의 종료를 기다리고 출력을 받게 하기 위해서다. 사본과 원본은 subsystem 2바이트만 다르다. | 필수 |

### 3.3 화면 구성 (묶음 U)

| ID | 요구 | 등급 |
|---|---|---|
| FR-GUI-20 | 창은 두 화면과 로그 서랍으로 된다 (I-11). **홈**은 위에서부터 배너(FR-GUI-101)·상태 칸(FR-GUI-28)·주 단추(FR-GUI-27)·빠른 옵션·도구 타일(FR-GUI-21)·한 줄 안내(FR-GUI-29)다. **도구 화면**은 머리(`← 도구` 단추·액션 이름·상태 그림)·옵션 폼(FR-GUI-22·30·31)·명령 미리보기(FR-GUI-23)·실행 단추다. **로그 서랍**은 두 화면 아래에 늘 있다. 접히면 상태 그림과 마지막 줄 하나를 보이고, 펼치면 일반 출력과 서버 콘솔(FR-GUI-50)을 오가는 탭 줄과 출력이다. | 필수 |
| FR-GUI-21 | 홈의 도구 타일은 액션 표에서 `gui`·`start`·`stop`·`window`·`version` 을 뺀 12개를 표의 순서대로 4열 격자로 보인다. 타일은 크기가 같고 GUI 문구 표(FR-GUI-91)의 이름이 가운데 한 줄에 선다. 한 줄 설명은 타일에 마우스를 올리면, 그리고 도구 화면 머리 아래에 보인다. 타일에 그림은 없다(FR-GUI-103). 누르면 그 액션의 도구 화면으로 간다. `start`·`stop`·`window` 의 도구 화면은 주 단추 옆의 `옵션` 단추로, `version` 의 도구 화면은 배너의 판 표시로 간다. 그래서 16개 액션 모두에 도구 화면이 있다. | 필수 |
| FR-GUI-22 | 옵션 폼 위쪽에 **공통 옵션** `--port`·`--home` 입력칸이 있다. 고른 액션이 그 옵션을 받지 않으면 칸을 비활성으로 보이고 인자에 넣지 않는다(FR-GUI-31 표의 "공통" 열). | 필수 |
| FR-GUI-23 | 도구 화면의 옵션 폼 아래에 **명령 미리보기**가 있다. 지금 입력으로 실행할 명령을 `<GUI 판 실행 파일의 전체 경로> <액션> <인자…>` 형태로 보이고 복사 단추가 있다. 인자는 셸에 붙여 넣어도 안전하게 따옴표로 감싼다. 홈의 배너 아래 한 줄은 주 단추가 실행할 명령을 같은 규칙으로 `$ otterminal <액션> <인자…>` 형태로 보인다. 상태 문구는 이 줄에 없고 배너에 있다(WEB_GUI_UNSLOP_SRS FR-WGU-13). | 필수 |
| FR-GUI-24 | 폼 입력이 파서 규칙에 어긋나면(필수 값 없음, 포트 범위 밖 등) 실행 단추를 비활성으로 두고 칸 옆에 사유를 보인다. 판정은 CLI 의 `parse_*` 함수를 그대로 불러서 한다 — 규칙을 두 벌로 두지 않는다. | 필수 |
| FR-GUI-25 | 파일·폴더 경로 칸(`--out`, `--home`, restore 의 zip, `--repo`, `--bundle`)에는 OS 파일 선택 창을 여는 단추가 있다. 직접 입력도 된다. | 필수 |
| FR-GUI-26 | 창 크기와 위치는 다음 실행에 되살린다. 저장 자리는 eframe 의 저장 기능이다. | 권장 |
| FR-GUI-27 | 홈의 **주 단추**는 서버 상태(FR-GUI-28)를 따른다. 꺼짐·확인 중이면 `시작` 이고, 빠른 옵션(`--expose`·`--foreground`)과 공통 옵션으로 `start` 를 실행한다. 실행 중이면 `창 열기`(`window`)이고, 그 옆에 `정지`(`stop`)와 `주소 복사` 가 선다. 일반 액션이 도는 동안(FR-GUI-45) 주 단추는 비활성이다. 빠른 옵션은 `start` 도구 화면의 같은 칸과 한 값이다. (**개정 2026-12-01** — 이전: 실행 중이면 `start` 를 누를 자리가 없었다 / 새: 실행 중이면 `창 열기` 아래 줄에 `다시 시작`·`정지`·`주소 복사`·`옵션` 이 선다. `다시 시작` 은 주 단추의 `시작` 과 같은 인자로 `start` 를 실행한다 — `start` 는 떠 있는 서버를 데몬 세션을 유지하며 갈아 끼운다. 액션이 도는 동안과, 이 GUI 가 서버 콘솔(`--foreground`)을 들고 있는데 `start` 가 `--foreground` 일 때는 비활성이다(주 단추의 규칙과 같다) / 이유: 서버가 떠 있을 때 새 바이너리로 다시 띄울 방법이 `정지` 뒤 `시작` 뿐이었고, 그 사이에 서버가 내려간다) | 필수 |
| FR-GUI-28 | **서버 상태**는 `꺼짐`·`확인 중`·`실행 중` 셋이다. GUI 가 뜰 때, 실행(일반 액션·서버 콘솔·권한 상승)이 끝날 때, 사용자가 상태 칸을 누를 때 `otterminal health` 를 공통 옵션 그대로 자식 프로세스로 조용히 실행한다(출력은 로그에 넣지 않는다). 도는 동안 `확인 중`, 종료 코드 0 이면 `실행 중`, 그 밖이면 `꺼짐` 이다. 주기 폴링은 하지 않는다(NFR-GUI-1). 실행 중이면 주소 `http://127.0.0.1:<포트>` 를 보인다. 포트는 CLI 의 `Common::resolve_port` 로 얻는다. 판정과 전이는 순수 함수다. | 필수 |
| FR-GUI-29 | 홈 맨 아래 **한 줄 안내**는 서버 상태에 따라 정해진 문구 하나를 보인다. 움직이지 않는다(NFR-GUI-1). | 필수 |

### 3.4 액션별 옵션 폼 (묶음 U)

| ID | 요구 | 등급 |
|---|---|---|
| FR-GUI-30 | 옵션 폼의 입력은 CLI 인자 목록으로 바뀐다. 바꾸는 함수는 순수 함수이며, 그 결과를 해당 `parse_*` 에 넣으면 폼의 값이 그대로 되돌아온다(왕복 시험). | 필수 |
| FR-GUI-31 | 액션별 폼은 아래 표를 따른다. 표에 없는 옵션은 GUI 에 내지 않는다. | 필수 |

| 액션 | 폼 입력 | 공통 | 비고 |
|---|---|---|---|
| `start` | 기동 방식 하나 고르기: 기본 / `--server-only` / `--refresh-daemon` · 체크: `--expose`, `--isolated`, `--foreground` | port·home | `--foreground` 면 서버 콘솔로 실행(FR-GUI-50). `--refresh-daemon` 은 확인(FR-GUI-56) |
| `stop` | 체크: `--all` | port·home | `--all` 은 확인 |
| `migrate` | 체크: `--dry-run` | port·home | |
| `rollback` | 파일 고르기: workspace.json·settings.json·access.json·runs.json·tools.json · 세대 번호(비우면 목록 보기) | home | 세대를 넣으면 확인 |
| `window` | (없음) | port·home | |
| `backup` | `--out` 저장 경로(필수) | home | |
| `restore` | zip 경로(필수) | home | 실행 전 확인, 확인하면 `--yes` 를 붙인다 |
| `uninstall` | 체크: `--purge` | home | FR-GUI-57 의 2단계 |
| `service` | 하위 명령 `install`(고정) · `--out`(비우면 출력 패널에 표시) | home | |
| `update` | 체크: `--check` | — | |
| `config` | 하위 명령 show / validate / get / set · show·validate 는 체크 `--json` · set 은 키(port·expose)와 값(port: 1024~65535, expose: on·off) | home | |
| `health` | 체크: `--daemon` | port·home | |
| `doctor` | `--bundle` 저장 경로(선택) | port·home | `--probe-pty` 는 내부용이라 내지 않는다 |
| `verify` | `--repo` 경로(선택) | — | |
| `otp` | 단추: 설치 / 제거 / 상태 | — | 설치·제거는 FR-GUI-60, `run` 은 내지 않는다 |
| `version` | (없음) | — | |

### 3.5 실행과 출력 (묶음 R)

| ID | 요구 | 등급 |
|---|---|---|
| FR-GUI-40 | 실행 단추를 누르면 `std::env::current_exe()` 를 폼이 만든 인자로 자식 프로세스로 띄운다. stdin 은 닫고, stdout·stderr 는 파이프로 받는다. Windows 에서는 `CREATE_NO_WINDOW` 로 띄운다. | 필수 |
| FR-GUI-41 | 자식의 stdout·stderr 는 줄 단위로 받은 순서대로 출력 패널에 쌓는다. stderr 줄은 적용 테마의 `danger` 색으로 보인다. 받는 일은 GUI 스레드 밖에서 하고, 새 줄이 오면 다시 그리기를 요청한다. 화면이 멈추지 않는다. | 필수 |
| FR-GUI-42 | 출력에 섞인 ANSI SGR(색·굵게·초기화)은 해석해 색으로 보인다. 그 밖의 제어 문자열은 지운다. 해석기는 순수 함수다. | 필수 |
| FR-GUI-43 | 자식이 끝나면 출력 패널 끝에 종료 코드를 보인다. 0 이면 성공 표시, 아니면 실패 표시다. | 필수 |
| FR-GUI-44 | 출력 패널에는 **전체 복사**·**지우기** 단추가 있다. 패널이 보관하는 줄 수에는 상한이 있다(상수). 넘으면 오래된 줄부터 버린다. | 필수 |
| FR-GUI-45 | 일반 액션(서버 콘솔이 아닌 것)은 한 번에 하나만 돈다. 도는 동안 실행 단추는 **중지** 단추로 바뀐다. 중지는 자식을 끝낸다. | 필수 |
| FR-GUI-46 | 자식 프로세스를 띄우지 못하면(실행 파일 없음 등) 출력 패널에 OS 오류 문구를 실패로 보인다. 앱은 죽지 않는다. | 필수 |

### 3.6 서버 콘솔과 위험 액션 (묶음 R·U)

| ID | 요구 | 등급 |
|---|---|---|
| FR-GUI-50 | `start --foreground` 는 일반 출력이 아닌 **서버 콘솔** 탭에서 돈다. 서버 콘솔은 고정폭 글꼴, 터미널 테마의 `background`·`foreground`·ANSI 16색으로 출력을 그린다. 끝으로 따라 내려가며, 사용자가 위로 스크롤하면 따라가기를 멈춘다. | 필수 |
| FR-GUI-51 | 서버 콘솔이 도는 동안에도 다른 일반 액션을 실행할 수 있다. 서버 콘솔은 한 번에 하나다. 도는 동안 `start --foreground` 실행 단추는 비활성이다. | 필수 |
| FR-GUI-52 | 서버 콘솔에는 **정지** 단추가 있다. 누르면 먼저 `otterminal stop` 을 같은 `--port`·`--home` 으로 자식 프로세스로 실행한다. 서버가 정지 대기 시간(상수) 안에 끝나지 않으면 서버 프로세스를 강제로 끝낸다. 결과는 서버 콘솔 끝에 적는다. | 필수 |
| FR-GUI-53 | 서버 콘솔(`--foreground`)이 도는 중에 창을 닫으려 하면 확인 창을 띄운다. 확인하면 FR-GUI-52 로 서버를 멈춘 뒤 앱을 끝낸다. 취소하면 닫지 않는다. **그 밖의 실행(일반 액션·`start` 배경 서버·권한 상승 실행)은 GUI 를 닫아도 계속 돈다** (사용자 결정 2026-11-29). | 필수 |
| FR-GUI-54 | 서버 콘솔에도 전체 복사 단추와 보관 줄 수 상한(상수)이 있다. | 필수 |
| FR-GUI-56 | 되돌릴 수 없거나 세션을 잃는 실행 — `start --refresh-daemon`, `stop --all`, `rollback`(세대 지정), `restore` — 은 실행 전에 확인 창을 띄운다. 확인 창은 무엇이 일어나는지 한 문장으로 적는다. `restore` 는 확인하면 `--yes` 를 붙여 실행한다. | 필수 |
| FR-GUI-57 | `uninstall` 은 두 단계다. ① 먼저 `--dry-run` 으로 실행해 지울 목록을 출력 패널에 보인다. ② 그다음 "지우기" 단추가 활성화되고, 누르면 확인 창 뒤에 `--yes`(와 `--purge`)로 실행한다. | 필수 |

### 3.7 OTP 권한 상승 (묶음 P)

| ID | 요구 | 등급 |
|---|---|---|
| FR-GUI-60 | `otp` 의 **설치**·**제거** 단추는 OS 관리자 암호 창을 거쳐 `otterminal otp install`·`uninstall` 을 관리자 권한으로 실행한다. 실행 파일은 GUI 판 자신이다. 설치자 사용자 식별 인자는 `OTP_HELPER_PORT_SRS` 가 정하는 것을 넘긴다. | 필수 |
| FR-GUI-61 | **macOS**: `osascript -e 'do shell script "<명령>" with administrator privileges'` 로 실행한다. `<명령>` 의 각 인자는 셸 따옴표로 감싸고, AppleScript 문자열 규칙으로 한 번 더 이스케이프한다. 끝나면 받은 stdout 을 출력 패널에 보인다. | 필수 |
| FR-GUI-62 | **Linux**: `pkexec <GUI 판 절대 경로> otp …` 로 실행하고 stdout·stderr 를 출력 패널에 보인다. `pkexec` 가 없으면 실행하지 않고, 대신 터미널에서 실행할 `sudo …` 명령을 복사 단추와 함께 보인다. | 필수 |
| FR-GUI-63 | **Windows**: `ShellExecuteExW`(`runas`)로 실행하고 프로세스가 끝나기를 기다린다. 출력은 받지 않는다 — 비밀은 설치 프로세스가 자기 콘솔 창에 보인다(I-8). 출력 패널에는 종료 코드와 결과만 적는다. | 필수 |
| FR-GUI-64 | 사용자가 암호 창을 취소하면 출력 패널에 "취소했습니다" 를 적는다. 실패로 세지 않는다. 취소 판정: macOS 는 osascript 오류 번호 `-128`, Linux 는 pkexec 종료 코드 126, Windows 는 `ERROR_CANCELLED`. | 필수 |
| FR-GUI-65 | 권한 상승 명령을 만드는 함수는 순수 함수다. OS 별 명령 조립과 따옴표 처리를 시험할 수 있다. | 필수 |
| FR-GUI-66 | 지금 OS 에서 도우미가 지원되지 않으면(짝 문서의 지원 여부 상수) 설치·제거 단추를 비활성으로 두고 사유를 보인다. `상태` 단추는 언제나 쓸 수 있다. | 필수 |

### 3.8 테마 (묶음 T)

| ID | 요구 | 등급 |
|---|---|---|
| FR-GUI-70 | 내장 테마 표는 임베드된 `js/ui/themes.js`·`js/ui/themes-catalog.js` 를 실행할 때 읽어 만든다. 테마마다 이름·`mode`·`ui`·`terminal` 을 얻는다. 색 표를 Rust 에 따로 적지 않는다. | 필수 |
| FR-GUI-71 | 테마는 홈의 `settings.json` 에서 다음 순서로 고른다. ① `themeFollowSystem` 이 true 면 OS 가 다크일 때 `themeNameDark`, 라이트일 때 `themeNameLight` 의 내장 테마(`customTheme` 은 무시한다). ② 아니고 `customTheme` 이 객체면 `sanitizeCustomTheme` 과 같은 규칙으로 정리한 사용자 정의 테마. ③ 아니면 `themeName` 의 내장 테마. 이름이 표에 없거나 파일이 없거나 읽을 수 없으면 `Tokyo Night` 이다. | 필수 |
| FR-GUI-72 | 고른 테마에 `themeColor` 로 테마색 변환을 한다. 규칙은 웹의 `themeColorTheme` 과 같다(THEME_COLOR_HSV_SRS FR-TCH-3~7, 무채색 배경 테마의 배경 색상 표 §3.3). 같은 입력이면 웹과 같은 `#rrggbb` 를 낸다. (**개정 2026-12-02** — 이전: `seedColor` 로 메인색 변환(`seedTheme`, 색상만 회전, 최소 채도 0.02) / 새: `themeColor` 로 테마색 변환(배경이 테마색, 나머지는 배경과의 관계대로) / 이유: THEME_COLOR_HSV_SRS 가 메인색을 대체했다. 옛 `seedColor` 는 읽지 않는다) | 필수 |
| FR-GUI-73 | 적용 테마를 egui 화면에 대응시킨다: `mode` → 다크·라이트 바탕, `ui.bg` → 창·중앙 바탕, `ui.sidebarBg` → 액션 목록·패널 바탕, `ui.border` → 테두리, `ui.accent` → 선택·강조·링크, `ui.text` → 본문, `ui.textMuted` → 약한 글자, `ui.danger` → 오류. 서버 콘솔과 출력 패널의 ANSI 색은 `terminal` 을 쓴다. | 필수 |
| FR-GUI-74 | 창이 떠 있는 동안 `settings.json` 이 바뀌면 다시 읽어 적용 테마를 갱신한다. 감시는 파일 감시 사건(`notify`)으로 하고, 주기 폴링을 하지 않는다. 연속 사건은 묶음 대기 시간(상수)으로 한 번으로 줄인다. | 필수 |
| FR-GUI-75 | 시스템 추종이 켜져 있을 때 OS 의 다크·라이트 모드가 바뀌면 적용 테마를 다시 고른다. | 필수 |
| FR-GUI-76 | 홈은 CLI 와 같은 규칙으로 정한다(`OTTERMINAL_HOME`, 없으면 `~/.otterminal`). 폼의 `--home` 값을 바꾸어도 테마의 원천 홈은 바뀌지 않는다. | 필수 |

### 3.9 글꼴 (묶음 F)

| ID | 요구 | 등급 |
|---|---|---|
| FR-GUI-80 | 시작할 때 OS 한글 글꼴을 정해진 후보 경로에서 순서대로 찾아 처음 읽히는 것을 쓴다. macOS: Apple SD Gothic Neo. Windows: 맑은 고딕(`%WINDIR%\Fonts\malgun.ttf`). Linux: Noto Sans CJK KR, Noto Sans KR, 나눔고딕의 배포판별 표준 경로. 후보 목록은 상수다. | 필수 |
| FR-GUI-81 | 후보가 하나도 읽히지 않으면 GUI 판에 내장한 Noto Sans KR 부분 글꼴(KS X 1001 한글 2,350자, ASCII, 한국어 문장 부호)을 쓴다. | 필수 |
| FR-GUI-82 | 한글 글꼴은 비례 글꼴과 고정폭 글꼴 모두의 대체 글꼴(fallback)로 egui 기본 글꼴 뒤에 붙인다. 그래서 서버 콘솔·출력 패널의 한글도 보인다. | 필수 |
| FR-GUI-83 | 글꼴 탐색은 파일 존재와 읽기 가능 여부만 본다. 후보 경로를 인자로 받는 순수 함수로 시험할 수 있다. | 필수 |

### 3.10 언어 (묶음 L)

| ID | 요구 | 등급 |
|---|---|---|
| FR-GUI-90 | GUI 문구의 언어는 `settings.json` 의 `locale` 이다. `ko`·`en` 이 아니거나 없으면 `ko` 다(웹의 `I18N.resolve` 와 같다). 설정이 바뀌면 FR-GUI-74 의 감시로 다시 적용한다. | 필수 |
| FR-GUI-91 | GUI 문구 표는 `otter-ctl-gui` 안에 ko·en 두 벌로 둔다. 액션 이름·설명, 옵션 이름·설명, 단추, 확인 창, 상태 문구가 들어간다. 시험이 두 벌의 키 집합이 같음을 검사한다. | 필수 |
| FR-GUI-92 | 자식 프로세스의 출력(CLI 문구)은 번역하지 않고 그대로 보인다. | 필수 |

### 3.11 브랜드 그림 (묶음 S)

| ID | 요구 | 등급 |
|---|---|---|
| FR-GUI-100 | 그림의 원천은 `otter-web-assets` 가 이미 임베드한 `web/assets/brand/*.svg` 하나다. GUI 에 사본·PNG 를 따로 두지 않는다. 그리기는 `egui_extras` 의 `svg` 기능으로 한다. | 필수 |
| FR-GUI-101 | **배너**: `otter-02` 는 글자 로고가 든 배너 그림이라 배너 자리에만 쓴다 — 아이콘·빈 화면·확인 창에 쓰지 않는다. 서버가 꺼짐·확인 중이면 `otter-02`(로고 위에서 자는 수달), 실행 중이면 `otter-01`(깨어난 수달)과 상태 얼굴·상태·주소다. 꺼짐·확인 중이면 그림 아래에 상태 얼굴과 상태 한 줄(꺼짐이면 포트)이 선다. 바탕은 한 면과 아래 가는 선이다. 배너 오른쪽 위에 테두리 없는 흐린 판 표시(`v<판>`)가 있다 (WEB_GUI_UNSLOP_SRS FR-WGU-12). | 필수 |
| FR-GUI-102 | **상태 그림**은 웹 파비콘(`attn-favicon.js`)과 뜻이 같다: 꺼짐 `otter-15`, 실행 중 `otter-14-green`, 확인 중·액션 실행 중 `otter-14-yellow`, 마지막 실행 실패 `otter-14-red`. 상태 칸·도구 화면 머리·접힌 로그 서랍이 이 그림을 쓴다. | 필수 |
| FR-GUI-103 | **그림은 배너에 모은다** (WEB_GUI_UNSLOP_SRS D-WGU-5): 주 단추·도구 타일·도구 화면 본문에 그림이 없다. 배너 밖에 남는 그림은 상태 얼굴(FR-GUI-102)과 확인 창의 그림(FR-GUI-104) 뿐이다. | 필수 |
| FR-GUI-104 | **위험 확인 창**(FR-GUI-56·57)과 닫기 확인 창(FR-GUI-53)은 `otter-14-red` 를 제목 위에 보인다. | 필수 |
| FR-GUI-105 | 액션·상태에서 그림 이름을 고르는 함수는 순수 함수다. 시험은 그 그림이 임베드 자산에 실제로 있음을 함께 검사한다. | 필수 |

### 3.11a 업데이트 (개정 2026-12-02)

| ID | 요구 | 우선 |
|---|---|---|
| FR-GUI-106 | 런처 홈 도구 아래에 `업데이트` 영역(상태 한 줄, `업데이트 확인`·`업데이트 vX`·`다시 받기` 단추)을 두고, 교체가 끝나면 홈 맨 위에 설치 배너와 `다시 시작`(서버가 꺼져 있으면 `시작`) 단추를 둔다. 요구 전체는 `GUI_SELF_UPDATE_SRS` FR-GUP-1~13 이다 (이전: 업데이트는 `update --check` 도구 화면뿐 / 새: 홈에서 확인·교체 / 이유: 사용자 요청) | 필수 |

### 3.12 비기능 요구 (Non-Functional)

| ID | 요구 | 등급 |
|---|---|---|
| NFR-GUI-1 | GUI 는 유휴 상태에서 다시 그리지 않는다. 다시 그리기는 입력·출력 도착·설정 변경·OS 테마 변경 때만 요청한다. | 필수 |
| NFR-GUI-2 | 자식 출력이 초당 수천 줄이어도 화면이 멈추지 않는다. 한 번 그릴 때 받는 줄 수에 상한(상수)을 두고, 남은 줄은 다음 그리기로 넘긴다. | 필수 |
| NFR-GUI-3 | GUI 판은 CLI 판과 같은 OS 최소 판을 지원한다(Windows 10 1809+). | 필수 |
| NFR-GUI-4 | 순수 로직(진입 판정·테마 해석·메인색·폼→인자·ANSI 해석·글꼴 탐색·문구 표·권한 상승 명령)은 단위 시험으로 덮는다. 화면 그리기는 수동 점검표(§4.3)로 확인한다. | 필수 |

---

## 4. 검증 (Verification)

### 4.1 자동 시험

| TC | 대상 | 확인 |
|---|---|---|
| TC-GUI-1 | FR-GUI-11 | 환경 조합 표(Linux DISPLAY/WAYLAND 유무, macOS SSH 유무, Windows)마다 판정이 맞다 |
| TC-GUI-2 | FR-GUI-10·12 | 인자 없음 + 디스플레이 없음 → 도움말과 0. 인자 없음 + 디스플레이 있음 → GUI 진입 함수가 불린다(진입 함수는 주입) |
| TC-GUI-3 | FR-GUI-13 | CLI 판·GUI 판의 `gui` 액션 문구와 종료 코드. `gui --help` |
| TC-GUI-4 | FR-GUI-2 | 기존 CLI 골든(`go_cli_golden*.json`)이 `gui` 행 하나만 더해진 채 통과한다 |
| TC-GUI-5 | FR-GUI-8 | CLI 판 `cargo tree` 에 금지 crate 가 없다 |
| TC-GUI-6 | FR-GUI-16 | PE subsystem 패치: 정상 PE → 값이 3 으로 바뀌고 나머지 바이트는 같다. PE 가 아님·잘린 파일 → 오류 |
| TC-GUI-7 | FR-GUI-30·31 | 액션마다 폼 값 → 인자 → `parse_*` → 같은 값(왕복). 경계: 빈 경로, 공백·따옴표가 든 경로, 포트 1·65535·0·65536 |
| TC-GUI-8 | FR-GUI-24 | 필수 값이 없거나 범위 밖이면 실행 불가 사유가 나온다 |
| TC-GUI-9 | FR-GUI-23 | 미리보기 따옴표 처리(공백·작은따옴표·한글) |
| TC-GUI-10 | FR-GUI-42 | ANSI: 16색·밝은 색·굵게·초기화·잘린 시퀀스·SGR 이 아닌 CSI 제거 |
| TC-GUI-11 | FR-GUI-44·54 | 보관 상한을 넘으면 오래된 줄부터 버린다 |
| TC-GUI-12 | FR-GUI-40·41·43·46 | 실제 자식(시험용 바이너리)으로 stdout·stderr 순서·종료 코드, 없는 실행 파일의 오류 |
| TC-GUI-13 | FR-GUI-52 | 정지: stop 이 성공하면 강제 종료하지 않는다. stop 뒤에도 안 끝나면 대기 시간 뒤 강제 종료한다(시계 주입) |
| TC-GUI-14 | FR-GUI-57 | uninstall 두 단계의 상태 전이: dry-run 전에는 지우기 불가 |
| TC-GUI-26 | FR-GUI-3·4 | `gui_triple`: linux 는 `*-unknown-linux-gnu`, darwin·windows 는 CLI 판과 같다. `gui_dist_name`: `otterminal-linux-amd64-gui`·`otterminal-windows-amd64-gui.exe`·`Otterminal-darwin-arm64.app.zip`. 모르는 대상은 실패한다. `build.sh -h` 에 `--gui` 가 보인다 |
| TC-GUI-27 | FR-GUI-5·9 | `gui_app_bundle`: `Contents/MacOS/otterminal` 이 원본과 같은 바이트이고 실행 가능하다. `Info.plist` 에 FR-GUI-5 의 키와 값이 있다. `Contents/Resources/NotoSansKR-OFL.txt` 가 있다. 판 `v2.0.0` → `2.0.0`, 빈 판 → 워크스페이스 판. 없는 바이너리 → 실패하고 번들을 남기지 않는다 |
| TC-GUI-28 | FR-GUI-5 | `gui_app_zip`: zip 을 풀면 최상위가 `Otterminal.app/` 이고 실행 파일이 들어 있다 |
| TC-GUI-29 | FR-GUI-6 | `gui_desktop_entry`: `Type=Application`·`Exec=otterminal`(인자 없음)·`Icon=otterminal`·`Terminal=false` — FR-GUI-115 개정으로 TC-GUI-34 의 AppDir 시험이 검사한다 |
| TC-GUI-30 | FR-GUI-7·9 | `release.yml`: GUI 작업 셋(darwin·linux gnu 둘·windows)이 `build.sh --gui` 를 부르고, 발행의 필수 애셋 목록에 GUI 산출물·`otterminal.desktop`·`NotoSansKR-OFL.txt` 가 있다. CLI 작업의 정적 링크 검사는 그대로다 |
| TC-GUI-31 | FR-GUI-110 | 아이콘 생성물: `AppIcon.icns` 머리가 `icns` 이고 길이가 맞으며 1024 그림(`ic10`)을 담는다. `otterminal.ico` 가 16~256 일곱 크기를 담는다. `otterminal.png` 가 512×512 PNG 다 |
| TC-GUI-32 | FR-GUI-111 | `app_icon()` 이 512×512 RGBA 를 돌려준다(cargo test) |
| TC-GUI-33 | FR-GUI-112·113 | `gui_app_bundle` 의 Info.plist 에 FR-GUI-113 키가 있고 `Resources/AppIcon.icns` 가 원본과 같다. `gui_dist_name darwin universal` 은 `Otterminal-darwin-universal.app.zip` |
| TC-GUI-34 | FR-GUI-115·116 | `gui_appdir`: AppDir 구조와 `.desktop`(`Exec=otterminal`·`Icon=otterminal`). AppRun 을 가짜 바이너리로 실행하면 XDG 자리에 복사하고 인자를 그대로 넘긴다. 두 번째 실행은 다시 복사하지 않는다. `gui_dist_name linux amd64` 는 `Otterminal-linux-x86_64.AppImage` |
| TC-GUI-35 | FR-GUI-114 | build.rs 가 windows·gui 일 때만 리소스를 넣는다 — 교차 검사(`check-cross.sh`)와 release CI 의 Windows GUI 빌드, `.rc` 가 아이콘·판 정보를 담는지(node 시험) |
| TC-GUI-36 | FR-GUI-27 개정 | `Status::restart_enabled`: 실행 중이고 액션이 돌지 않을 때만 참. 확인 중·꺼짐·실행 중+액션 중이면 거짓. 문구 `launcher.restart` 가 두 언어 표에 있다 |
| TC-GUI-37 | FR-GUI-120·121 | `build_kind <os> <cli> <gui>`: darwin·windows → app, linux → cli, `--cli` → cli, `--gui` → app. `gui_dist_name windows amd64` 은 `Otterminal-windows-amd64.exe`. `build.sh -h` 에 `--cli` 가 있다 |
| TC-GUI-38 | FR-GUI-123 | `release.yml`: 발행의 필수 애셋에 `otterminal-darwin-*`·`otterminal-windows-amd64.exe` 가 없고 FR-GUI-123 의 애셋이 있다. CLI 판 darwin·windows 빌드 작업이 없다. Linux CLI 정적 링크 검사는 그대로다 |
| TC-GUI-39 | FR-GUI-125 | `e2e.yml`·`verify.yml` 의 호스트 빌드, `perf-probe.sh`·`verify-isolated.sh` 가 `--cli` 를 준다 |
| TC-GUI-40 | FR-GUI-124 | README 와 release.yml 안내문에 `Otterminal.app/Contents/MacOS/otterminal` 과 `Out-Host` 가 있다 |
| TC-GUI-15 | FR-GUI-61~65 | OS 별 권한 상승 명령 조립. 공백·따옴표·역슬래시·한글이 든 경로. 취소 판정 |
| TC-GUI-16 | FR-GUI-70 | 내장 테마 54종을 읽는다. 이름·mode·ui 11키·terminal 22키 |
| TC-GUI-17 | FR-GUI-71 | 순서 ①②③과 대체(파일 없음·깨진 JSON·없는 이름·customTheme 의 색이 아닌 값) |
| TC-GUI-18 | FR-GUI-72 | 테마색 변환이 웹 결과와 같다. 기대값은 Node 로 `themeColorTheme` 을 돌려 만든 고정 벡터(`testdata/theme_color_vectors.json`, 생성기 `tools/gen_theme_color_vectors.mjs`)다. 표본: 54종 × HSV 6색 + 각 테마의 기본 배경(같은 값 반환). 경계: 끔·형식 밖·알파 있는 색·대문자·무채색 사용자 정의 배경 (**개정 2026-12-02**, FR-GUI-72 개정을 따른다) |
| TC-GUI-19 | FR-GUI-74 | 설정 파일을 고치면 테마가 갱신된다. 연속 쓰기는 한 번으로 묶인다 |
| TC-GUI-20 | FR-GUI-80·81·83 | 후보 경로 주입: 첫 번째가 없으면 두 번째, 모두 없으면 내장 글꼴 |
| TC-GUI-21 | FR-GUI-90·91 | locale 해석(ko·en·없음·이상한 값). ko·en 키 집합이 같다 |
| TC-GUI-22 | FR-GUI-28 | 서버 상태 전이: 시작 → 확인 중, health 0 → 실행 중, 1·실행 실패 → 꺼짐, 실행 종료 → 확인 중 |
| TC-GUI-23 | FR-GUI-27 | 상태별 주 단추(시작/창 열기)와 그 인자. 빠른 옵션이 `start` 인자에 들어간다. 액션 실행 중이면 비활성 |
| TC-GUI-24 | FR-GUI-21 | 도구 타일 12개의 집합·순서. 16개 액션 모두가 도구 화면에 닿는다 |
| TC-GUI-25 | FR-GUI-100~105 | 배너·상태·확인 창의 그림 이름이 표와 같고, GUI 가 읽는 그림이 그 여섯뿐이며, 모두 임베드 자산에 있다 |

### 4.2 빌드 확인

- `scripts/build.sh` (CLI 판) 산출물이 이 문서 이전과 같은 명령으로 나온다. Linux 산출물은 정적 링크다.
- `scripts/build.sh --gui` 가 호스트용 GUI 판을 만든다. macOS 에서는 `.app.zip` 도 만든다.
- `cargo clippy --workspace --all-targets --features otterminal/gui -- -D warnings` 가 통과한다.

### 4.3 수동 점검표 (OS 마다)

1. 더블클릭(macOS `.app`, Windows `.exe`, Linux `.desktop`)으로 GUI 가 뜨고, 터미널·콘솔 창이 함께 뜨지 않는다.
2. 터미널에서 `<GUI 판> version` 의 출력이 보이고, 셸 프롬프트가 돌아온다.
3. 웹 설정에서 테마를 바꾸면 열린 GUI 의 색이 바뀐다. 시스템 추종을 켜고 OS 모드를 바꾸면 따라 바뀐다.
4. 한글이 깨지지 않는다(출력 패널·서버 콘솔 포함).
5. `start --foreground` 가 서버 콘솔에 로그를 보이고, 정지 단추로 멈춘다. 서버가 돌 때 창을 닫으면 확인 창이 뜬다.
6. `otp` 설치를 누르면 관리자 암호 창이 뜨고, 취소하면 "취소했습니다" 가 나온다.
7. Windows: 셸에서 `otterctl who-am-i` 가 출력을 내고 프롬프트를 기다리게 한다(FR-GUI-16).

---

## 5. 결정 (Decisions)

**D-GUI-1: GUI 는 Cargo feature 로 가르고, 산출물은 판 둘이다.**
CLI 판의 정적 링크(Q-GRM-1)와 egui 의 동적 로딩은 한 바이너리에서 함께 설 수 없다. 별도 런처 바이너리를 두면 GUI 판이 CLI 를 따로 찾아야 한다. 같은 바이너리에 feature 로 넣으면 GUI 판이 곧 완전한 CLI 다(I-1).

**D-GUI-2: GUI 는 액션을 자기 실행 파일의 자식 프로세스로 실행한다.**
`dispatch` 를 같은 프로세스에서 부르면 `start --foreground` 가 GUI 스레드를 붙잡고, 액션들이 프로세스 전역 상태(작업 디렉터리·시그널·`exit`)를 건드린다. 자식 프로세스면 출력과 종료 코드가 CLI 와 똑같고, 중지가 프로세스 단위로 깔끔하다.

**D-GUI-3: 옵션 폼의 유효성은 CLI 파서로 판정한다.**
규칙을 GUI 에 다시 적으면 두 벌이 어긋난다. 폼 → 인자 → `parse_*` 로 판정하면 CLI 가 받는 것만 GUI 가 실행한다.

**D-GUI-4: 서버 정지는 `otterminal stop` 을 먼저 쓰고, 안 될 때만 강제로 끝낸다.**
OS 별 시그널(`SIGINT`·`CTRL_BREAK`)을 GUI subsystem 프로세스에서 보내는 길은 Windows 에서 콘솔이 없어 성립하지 않는다. `stop` 은 세 OS 에서 같은 경로이고, 서버가 정리를 마치게 한다.

**D-GUI-5: 테마 색은 임베드된 JS 를 실행할 때 읽는다.**
Rust 에 색 표를 복사하면 테마가 더해질 때 조용히 어긋난다. 이미 바이너리에 있는 원천을 읽으면 한 벌이다. 형식이 바뀌면 TC-GUI-16 이 깨져 알린다.

**D-GUI-6: Windows GUI 판의 헬퍼는 subsystem 을 console 로 바꾼 사본이다.**
GUI subsystem 실행 파일은 cmd·PowerShell 이 종료를 기다리지 않는다. 에이전트와 사람이 `otterctl` 의 출력과 종료 코드에 기대므로, 헬퍼만은 console 이어야 한다. 바이너리를 하나 더 배포하지 않고 2바이트 패치로 해결한다.

**D-GUI-7: 화면은 런처다 (I-11).**
사용자가 이 창을 여는 목적의 대부분은 서버를 켜고 창을 여는 것이다. 세 영역 배치는 16개 액션을 같은 무게로 늘어놓아 설정 창처럼 읽혔다. 주 단추 하나가 그 일을 끝내고, 드문 액션은 도구로 물린다. 액션의 동작·폼·검증 규칙(D-GUI-2·3)은 그대로다.

**D-GUI-8: SVG 는 `egui_extras` 의 `svg` 로 그린다 (I-12).**
egui 본체는 SVG 를 해석하지 않는다. PNG 로 미리 바꾸면 그림을 고칠 때마다 다시 만들어야 하고 화면 배율마다 크기를 맞춰야 한다. `egui_extras` 는 egui 의 공식 확장이고 판이 egui 와 같이 간다. 우리 SVG 는 글자·비트맵 없이 path 뿐이라 `resvg` 기본 기능으로 충분하다.

---

## 6. 비목표 (Non-Goals)

- CLI 출력·도움말의 번역.
- GUI 에서 서버 설정(웹의 설정 화면) 편집. GUI 는 CLI 액션의 앞단이다.
- 자동 업데이트·설치 프로그램(`.dmg`·`.msi`·`.deb`).
- 코드 서명·공증.
- 앱 아이콘(macOS `.icns`, Windows 리소스). §8 Q-1 참고.
- OTP 도우미의 Linux·Windows 동작 자체 — `OTP_HELPER_PORT_SRS` 소관이다.
- 시스템 트레이 아이콘.

---

## 7. 리스크 (Risks)

| # | 리스크 | 등급 | 대응 |
|---|---|---|---|
| R-1 | Windows 헬퍼를 사본으로 바꾸면, 바이너리 경로나 내용으로 낡음을 보는 코드(`staleness`, 헬퍼 재설치 판정)가 어긋날 수 있다 | **HIGH** | 구현 전에 헬퍼 설치·낡음 판정 경로를 조사해 사본을 원본과 같은 판으로 보게 한다. TC 를 더한다 |
| R-2 | eframe·rfd 가 끌어오는 crate 가 `deny.toml` 이나 RustSec 에 걸릴 수 있다 | MEDIUM | 의존을 더하는 커밋에서 `cargo deny` 를 돌린다. 걸리면 feature 를 줄인다(예: rfd 는 xdg-portal) |
| R-3 | Windows `AttachConsole` 방식은 cmd 가 GUI 판의 종료를 기다리지 않아 프롬프트가 출력보다 먼저 나올 수 있다 | MEDIUM | I-3 에서 받아들인 한계다. 사용자 문서에 적는다. 스크립트에서는 CLI 판을 쓰라고 안내한다 |
| R-4 | Linux glibc 판이 오래된 배포판의 glibc 에서 돌지 않을 수 있다 | MEDIUM | CI 의 Linux GUI 빌드를 가장 오래 지원되는 ubuntu 러너에서 한다. 요구 glibc 판을 릴리스 노트에 적는다 |
| R-5 | 테마색 변환의 부동소수 반올림이 웹과 1 단위 어긋날 수 있다 | LOW | 웹 계산 순서를 그대로 옮기고, TC-GUI-18 의 고정 벡터로 확인한다 |
| R-6 | GUI 판 바이너리가 커진다(egui·글꼴) | LOW | CLI 판은 영향이 없다(C-1). GUI 판 크기는 릴리스 노트에 적는다 |

---

## 8. 미해결 질문 (Open Questions)

| # | 질문 | 권장 |
|---|---|---|
| Q-1 | 앱 아이콘을 이번에 넣을까 | 이번에는 넣지 않는다(§6). 브랜드 SVG(`web/assets/brand`)에서 `.icns`·`.ico` 를 만드는 일은 따로 한다 |

---

## 9. 변경 기록

| 날짜 | 내용 |
|---|---|
| 2026-11-29 | 초안. 인터뷰 결정 I-1~I-10 반영 |
| 2026-11-30 | I-11~I-13 반영. FR-GUI-20·21·23 개정(런처 홈·도구 화면·로그 서랍), FR-GUI-27~29·100~105 추가, D-GUI-7·8, TC-GUI-22~25. FR-GUI-23 은 미리보기가 실행 파일 전체 경로를 쓰는 실제 동작을 반영했다 |
| 2026-11-30 | WEB_GUI_UNSLOP_SRS 반영: I-11 주석, FR-GUI-21(타일 설명은 마우스·도구 화면), FR-GUI-23(홈 미리보기 한 줄), FR-GUI-101(배너 바탕·상태 줄·판 표시), FR-GUI-103(그림은 배너에), TC-GUI-25 |
| 2026-12-02 | THEME_COLOR_HSV_SRS 반영: FR-GUI-72·TC-GUI-18 개정(메인색 → 테마색), R-5 문구 |
| 2026-12-02 | GUI_SELF_UPDATE_SRS 반영: §3.11a FR-GUI-106(업데이트 영역·설치 배너) |
