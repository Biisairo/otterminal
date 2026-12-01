# 앱 CLI·데몬 고정 경로·v2.0.0 재발행 — 착수 문서 (APP-DAEMON-1)

- 작성: 2026-12-02. 앞 세션(MOBILE-IME-1)이 맥락 한도로 넘긴다.
- 작업 위치: 저장소 루트(`main`). 문서와 코드가 다르면 코드가 기준이다.
- 사용자 지시: **"다음 세션에서 전부 수정하고 확인 후 재발행하자."** 커밋에 AI 서명을 넣지 않는다. 새 코드에 주석을 쓰지 않는다. 푸시는 이 세션에서 사용자가 승인해 왔다(태그·Release 를 지우는 일은 진행 전에 한 번 묻는다).
- 미추적 `docs/internal/TREE_ROOM_LOSS_ANALYSIS.md` 는 다른 작업의 것이다 — 건드리지 않는다.

## 착수 블록 — 이 순서로 한다

1. `git status` 로 작업 트리를 확인한다. 직전 커밋은 이 문서를 넣은 커밋이다.
2. **A. 데몬 고정 경로 + `otterminal` 헬퍼** (§2). SRS(IEEE 29148) → 시험(RED) → 구현. 보안 결정 R-5 를 다시 따져 적는다.
3. **B. 앱 실기기 확인** (§3). macOS 에서 앱의 `다시 시작` 이 세션을 유지하며 교체되는지, 터미널 안에서 `otterminal start` 가 되는지 직접 본다.
4. **C. 문서 정정** (§4). 사용자에게 고칠지 묻고 고친다.
5. 게이트 전부(§6) → 커밋 → 푸시 → CI.
6. **D. v2.0.0 재발행** (§5). 원격 Release 를 지우고 태그를 옮기는 일은 **사용자에게 먼저 묻는다.**

## 1. 지금 상태 (앞 세션이 끝낸 것)

| 커밋 | 내용 |
|---|---|
| 9445672d | ⌨ 가 inputmode 를 걷고 blur 뒤 **다음 프레임**에 focus (FR-MKB-4 개정, e2e MKB10~12). 해는 없지만 원인을 고치지 못했다(§4) |
| ecacb711 · a6be5123 | GUI 판 빌드·배포: `scripts/lib/gui-dist.sh`, 아이콘 생성기(`rust/crates/ctl/gui/tools/gen_app_icons.mjs`, 원본 `web/assets/brand/otter-01.svg`), 런처 창 아이콘(`ctl/gui/src/icon.rs`), macOS universal `.app`, Windows exe 아이콘·판 정보 리소스(`cmd/otterminal/build.rs`, `windows/otterminal.rc.in`, embed-resource 는 `gui` feature 일 때만), Linux AppImage(AppRun 이 `~/.local/share/otterminal/app/<판>/` 로 복사해 실행) |
| 6adf530b | `.gitignore` 에 호스트 GUI 산출물 |
| 25f6d7cf | 런처: 서버가 **실행 중**이어도 `다시 시작`(=`start`) — FR-GUI-27 개정, TC-GUI-36. 시험 번호 중복(15~24) 을 26~35 로 옮김 |
| 75c20ba1 | e2e `attention-mobile-touch` 가 활동 단추를 `#m-act-btn` 으로 찾는다(이름이 `Work — 1 working` 으로 바뀌어 Windows 에서 실패했다) |
| e2396347 | **그냥 빌드하면 macOS·Windows 는 앱, Linux 는 CLI** — `build.sh` 기본값, `--cli`, Windows 앱 이름 `Otterminal-windows-amd64.exe`, 릴리스는 macOS·Windows 앱만·Linux CLI+AppImage, CI·개발 스크립트는 `--cli` (GUI_APP_SRS §3.1b FR-GUI-120~125, TC-GUI-37~40) |

