# SRS: 에이전트 턴의 중단 — Esc 로 멈춘 것을 모든 곳이 안다 — IEEE 29148

> **문서 상태**: 승인·구현중
> **남은 것**: FR-AIN-18. Todo 를 구현할 때 한다. 나머지는 구현했다(§5.1)

- 근거: 사용자 지적(2026-12-23, "ctrl+c 말고 esc로도 인터럽트 될 수 있어", "현재 훅을 사용하는 모든 곳에서도 수정해야할 일이네")
- 요구사항 ID 접두어: `FR-AIN-` · `NFR-AIN-` · `D-AIN-` · `V-AIN-`

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)

otterminal 은 에이전트의 턴이 `Stop` 훅으로 끝난다고 본다. 사용자가 Esc 나 Ctrl+C 로 멈춘 턴에는 `Stop` 이 오지 않는다. 그래서 멈춘 에이전트가 계속 일하는 것으로 남고, 그 상태를 읽는 기능이 모두 틀린다. 이 문서는 중단을 턴의 끝으로 받아들이고, 상태를 읽는 자리마다 할 일을 정한다.

### 1.2 정의 (Definitions)

| 용어 | 뜻 |
|---|---|
| **중단** | `Interrupt` 훅이 알린, 정상으로 끝나지 않은 턴의 끝 |
| **사용자 중단** | `source=user` 인 중단 |
| **깨움 대기** | `otterctl chat-wait` 훅이 메시지를 기다리며 떠 있는 것 |

### 1.3 참조 (References)

- `ACTIVITY_STATE_SUBAGENT_SRS` C-9 · D-ASV-1, `AGENT_MSG_REWAKE_SRS`, `ATTENTION_FIRING_SRS`, `COMMAND_MARKS_SRS`(셸 명령의 중단), `TODO_CORE_SRS`
- Claude Code 공식 문서 Hooks 의 `Interrupt` 절(2026-12-23 확인)

## 2. 현재 상태 (조사로 확정한 사실)

### 2.1 훅

- D-ASV-1 은 "알려 주는 훅이 없어서" 중단을 보완하지 않기로 했다. **그 전제가 바뀌었다.** Claude Code 2.1.335 부터 `Interrupt` 훅이 있다. 이 PC 는 2.1.357 이다.
- 싣는 값: `source`(`user`·`session`·`system`), `reason`(`stop`·`permission_denied`·`rewind`·`other`), 선택 `via`.
- 오지 않는 때: claude 가 종료하는 중, Ctrl+Enter 로 대기 글을 보내며 끊을 때.
- **`Interrupt` 에서는 `asyncRewake` 와 훅의 출력·종료 코드가 무시된다.** 이 훅에 깨움 대기를 걸 수 없다.
- `HOOK_EVENTS`(`agentadapter/src/claude.rs`)에 `Interrupt` 가 없고, `parse_hook` 은 모르는 이름을 버린다.
- codex 어댑터는 완료 하나만 보고한다. omp 는 `agent_end` 를 완료로 보고한다. 둘이 중단 때 무엇을 보내는지는 확인하지 못했다(codex 는 이 PC 에 없다).

### 2.2 멈춘 턴을 일하는 중으로 읽는 자리

| 자리 | 지금 일어나는 일 |
|---|---|
| 활동 카드·탭·레일의 상태(`activity_snapshot`) | 마지막 훅의 상태에 남는다. 응답·도구 실행 중이면 `working`, 권한 창이면 `waiting` 이다 |
| 턴 상태(`AgentTurn.in_progress`·`turn_ran`) | 턴이 열린 채 남는다. 유휴 알람의 조건도 열린 채다 |
| 메시지 대기열(`inbox.rs` `turn_open`) | **메시지를 건네지 않고 계속 쌓아 둔다** |
| 깨움 대기 | 메시지로 깨어난 턴을 멈추면 앞의 대기는 이미 끝났고, `Stop` 이 없어 새 대기도 뜨지 않는다. **다음 `Stop` 까지 깨울 길이 없다** |
| `otterctl wait --for done` · `status` | `working` 에 남으면 시간 초과(종료 코드 4)까지 기다린다. `waiting` 에 남으면 곧바로 `blocked`(5)로 끝나, 이미 닫힌 권한 창을 기다린다고 알린다 |
| Run 멤버 상태(`member_state_from`) | `working` 이나 `waiting` 으로 보인다 |
| 서브에이전트 정리(`drop_stale`) | 본체가 바쁘다고 보아 놓친 서브에이전트를 지우지 않는다 |
| Telegram 브리지(`observe`) | 권한·질문 기록이 닫히지 않고 다음 알림까지 남는다 |

