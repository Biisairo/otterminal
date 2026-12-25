# SRS: 개발 빌드에서도 최신 릴리스로 바꾼다 — CLI `update --install` 과 GUI 새로받기 (IEEE 29148)

> **문서 상태**: 승인·구현완료
>
> 근거: `rust/crates/ctl/cli/src/update.rs`(시험 `src/tests/update.rs` — TC-DUP-1~7)·`rust/crates/ctl/gui/src/selfupdate.rs`(시험 `src/tests/selfupdate.rs` — TC-DUP-8·9)·`rust/crates/shared/release/src/artifact.rs`(옮긴 시험 `artifact_tests.rs` — TC-DUP-11)·`rust/crates/shared/updatecheck`(TC-DUP-10). TC-DUP-12 는 2026-12-03 `/tmp` 사본으로 확인했다: `dev` → `update --install` → `v2.0.1`, 그때는 `otterminal.old` 가 남았다(아래 개정 전)
> **승인**: 2026-12-03 사용자 승인(D-DUP-3~10 포함)
> **접수**: 2026-12-03. 사용자 요청: "새 바이너리(개발 빌드)를 설치하면 업데이트 기능이 먹히지 않는다. 개발 버전이어도 릴리스 버전으로 새로받기를 할 수 있게 해 달라"
> **사용자 결정(2026-12-03)**: ① 수동만 허용한다. 서버의 자동 "새 판 있음" 배지는 개발 빌드에서 계속 끈다. ② CLI 도 받아서 교체한다(`D-UPD-5` 를 개정한다)
> **개정 대상**: `GUI_SELF_UPDATE_SRS`(D-GUP-1·FR-GUP-3·FR-GUP-4), `UPDATE_NOTICE_SRS`(D-UPD-5), `otterminal update` 도움말. §8 에 적는다

> **개정 2026-12-25 (`SETTINGS_SERVER_OPS_SRS` D-SSO-3)**: 판별 · 받기 · 교체는 `rust/crates/shared/release/src/install.rs` 로 옮겼다. 웹 화면의 설정에서도 설치할 수 있다

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)
개발 빌드(판 `dev`)를 쓰는 사용자도 직접 명령하면 최신 릴리스를 받아 지금 실행 파일과 바꿀 수 있게 한다. 바꾸는 길은 두 가지다.
- CLI: `otterminal update --install` 이 실행 중인 CLI 실행 파일을 바꾼다
- GUI: 업데이트 영역의 `업데이트`·`다시 받기` 단추가 앱 파일을 바꾼다

### 1.2 범위 (Scope)
- 포함: CLI 의 받기·검증·교체, 교체 대상 판별, 애셋 고르기, GUI 의 `dev` 허용, 검증·교체 함수를 공용 crate 로 옮기기, 문구
- 비포함: §7 비목표

### 1.3 정의 (Definitions)
- **판**: 빌드에 새긴 릴리스 태그(`rust/crates/ctl/cli/src/version.rs`). 새기지 않은 빌드는 `dev` 다
- **CLI 실행 파일**: 지금 도는 `otterminal` 의 실제 경로. 심링크(`otterctl` 등)를 따라간 끝이다
- **애셋·SHA256SUMS·옛 판**: `GUI_SELF_UPDATE_SRS` §1.3 과 같다

### 1.4 사용자 결정 (2026-12-03)

| # | 결정 |
|---|---|
| D-DUP-1 | **수동만 허용한다.** 서버 배지(`updatecheck`)는 `dev` 에서 그대로 뜨지 않는다(FR-UPD-9b, TC-UPD-6 유지). 사람이 누르거나 친 명령만 바꾼다 |
| D-DUP-2 | **CLI 도 받아서 바꾼다.** `D-UPD-5`("내려받지 않는다")를 이 문서가 개정한다 |

### 1.5 설계 결정 (승인 대상)

