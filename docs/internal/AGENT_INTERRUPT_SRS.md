# SRS: 에이전트 턴의 중단 — Esc 로 멈춘 것을 모든 곳이 안다 — IEEE 29148

> **문서 상태**: 승인·구현중
> **남은 것**: 전부. 구현 전이다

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
| 활동 카드·탭·레일의 상태(`activity_snapshot`) | `working` 에 남는다 |
| 턴 상태(`AgentTurn.in_progress`·`turn_ran`) | 턴이 열린 채 남는다. 유휴 알람의 조건도 열린 채다 |
| 메시지 대기열(`inbox.rs` `turn_open`) | **메시지를 건네지 않고 계속 쌓아 둔다** |
| 깨움 대기 | 메시지로 깨어난 턴을 멈추면 앞의 대기는 이미 끝났고, `Stop` 이 없어 새 대기도 뜨지 않는다. **다음 `Stop` 까지 깨울 길이 없다** |
| `otterctl wait --for done` · `status` | 시간 초과까지 기다린다 |
| Run 멤버 상태(`member_state_from`) | `working` 으로 보인다 |
| 서브에이전트 정리(`drop_stale`) | 본체가 바쁘다고 보아 놓친 서브에이전트를 지우지 않는다 |
| Telegram 브리지(`observe`) | 권한·질문 기록이 닫히지 않고 다음 알림까지 남는다 |

이 표는 코드를 읽어 얻었다. 실제 Esc 로 하나씩 재현하는 일은 V-AIN-1 이다.

## 3. 요구사항 (Requirements)

### 3.1 받기

- **FR-AIN-1** claude 훅 설정에 `Interrupt` 의 활동 보고를 더해야 한다(shall). 깨움 대기는 걸지 않는다.
- **FR-AIN-2** 본체의 `Interrupt` 는 상태를 `idle` 로 바꾸고, 중단 기록(`source`·`reason`·시각)을 함께 남겨야 한다(shall). 새 상태 값은 만들지 않는다.
- **FR-AIN-3** 다음 턴이 시작되거나 세션이 끝나면 중단 기록을 지워야 한다(shall).
- **FR-AIN-4** 중단 기록은 데몬이 다른 에이전트 기록과 함께 가져야 한다(shall). 서버 재시작과 데몬 교체 뒤에도 남는다.
- **FR-AIN-5** 중단 뒤에 늦게 도착한 같은 턴의 `PostToolUse` 등이 상태를 `working` 으로 되돌리지 않아야 한다(shall). `UserPromptSubmit` 이나 깨움으로 시작한 턴은 되돌린다.

### 3.2 읽는 자리

- **FR-AIN-10** 턴 상태는 중단에서 닫혀야 한다(shall). 완료 알람은 내지 않는다. `source` 가 `user` 가 아니면 "중단됨" 알람을 낸다 — 사용자가 멈춘 것이 아니므로 알아야 한다.
- **FR-AIN-11** 화면은 쉬는 상태로 보이고, 툴팁과 카드가 "사용자가 중단함" 을 말해야 한다(shall).
- **FR-AIN-12** `otterctl wait --for done` 은 중단에서 곧바로 끝나고, 완료와 다른 종료 코드와 이유를 내야 한다(shall). `--for ready` 는 준비됨으로 본다. `status` 는 중단 기록을 보인다.
- **FR-AIN-13** Run 멤버는 `ready` 로 계산하고 중단 표시를 함께 보여야 한다(shall). 자동으로 실패나 완료로 바꾸지 않는다.
- **FR-AIN-14** 사용자 중단 뒤에 온 에이전트 메시지는 대기열에 두고, 사용자의 다음 턴이 끝난 뒤 건네야 한다(shall). 보낸 쪽은 `msg` 의 응답과 `status` 로 그 사실을 안다. 사용자가 멈춘 에이전트를 다른 에이전트가 곧바로 다시 돌리지 않게 한다.
- **FR-AIN-15** 채팅 깨움도 FR-AIN-14 와 같아야 한다(shall).
- **FR-AIN-16** 사용자 중단이 아닌데 깨움 대기가 없으면, 보낸 쪽이 전달되지 않았음을 알 수 있어야 한다(shall). 입력창에 대신 넣지 않는다.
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
| D-AIN-3 | 사용자 중단 뒤의 메시지는 사용자의 다음 턴까지 미룬다 | 사용자 결정(2026-12-23). 멈춘 뜻을 지킨다. 급하면 사용자가 그 탭에서 아무 말이나 하면 된다 |

## 5. 검증 (Verification)

| ID | 대상 | 방법 |
|---|---|---|
| V-AIN-1 | §2.2 | 격리 인스턴스의 실제 claude 에서 고치기 전 재현. 응답 중·도구 실행 중·권한 창의 Esc, Ctrl+C (수동) |
| V-AIN-2 | FR-AIN-1~5 | 훅 입력 견본, 늦게 온 훅의 순서 뒤집힘, 옛 기록 읽기 (unit·edge) |
| V-AIN-3 | FR-AIN-10~13·17 | 읽는 자리마다 시험 하나 (unit) |
| V-AIN-4 | FR-AIN-14~16 | 중단 전·후에 온 메시지, 대기가 있는 때와 없는 때 (integration·failure) |
| V-AIN-5 | NFR-AIN-1·2 | 화살표 키·Esc 바이트, 2.1.335 보다 옛 claude 의 기동 (edge) |

## 6. 비목표 (Non-goals)

- codex·omp 의 중단 감지. 신호를 확인한 뒤 따로 다룬다.
- 다른 에이전트를 멈추는 명령.

## 7. 위험 (Risks)

| 위험 | 등급 | 대응 |
|---|---|---|
| `Interrupt` 와 늦은 도구 훅의 순서가 뒤집힌다 | MEDIUM | FR-AIN-5, V-AIN-2 |
| 멈춘 뒤 메시지가 오래 쌓인다 | MEDIUM | 보낸 쪽에 알림(FR-AIN-14·16), 화면에 중단 표시 |
