# v2.1.0 다음 — 인계 문서

## 착수 블록 — 이번 세션이 할 일

순서대로 한다. 2와 3은 사용자와 정하는 일이다. 사용자가 순서를 바꾸면 그것을 따른다.

1. **주입하는 시스템 프롬프트를 8KB 아래로 줄인다.** `rust/crates/shared/runtime/assets/agentmemory/CLAUDE.md` 가 9,577 바이트다. `AGENT_MEMORY_INJECTION_SRS` NFR-AMI-1 의 상한은 8KB 다. TC-AMI-5 는 크기를 잰다고 적혀 있지만 재는 시험이 없다. 크기 시험을 먼저 더해 실패를 확인하고 줄인다. SessionStart 훅의 글(`runtimebin/src/otterctl/hooks.rs`)과 겹치는 문장부터 본다. FR-AMI-7 의 내용(쓰임 · 먼저 `otterctl` 로 해 보라는 지침 · 안전 규칙)과 Todo 절은 남긴다. 사용자에게 줄이기를 권했고, 사용자는 이 목록을 넘기는 데 동의했다. 무엇을 뺐는지 보인다.
2. **채팅 주제.** `TERMINAL_CHAT_SWITCH_RESEARCH_2026-12-24.md` §0 의 사용자 결정(터미널은 얼굴을 보고 하는 대화, 채팅은 문자. 복제하지 않는다)에서 잇는다. 같은 문서 §5·§6 의 권장은 그 결정 전의 것이다.
3. **편의성 안 고르기.** `ADE_CONVENIENCE_RESEARCH_2026-12-24.md`. 사용자가 아직 고르지 않았다.

허락되지 않은 것: push · 릴리즈 · 운영 인스턴스(:58146) · 사용자의 탭과 데이터(`~/.otterminal`) · GitHub 이슈 · e2e 전량. v2.1.0 의 push 와 태그 허락은 그 릴리즈로 끝났다.

## 어디까지 왔나

- 할 일 화면 개선(화면 정리 · 시간 표시 · 모아 보기)을 끝냈다: `511edcf5` · `8e65173b` · `4f178953` · `bea82afd`. 스펙은 `TODO_CORE_SRS` §3.10~3.12 다.
- 메뉴가 저절로 닫히던 결함을 고쳤다: `7859a774` 와 그 앞의 FR-CMU-3 커밋.
- **v2.1.0 을 릴리즈했다**(태그는 `7859a774`). main CI 와 릴리즈 워크플로우가 모두 통과했고, 파일 10개가 v2.0.9 와 같은 구성으로 올라왔다.
- 전체 Rust 시험은 4,884건 통과였다(정렬 수정과 프롬프트 문구를 넣기 전). 그 뒤의 전체 시험은 CI 가 돌았다.

## 사용자 결정 중 유효한 것

- 모아 보기는 작업 패널의 Run 자리에 두고, 에이전트 하나로 들어가며, 둘 다 탭으로 꺼낸다(D-TDO-14).
- 마감일 · 태그 · 우선순위를 두지 않는다(D-TDO-12).
- 여러 단계로 된 일은 Todo 에 적으라는 안내를 시스템 프롬프트에 둔다.

## 남은 관찰

- **V-TRS-7b**(`e2e/term-nudge-altscreen.spec.ts`)가 `9e5c6908` 의 Linux CI 에서 두 번(재시도 포함) 실패했다. 창을 줄여도 터미널 높이가 760 그대로였다. 앞뒤 CI 와 로컬 5회는 통과했다. 원인은 모른다.
- **`내 답이 필요함`** 에는 사용자의 답이 아닌 까닭으로 막힌 항목도 들어간다. 지금 기록으로는 구분할 수 없다.
- 새 할 일 화면을 진짜 claude 로 재지 않았다.
- 전부터 남은 것: 텔레그램 실측, V-CMK-9(세 OS 의 Chrome).
- 이 PC 의 운영은 새 판으로 보인다(세션 안내에 Run 이 없다). 확인하지는 않았다.

## 값을 치르고 안 것

- `scripts/check-old-editor-name.sh` 는 CI(`verify.yml`)에만 있고 `make gates` 에 없다. 문서를 더하면 따로 돌린다.
- 상태 토픽은 구독자가 없어지면 옛 상태를 버려야 한다(`stale_if_idle`). 안 그러면 다시 연 화면에 옛 값이 간다. 같은 토픽에 늦게 붙는 화면은 `sub(…, { keep: true })` 로 붙는다.
- 탭 이름이 바뀌면 탭 줄이 저절로 몇 px 스크롤된다. 스크롤에 기대는 코드는 이것을 견뎌야 한다.
- CI 에서만 나는 실패는 `playwright-report-*` 아티팩트의 `trace.zip` 으로 본다. 스냅샷에 `__playwright_scroll_left_` 가 있다.
- 시험이 통과한 까닭도 본다. 메뉴를 닫는 처리기가 오류로 죽어 "메뉴가 남는다" 는 시험이 통과한 적이 있다. 반대 방향의 단정을 함께 둔다.
- e2e 셸은 macOS 가 zsh(`%`), Linux 가 bash(`$`)다. `seq` 는 Windows 셸에 없다.
- 새 화면을 더할 때 막는 것: `[hidden]` 의 display, `ui/` 에서 App 의 `_` 이름 읽기, 타이밍 상수(`constants.js`), 아이콘 뜻 표, 스크롤 표면의 클래스 글자.
- main push 뒤 `verify` 와 `e2e` 는 30~40분, 태그 뒤 릴리즈는 27분쯤 걸린다.

## 변하지 않는 규약

- 도구 셸의 PATH 앞에 `~/.local/share/cargo-gc/bin`, 그다음에 `~/.rustup/toolchains/1.96.0-aarch64-apple-darwin/bin` 을 넣고 `cargo` 로 부른다. `cargo-gc` 가 뒤에 있으면 오래된 `target` 산출물이 지워지지 않는다(2026-12-24, 332GiB 가 쌓여 디스크가 찼다).
- 전체 Rust 시험은 `rust/` 에서 `./scripts/hermetic.sh cargo test --workspace` 다(약 7분).
- SRS 의 결정을 고치면 `cargo run -q --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions` 로 색인을 다시 만든다.
- `AGENT_INTERRUPT_HANDOFF.md` 의 「변하지 않는 규약」 이 그대로 유효하다: Spec → Test → Code, 새 주석 없음, AI 서명 없음, 커밋 전 `make gates`.