| # | 결정 | 이유 |
|---|---|---|
| D-DUP-3 | 명령은 `otterminal update --install` 이다. 지금 판이 `dev` 이거나 최신 릴리스보다 낮으면 바꾸고, 같거나 높으면 "최신입니다" 를 보이고 바꾸지 않는다 | 기존 `update` 명령에 동작 하나만 더한다. `--check` 는 그대로다 |
| D-DUP-4 | 교체 대상은 CLI 실행 파일이다. 다음이면 거절하고 이유를 보인다: 경로에 `/target/`(Windows `\\target\\`)이 있다 · macOS 에서 `.app/Contents/MacOS/` 아래다 · Linux 에서 `APPIMAGE` 가 있다 | `rust/target` 산출물을 덮지 않는 기존 보호를 지킨다. 앱 묶음 안의 파일 하나만 바꾸면 코드 서명이 깨지므로 앱 묶음은 GUI 에 맡긴다 |
| D-DUP-5 | 애셋: macOS 는 `Otterminal-darwin-universal.app.zip` 을 받아 풀고 `<X>.app/Contents/MacOS/otterminal` 하나를 꺼낸다. Linux 는 `otterminal-linux-amd64`·`otterminal-linux-arm64`, Windows 는 `Otterminal-windows-amd64.exe` 다. 표에 없는 조합이면 거절한다 | 릴리스에 macOS 용 CLI 단독 파일이 없다. 지금 `~/.otterminal/bin/otterminal` 도 앱 안의 파일과 같은 파일이다 |
| D-DUP-6 | 검증과 교체는 GUI 와 같다. 주소가 정확히 같아야 하고(A-2), SHA256SUMS 의 그 줄과 해시가 같아야 한다. macOS 는 zip 의 해시를 검증한 뒤 푼다. 교체는 같은 폴더의 `<이름>.download` → `<이름>.old` 로 이름 바꾸기 → 새 파일 놓기, 실패하면 되돌린다. 성공하면 `.old` 를 지운다(2026-12-03 개정) | 검증·교체 규칙을 한 벌만 둔다 |
| D-DUP-7 | CLI 는 권한을 올리지 않는다. 폴더에 쓸 수 없으면 바꾸지 않고 "쓸 수 없습니다 — 관리자 권한으로 다시 실행하세요" 를 보이고 1 로 끝난다 | CLI 는 사용자가 `sudo` 를 직접 붙일 수 있다. 암호 창을 띄우는 길을 새로 만들 이유가 없다 |
| D-DUP-8 | 자동으로 다시 시작하지 않는다. 바꾼 뒤 "vX 를 설치했습니다. 실행 중인 서버는 옛 판으로 돕니다 — otterminal stop --all 뒤 otterminal start 로 바꾸세요" 를 보인다 | D-GUP-6 과 같다 |
| D-DUP-9 | GUI `ctl/gui/src/selfupdate.rs` 의 검증·교체 함수(`expected_url`·`allowed_url`·`sums_entry`·`sha256_file`·`verify`·`swap`·`old_path`·`staged_path`·`dir_writable` 과 상수)를 `otter_shared_release` 로 옮기고 GUI·CLI 가 함께 쓴다 | GUI crate 가 CLI crate 에 의존하므로 CLI 는 GUI 코드를 쓸 수 없다. 두 벌로 두면 한쪽만 고쳐진다 |
| D-DUP-10 | GUI 는 `dev` 판도 교체 대상으로 본다(`/target/` 보호는 그대로). 확인 결과가 `dev` 이면 `업데이트 vX` 단추를 켠다. 켤 때의 자동 확인은 상태 문구만 바꾸고 아무것도 받지 않는다 | 사용자가 누를 때만 바꾼다(D-DUP-1) |

### 1.6 가정 (Assumptions)
- **A-1 (중요)**: macOS 앱 묶음에서 꺼낸 `otterminal` 은 묶음 밖에서도 돈다. 근거: 지금 설치본 `~/.otterminal/bin/otterminal` 과 `/Applications/Otterminal.app/Contents/MacOS/otterminal` 의 크기가 같고(78,987,088 바이트) 둘 다 돈다
- **A-2**: 실행 중인 파일의 이름을 바꿔도 돌고 있는 프로세스(서버·데몬)는 깨지지 않는다(Unix 는 inode, Windows 는 이름 바꾸기 허용 — GUI_SELF_UPDATE_SRS A-5)
- **A-3**: 헬퍼 심링크(`otterctl` 등)는 경로를 가리키므로 교체 뒤에도 새 파일을 가리킨다

## 2. 현황 (Current State)
- `rust/crates/ctl/cli/src/update.rs:63`: `--check` 는 판이 `dev` 면 "견줄 기준이 없습니다" 와 링크만 보인다. 어떤 판에서도 받지 않는다(D-UPD-5)
- `rust/crates/ctl/gui/src/selfupdate.rs:38`: `app_target` 이 판 `dev` 면 `None` 을 돌려준다. 그래서 `업데이트`·`다시 받기` 단추가 아예 나오지 않고 릴리스 링크만 나온다
- `rust/crates/ctl/gui/src/selfupdate.rs:216`: `verdict` 가 `dev` 면 `Verdict::Dev` 이고, `can_install` 은 `Newer` 일 때만 참이다
- `rust/crates/shared/updatecheck/src/lib.rs:241`: 서버 배지는 `dev` 면 뜨지 않는다(바꾸지 않는다)

