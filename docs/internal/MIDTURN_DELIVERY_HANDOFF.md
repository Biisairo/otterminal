# 턴 도중 전달, CI 캐시의 마무리 — 인계 문서

## 착수 블록 — 이번 세션이 할 일

할 일 목록에도 같은 항목이 있다. 이 순서로 한다.

1. **에이전트 메시지를 턴 도중에 전달한다** — 먼저 진짜 claude 로 잰다. 지시로 따르면 적용한다. §1
2. **CI 의 결과를 본다** — `verify` 51728808585 와 `e2e` 51728808590. 1을 하는 동안 돈다. 끝나면 §2 를 한다

사용자의 허락(2026-12-25, "진행해봐 둘다"):

- 로컬 커밋 6개의 push. **`6becc405` 까지 push 했고 이 허락은 끝났다.** 이 문서의 커밋은 push 하지 않았다
- 1의 측정을 위해 격리 인스턴스에 `~/.claude` · `~/.claude.json` · `~/Library` 를 연결하는 것. 조건: 끝나면 인스턴스와 연결을 지운다. 이번 측정에만 해당한다

허락되지 않은 것: 새 push · 릴리즈 · 운영 인스턴스(:58146) · 사용자의 탭과 데이터(`~/.otterminal`) · GitHub 이슈 · e2e 전량 · GitHub Actions 캐시의 삭제 · AppImage 의 서비스 문제(§3, 사용자가 답하지 않았다).

## 1. 턴 도중 전달

- 배경, 사용자 결정, 고칠 요구사항의 목록은 `SETTINGS_SERVER_OPS_HANDOFF.md` §3 에 있다. 그대로 유효하다. 먼저 읽는다.
- 요점: `$.prompt.submit({ text, wait: false })` 는 도는 도구가 끝난 뒤 같은 턴에 들어간다. **다른 에이전트의 메시지만** 이렇게 넣는다. 사용자의 채팅과 텔레그램 글, 서버의 Todo 변경 글은 지금처럼 턴이 끝난 뒤에 넣는다.
- 잴 것: 턴 도중에 받은 엔벨로프를 claude 가 지시로 따르는가. 옛 깨움 훅에서는 따르지 않았다(`AGENT_MSG_REWAKE_SRS` §2.3b). 따르지 않으면 적용하지 않고 사용자에게 알린다.
- 측정 방법: `AGENT_PROMPT_SUBMIT_SRS` §5.1 과 할 일 "진짜 claude 로 채팅 되알림과 Todo 알림을 확인한다" 의 메모와 결과.
- 적용하면 스펙(`AGENT_PROMPT_SUBMIT_SRS`) → 시험 → 구현 순서로 한다. 중단(Esc) 뒤에는 넣지 않는 규칙과, 결과를 받기 전에 끊긴 경우를 다시 정한다.

## 2. CI 의 마무리

- 볼 것 1: `gates` 의 `캐시 정리` 가 통과하는가(`afd4a724`), 저장된 `gates` 캐시의 크기(이전 13.6~21.0GB).
- 볼 것 2: `test` 가 이번에 캐시를 받는가. 받기 · 컴파일 · 전체 시간을 `CI_GATES_SRS.md` §5.1 의 "바꾼 뒤의 실측" 표 아래에 적는다. 캐시가 없던 회차는 Windows 14분 29초, Linux 13분 25초다. 키는 `Cargo.lock` 의 해시인데 이번 push 가 `Cargo.lock` 을 바꿨다. 그래서 같은 키가 아니라 `restore-keys` 로 받을 것이다(확인하지 않았다).
- 볼 것 3: 새로 넣은 코드가 Windows 와 Linux 에서 통과하는가. 이 PC 에서는 macOS 로만 돌렸다.
- **이전 `e2e`(51714873355)도 실패했다.** Windows 8번 샤드의 2건이다. 원인을 조사하지 않았다. 이번에도 실패하면 조사하고, 통과하면 간헐적 실패로 사용자에게 알린다.
  - `e2e/perf-i18n-parts.spec.ts:121` TC-I18P-2
  - `e2e/term-nudge-altscreen.spec.ts:110` V-TRS-7b