활동 상태 · 메시지 대기열 · 깨움 대기 · `wait` 와 `status` 는 2026-12-23 에 실제 claude 로 재현했다(§2.3). 턴 상태 · Run 멤버 · 서브에이전트 정리 · Telegram 은 코드를 읽어 얻은 것이며, 위의 활동 상태를 그대로 읽는다.

### 2.3 실측 (V-AIN-1, 2026-12-23, Claude Code 2.1.357, 격리 인스턴스, shim 경유, Haiku 5.5)

| 시험 | `Interrupt` 의 값 | 고치기 전의 상태 |
|---|---|---|
| 응답 중 Esc, 응답 중 Ctrl+C | `source=user` `reason=stop` `via=terminal` | `working` |
| 도구 실행 중 Esc | 위와 같다 | `working` |
| 도구 실행 중 Ctrl+C (Code Mode 켬) | 위와 같다 | `working` |
| 권한 창에서 Esc, 권한 창에서 `No` 선택 | `source=user` `reason=permission_denied` `via=terminal` | `waiting` (Code Mode 를 켜면 `working`) |
| 권한 창에서 Ctrl+C 한 번 | 오지 않는다. 창이 그대로 열려 있다 | `waiting` (맞다) |
| 쉬는 중 Esc | 오지 않는다 | `done` (맞다) |
| 메시지로 깨어난 턴을 Esc | `reason=stop` | `working`. 깨움 대기 프로세스가 0개이고, 그 뒤의 메시지는 `queued` 로 답한 채 전달되지 않았다 |

- **공통 필드**: `session_id` · `transcript_path` · `cwd` · `prompt_id` · `permission_mode` · `effort` · `model`. `prompt_id` 는 도구 훅 · `UserPromptSubmit` · `Stop` 에도 있고, 한 턴 안에서 같다.
- **도구 훅의 순서**: 중단된 도구의 `PostToolUse` 는 오지 않는다. Code Mode 를 켜면 바깥 도구 `REPL` 의 `PostToolUse` 가 `Interrupt` 보다 56~99ms 먼저 시작한다. `Interrupt` 뒤에 시작한 본체의 도구 훅은 한 번도 없었다. 훅마다 프로세스가 따로라 서버에 닿는 순서는 뒤집힐 수 있다.
- **대기 글이 있을 때 Esc**: 대기 글의 `UserPromptSubmit` 은 `Interrupt` 보다 먼저, 멈춘 턴의 `prompt_id` 로 온다. 중단 직후 대기 글의 턴이 **`UserPromptSubmit` 없이** 새 `prompt_id` 로 시작한다.
- **서브에이전트**: 본체를 멈춰도 백그라운드 서브에이전트는 계속 돈다. 서브에이전트가 끝나면 사용자 입력 없이 `<task-notification>` 으로 시작하는 `UserPromptSubmit` 이 새 턴을 연다. 실측에서는 그 턴이 끝나자 중단 뒤에 쌓인 에이전트 메시지가 전달되었다.
- **옛 claude(2.1.330)**: `--settings` 의 훅 설정에 `Interrupt` 가 있으면 시작할 때 `Settings Warning` 창이 떠 사용자의 확인을 기다린다. 플러그인의 `hooks.json` 에 있으면 디버그 로그에 `unknown hook event; entry ignored` 만 남고 다른 훅은 그대로 돈다. 2.1.357 은 플러그인의 `Interrupt` 를 정상으로 부른다.
- 재현하지 않은 것: `source` 가 `session` · `system` 인 중단.

## 3. 요구사항 (Requirements)

### 3.1 받기

