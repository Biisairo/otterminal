# CI 초록 인계 — 다음 세션 착수 문서 (2판)

- 작성: 2026-11-30. 1판(edb1622b)을 이은 세션이 맥락 기준으로 넘긴다.
- 작업 위치: 저장소 루트(`main`). 이 문서와 코드가 다르면 코드가 기준이다.
- 커밋은 사용자가 승인했다. **푸시는 "일정 작업 이후 CI 확인 시" 에 한다**(2026-11-30 사용자 지시). 커밋할 때마다 푸시하지 않는다. 커밋 메시지에 AI 서명을 넣지 않는다.

## 착수 블록 — 이번 세션의 지시 전부

**목표(사용자 지시): 모든 OS 에서 CI(`verify`)와 e2e 가 통과하게 만든다.**

1. 이 문서를 끝까지 읽는다. `git status` 로 확인한다(`docs/internal/TREE_ROOM_LOSS_ANALYSIS.md` 는 다른 작업의 미추적 파일이다. 건드리지 않는다).
2. `gh run list -w verify -L 3` 로 ea7e8354 실행(46334716589)을 본다. 이 실행은 §2 와 같아야 한다.
3. §3 의 Windows 단위 시험 실패를 **갈래 순서대로** 고친다. 갈래 하나를 고칠 때마다 다음을 한다.
   - 로컬 시험
   - 교차 검사: `rust/scripts/cross-check.sh x86_64-pc-windows-msvc x86_64-unknown-linux-gnu`
   - `cargo fmt --all --check`, 커밋
   - 몇 갈래가 쌓이면 푸시하고 CI 를 본다
4. `verify` 가 전부 초록이면 `.github/workflows/e2e.yml` 의 `if: false` 를 걷어 e2e(Ubuntu·Windows 8샤드)를 켠다. 사용자 답은 "모두 되게 한다면 켠다" 였다. 이 결정은 2026-11-04 결정(로컬 macOS 만)을 뒤집으므로 e2e.yml 의 주석도 고친다.
5. 임시 워크플로 `.github/workflows/win-diag.yml` 은 끝나면 지운다. 그 전까지는 Windows 의 일부 crate 시험과 종단간을 빨리 다시 돌리는 데 쓴다. 대상 crate 는 이 파일의 `-p` 목록을 고쳐 바꾼다.
6. 그 뒤 GUI_APP_HANDOFF §2.3(빌드·배포) → §2.4(문서) → §2.5(OTP 도우미 이식) 순서로 진행한다.

## 1. 이 세션에서 끝낸 것 (모두 main 에 푸시함, 마지막 ea7e8354)

| 커밋 | 내용 |
|---|---|
| 729865ed | GUI 의 `cargo fmt` 위반 |
| 0bf5426b | 시험의 짧은 임시 폴더를 `otter_shared_testpath::short_tmp()` 로 모음. 유닉스는 `/tmp`, Windows 는 `temp_dir()` |
| 671c077e | `.gitattributes`: `decisions.md`·`errdoc/testdata/errors.md` 를 `eol=lf` 로 고정(Windows 의 CRLF) |
| bed2311f | platform IPC 의 스레드 의미론 시험(accept 전 dial, 막힌 read 옆의 write, shutdown 이 막힌 read 를 깨움). 감시 시한이 멈춤을 실패로 바꾼다 |
| d22e5588 | **Windows AF_UNIX 읽기·쓰기를 overlapped I/O 로 바꿈**(`rust/crates/shared/platform/src/ipc/sys_windows.rs`). §4 참고 |
| 62e914c4 | 깨움 훅의 채팅 대기가 데몬 교체 뒤에 다시 붙음. 닫히는 채팅 서버는 대기에 0건으로 답하지 않음. `AGENT_MSG_REWAKE_SRS` FR-AMW-27·TC-AMW-17 |
| e1b3a0c1~ea7e8354 | daemon ipc 의 실제 셸 시험(PowerShell), runtimebin 시험의 Windows 차이 4건, zip 골든의 DOS 시각, GUI `eprintln!`(check-logging), 데몬 부트 시험(떼어 띄움·로그 이스케이프·`$PID`·`testpath::daemon_handover()`), curve25519-dalek 5.1.0(RUSTSEC-2026-0620) |