## 3. 사용자의 답을 기다리는 것

- **AppImage 의 서비스**: AppImage 로 돌면서 `service install` 을 하면 정의가 옛 판의 복사본(`~/.local/share/otterminal/app/<판>`)을 가리킨다. 업데이트해도 감독자가 옛 판을 되살린다(`SETTINGS_SERVER_OPS_SRS` R-4). 고치는 쪽을 권했고 답이 없었다. 답 없이 고치지 않는다.

## 어디까지 왔나

모두 main 에 push 했다.

- `863f9695` systemd 정의에 `KillMode=process` 를 넣고 다시 시작 한도를 `[Unit]` 으로 옮겼다. 실측은 `SETTINGS_SERVER_OPS_SRS` §7
- `afd4a724` 캐시 정리가 `llvm-cov-target` 을 빌드 대상으로 다루던 것을 고쳤다
- `62c907da` 설치 코드를 `shared/release/src/install.rs` 한 벌로 모았다
- `d9ff6555` · `6becc405` 설정의 업데이트 확인 · 설치 · 서버 다시 시작(API 와 화면)
- 검증: Rust 전체 4,970건, 프론트 단위 2,294건, 관련 e2e 11건, `make gates` 통과. macOS 격리 인스턴스와 launchd 에서 실물로 확인했다. 새 systemd 정의로 새 서버를 돌리는 것, AppImage, Windows 의 실물 확인은 하지 않았다

## 값을 치르고 안 것

- `make gates` 만으로는 부족하다. `exec_gate`(맨 이름으로 프로그램 실행 금지)와 `errdoc` 의 정답 자료(`rust/crates/ctl/errdoc/testdata/errors.md`)는 전체 시험에서만 걸린다. 오류 코드를 더하면 `docs/external/errors.md` 를 다시 만들고 그 정답 자료에 복사한다.
- `/proc` 읽기는 platform crate 안에만 둔다. 프론트의 시간 상수는 `constants*.js` 에 둔다.
- 격리 인스턴스는 `env -i HOME=<임시> PATH=… <사본> start --isolated --server-only` 로 띄운다. 이 탭의 환경에는 운영 홈을 가리키는 변수가 있다. 실행 파일은 `rust/target` 밖으로 복사한다. macOS 에서는 이미 실행한 파일 위에 덮어쓰지 말고 새 폴더에 복사한다.
- podman 의 `podman-machine-default` 는 디스크 파일이 없어 뜨지 않는다. Linux 가 필요하면 이름이 다른 일회용 VM 을 만들고 끝나면 지운다. systemd 컨테이너는 `--systemd=always` 와 debian:13 으로 됐다.

## 변하지 않는 규약

- `AFTER_2_1_0_HANDOFF.md` 의 「변하지 않는 규약」 이 그대로 유효하다. PATH 는 `~/.local/share/cargo-gc/bin`, 그다음 `~/.rustup/toolchains/1.96.0-aarch64-apple-darwin/bin` 이 앞이다.
- Rust 시험은 `rust/` 에서 `./scripts/hermetic.sh cargo test` 로 돌린다. 전체는 `--workspace --no-fail-fast` 를 붙인다.
- SRS 의 결정 표를 고치면 저장소 뿌리에서 `cargo run -q --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions` 를 돌린다.
- 커밋 전에 `make gates` 와 `scripts/check-old-editor-name.sh` 를 돌린다. 커밋 메시지에 AI 서명을 넣지 않는다. 코드에 주석을 새로 쓰지 않는다.
- 동작을 바꾸면 스펙 → 시험(실패 확인) → 구현 순서로 한다.
