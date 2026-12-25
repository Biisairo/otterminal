# 설정의 업데이트 · 다시 시작, 턴 도중 전달, CI 캐시 확인 — 인계 문서

## 착수 블록 — 이번 세션이 할 일

사용자가 셋 다 권한 대로 승인했다(2026-12-25, "전부 확인"). 이 순서로 한다. 할 일 목록에도 같은 셋이 있다.

1. **CI 캐시의 효과를 잰다** — main 의 `verify` 실행 51714873337(커밋 `a3c670a3`)을 본다. §1
2. **설정에 현재 판 · 업데이트 확인 · 설치 · 서버 다시 시작을 넣는다** — `SETTINGS_SERVER_OPS_SRS.md` 가 승인된 스펙이다. §2
3. **에이전트 메시지를 턴 도중에 전달한다** — 먼저 재고, 지시로 따르면 적용한다. §3

허락되지 않은 것: push(이번 허락은 `a3c670a3` 까지의 커밋 7개로 끝났다) · 릴리즈 · 운영 인스턴스(:58146) · 사용자의 탭과 데이터(`~/.otterminal`) · GitHub 이슈 · e2e 전량 · GitHub Actions 캐시의 삭제.

## 1. CI 캐시

- 바꾼 것: `87eb88d5`. 근거와 실측은 `CI_GATES_SRS.md` §5.1(FR-CIC-1~3)이다.
- 첫 실행은 캐시가 없거나 옛 캐시를 받는다. 키는 `Cargo.lock` 과 툴체인의 해시라 이번에 바뀌지 않았다. **같은 키의 옛 캐시가 남아 있으면 새로 저장하지 않는다.** push 직전의 목록에는 `test` 와 `gates` 의 main 캐시가 없었으므로 이번 실행이 저장할 것으로 보인다. 확인하지 않았다.
- 볼 것: `Post Run ./.github/actions/rust` 의 시간, `캐시 정리` 단계의 출력(`target: …MB -> …MB`), `gh api repos/{owner}/{repo}/actions/caches` 의 크기.
- 견줄 값(이전): `gates` 캐시 13.6~21.0GB. Windows `test` 는 캐시가 없을 때 컴파일 15분 20초와 저장 7분 15초, 있을 때 받기 3분 20초와 컴파일 11분 26초. Linux `test` 는 캐시가 있을 때 컴파일 1분 56초였다. 증분 산출물을 버렸으므로 Linux 는 조금 느려질 수 있다.
- 캐시를 받는 효과는 이번 실행 다음의 실행에서만 보인다. 그 push 는 사용자에게 묻는다.
- 이번 실행에서 `hole_is_requested_and_filled` 와 `shell_probe_real_shell` 이 통과하는지도 본다.

## 2. 설정의 업데이트와 다시 시작

- 스펙: `SETTINGS_SERVER_OPS_SRS.md`(승인·구현중). Q-1 은 (가), 접속이 허용된 모든 기기다(D-SSO-5).
- **R-2 를 먼저 잰다.** systemd 의 기본 `KillMode=control-group` 은 서버가 끝날 때 같은 단위에서 띄운 데몬도 끝낼 수 있다. 사실이면 지금의 `service install` 에도 있는 결함이므로 사용자에게 알린다. Linux 가 필요하다.
- 읽을 코드
  - 설치: `rust/crates/ctl/gui/src/updater.rs` · `selfupdate.rs`, `rust/crates/ctl/cli/src/update.rs`, `rust/crates/shared/release/src/artifact.rs`
  - 확인: `rust/crates/shared/updatecheck/src/lib.rs`(`trigger` 는 토글이 꺼지면 나가지 않는다), `rust/crates/webserver/httpapi/src/update_api.rs`
  - 다시 시작: `rust/crates/ctl/cli/src/handoff.rs`(대리 프로세스의 선례), `start.rs`(`kill_port` 가 옛 서버를 내린다), `service.rs`(launchd `KeepAlive`, systemd `Restart=always`)
  - 화면: `web/js/core/settings-server.js`(`Server` 갈래), `update-controller.js`, `version-watch.js`, `web/index.html` 의 `panel-server`, `e2e/update-notice.spec.ts`(`update` 토픽을 바꿔 끼우는 법)
- 서버는 GUI crate 에 의존할 수 없다(`scripts/check-gui-deps.sh`).
- AppImage 는 `~/.local/share/otterminal/app/<판>` 의 복사본으로 돈다. 바꾼 뒤에는 `$APPIMAGE` 를 실행해야 새 판이 뜬다(FR-SSO-35).

## 3. 턴 도중 전달