- **FR-AIN-1** shim 이 주입하는 플러그인(`agent-plugin/hooks/hooks.json`)에 `Interrupt` 의 활동 보고를 더해야 한다(shall). `--settings` 의 훅 설정에는 넣지 않는다(D-AIN-5). 깨움 대기는 걸지 않는다.
- **FR-AIN-2** 본체의 `Interrupt` 는 상태를 `idle` 로 바꾸고, 중단 기록(`source`·`reason`·`prompt_id`·시각)을 함께 남겨야 한다(shall). 새 상태 값은 만들지 않는다.
- **FR-AIN-3** 다음 턴이 시작되거나 세션이 끝나면 중단 기록을 지워야 한다(shall).
- **FR-AIN-4** 중단 기록은 데몬이 다른 에이전트 기록과 함께 가져야 한다(shall). 서버 재시작과 데몬 교체 뒤에도 남는다.
- **FR-AIN-5** 중단 뒤에 도착한 본체의 훅은 `prompt_id` 가 중단 기록의 것과 같으면 상태를 `working`·`waiting`·`done` 으로 바꾸지 않아야 한다(shall). `prompt_id` 가 다르면 새 턴이므로 상태를 바꾸고 중단 기록을 지운다. 이전: `UserPromptSubmit` 이나 깨움만 새 턴으로 보았다 / 새: `prompt_id` 로 가른다 / 이유: 대기 글의 턴은 `UserPromptSubmit` 없이 시작한다(§2.3).

### 3.2 읽는 자리

- **FR-AIN-10** 턴 상태는 중단에서 닫혀야 한다(shall). 완료 알람은 내지 않는다. `source` 가 `user` 가 아니면 "중단됨" 알람을 낸다 — 사용자가 멈춘 것이 아니므로 알아야 한다.
- **FR-AIN-11** 화면은 쉬는 상태로 보이고, 툴팁과 카드가 "사용자가 중단함" 을 말해야 한다(shall).
- **FR-AIN-12** `otterctl wait --for done` 은 중단에서 곧바로 끝나고, 완료와 다른 종료 코드(6)와 이유를 내야 한다(shall). `--for ready` 는 준비됨으로 본다. `status` 는 중단 기록을 보인다.
- **FR-AIN-13** Run 멤버는 `ready` 로 계산하고 중단 표시를 함께 보여야 한다(shall). 자동으로 실패나 완료로 바꾸지 않는다.
- **FR-AIN-14** 사용자 중단 때 대기열에 있던 에이전트 메시지와 그 뒤에 온 메시지는 대기열에 두고, 다음 턴이 끝난 뒤 건네야 한다(shall). 그 턴을 누가 열었는지는 가리지 않는다. 백그라운드 서브에이전트의 완료 알림이 연 턴도 다음 턴이다(§2.3). 보낸 쪽은 `msg` 의 응답(`delivery` 가 `held`)과 `status` 로 그 사실을 안다. 사용자가 멈춘 에이전트를 다른 에이전트가 곧바로 다시 돌리지 않게 한다.
- **FR-AIN-15** 채팅 깨움도 FR-AIN-14 와 같아야 한다(shall).
- **FR-AIN-16** 사용자 중단이 아닌데 mod 연결이 없으면(개정 2026-12-23, `AGENT_PROMPT_SUBMIT_SRS`: 이전 "깨움 대기가 없으면"), 보낸 쪽이 전달되지 않았음을 `held` 로 알 수 있어야 한다(shall). 입력창에 대신 넣지 않는다.
- **FR-AIN-17** 서브에이전트 정리와 Telegram 브리지는 중단을 턴의 끝으로 다뤄야 한다(shall).
- **FR-AIN-18** Todo 의 자동 진행은 사용자 중단 뒤에 멈춰야 한다(shall).

### 3.3 호환과 비기능

- **NFR-AIN-1** 옛 claude 와 다른 에이전트는 지금 동작을 유지한다. Esc 입력 바이트로 추정하지 않는다. 화살표 키도 같은 바이트로 시작하고, vim 의 Esc 는 중단이 아니다.
- **NFR-AIN-2** 옛 claude 가 모르는 훅 이름 때문에 기동에 실패하거나 경고를 내지 않아야 한다. 낸다면 판을 보고 넣는다.

## 4. 결정 (Decisions)