- 원격 v2.0.0 Release(태그 → 75c20ba1)는 **옛 구성**으로 발행돼 있다: `otterminal-darwin-*`·`otterminal-windows-amd64.exe`·`otterminal-windows-amd64-gui.exe` 가 들어 있다. e2396347 의 새 구성은 아직 발행되지 않았다.
- e2396347 의 release.yml(macOS·Windows CLI 작업 삭제, 앱 작업 이름 변경)은 **실제 CI 에서 아직 돈 적이 없다.**
- 스펙: `docs/internal/GUI_APP_SRS.md` §3.1a(FR-GUI-110~116)·§3.1b(FR-GUI-120~125)·§4.1 TC-GUI-26~40.
- 시험: `node --test scripts/test/gui-dist.test.mjs`(15), `cargo test -p otter-ctl-gui`(119).

## 2. A — 데몬 고정 경로 + `otterminal` 헬퍼

### 2.1 사용자 보고 (그대로)
```
$ /Users/me/personal/otterminal/Otterminal.app/Contents/MacOS/otterminal start
otterminald 를 세션을 유지하며 교체합니다...
❌ otterminald 교체 실패 (reload_exe): 데몬 자신의 실행 파일이 아닙니다: /Users/me/personal/otterminal/Otterminal.app/Contents/MacOS/otterminal (데몬 /Users/me/personal/otterminal/otterminal) — otterminal start --refresh-daemon 을 쓰세요
```
런처의 `다시 시작` 을 눌러도 같다.

### 2.2 원인
- `rust/crates/daemon/swap/src/validate.rs:90` — 교체 대상은 **데몬 자신의 실행 파일 경로**(기동 때 정한 값)와 같아야 한다.
- 근거: `docs/internal/DAEMON_SESSION_KEEP_SRS.md` 152~154행(검사 표), **R-5**(338행): 아무 경로나 받으면 홈을 마운트한 샌드박스 창이 바이너리를 써 두고 데몬에 교체를 시켜 사용자 권한으로 실행 — 샌드박스 탈출(2026-11-18 보안 검토). **검사를 풀지 않는다.**

### 2.3 설계 (사용자와 합의한 방향)
- 헬퍼 목록(`rust/crates/shared/otterenv/src/lib.rs:21` `helper_names()` = otterctl·edit·download·detach·open-url)에 **`otterminal`** 을 더한다. argv[0] 이 `otterminal` 이면 보통 CLI 다.
- **데몬은 늘 고정된 자리에서 돈다**: start 할 때마다 지금 바이너리를 `~/.otterminal/bin/` 의 고정 경로로 **원자적으로 복사**하고(macOS 는 서명 캐시 때문에 새 inode — `build.sh` 주석 참고), 데몬은 그 복사본으로 띄운다. 그러면 어느 바이너리(앱·`./otterminal`)로 start 해도 교체 경로가 같아 R-5 검사를 그대로 통과한다.
- 보안 논증: 그 자리를 덮어쓸 수 있는 쪽은 지금도 훅이 실행하는 헬퍼(`otterctl`)를 덮어쓸 수 있다 — R-5 의 "교체가 권한을 넓히지 않는다" 가 그대로 선다. **샌드박스 마운트에 `~/.otterminal` 이 들어가는지 확인하고** R-5 개정에 적는다.
- 지금 헬퍼는 macOS·Linux 에서 **실행 중 바이너리로의 심볼릭 링크**, Windows GUI 판에서는 **콘솔로 고친 사본**(FR-GUI-16, `shared/runtime/src/lib.rs` `install_with`)이다. 고정 경로 복사본과 `otterminal` 헬퍼의 관계(링크 대상을 복사본으로 할지)를 설계에서 정한다.
- Windows 는 **실행 중인 exe 를 덮어쓸 수 없다** — 이름을 바꿔 치우고 새로 쓰는 처리가 필요하다.
- 함께 건드릴 것: 데몬 기동 경로(`serve/mod.rs:221` 의 `runtime::install` 둘레, 데몬 spawn), 세션 유지 교체(DSK), 데몬 지문(DFP, `scripts/daemon-fingerprint.sh`·`health --daemon`).
- PATH: 터미널에는 이미 `PATH=<원래>:~/.otterminal/bin` 을 **뒤에** 붙인다(`shared/toolhub/src/env.rs:69`). 규칙은 그대로 둔다. 문서에 "otterminal 밖에서는 셸 설정에 `~/.otterminal/bin` 을 PATH 로" 를 적는다.
- 훅은 절대 경로 `~/.otterminal/bin/otterctl` 을 부른다(`agent-hooks/claude.json`) — 영향 없음을 확인한다.
- 결과로 기대하는 것: 터미널 안에서 어느 OS 든 `otterminal start` 가 되고, Windows 에서도 셸이 기다린다(콘솔 사본이므로 `| Out-Host` 불필요).

