# 에이전트 중단 · 프롬프트 제출 · Todo · 세션 복원 · 명령 표식 — 인계 문서

## 착수 블록 — 이번 세션이 할 일

사용자 지시(2026-12-23): **"직접 새 세션으로 넘어가서 하나씩 진행하자."** 아래 순서로 하나씩 한다. 하나를 끝내면 사용자에게 보고하고 다음으로 간다.

| 순서 | 일 | 스펙 | 상태 |
|:-:|---|---|---|
| 1 | 에이전트 중단(Esc) 감지 | [`AGENT_INTERRUPT_SRS`](./AGENT_INTERRUPT_SRS.md) | **구현 끝남**(2026-12-23). 결과는 SRS §5.1, 남은 FR-AIN-18 은 Todo 에서 한다. 사용자 결정: 중단 뒤의 메시지는 누가 열었든 다음 턴이 끝나면 건넨다(D-AIN-3) |
| 2 | 외부 글의 프롬프트 제출(mod) | [`AGENT_PROMPT_SUBMIT_SRS`](./AGENT_PROMPT_SUBMIT_SRS.md) | 승인됨(2026-12-23 사용자 지시로 더했다) |
| 3 | Todo | [`TODO_CORE_SRS`](./TODO_CORE_SRS.md) | 승인됨 |
| 4 | 일반 에이전트 탭의 세션 복원 | 없음 | SRS 를 새로 쓴다. 인터뷰부터 |
| 5 | 명령 표식(OSC 133) | [`COMMAND_MARKS_SRS`](./COMMAND_MARKS_SRS.md) | 승인됨. 묶음 R 시제품부터 |

### 1번의 첫 걸음

1. `AGENT_INTERRUPT_SRS` 전체와 `AGENT_MSG_REWAKE_SRS` §2.3a·2.3b·묶음 Q·H·S 를 읽는다.
2. **V-AIN-1**: 고치기 전에 격리 인스턴스의 실제 claude 에서 재현한다. 응답 중 · 도구 실행 중 · 권한 창의 Esc, 그리고 Ctrl+C. `Interrupt` 훅의 실제 입력과 늦게 오는 도구 훅의 순서를 기록한다. SRS §2.2 의 표는 **코드를 읽어 얻은 것**이고 재현한 것이 아니다. 다르면 SRS 를 먼저 고친다.
3. 실패하는 시험 → 구현 → 통과. 구현하는 커밋이 `ACTIVITY_STATE_SUBAGENT_SRS` 의 C-9·D-ASV-1·비목표에 뒤집힘을 표시한다.

## 어디까지 왔나

- `ce6d882f` — 스펙 셋과 색인. 제품 코드는 고치지 않았다. push 하지 않았다.
- 다른 IDE·ADE 조사는 끝났고, 고른 것은 위 넷이다.

## 유효한 사용자 결정

- **정보보호팀 승인**: 이 프로젝트에서 쓰는 모든 방법(구독 계정의 claude 에 채팅·텔레그램·에이전트 글을 자동으로 넣는 일 포함)을 승인받았다고 사용자가 확인했다(2026-12-23). 다시 묻지 않는다.
- Todo 가 Run 의 핵심이고, 이슈 트리는 Todo 를 쓰는 방법 하나다. 이슈 트리는 Todo 가 충분하다고 사용자가 판단한 뒤에만 지운다.
- 항목은 직접 하거나 맡길 수 있고, 여럿을 동시에 진행할 수 있다.
- 사용자의 Todo 편집은 에이전트 메시지와 같은 길로 밀어 넣는다(FR-TDO-20). 도구 사용 직후에 끼워 넣지 않는다.
- 사용자가 멈춘 에이전트는 다른 에이전트의 메시지로 다시 움직이지 않는다(FR-AIN-14).
- 하지 않는다: Diff 코멘트를 에이전트에게 보내기. 보류: 새 worktree 준비 자동화.

## 값을 치르고 안 것

- `Interrupt` 훅은 Claude Code 2.1.335 부터다(이 PC 2.1.357). **이 훅에서는 `asyncRewake` 와 출력·종료 코드가 무시된다.** 여기에 깨움 대기를 걸어도 소용없다.
- 일하는 중에 건넨 글을 claude 는 지시로 받지 않는다(`AGENT_MSG_REWAKE_SRS` §2.3b).
- 관련 코드: `agentadapter/src/claude.rs`(`HOOK_EVENTS`·`parse_hook`·`write_activity_hooks`), `toolhub/src/agentturn.rs`, `httpapi/src/inbox.rs`(`turn_open`·`on_activity`), `httpapi/src/runs.rs`(`member_state_from`), `httpapi/src/subagents.rs`(`drop_stale`), `domain/telegram/src/bridge.rs`(`observe`).
- 저장소 루트에서 `cargo` 를 부르면 기본 toolchain(1.95)이 잡혀 실패한다. `cargo +1.96.0` 을 쓴다. 결정 색인은 `cargo +1.96.0 run -q --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions` 로 만든다.
- 셸 신호 실측(명령 표식)은 `COMMAND_MARKS_SRS` §2.2 에 있다. 다시 재지 않아도 된다. PowerShell 은 재지 않았다.

## 변하지 않는 규약

- Spec → Test → Code. 시험은 구현 전에 실패를 확인한다. 바뀐 부분은 구현 후 한 번, 전체는 마지막에 한 번 돌린다.
- 새 주석을 쓰지 않는다. 커밋에 AI 서명을 넣지 않는다. push 는 사용자가 정한다.
- 운영 인스턴스(:58146)를 시험에 쓰거나 멈추지 않는다. 격리 인스턴스를 쓴다(`building.md`).
- 커밋 전에 `make gates` 를 돌린다. 스펙의 결정을 고치면 색인을 다시 만든다.

## 사용자에게 물을 것

- 문서 두 곳의 HTTPS 설명이 옛 내용이다: `docs/external/getting-started.md:571`("TLS 는 확정된 비목표"), `README.md:121`(평문 HTTP 만 있는 것처럼 설명). 고칠지 답을 받지 못했다.
