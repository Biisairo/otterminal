# 에이전트 중단 · 프롬프트 제출 · Todo · 세션 복원 · 명령 표식 — 인계 문서

## 착수 블록 — 이번 세션이 할 일

사용자 지시(2026-12-23): **"직접 새 세션으로 넘어가서 하나씩 진행하자."** 아래 순서로 하나씩 한다. 하나를 끝내면 사용자에게 보고하고 다음으로 간다.

| 순서 | 일 | 스펙 | 상태 |
|:-:|---|---|---|
| 1 | 에이전트 중단(Esc) 감지 | [`AGENT_INTERRUPT_SRS`](./AGENT_INTERRUPT_SRS.md) | **구현 끝남**(2026-12-23). 결과는 SRS §5.1, 남은 FR-AIN-18 은 Todo 에서 한다. 사용자 결정: 중단 뒤의 메시지는 누가 열었든 다음 턴이 끝나면 건넨다(D-AIN-3) |
| 2 | 외부 글의 프롬프트 제출(mod) | [`AGENT_PROMPT_SUBMIT_SRS`](./AGENT_PROMPT_SUBMIT_SRS.md) | **구현 끝남**(2026-12-23, C 는 `56accb2d`, F 는 그다음 커밋). 결과는 SRS §5.1. 아래 실측이 남았다 |
| 3 | Todo | [`TODO_CORE_SRS`](./TODO_CORE_SRS.md) | 승인됨 |
| 4 | 일반 에이전트 탭의 세션 복원 | 없음 | SRS 를 새로 쓴다. 인터뷰부터 |
| 5 | 명령 표식(OSC 133) | [`COMMAND_MARKS_SRS`](./COMMAND_MARKS_SRS.md) | 승인됨. 묶음 R 시제품부터 |

### 이번 세션이 할 일 — 3번 Todo

사용자 지시(2026-12-23): **"그럼 여기서 커밋하고 새 세션에서 3번 진행하자"**

1. `TODO_CORE_SRS` 전체를 읽는다. 승인된 스펙이다. 이어서 `AGENT_PROMPT_SUBMIT_SRS` §3.2~3.5 와 `AGENT_INTERRUPT_SRS` 의 FR-AIN-18 을 읽는다.
2. 스펙을 지금 코드에 맞춘다. FR-TDO-20 과 V-TDO-2 는 "깨움 훅" 으로 건넨다고 적었는데 그 훅은 없어졌다. 지금 길은 서버의 두 큐와 mod 연결이다(`httpapi/src/inbox.rs`). 연결이 없는 claude 의 글은 남고 `held` 다. codex · omp 만 입력에 넣는다.
3. 구현 전에 사용자에게 묻는다: `AGENT_PROMPT_SUBMIT_SRS` §10 의 A-3 — 사용자의 Todo 편집을 사용자 큐로 보내는가. 권장은 사용자 큐다.
4. FR-AIN-18 은 1번에서 남긴 것이고 Todo 에서 한다.
5. Spec → Test → Code 로 하고, 끝나면 사용자에게 보고한 뒤 4번으로 간다.

### 2번의 남은 실측 (이번 세션의 일이 아니다)

코드는 끝났고 진짜 claude 와 텔레그램으로 재지 않은 것만 남았다. 사용자가 실측을 앞세우지 않고 3번으로 가기로 했다(2026-12-23). Todo 의 실측을 할 때 1번을 함께 재면 된다 — 같은 길을 쓴다.

1. 웹 채팅 글 하나 → 사용자 프롬프트로 들어가고 채팅으로 답이 온다. Esc 뒤의 글 → 그 방에 미뤄졌다는 답장이 한 번 온다.
2. 텔레그램 토픽의 글 하나 → 채팅으로 답이 온다. 봇이 필요하므로 사용자와 함께 한다.
3. 권한 창의 Esc(P-11), 세션이 살아 있을 때의 mod 폴더 갱신(V-PSM-9), 유휴 측정(V-PSM-7).

운영에 올릴 때: 갱신 전에 뜬 claude 는 mod 연결이 없어 글을 받지 못한다(`held`). 그 탭의 claude 를 다시 띄워야 한다.