### 2.4 당장의 우회 (사용자에게 이미 안내함)
앱으로 `start --refresh-daemon` 한 번(세션을 잃는다) 또는 `./otterminal start` 로 다시 시작.

## 3. B — 앱 실기기 확인
- macOS: `scripts/build.sh` 로 앱을 만들고(`BINARY=<임시경로>` 로 두면 저장소 루트의 `./otterminal` — 지금 사용자 서버의 바이너리 — 를 덮지 않는다) 런처의 `다시 시작`·터미널 안 `otterminal start` 가 세션을 유지하는지 본다.
- **사용자 서버 교체는 먼저 묻는다.**
- 창 캡처: `screencapture -l <windowid>` 로 **그 창만** 찍는다(사용자 화면 전체 금지). 창 id 는 CGWindowList(Swift 스크립트) 로 얻는다. 맨 바이너리로 띄운 창은 캡처가 거부됐고, 앞 세션 끝 무렵엔 .app 창도 `could not create image from window` 가 났다 — 안 되면 사용자에게 보아 달라고 한다.

## 4. C — 문서가 사실과 다른 곳 (사용자 선택으로 고친다)
- `ALERT_MOBILE_CONTEXT_SRS` FR-MKB-4 개정문과 `MOBILE_IME_HANDOFF.md` §2.3 은 갤럭시 한국어 입력 실패 원인을 "같은 틱 blur·focus" 로 적었다. **실기기로 반증됐다**: 수정판에서도 재오픈 실패, v1.3.7 에서도 실패, 아무 속성 없는 textarea 에서도 한글 이벤트 0건, 사용자 확인 "어떤 페이지를 가도 똑같다". 원인은 휴대폰 Chrome/키보드 쪽이고 **사용자가 "무시하자, 알아서 고쳐지겠다"** 로 닫았다. 코드는 해가 없어 둔다.
- 결함 3(모바일 알람 목록 → 탭 이동)은 손대지 않았다(실기기 로그 없음).

## 5. D — v2.0.0 재발행
- 순서: §2·§3 을 끝내고 게이트·CI 통과 → **사용자 확인** → `gh release delete v2.0.0 --repo Biisairo/otterminal` → `git push origin :refs/tags/v2.0.0` → `git tag -d v2.0.0` → `git tag -a v2.0.0 -m v2.0.0 <커밋>` → `git push origin v2.0.0`.
- CHANGELOG [2.0.0] 은 이미 앱 구성으로 적혀 있다(`더함` 첫 항목). §2 결과를 거기에 더한다.
- 지켜볼 것: `gh run view <id> --json jobs --jq '.jobs[] | "\(.name)\t\(.status)\t\(.conclusion)"'` (jq 식은 `${}` 값으로 넘겨야 이스케이프가 안 깨진다). 직전 발행은 게이트 ~40분, 빌드 ~12분, 발행 ~5분.
- 발행 뒤 `gh release download` 로 앱을 받아 체크섬·`lipo -info`·`codesign --verify` 를 확인했다 — 같은 확인을 한다.

