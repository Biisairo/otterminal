# 에이전트 중단 · 프롬프트 제출 · Todo · 세션 복원 · 명령 표식 — 인계 문서

## 착수 블록 — 이번 세션이 할 일

사용자 지시(2026-12-23): **"직접 새 세션으로 넘어가서 하나씩 진행하자."** 아래 순서로 하나씩 한다. 하나를 끝내면 사용자에게 보고하고 다음으로 간다.

| 순서 | 일 | 스펙 | 상태 |
|:-:|---|---|---|
| 1 | 에이전트 중단(Esc) 감지 | [`AGENT_INTERRUPT_SRS`](./AGENT_INTERRUPT_SRS.md) | **구현 끝남**(2026-12-23). 결과는 SRS §5.1, 남은 FR-AIN-18 은 Todo 에서 한다. 사용자 결정: 중단 뒤의 메시지는 누가 열었든 다음 턴이 끝나면 건넨다(D-AIN-3) |
| 2 | 외부 글의 프롬프트 제출(mod) | [`AGENT_PROMPT_SUBMIT_SRS`](./AGENT_PROMPT_SUBMIT_SRS.md) | M · Q · I 구현 끝남(`b7193ee7` 과 그다음 커밋). **C 부터 이어서 한다**. 결과는 SRS §5.1 |
| 3 | Todo | [`TODO_CORE_SRS`](./TODO_CORE_SRS.md) | 승인됨 |
| 4 | 일반 에이전트 탭의 세션 복원 | 없음 | SRS 를 새로 쓴다. 인터뷰부터 |
| 5 | 명령 표식(OSC 133) | [`COMMAND_MARKS_SRS`](./COMMAND_MARKS_SRS.md) | 승인됨. 묶음 R 시제품부터 |

### 2번의 남은 일

순서는 C → F 다. 채팅 글을 알리는 일을 아직 깨움 훅이 하므로, 훅을 먼저 지우면 채팅이 쉬는 에이전트를 깨우지 못한다.

1. `AGENT_PROMPT_SUBMIT_SRS` 전체를 읽는다. 특히 §3.4 · §3.5 · §4 의 D-PSM-9 · 11 · §5.1.
2. **C**: 이 노드의 사람이 쓴 글을 `self.inbox.enqueue(tool, Queue::User, 본문)` 로 넣는다. 들어오는 자리는 둘이다: 웹 `chat_api.rs` 의 `chat_do`(OP_SEND 성공 뒤), 텔레그램 `telegram/src/bridge/inbox.rs` 의 `forward`. 대상 도구는 데몬 `state` 의 `people[].tool` 과 글의 `call` 로 고른다.
3. 그 밖의 글의 개수 알림(FR-PSM-32)은 지금 `otterctl chat-wait` → 데몬 `chatsock` 의 `answer_wait` → MCP(`chatmcp.rs` 의 `wake`)로 센다. 이것을 서버의 에이전트 큐로 옮기는 길을 정한다. 본문을 건넨 글은 개수에서 빼야 한다(FR-PSM-33).
4. 미뤄진 채팅 글은 그 방에 한 번 알린다(FR-PSM-22).
5. **F**: `SessionStart` · `Stop` 의 `chat-wait`, `/api/tools/inbox/wait`, `inbox.rs` 의 `Waiter` · `WaitMode` · `Attach`, `InboxAsk`, 응답의 `held` 를 지운다. `chat-wait` 명령은 0 으로 끝나는 껍데기로 한 판 남긴다. `msg` 의 `delivery=held` 는 남긴다.
6. F 에서 정할 것: 연결이 없는 claude 를 서버가 어떻게 아는가. 지금은 `Slot.hooked`(훅이나 연결을 본 적이 있음)뿐이고, 아니면 입력창에 넣는다. claude 에는 입력창을 쓰지 않아야 한다(FR-PSM-40). codex · omp 는 입력창을 유지한다(D-PSM-10).
7. 끝나면 사용자에게 보고하고 3번으로 간다.

## 어디까지 왔나

- `7b3027ac` — 1번 구현(FR-AIN-1~17). `b7771de5` — 중단 보고의 바깥 값을 거른다. 모두 push 하지 않았다.
- `ce6d882f` · `1e1ccd7b` 와 그 뒤의 `docs(srs)` 커밋 — 스펙. 운영 인스턴스에는 새 빌드를 올리지 않았다.

- `b7193ee7` — 2번의 M · Q · I. 그다음 커밋 — `status` 의 `linked` · `queued`, 문서. 실측에 쓴 재료는 `/private/tmp/otter-psm`(`otterminal-psm` 바이너리, `br.mjs`, `key.mjs`)이고 인스턴스는 내렸다.

## 유효한 사용자 결정

- **사람 글의 종단은 보낸 이를 가리지 않는다**(D-PSM-11). 오케스트레이터의 메시지도 사용자의 지시와 같은 무게다. 출처 표시는 남긴다.
- **Esc 뒤에는 사용자 큐와 에이전트 큐를 똑같이 미룬다**(D-PSM-9).