- 사용자 물음(2026-12-25): 작업이 길면 플러그인이 넘긴 프롬프트가 너무 오래 대기한다. 사용자의 큐처럼 곧바로 들어가게 할 수 있나.
- 확인한 것: `$.prompt.submit({ text, wait: false })` 는 도는 도구가 끝난 뒤 같은 턴에 들어간다. 타입 선언은 "speaks for no person, `asUser` or not" 이라고 적는다. 실측 P-5 에서도 `sentAs: system` 이었다. 사용자가 친 글과 똑같이 넣는 길은 찾지 못했다.
- 사용자 결정: **다른 에이전트의 메시지만** 턴 도중에 넣는다. 사용자의 채팅과 텔레그램 글은 지금처럼 턴이 끝난 뒤 사용자의 말로 전달한다.
- 먼저 잴 것: 턴 도중에 받은 엔벨로프를 claude 가 지시로 따르는가. 옛 깨움 훅에서는 따르지 않았다(`AGENT_MSG_REWAKE_SRS` §2.3b). 따르지 않으면 적용하지 않고 사용자에게 알린다.
- 적용하면 `AGENT_PROMPT_SUBMIT_SRS` 를 먼저 고친다. 부딪히는 자리: FR-PSM-11 · 13 · 14 · 17 · 20 · 22, D-PSM-4 · 5. 특히 중단(Esc) 뒤에는 넣지 않는 규칙과, 결과를 받기 전에 끊긴 경우를 다시 정해야 한다.
- 서버가 만드는 Todo 변경 글은 사용자 큐다(D-TDO-8). 이번 결정에 들지 않는다.
- 진짜 claude 를 쓰는 격리 실측의 방법과 허락의 조건은 `AGENT_PROMPT_SUBMIT_SRS` §5.1 과 할 일 "진짜 claude 로 채팅 되알림과 Todo 알림을 확인한다" 의 메모에 있다. 그 허락은 2026-12-24 의 실측에 대한 것이므로 다시 연결하기 전에 사용자에게 묻는다.

## 어디까지 왔나

모두 main 에 push 했다(`a3c670a3` 까지). 이 문서와 스펙의 승인 기록은 push 하지 않았다.

- `101ff19f` · `119dca56` 채팅의 빈 자리를 연결이 바뀔 때 다시 요청한다(FR-CCB-7a). 뒤의 것은 보안 검토의 지적(요청 상한)을 고쳤다.
- `f9e6239f` 셸 판정 시험이 자식을 물을 때마다 다시 읽는다.
- `87eb88d5` CI 캐시.
- `eeb42c17` 답이 들어오면 막힌 Todo 를 에이전트에게 알린다(FR-TDO-136 · 137). 단위 시험으로만 확인했고 진짜 claude 로는 재지 않았다. 새 판을 설치해야 적용된다.
- 전체 Rust 시험: 4,923건 통과, 1건 실패(`decisions.md` 가 낡음). 다시 만든 뒤 그 시험과 `make gates` 가 통과했다. 전체를 다시 돌리지는 않았다. 프론트 시험과 e2e 는 돌리지 않았다(프론트를 고치지 않았다).

## 값을 치르고 안 것

- SRS 의 결정 표를 고치면 `cargo run -q --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions` 로 `decisions.md` 를 다시 만든다. 빠뜨리면 전체 시험과 게이트가 함께 실패한다.
- 간헐적 실패의 추정은 순서를 강제로 벌려 확인한다. 셸 판정 시험은 짧은 자식만 끼워서는 재현되지 않았고, `busy` 와 표 읽기 사이를 300ms 벌리자 매번 재현됐다.
- tokio 의 `max_blocking_threads(1)` 로 `spawn_blocking` 의 순서를 시험에서 막을 수 있다(`hole_seen_before_link_opens_is_requested`).
- 태그에서 저장한 GitHub 캐시는 다른 브랜치와 태그가 쓰지 못한다.

## 변하지 않는 규약

- `AFTER_2_1_0_HANDOFF.md` 의 「변하지 않는 규약」 이 그대로 유효하다. PATH 는 `~/.local/share/cargo-gc/bin`, 그다음 `~/.rustup/toolchains/1.96.0-aarch64-apple-darwin/bin` 이 앞이다.
- Rust 시험은 `rust/` 에서 `./scripts/hermetic.sh cargo test` 로 돌린다. 전체는 `--no-fail-fast` 를 붙인다.
- 커밋 전에 `make gates` 와 `scripts/check-old-editor-name.sh` 를 돌린다. 커밋 메시지에 AI 서명을 넣지 않는다. 코드에 주석을 새로 쓰지 않는다.
- 동작을 바꾸면 스펙 → 시험(실패 확인) → 구현 순서로 한다.