## 6. 변하지 않는 규약 · 게이트
- CLAUDE.md: 중·대 규모는 SRS(IEEE 29148) → 시험(RED) → 구현(GREEN). 결정이 갈리면 질문은 하나씩, 권장 답과 함께. 동작이 바뀌면 이전/새/이유. 새 코드 주석 금지. 상수 하드코딩 금지.
- 게이트: `make lint`·`make typecheck`·`npm run unit`·`node --test scripts/test/gui-dist.test.mjs`·`node scripts/check-e2e-waits.mjs`·`scripts/check-e2e-private.sh`·`cd rust && cargo fmt --all --check`·`cargo clippy --workspace --all-targets --locked -- -D warnings`·`cargo clippy -p otterminal --features gui --all-targets -- -D warnings`·`cargo deny check licenses bans sources`·`scripts/check-gui-deps.sh`·`shellcheck -x -e SC2034,SC1091 scripts/lib/gui-dist.sh`.
- e2e 는 한 번에 한 회차(`E2E_PORT_BASE=62500`, `--output /tmp/...`). 모바일 터치는 `--project mobile-touch`.
- 새 외부 crate 는 `rust/DEPENDENCIES.md`·루트 `Cargo.toml` 을 같은 커밋에서.

## 7. 값을 치르고 배운 것
- `scripts/lib/gui-dist.sh` 는 **bash 전용**(`BASH_SOURCE`). REPL 의 `$` 는 zsh 라 `. lib` 하면 경로가 틀어진다 — `bash -c '. scripts/lib/gui-dist.sh && …'`.
- `rm -rf "$0"` 꼴은 안전 검사에 막힌다 — 새 `mktemp -d` 를 쓴다.
- macOS 26 은 여백·투명 모서리가 있는 옛 아이콘을 **회색 틀**에 가둔다 — icns 는 바탕색 `#2e2b31` 로 꽉 채우고 그림을 6% 안쪽에(생성기에 반영됨). Finder 아이콘 확인은 `NSWorkspace.shared.icon(forFile:)` 를 PNG 로 떠 본다.
- Windows 앱(GUI subsystem)은 셸이 기다리지 않는다 — PowerShell `| Out-Host`, cmd `start /wait`. CI 의 Windows 실행은 `--cli` 빌드여야 한다.
- Windows e2e 에는 흔들리는 시험이 있다: `activity.spec.ts` V-5(정정 늦게 도착), `perf-chat-handover` H1. 실행마다 다르다. `gh run rerun` 은 dongyo12 계정에 403.
- AppImage 도구 고정: appimagetool 1.9.1, type2-runtime 20251108 (release.yml 매트릭스의 sha256). appimagetool 은 `APPIMAGE_EXTRACT_AND_RUN=1`.
- 갤럭시 IME 실험 도구 만드는 법: 독립 HTML(입력칸 A~E + 이벤트 로그 + POST 전송)을 node 서버로 `0.0.0.0` 에 띄워 Tailscale IP 로 접속. 격리 인스턴스는 호스트 이름(`myaddress`) 접근을 421 로 거절하니 IP 로.

## 8. 유효한 사용자 결정
- 아이콘은 `otter-01`(콘솔 안 수달).
- 세 OS 모두 "더블클릭하면 바로 실행되는 프로그램": macOS universal `.app`, Windows exe(아이콘), Linux AppImage. `.dmg` 는 고르지 않았다(zip).
- 그냥 빌드하면 macOS·Windows 는 앱, Linux 는 CLI. 앱으로 CLI 를 부른다. 릴리스는 macOS·Windows 앱만.
- 앱으로 CLI: 처음엔 "앱 경로 직접" 을 골랐고, 이어서 **`~/.otterminal/bin` 에 `otterminal` 을 두고 터미널 PATH 로, start 때마다 갱신** 에 동의했다(빌드가 아니라 start 때 넣는다 — 앞 세션 권고를 받아들임).
- 런처 `다시 시작` 은 서버가 떠 있을 때도 된다.
- 모바일 한국어 입력 건은 무시(휴대폰 쪽).