사용자에게 이미 보고한 것: claude 2.1.357 이 시작할 때 "subagentStatusLine is deprecated in favor of mods and will stop working in a future release" 를 띄운다. `agentadapter/src/claude.rs` 의 `write_activity_hooks` 가 넣는 설정이다. 고치지 않았다. 고칠지 답을 받지 못했다.

## 어디까지 왔나

- `7b3027ac` — 1번 구현(FR-AIN-1~17). `b7771de5` — 중단 보고의 바깥 값을 거른다. 모두 push 하지 않았다.
- `ce6d882f` · `1e1ccd7b` 와 그 뒤의 `docs(srs)` 커밋 — 스펙. 운영 인스턴스에는 새 빌드를 올리지 않았다.

- `b7193ee7` — 2번의 M · Q · I. 그다음 커밋 — `status` 의 `linked` · `queued`, 문서. 실측에 쓴 재료는 `/private/tmp/otter-psm`(`otterminal-psm` 바이너리, `br.mjs`, `key.mjs`)이고 인스턴스는 내렸다.

- `56accb2d` — 2번의 C. 사람의 글은 `chat_api.rs` 의 `submit_user_chat` 한 자리로 모인다(웹 · 텔레그램). 개수는 `chat-mcp` 가 `/api/tools/chat/unread` 로 보고한다. 미뤄진 글은 데몬 연산 `note` 가 그 탭의 이름으로 답장한다.
- `1ecfa237` — 2번의 F. 깨움 훅과 서버 · 데몬의 훅 대기를 지웠다. 그다음 커밋 — 안내문에 확인 규칙을 더했다. push 하지 않았고 운영에도 올리지 않았다.

## 유효한 사용자 결정

- **에이전트의 엔벨로프는 사용자 지시와 같은 무게다. 단 삭제 · 배포 · 권한 변경 · 비밀 정보 노출은 사용자에게 먼저 확인한다**(FR-PSM-43, 2026-12-23). 서버는 `from` 이 정말 그 탭인지 확인하지 않는다.

- **사람 글의 종단은 보낸 이를 가리지 않는다**(D-PSM-11). 오케스트레이터의 메시지도 사용자의 지시와 같은 무게다. 출처 표시는 남긴다.
- **Esc 뒤에는 사용자 큐와 에이전트 큐를 똑같이 미룬다**(D-PSM-9).

- **정보보호팀 승인**: 이 프로젝트에서 쓰는 모든 방법(구독 계정의 claude 에 채팅·텔레그램·에이전트 글을 자동으로 넣는 일 포함)을 승인받았다고 사용자가 확인했다(2026-12-23). 다시 묻지 않는다.
- Todo 가 Run 의 핵심이고, 이슈 트리는 Todo 를 쓰는 방법 하나다. 이슈 트리는 Todo 가 충분하다고 사용자가 판단한 뒤에만 지운다.
- 항목은 직접 하거나 맡길 수 있고, 여럿을 동시에 진행할 수 있다.
- 사용자의 Todo 편집은 에이전트 메시지와 같은 길로 밀어 넣는다(FR-TDO-20). 도구 사용 직후에 끼워 넣지 않는다.
- 사용자가 멈춘 에이전트는 다른 에이전트의 메시지로 다시 움직이지 않는다(FR-AIN-14).
- 하지 않는다: Diff 코멘트를 에이전트에게 보내기. 보류: 새 worktree 준비 자동화.

## 값을 치르고 안 것

- **오지 않을 글을 기다리는 시험에는 시한을 건다.** 구현 전의 실패를 확인할 때 `prompt/wait` 를 시한 없이 기다려 두 번 멈췄다. `tests/chatprompt.rs` 의 `offered` 와 `tests/inbox.rs` 의 `spawn_wait` 에 시한이 있다.
- 주입하는 안내문이나 `otterctl` 도움말을 고치면 `runtimebin/testdata` 의 `argparse.golden` · `helper_scenarios.jsonl` 도 고쳐야 한다.
- SRS 의 문서 상태는 정해진 값만 쓴다(`승인·구현완료` 등). 덧붙이면 게이트가 막는다.
- 도구 셸에서 `make gates` 를 부를 때는 PATH 앞에 1.96.0 toolchain 의 bin 을 넣는다.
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
