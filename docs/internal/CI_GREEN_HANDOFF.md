# CI 초록 인계 — 다음 세션 착수 문서

- 작성: 2026-11-30. 웹 수달 그림·웹/GUI unslop 을 끝내고 CI 를 고치던 세션이 맥락 기준으로 넘긴다.
- 작업 위치: 저장소 루트(`main`). 이 문서와 코드가 다르면 코드가 기준이다.
- 원격 main 에 **직접 푸시**하는 것이 사용자 승인된 방식이다(2026-11-30). 커밋 메시지에 AI 서명 금지.

## 착수 블록 — 이번 세션의 지시 전부

**목표(사용자 지시): 모든 OS 에서 CI(`verify`)와 e2e 가 통과하게 만든다.**

1. 이 문서를 끝까지 읽는다. `git status` 확인(`docs/internal/TREE_ROOM_LOSS_ANALYSIS.md` 는 다른 작업의 미추적 파일 — 건드리지 않는다).
2. `gh run list -w verify -L 3` 로 `9960a079` 실행의 결과를 본다(§2 예상과 대조).
3. §3 의 순서로 고친다. 하나 고칠 때마다: 로컬 시험·교차 검사(`rust/scripts/cross-check.sh x86_64-pc-windows-msvc x86_64-unknown-linux-gnu`) → 커밋 → `git push origin main` → CI 확인.
4. `verify` 가 전부 초록이 되면 `.github/workflows/e2e.yml` 의 `if: false` 를 걷어 e2e(Ubuntu·Windows 8샤드)를 켠다 — 사용자 답: "모두 되게 한다면 켠다". 그 결정은 2026-11-04 결정(로컬 macOS 만)을 뒤집으므로 e2e.yml 주석도 고친다.
5. 그 뒤 GUI_APP_HANDOFF §2.3(빌드·배포) → §2.4(문서) → §2.5(OTP 도우미 이식).

## 1. 이번 세션에서 끝낸 것 (전부 main 에 푸시됨)

| 커밋 | 내용 |
|---|---|
| 5702b0b0 | 웹 수달 그림 (WEB_BRAND_ART_SRS) |
| 8eb63c80 | GUI_APP_SRS 상태 값 고침 |
| c8609032 | 웹·GUI unslop (WEB_GUI_UNSLOP_SRS) |
| 2f130374 | GUI Windows 컴파일(`windows-sys` `Win32_System_Registry`), `platform::hide_console`(이음매 게이트), verify 의 인라인 script 오인 |
| 9960a079 | darwin 교차 검사용 `rust/scripts/cross-check-include/TargetConditionals.h`, edge 포트 재적용 시험 대기, rg 없는 호스트의 HTTP grep 골든 건너뜀, **FR-GUI-8 게이트 `scripts/check-gui-deps.sh`**(gates 잡에 연결) |

GUI_APP_HANDOFF §2.2 는 교차 검사·FR-GUI-8 게이트까지 끝났다. 남은 것은 CI 초록이다.

## 2. CI 의 지금 상태 (2f130374 실행 46324320631 기준)

| 잡 | 상태 | 비고 |
|---|---|---|
| frontend | ✅ | |
| linux-runtime | ✅ | 2f130374 에서 처음 통과 |
| gates | ❌ → 9960a079 로 고쳤을 것 | darwin 교차 빌드의 `TargetConditionals.h`. 로컬에서 ring C 파일 14개를 `-isysroot /var/empty` 로 컴파일해 확인 |
| test (ubuntu) | ❌ → 9960a079 로 고쳤을 것 | edge `listener_reapplies_on_port_change`(시간), httpapi `golden_5572`(러너에 rg 없음) |
| test (windows) | ❌ (45분 상한으로 취소) | §3 |
| windows-runtime | ❌ | Rust 포팅 병합(810934de) 이후 **한 번도 통과한 적 없음**. 서버가 데몬에 붙지 못한다(`connected to newly started otterminald` 가 안 찍힘). 데몬은 `paned.sock` 에서 듣고 있다 |

Windows 단위 시험 전체 로그: `/tmp/otter-ci/windows-unit-46324320631.log` (없으면 `gh api repos/{owner}/{repo}/actions/jobs/141539465630/logs`).

## 3. Windows 에서 고칠 것 (순서대로)

