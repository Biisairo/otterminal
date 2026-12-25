# 간헐적으로 실패하는 시험 둘과 Windows CI 캐시 — 인계 문서

## 착수 블록 — 이번 세션이 할 일

사용자가 셋 다 하라고 했다(2026-12-25, "좋아 셋다 새 세션에서 진행"). 이 순서로 한다. 할 일 목록에도 같은 셋이 있다.

1. **채팅 데몬 시험 `hole_is_requested_and_filled`** — 제품 결함일 가능성이 있는 것은 이것뿐이다. 원인을 찾는다.
2. **셸 판정 시험 `shell_probe_real_shell`** — 시험의 타이밍 문제로 추정한다.
3. **Windows CI 캐시 약 6GB** — 줄일 수 있는지 본다.

기다리는 시간만 늘리는 수정은 하지 않는다. 근본 원인을 고친다(사용자 규칙). 1 에서 제품 코드의 동작을 바꾸게 되면 스펙(IEEE 29148) → 시험(실패 확인) → 구현 순서로 한다.

허락되지 않은 것: push · 릴리즈 · 운영 인스턴스(:58146) · 사용자의 탭과 데이터(`~/.otterminal`) · GitHub 이슈 · e2e 전량 · GitHub Actions 캐시의 삭제. v2.1.1 의 push 와 태그 허락은 그 릴리즈로 끝났다. 3 의 효과는 push 해야 잴 수 있으므로, 고친 뒤 사용자에게 묻는다.

## 1. 채팅 데몬 시험

- 자리: `rust/crates/daemon/chat/src/tests_catchup.rs` 의 `hole_is_requested_and_filled`. 멈춘 곳은 `eventually("빈 자리를 요청한다")` 다.
- 실패: main 의 `verify` 실행 51697869808 의 첫 시도, `test (windows-latest)`, 2026-12-25. 같은 커밋을 다시 돌리니 통과했다. 앞선 두 실행에서도 이 시험은 실패하지 않았다.
- `eventually` 의 한도는 30초다. 느린 것이 아니라 요청(`LogWant`)이 나가지 않았거나 시험이 보지 못한 것으로 보인다. 확인하지 않았다.
- `rust/crates/daemon` 은 v2.1.0 에서 v2.1.1 까지 바뀌지 않았다. 이미 배포된 코드다.
- Mac 에서 이 시험만 동시 24개씩 600번 돌려 한 번도 재현하지 못했다. 다른 시험과 함께 돌리는 부하는 걸어 보지 않았다.
- 의심할 자리(추정): `catchup.rs` 의 `ask_holes_locked`. 보유 노드(`holders_locked`)가 그 순간 비어 있으면 요청하지 않고 돌아온다. 부르는 곳은 글이 도착할 때(`upper.rs`)와 답을 받은 뒤(`catchup.rs`)뿐이라, 한 번 놓치면 다음 글까지 다시 묻지 않는 것으로 읽힌다. 다시 이어질 때는 `linked_haves_locked` 가 따로 있다. `send_to_locked` 도 다음 홉이 없으면 조용히 버리는데, 그때 `pending` 에는 남아 60초(`LOG_TTL`) 동안 다시 묻지 않는다.
- 제품 결함이면 여러 PC 를 이은 채팅에서 빠진 글이 늦게 채워진다.

## 2. 셸 판정 시험

- 자리: `rust/crates/daemon/ipc/src/tests/wire.rs` 의 `shell_probe_real_shell`. 메시지는 "셸의 자식을 찾지 못했다".
- 실패: `release` 실행 51705158257 의 첫 시도, `gate (macos-latest)`, 2026-12-25. 다시 돌려 통과했다.
- 추정: 시험은 `busy` 를 본 뒤 프로세스 표를 한 번만 읽는다. 셸이 켜지면서 잠깐 띄운 자식 때문에 `busy` 가 나왔다가 그 자식이 사라지면, `sleep` 이 뜨기 전에 표를 읽게 된다. 재현해서 확인하지는 않았다.

## 3. Windows CI 캐시

- `verify` 의 `test (windows-latest)` 로그에서 내려받는 캐시가 5,983,270,562 바이트다.
- 다시 돌린 작업의 시간: 빌드 5분 32초, clippy 2분 25초, 시험 16분 23초, 캐시 저장(`Post Run ./.github/actions/rust`)은 6분을 넘겨 진행 중일 때까지만 봤다. v2.1.0 의 같은 작업은 전체 35분 29초였다.
- 설정: `.github/actions/rust` 와 `.github/workflows/verify.yml` · `release.yml`. 릴리스의 빌드 작업은 캐시를 쓰지 않는다(`release.yml` 머리의 설명). 캐시에 무엇이 들어가는지는 아직 보지 않았다.
- 먼저 잴 것: 무엇이 큰지, 저장이 매번 필요한지, 캐시가 없을 때의 빌드 시간. 캐시를 줄여 빌드가 더 느려지면 뜻이 없다.

## 어디까지 왔나

- v2.1.1 을 릴리즈했다(2026-12-25, 태그 `064f65fc`). 파일 10개의 구성이 v2.1.0 과 같고, macOS 앱의 체크섬과 판 번호를 확인했다.
- `510f7573` 에이전트 입력에 이미지와 파일 넣기(`TERM_ATTACH_SRS`). 진짜 claude 2.1.357 로 확인했다. codex · omp 와 실제 다른 기기에서는 재지 않았다.
- `b9d3a456` 서버가 건네지 않은 채팅 머리 줄을 되알리지 않는다(FR-PSM-39, 보안). mod 시험 31건으로 확인했고, 고친 뒤 진짜 claude 로는 재지 않았다.
- 이 문서의 커밋은 push 하지 않았다.

## 값을 치르고 안 것

- Windows 에서는 폴더를 `File::open` 으로 열 수 없다. 시각을 바꿀 때는 `otter_shared_testpath::set_mtime` 을 쓴다.
- macOS 는 복사한 시스템 바이너리(`/bin/cat`)를 곧바로 죽인다. e2e 의 가짜 claude 는 macOS 에서 node 의 복사본이다(`e2e/term-attach.spec.ts`).
- claude 의 폴더 신뢰 확인 창은 기본값이 No 다. 격리 실측에서는 아래 화살표로 Yes 를 고른다.
- CI 는 작업 단위로 지켜본다. 실행 단위로 보면 다른 작업이 끝날 때까지 실패를 모른다. 실패한 작업만 다시 돌리기(`gh run rerun <id> --failed`)는 실행 전체가 끝난 뒤에만 된다.
- main 의 CI 는 27~36분, 태그 뒤 릴리즈는 27분쯤 걸린다.
- 판 번호를 바꾸면 workspace 전체가 다시 빌드된다. 게이트와 전체 시험이 12분쯤 걸렸다.

## 변하지 않는 규약

- `AFTER_2_1_0_HANDOFF.md` 의 「변하지 않는 규약」 이 그대로 유효하다. PATH 는 `~/.local/share/cargo-gc/bin`, 그다음 `~/.rustup/toolchains/1.96.0-aarch64-apple-darwin/bin` 이 앞이다.
- Rust 시험은 `rust/` 에서 `./scripts/hermetic.sh cargo test` 로 돌린다. 전체는 `--no-fail-fast` 를 붙인다.
- 커밋 전에 `make gates` 와 `scripts/check-old-editor-name.sh` 를 돌린다. 커밋 메시지에 AI 서명을 넣지 않는다. 코드에 주석을 새로 쓰지 않는다.