정확한 목록은 `git log --oneline edb1622b..ea7e8354` 로 본다.

## 2. CI 의 지금 상태 (ea7e8354, 실행 46334716589)

| 잡 | 상태 |
|---|---|
| frontend · gates · linux-runtime · test (ubuntu) | ✅ |
| **windows-runtime** | ✅ Rust 포팅(810934de) 이후 처음 통과했다. win-diag 의 종단간도 26/0 이다 |
| **test (windows)** | ❌ 133건 실패, 22개 target. 멈춤은 없다. 이번에 처음으로 끝까지 돌았다 |

전체 로그는 `gh api repos/{owner}/{repo}/actions/jobs/141572294775/logs` 로 받는다. 실패한 시험과 패닉 문구는 이렇게 뽑는다.

```
grep -E "thread '.*' \([0-9]+\) panicked at" -A3 <로그>
```

## 3. Windows 단위 시험 실패의 갈래 (고칠 순서)

실패한 crate: daemon-boot(tests/daemon) · gocompat · helper-runtimebin · shared-edge · shared-edgerelay · shared-gittest · shared-platform · shared-release · shared-sandbox · shared-toolhub · shared-updatecheck · webserver-domain-git-core · -git-query · -git-write · -lsp · -submodule · -worktree · -wsentry · webserver-fswatch · webserver-gitapi · webserver-httpapi · webserver-hub.