## 3. 요구 (Requirements)

### 3.1 CLI
**FR-DUP-1** — `otterminal update --install` 은 최신 릴리스를 읽는다. 읽지 못하면 "최신 판을 확인하지 못했습니다: <이유>" 를 stderr 에 쓰고 1 로 끝난다.

**FR-DUP-2** — 지금 판이 `dev` 이거나 `newer(최신, 지금)` 이면 FR-DUP-4~6 을 밟는다. 아니면 "최신입니다." 를 보이고 0 으로 끝난다. 아무것도 받지 않는다.

**FR-DUP-3** — 교체 대상과 애셋은 D-DUP-4·D-DUP-5 로 정한다. 거절이면 이유와 대안 한 줄(앱 묶음·AppImage 는 GUI, `rust/target` 은 직접 빌드)을 stderr 에 쓰고 1 로 끝난다. 아무것도 받지 않는다.

**FR-DUP-4** — 애셋과 SHA256SUMS 를 D-DUP-6 의 주소에서만 받는다. 해시가 다르거나 줄이 없으면 받은 파일을 지우고 1 로 끝난다. 실행 파일은 그대로다.

**FR-DUP-5** — macOS 는 검증한 zip 을 임시 폴더에 `ditto -x -k` 로 푼다. `.app` 이 정확히 하나여야 하고 그 안의 `Contents/MacOS/otterminal` 이 있어야 한다. 아니면 1 로 끝난다.

**FR-DUP-6** — 교체는 D-DUP-6 이다. 새 파일은 실행 권한 755(Unix) 를 가진다. 폴더에 쓸 수 없으면 D-DUP-7 이다. 성공하면 D-DUP-8 의 문구를 보이고 0 으로 끝난다.

**FR-DUP-7** — `--check` 의 `dev` 갈래는 기존 문구 뒤에 "바꾸려면: otterminal update --install" 한 줄을 더한다. 받지 않는다.

### 3.2 GUI
**FR-DUP-8** — `app_target` 은 판을 보지 않는다. `/target/` 보호와 OS 별 형태 판별(FR-GUP-4)은 그대로다.

**FR-DUP-9** — 확인 결과가 `Verdict::Dev` 이면 `업데이트 vX` 단추가 켜진다. 상태 문구는 "개발 빌드입니다. 최신 릴리스 {version} 으로 바꿀 수 있습니다" 다(en: "Development build. You can switch to the latest release {version}").

**FR-DUP-10** — `다시 받기` 는 지금처럼 판과 상관없이 늘 보인다(교체 대상이 있을 때).

### 3.3 서버 배지
**FR-DUP-11** — 바꾸지 않는다. `dev` 면 배지가 뜨지 않는다(TC-UPD-6).

### 3.4 품질
**NFR-DUP-1** — 어느 단계에서 실패해도 실행 파일은 옛 상태이거나 새 상태 둘 중 하나다(NFR-GUP-2 와 같다).

**NFR-DUP-2** — 공용 crate 로 옮긴 함수의 동작은 바뀌지 않는다. 옮긴 기존 시험은 그대로 통과한다.

## 4. 검증 (Verification)