| ID | 결정 | 이유 |
|---|---|---|
| D-AIN-1 | 중단은 훅으로만 판정한다. `ACTIVITY_STATE_SUBAGENT_SRS` D-ASV-1 을 뒤집는다(구현하는 커밋이 그 문서에 표시한다) | 공식 신호가 생겨 추정이 필요 없다 |
| D-AIN-2 | 새 상태 값을 만들지 않고 `idle` + 중단 기록으로 둔다 | 상태 값은 데몬·서버·CLI·화면·Run 이 함께 쓴다. 값을 더하면 모르는 자리가 조용히 틀린다 |
| D-AIN-3 | 사용자 중단 뒤의 메시지는 다음 턴이 끝날 때까지 미룬다. 턴을 누가 열었는지는 가리지 않는다 | 사용자 결정(2026-12-23, V-AIN-1 뒤에 다시 정함). 이전: 사용자의 다음 턴까지 / 새: 어떤 턴이든 / 이유: 서브에이전트의 완료 알림도 사용자 입력 없이 턴을 연다(§2.3). 급하면 사용자가 그 탭에서 아무 말이나 하면 된다 |
| D-AIN-4 | 늦게 온 훅과 새 턴의 훅은 `prompt_id` 로 가른다 | 훅 이름으로 가르면 `UserPromptSubmit` 없이 시작하는 대기 글의 턴을 놓친다(§2.3) |
| D-AIN-5 | `Interrupt` 훅은 `--settings` 가 아니라 주입하는 플러그인에 둔다 | 옛 claude 는 설정 파일의 모르는 훅 이름에 확인 창을 띄운다(§2.3). 플러그인이면 판을 비교하지 않아도 NFR-AIN-2 를 지킨다 |

## 5. 검증 (Verification)

| ID | 대상 | 방법 |
|---|---|---|
| V-AIN-1 | §2.2 | 격리 인스턴스의 실제 claude 에서 고치기 전 재현. 응답 중·도구 실행 중·권한 창의 Esc, Ctrl+C (수동) |
| V-AIN-2 | FR-AIN-1~5 | 훅 입력 견본, 늦게 온 훅의 순서 뒤집힘, 옛 기록 읽기 (unit·edge) |
| V-AIN-3 | FR-AIN-10~13·17 | 읽는 자리마다 시험 하나 (unit) |
| V-AIN-4 | FR-AIN-14~16 | 중단 전·후에 온 메시지, 대기가 있는 때와 없는 때 (integration·failure) |
| V-AIN-5 | NFR-AIN-1·2 | 화살표 키·Esc 바이트, 2.1.335 보다 옛 claude 의 기동 (edge) |

### 5.1 검증 결과 (2026-12-23)

| ID | 결과 |
|---|---|
| V-AIN-1 | §2.3 |
| V-AIN-2 · V-AIN-3 · V-AIN-4 | 단위·통합 시험 통과(`toolhub` · `agentadapter` · `httpapi` · `runtimebin` · `telegram` · 화면). 구현 전에 실패를 확인했다 |
| V-AIN-4 (실측) | 새 빌드의 격리 인스턴스와 진짜 claude 2.1.357: 도구 실행 중 Esc · 권한 창 Esc · 깨어난 턴의 Esc 뒤에 곧바로 `idle` 과 `interrupted=` 를 보이고, `wait` 는 6 으로 끝났다. 메시지는 `held` 로 남았다가 다음 턴이 끝난 뒤 전달되었다. 대기 글이 연 턴은 첫 도구 훅에서 `working` 이 되었다. 채팅 깨움의 미룸(FR-AIN-15)과 `user` 가 아닌 중단은 시험으로만 확인했다 |
| V-AIN-5 | 2.1.330 은 플러그인의 `Interrupt` 를 경고 창 없이 무시했다. Esc 바이트로 추정하는 코드는 없다. 쉬는 중의 Esc 에는 훅이 오지 않는다(§2.3) |

FR-AIN-18(Todo 의 자동 진행)은 Todo 가 아직 없어 `TODO_CORE_SRS` 를 구현할 때 지킨다. e2e 전량은 돌리지 않았다.

## 6. 비목표 (Non-goals)

- codex·omp 의 중단 감지. 신호를 확인한 뒤 따로 다룬다.
- 다른 에이전트를 멈추는 명령.

## 7. 위험 (Risks)

| 위험 | 등급 | 대응 |
|---|---|---|
| `Interrupt` 와 늦은 도구 훅의 순서가 뒤집힌다 | MEDIUM | FR-AIN-5, V-AIN-2 |
| 대기 글의 턴이 도구를 쓰지 않으면, 끝날 때까지 쉬는 상태로 보인다 | LOW | 시작을 알리는 훅이 없다. `Stop` 에서 맞춰진다 |
| 멈춘 뒤 메시지가 오래 쌓인다 | MEDIUM | 보낸 쪽에 알림(FR-AIN-14·16), 화면에 중단 표시 |