1. **`\\?\` 접두사와 짧은 이름 (가장 많다. git·gitapi·worktree·httpapi 의 runs·init 등)**
   - `git init -q --bare \\?\C:\...\remote.git` 이 `cannot mkdir … Invalid argument` 로 실패한다. 경로를 `std::fs::canonicalize` 로 만든 자리다(Windows 의 verbatim 접두사). 시험 도우미가 만드는 경로에서 `\\?\` 를 빼야 한다. 제품 코드에도 canonicalize 를 그대로 git 에 넘기는 자리가 있는지 확인한다(`gitapi init` 시험이 `\\?\` 를 기대값으로 쓰고 있다).
   - 러너의 `TEMP` 는 8.3 짧은 이름 `C:\Users\RUNNER~1\…` 이고, git 이나 canonicalize 는 긴 이름 `runneradmin` 을 돌려준다. 그래서 `assert_eq!(repo_root, tmp)` 류가 갈린다. 시험의 기대값을 같은 방식으로 정규화하거나, 임시 폴더를 처음부터 긴 이름으로 만든다. 도우미 후보: `otter_shared_gittest::TempDir::new`(`std::env::temp_dir()` 를 쓴다), `testpath`.
   - worktree 의 `remove_listed_*` 는 "등록된 worktree 가 아니다" 로 거절한다. 짧은 이름과 긴 이름을 대조하다 생긴 **제품 결함**일 수 있다. 먼저 판정한다.
2. **OS 오류 문구** — Go/POSIX 문구(`connection refused`, `address already in use`, `no such file or directory`, `$PATH`)를 기대한다. Windows 에서는 OS 문구가 나온다(Go 의 Windows 판도 같다). 이미 고친 예는 runtimebin `httpexit_golden` 의 `WINDOWS_REFUSED` 상수다. 여러 crate 에 걸치므로 `testpath` 에 "이 OS 의 errno 문구" 도우미를 두는 쪽을 검토한다. `otter_gocompat::oserr::errno_string(code)` 가 OS 문구를 낸다.
3. **닫힌 포트 접속의 시간** — Windows 는 닫힌 localhost 포트로 접속하면 약 2초 뒤에 거절된다. 그래서 짧은 시한의 시험이 `context deadline exceeded` 를 받는다(gocompat `neturl_err::connection_refused*`). runtimebin `httpexit_golden` 의 남은 실패(`malformed HTTP response`, 1284번째 줄)도 포트 재사용이나 시간 문제일 수 있다.
4. **하나씩 따질 것**
   - daemon-boot `boot_listens_and_saves_on_signal`: "종료 신호에 끝나지 않는다". 떼어 띄워도 CTRL_BREAK 로 데몬이 끝나지 않는다. 제품의 Windows 정중한 종료를 확인한다.
   - submodule `check_path_strongest_rules`: `C:x` 를 "드라이브 경로" 가 아니라 "절대경로" 로 판정한다.
   - toolhub `derived_and_tab_names`: `"\\"` 와 `"/"` 의 차이.
   - platform `secrets::keychain_account`, `shell::posix_shell_hook_path_is_cleaned`, `procinfo::darwin::…`: OS 전용 전제다. 능력으로 건너뛰거나 기대값을 OS 별로 둔다.
   - fswatch `paths_map_back_under_given_root`: `/private/tmp` 를 기대한다(macOS 전제).
   - lsp `tunnel::paths_set_validates_persists_and_status_uses_it`, wsentry `link_rules_do_not_call_each_other`, httpapi 의 골든 여럿(`responses_match_go_golden`·`golden_55x`·`files_match_go_golden`), hub `gitwatch::*`(시간), edgerelay `listen_fresh_refuses_live_and_clears_dead`(`sock.exists()`).
5. 시험만 고치는 경우가 대부분이다. **제품 동작을 바꾸게 되면** 이전 동작·새 동작·이유를 기록하고, 해당 SRS 를 함께 고친다.

## 4. 값을 치르고 배운 것

- **Windows AF_UNIX: 한 스레드가 블로킹 `recv` 에 막혀 있으면 같은 소켓에 대한 다른 스레드의 `shutdown` 이 함께 막힌다**(CI 실측). chatsock 시험이 멈춘 원인이었고, windows-runtime 에서 서버가 데몬에 붙지 못한 원인이었다. 지금은 overlapped(`WSARecv`/`WSASend` + 사건 대기)를 쓴다. 시한은 `SO_RCVTIMEO` 가 아니라 소켓이 들고 있는 값(`read_ms`·`write_ms`)으로 센다. `shutdown` 은 먼저 `CancelIoEx` 로 대기 중인 입출력을 취소하고, 취소된 읽기는 0(EOF)을 돌려준다.
- Windows AF_UNIX 에서 없는 종단으로 dial 하면 `NotFound` 가 아니라 `ConnectionRefused`(WSAECONNREFUSED)다.
- Windows 러너의 셸은 PowerShell 이다. `printf` 가 없고, `sleep` 은 자식 프로세스가 없는 cmdlet 이고, `$$` 는 pid 가 아니다(`$PID` 를 쓴다). 능력 질의 `otter_shared_testpath::posix_shell()` 을 쓴다.
- 시험에서 OS 를 가르는 질의는 `testpath::caps` 에 능력 이름으로 둔다(`daemon_handover()` 를 이번에 더했다).
- JSON 에 Windows 경로를 넣는 시험은 `testpath::json_inner` 로 이스케이프한다. 데몬 로그의 msg 도 따옴표로 감싸고 `\\` 를 이스케이프한다.
- `cargo test -p A -p B` 는 `--no-fail-fast` 없이는 첫 실패에서 멈춘다.
- 워크플로의 `run:` 에 `ipc::` 처럼 `: ` 가 들어가면 YAML 이 깨진다. `actionlint` 로 미리 본다(로컬에 있다).
- clippy 는 `eprintln!("x {}", "lit")` 을 막는다(`print_literal`). 임시 추적 줄도 CI 를 깬다.
- 1판 §4 의 내용(`cargo` 래퍼, `gh run view --log-failed`, 잡 로그 받기, Windows test 45분 상한, GUI·웹 화면 확인법)은 그대로 유효하다. `git show edb1622b:docs/internal/CI_GREEN_HANDOFF.md` 로 본다.

## 5. 변하지 않는 규약

- 상수를 하드코딩하지 않는다. 시험 도우미에도 이름 붙은 상수를 둔다. 제품 코드에서 OS 를 가르는 분기는 platform 이음매 안에만 둔다(gates 의 이음매 검사).
- gates 에 cargo fmt, clippy `-D warnings`, cargo deny, check-logging, 이음매 검사, check-srs-* 가 있다. 푸시 전에 바뀐 범위를 로컬에서 돌린다.
- 중·대 규모 변경은 SRS(IEEE 29148)를 먼저 고친다.

## 6. 보고할 것 (문서와 코드의 불일치)

- `docs/internal/archive/rust-port/issues/1.4.5-platform-IPC.md` 는 "Windows 는 블로킹 Winsock 호출을 쓴다" 고 적었다. 지금은 overlapped 다. 보관 문서라 고치지 않았다. 사용자에게 고칠지 묻는다.