| TC | 요구 | 방법 |
|---|---|---|
| TC-DUP-1 | FR-DUP-2 | unit: 판단 함수 — (`dev`, v2.0.1)→바꿈, (v2.0.0, v2.0.1)→바꿈, (v2.0.1, v2.0.1)→최신, (v2.1.0, v2.0.1)→최신 |
| TC-DUP-2 | FR-DUP-2 | unit: 가짜 릴리스 서버가 지금 판과 같은 판을 답하면 `--install` 은 "최신입니다." 로 0, 받기 요청 0 |
| TC-DUP-3 | FR-DUP-3 D-DUP-4 | unit: 대상 판별 표 — `~/.otterminal/bin/otterminal`(mac·linux) 허용, `/target/` 거절, `.app/Contents/MacOS/` 거절, Linux `APPIMAGE` 거절, Windows `.exe` 허용 |
| TC-DUP-4 | D-DUP-5 | unit: OS·아키텍처 → 애셋 이름 표, 표에 없는 조합은 없음 |
| TC-DUP-5 | FR-DUP-5 | unit(macOS 만): 임시 폴더에 만든 `X.app/Contents/MacOS/otterminal` 을 zip 으로 묶어 풀면 그 파일이 나오고, `.app` 이 둘이거나 없으면 실패 |
| TC-DUP-6 | FR-DUP-6 D-DUP-7 | unit: 쓸 수 없는 폴더면 교체하지 않고 실패 문구, 파일 그대로 |
| TC-DUP-7 | FR-DUP-7 | unit: `--check` 의 `dev` 출력에 `--install` 안내 줄이 있다(기존 `check_dev_build` 개정) |
| TC-DUP-8 | FR-DUP-8 | unit: `app_target(MacOs, /Applications/Otterminal.app/…, "dev")` → `Some`, `/target/` 은 여전히 `None` (기존 `dev_or_target_builds_are_never_replaced` 개정) |
| TC-DUP-9 | FR-DUP-9 | unit: `Verdict::Dev` 확인 뒤 `can_install` 참, 상태 키 `update.dev` |
| TC-DUP-10 | FR-DUP-11 | 기존 `dev_build_never_newer`(TC-UPD-6) 그대로 통과 |
| TC-DUP-11 | NFR-DUP-2 | 옮긴 시험(`only_the_exact_release_asset_url_is_allowed`·`sums_entry_reads_the_named_line`·`verify_…`·`swap_…`)이 `otter_shared_release` 에서 통과 |
| TC-DUP-12 | 전체 | 손 확인: 개발 빌드를 `~/.otterminal/bin` 에 둔 뒤 `otterminal update --install` → `otterminal --version` 이 최신 릴리스 판(사람이 한다) |

## 5. 리스크

| # | 위험 | 등급 | 대응 |
|---|---|---|---|
| R-1 | 꺼낸 macOS 바이너리가 묶음 밖에서 서명·격리 속성 때문에 안 돈다 | MEDIUM | A-1. 받은 파일에 격리 속성이 붙지 않는다(reqwest). TC-DUP-12 로 확인 |
| R-2 | 서버가 돌고 있는 중에 바꾼다 | LOW | A-2. D-DUP-8 로 다시 시작을 안내한다 |
| R-3 | 패키지 매니저(예: Homebrew) 설치를 덮는다 | LOW | 사람이 직접 친 명령일 때만 바꾼다. 쓸 수 없는 폴더는 D-DUP-7 로 멈춘다 |
| R-4 | 함수를 옮기다 GUI 동작이 바뀐다 | LOW | NFR-DUP-2, TC-DUP-11 |

## 6. 이전 동작 / 새 동작 / 이유

| 자리 | 이전 | 새 | 이유 |
|---|---|---|---|
| CLI `update` | 확인만 하고 받지 않는다(D-UPD-5) | `--install` 이 받아서 CLI 실행 파일을 바꾼다 | D-DUP-2 |
| CLI `update --check`(`dev`) | "견줄 기준이 없습니다" | 같은 문구 + `--install` 안내 | FR-DUP-7 |
| GUI `dev` | 단추 없이 릴리스 링크만 | `업데이트`·`다시 받기` 단추가 나온다 | D-DUP-10 |
| 서버 배지 `dev` | 뜨지 않는다 | 그대로 | D-DUP-1 |

## 6.1 개정 이력
- 2026-12-03 사용자 요청: 교체에 성공하면 `.old` 를 남기지 않고 지운다(CLI·GUI 공통, `swap` 과 권한 상승 명령). 이전: 옛 판 1개를 남겼다 / 이유: 사용자가 옛 판을 남기지 않기로 정했다

## 7. 비목표
CLI 의 권한 상승, 앱 묶음·AppImage 를 CLI 로 바꾸기, 자동 다시 시작, 서버 배지의 `dev` 허용, cosign 서명 검증, 특정 판·베타 고르기, CLI `--force`(같은 판 다시 받기).

## 8. 다른 문서의 개정
- `GUI_SELF_UPDATE_SRS`: D-GUP-1·FR-GUP-4 의 "판이 `dev` 가 아니다" 를 지운다. FR-GUP-3 의 `dev` 결과는 "최신 릴리스로 바꿀 수 있다" 로 고친다. §7 의 "CLI `otterminal update` 의 내려받기" 를 지운다
- `UPDATE_NOTICE_SRS`: D-UPD-5 에 "2026-12-03 개정 — `DEV_UPDATE_SRS` D-DUP-2" 를 적는다
- `otterminal update` 도움말(`help.rs` `usage_update`): `--install` 과 "CLI 는 내려받지 않는다" 단락을 고친다