- **정보보호팀 승인**: 이 프로젝트에서 쓰는 모든 방법(구독 계정의 claude 에 채팅·텔레그램·에이전트 글을 자동으로 넣는 일 포함)을 승인받았다고 사용자가 확인했다(2026-12-23). 다시 묻지 않는다.
- Todo 가 Run 의 핵심이고, 이슈 트리는 Todo 를 쓰는 방법 하나다. 이슈 트리는 Todo 가 충분하다고 사용자가 판단한 뒤에만 지운다.
- 항목은 직접 하거나 맡길 수 있고, 여럿을 동시에 진행할 수 있다.
- 사용자의 Todo 편집은 에이전트 메시지와 같은 길로 밀어 넣는다(FR-TDO-20). 도구 사용 직후에 끼워 넣지 않는다.
- 사용자가 멈춘 에이전트는 다른 에이전트의 메시지로 다시 움직이지 않는다(FR-AIN-14).
- 하지 않는다: Diff 코멘트를 에이전트에게 보내기. 보류: 새 worktree 준비 자동화.

## 값을 치르고 안 것

- **`--settings` 의 훅 설정에 새 훅 이름을 넣지 않는다.** 그 이름을 모르는 옛 claude(2.1.330)는 시작할 때 확인 창을 띄워 멈춘다. 플러그인의 `hooks.json` 이면 조용히 무시한다. mod 도 옛 claude 에서 같은 확인이 필요하다.
- 대기 글의 턴은 `UserPromptSubmit` 없이 시작한다. 새 턴은 훅 이름이 아니라 `prompt_id` 로 가른다.
- 백그라운드 서브에이전트의 완료 알림도 사용자 입력 없이 턴을 연다.
- 훅·보고로 받은 바깥 값은 `agentrec::sanitize` 를 지나야 한다. 데몬(`daemon/ipc/src/report.rs`)과 서버(`httpapi/src/attention.rs`) 두 입구가 같은 함수를 쓴다.
- 운영 구성에서는 데몬이 활동 상태를 판정하고 서버는 거울이다. 한쪽만 고치면 시험은 통과하고 실제로는 틀린다.
- 격리 실측 재료: `/private/tmp/otter-ain`(`br.mjs` 화면을 여는 브라우저, `key.mjs` 키 입력, `samp.mjs` 상태 기록, `hooklog.pl` 훅 기록, `old/` 의 claude 2.1.330). 띄우는 법은 `ISSUE_TREE_CHAT_PROGRESS.md` 의 「격리 실측 방법」 이다. 도구 셸의 홈에 `.claude` · `.claude.json` · `Library` 를 이어야 로그인된다. mod 시험 재료는 `/private/tmp/otter-modprobe.OLS8Ep/h2` 다. 둘 다 지워질 수 있다.
- `daemon/ipc` 의 `shell_probe_real_shell` 은 가끔 실패한다. 1번과 무관하고 다시 돌리면 통과한다(16번 중 0번 실패).
- 시험이 10분 넘게 걸리면 멈춘 시험이 있는 것이다. `sample <pid>` 로 어느 시험인지 본다. 전체 Rust 시험은 약 5분이다.
- `Interrupt` 훅은 Claude Code 2.1.335 부터다(이 PC 2.1.357). **이 훅에서는 `asyncRewake` 와 출력·종료 코드가 무시된다.** 여기에 깨움 대기를 걸어도 소용없다.
- 일하는 중에 건넨 글을 claude 는 지시로 받지 않는다(`AGENT_MSG_REWAKE_SRS` §2.3b).
- 관련 코드: `agentadapter/src/claude.rs`(`HOOK_EVENTS`·`parse_hook`·`write_activity_hooks`), `toolhub/src/agentturn.rs`, `httpapi/src/inbox.rs`(`turn_open`·`on_activity`), `httpapi/src/runs.rs`(`member_state_from`), `httpapi/src/subagents.rs`(`drop_stale`), `domain/telegram/src/bridge.rs`(`observe`).
- 저장소 루트에서 `cargo` 를 부르면 기본 toolchain(1.95)이 잡혀 실패한다. `cargo +1.96.0` 을 쓴다. 결정 색인은 `cargo +1.96.0 run -q --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions` 로 만든다.
- 셸 신호 실측(명령 표식)은 `COMMAND_MARKS_SRS` §2.2 에 있다. 다시 재지 않아도 된다. PowerShell 은 재지 않았다.

## 변하지 않는 규약

- Spec → Test → Code. 시험은 구현 전에 실패를 확인한다. 바뀐 부분은 구현 후 한 번, 전체는 마지막에 한 번 돌린다.
- 새 주석을 쓰지 않는다. 커밋에 AI 서명을 넣지 않는다. push 는 사용자가 정한다.
- 운영 인스턴스(:58146)를 시험에 쓰거나 멈추지 않는다. 격리 인스턴스를 쓴다(`building.md`).
- e2e 전량은 사용자가 말하지 않으면 돌리지 않는다.
- 다른 에이전트가 같은 저장소의 문서를 고칠 수 있다. 커밋 전에 `git status` 로 자기 것만 담는지 본다.
- 커밋 전에 `make gates` 를 돌린다. 스펙의 결정을 고치면 색인을 다시 만든다.

## 사용자에게 물을 것

- 문서 두 곳의 HTTPS 설명이 옛 내용이다: `docs/external/getting-started.md:571`("TLS 는 확정된 비목표"), `README.md:121`(평문 HTTP 만 있는 것처럼 설명). 고칠지 답을 받지 못했다.