1. **시험의 `tempdir_in("/tmp")`** — Windows 에서 `D:/tmp` 가 되어 없다(os error 3). AF_UNIX 경로 길이(108) 때문에 짧은 폴더를 쓰는 자리다.
   - `rust/crates/ctl/privhelper/src/tests.rs:171`(10건 실패), `rust/crates/daemon/boot/src/tests.rs:61`, `rust/crates/daemon/boot/tests/daemon.rs:130`, `rust/crates/helper/runtimebin/src/tests/hooks.rs`(여러 곳).
   - 고칠 꼴: Windows 는 `std::env::temp_dir()`(짧은지 확인 — 러너는 `C:\Users\RUNNER~1\AppData\Local\Temp`), unix 는 `/tmp`. 시험 도우미 하나로 모은다(상수 하드코딩 금지).
2. **`decidx` `render_matches_committed_index`(줄 2468)·`errdoc` `render_matches_golden`** — Windows 에서만 실패. 가설: git checkout 의 CRLF(autocrlf) 로 `decisions.md`·`testdata/errors.md` 가 `\r\n` 이 된다. `.gitattributes` 로 `eol=lf` 를 고정하거나 비교 전에 줄 끝을 맞춘다 — 먼저 `.gitattributes` 유무를 본다.
3. **`otter_daemon_chatsock` 시험이 멈춘다**(`close_closes_pre_hello_conn`·`calls_and_delivery`·`call_without_args`·`agent_cannot_take_user_label` 60초 넘게). 이것이 job 45분 상한을 먹는다. windows-runtime 의 "서버가 데몬에 못 붙음"과 같은 뿌리일 가능성이 크다 — Windows AF_UNIX(`rust/crates/shared/platform/src/ipc/sys_windows.rs`)의 블로킹 `recv`/`accept`/`shutdown` 의미론(소켓을 닫거나 shutdown 해도 다른 스레드의 블로킹 recv 가 깨지지 않는 등)을 의심한다. 우선 chatsock 시험 하나를 골라 무엇을 기다리다 멈추는지 코드로 좁힌다.
4. 3 을 고친 뒤 windows-runtime(`otterminal verify`)을 다시 본다. 서버 쪽 대기 흐름: `rust/crates/cmd/otterminal/src/daemon.rs` 의 `connect_or_spawn`(데몬 띄운 뒤 2초 동안 `ToolClient::dial_with_reconnect` 재시도) → `rust/crates/webserver/toolclient/src/client.rs` `dial_with`/`inner.connect()`. 로그가 "started" 뒤로 아무것도 없으므로 dial 이 **막힌**(실패가 아니라) 것으로 본다.
5. Windows 는 로컬에서 실행할 수 없다. 진단이 필요하면 CI 로그에 남도록 `infof!` 를 더하거나, 의심 시험만 도는 임시 워크플로 단계를 쓴다(끝나면 걷는다).

## 4. 값을 치르고 배운 것

- `cargo` 는 래퍼(`cargo-gc`)다. PATH 를 줄여 돌리려면 `rustup which cargo` 의 실물을 쓴다(rg 없는 환경 재현 때 필요했다).
- `gh run view --log-failed` 는 실행이 끝나기 전에는 빈 값이다. 잡 하나의 로그는 `gh api repos/{owner}/{repo}/actions/jobs/<id>/logs`.
- `verify.yml` 에는 concurrency 가 없다 — 새 푸시가 옛 실행을 끊지 않는다. `e2e.yml` 은 끊는다(cancel-in-progress).
- Windows `test` 잡 상한은 45분이다. 멈추는 시험이 있으면 결과를 못 받고 취소된다 → 멈춤부터 없앤다.
- GUI 화면 확인: `otter-ctl-gui` 에 `screenshot-check = ["eframe/__screenshot"]` 를 잠시 더하고 `EFRAME_SCREENSHOT_TO=…` 로 실행(첫 프레임만). 서버 상태는 `GuiApp::new` 의 `app.check_health()` 를 잠시 `app.status.health_done(Some(0|1))` 로 바꿔 찍고 되돌린다.
- 웹 화면 확인: 새 탭에서 `otterminal start --isolated --foreground`, 저장소 `node_modules/playwright`. 끝나면 `OTTERMINAL_HOME=…otterminal-iso-*` 인 `otterminal d` 만 `ps -E` 로 확인해 끝낸다.

## 5. 보고할 것 (문서·코드 불일치)

- 없음(이번 세션에서 찾은 것은 고쳐서 커밋했다: BOOT_SCREEN_SRS·WORDING_COLOR_SRS·GUI_APP_SRS).
