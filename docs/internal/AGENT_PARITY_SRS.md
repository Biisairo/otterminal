# SRS: 에이전트 동등화 — claude 의 기능을 codex · omp · pi 에서도 쓴다 — IEEE 29148

> **문서 상태**: 승인·구현완료
> **남은 것**: V-AGP-4(push 뒤의 CI). Windows 의 링크와 shim 은 여기서 처음 확인된다. 다중 계정은 `AGENT_ACCOUNTS_SRS` 가 다룬다

- 승인: 2026-12-28. 5절의 확인을 마치고 4.1절의 개정도 승인받았다
- 접수: 2026-12-28 사용자 지시. "현재 claude 만 되어있는 구현들을 codex, omp, pi coding agent에서도 되도록", "추가 설치나 별도의 설정없이 실행 시 주입만으로 가능하도록"
- 근거: [`AGENT_PARITY_RESEARCH_2026-12-28.md`](./AGENT_PARITY_RESEARCH_2026-12-28.md). 이 문서의 "조사 n절" 은 그 문서의 절이다
- 나눈 스펙: 다중 계정(등록·지정·한도 조회·전환)은 `AGENT_ACCOUNTS_SRS.md` 로 나눈다(D-AGP-9)
- 요구사항 ID 접두어: `FR-AGP-` · `NFR-AGP-` · `D-AGP-` · `PV-AGP-`(구현 전 확인) · `TC-AGP-` · `V-AGP-`

## 1. 개요

### 1.1 목적

otterminal 탭에서 codex, omp, pi 를 실행했을 때 claude 와 같은 기능을 쓰게 한다. 사용자는 아무것도 설치하거나 설정하지 않는다.

### 1.2 범위

- 대상: 실행 때의 주입, 활동 상태, 중단, 메시지·채팅·Todo 의 전달, 채팅·Todo 도구, 메모리와 맥락, 인계 명령, 사용률, 재개, 일 맡기기, 텔레그램, 설명서.
- 대상 판: codex 0.180, omp 17.4·19.8, pi 0.78·1.12. 다른 판의 처리는 FR-AGP-7 이다.
- 대상 OS: macOS, Linux, Windows.
- 하지 않는 것은 7절에 있다.

### 1.3 용어

| 용어 | 뜻 |
|---|---|
| 어댑터 | 에이전트 하나의 선언. `rust/crates/shared/agentadapter` 에 있다 |
| shim | 탭에서 에이전트 명령을 칠 때 먼저 도는 otterminal 의 실행 파일. 인자와 환경 변수를 붙이고 진짜 명령을 실행한다 |
| 확장 | omp·pi 가 `-e <파일>` 로 읽는 모듈. otterminal 이 만든 파일 하나를 둘이 함께 쓴다 |
| 원래 폴더 | 사용자가 쓰는 codex 설정 폴더. `CODEX_HOME` 이 있으면 그 값, 없으면 `~/.codex` |
| 겹친 폴더 | 원래 폴더의 항목을 링크로 잇고 `skills` 만 진짜 폴더로 둔 otterminal 의 폴더. 탭의 codex 가 `CODEX_HOME` 으로 쓴다 |
| 연결 | 서버가 에이전트에게 글을 건네는 통로. claude 는 주입한 mod 와 `otterctl prompt-link` 가 맡는다 |
| 턴 | 에이전트가 글 하나를 받아 답을 끝낼 때까지의 일 |

## 2. 지금 상태

1. claude 만 shim 으로 실행된다. codex 와 omp 는 셸 함수가 인자를 붙인다. 사용자가 같은 이름의 함수나 alias 를 두면 덮인다. pi 는 어댑터가 없다.
2. codex 는 턴이 끝난 것만 알린다(`notify`). codex 0.180 의 훅은 claude 와 거의 같은 이벤트와 형식을 준다(조사 4·7절).
3. 메시지와 Todo 의 전달은 에이전트의 이름이 claude 인지로 갈린다: `toolio.rs` `shows_claude`, `todos_api.rs` `paste_todo`, `attention.rs` 의 활동 보고, `inbox.rs` 의 `Slot.claude`. 다른 에이전트에게는 입력창에 붙여 넣는다. 쓰던 초안과 섞인다.
4. **결함**: omp 의 서브에이전트가 부모 탭의 상태와 세션 id 를 덮는다(조사 6절). 재개할 세션이 바뀔 수 있다.
5. `otterctl todo delegate` 는 늘 claude 를 띄운다. 웹의 한도 줄은 claude 의 값만 그린다.

## 3. 요구사항

### 3.1 실행 때의 주입

- **FR-AGP-1** codex, omp, pi 를 claude 와 같은 shim 으로 실행해야 한다(shall). zsh, bash, PowerShell 의 `codex`·`omp` 함수는 없앤다.
- **FR-AGP-2** shim 은 사용자가 준 인자를 순서와 내용 그대로 뒤에 넘겨야 한다(shall). 진짜 명령의 신호와 종료 코드도 그대로 전한다.
- **FR-AGP-3** 주입할 파일이 없거나 만들지 못하면 그 주입만 빼고 에이전트를 실행해야 한다(shall). 주입의 실패가 실행을 막지 않는다.
- **FR-AGP-4** 사용자의 `~/.codex`, `~/.omp`, `~/.pi` 에 있는 파일의 내용을 otterminal 이 바꾸지 않아야 한다(shall). 에이전트 자신이 쓰는 것은 막지 않는다. FR-AGP-13 의 빈 폴더는 예외다.
- **FR-AGP-5** codex 의 훅은 `-c` 인자로 넣어야 한다(shall). 이벤트는 `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PermissionRequest`, `PreCompact`, `PostCompact`, `SubagentStart`, `SubagentStop`, `Stop`, `Interrupt` 다.
- **FR-AGP-6** otterminal 의 훅에 한해 신뢰 해시를 함께 넣어 codex 가 묻지 않게 해야 한다(shall). 사용자의 다른 훅은 codex 가 그대로 묻는다. `--dangerously-bypass-hook-trust` 는 쓰지 않아야 한다(shall not).
- **FR-AGP-7** codex 0.149.0 이상에만 이 스펙의 방식을 써야 한다(shall). 그 아래이거나 판을 알 수 없으면 지금 방식(`notify` 주입과 붙여넣기)으로 둔다. 훅과 `notify` 를 함께 넣지 않는다. 턴의 끝이 두 번 보고되지 않게 하기 위해서다. 판은 실행 파일의 경로, 크기, 수정·변경 시각으로 기억해 실행할 때마다 묻지 않는다.
- **FR-AGP-8** omp 와 pi 에는 확장 하나를 `-e` 로 넣어야 한다(shall). omp 의 `--hook` 주입은 없앤다. 확장은 두 에이전트와 네 판의 차이(이벤트 이름, `systemPrompt` 의 형)를 안에서 흡수한다.
- **FR-AGP-9** 로그인, 설정, 도움말처럼 대화를 열지 않는 하위 명령은 주입 때문에 실패하거나 출력이 달라지지 않아야 한다(shall). 그래서 아래에는 주입하지 않는다.
  1. 하위 명령, `--help`, `--version`. codex 의 `resume` 과 `fork` 는 대화를 여므로 주입한다.
  2. codex 의 `exec` 와 `review`. 출력에 훅의 줄이 섞이고, 부른 탭의 상태를 덮는다.
  3. pi 는 첫 인자가 소문자 한 낱말이면 하위 명령으로 본다. 모르는 하위 명령을 모델에 보내지 않기 위해서다.
- **FR-AGP-16** codex 0.160.0 이상에는 `--no-daemon` 을 함께 주어 백그라운드 서버의 경고(조사 D1)가 뜨지 않게 해야 한다(shall).

### 3.2 codex 의 겹친 폴더

- **FR-AGP-10** 탭의 codex 는 겹친 폴더를 `CODEX_HOME` 으로 실행해야 한다(shall). `CODEX_SQLITE_HOME` 이 비어 있으면 원래 폴더로 준다. DB 가 갈리지 않게 하기 위해서다.
- **FR-AGP-11** 겹친 폴더의 `skills` 에는 사용자의 스킬을 하나씩 링크하고 otterminal 의 스킬을 더해야 한다(shall). 이름이 같으면 사용자의 것을 남긴다.
- **FR-AGP-12** `skills` 를 뺀 나머지 항목은 원래 폴더로 링크해야 한다(shall). `auth.json`, `auth.lock`, `config.toml`, `history.jsonl`, `installation_id`, `session_index.jsonl`, `AGENTS.md` 는 아직 없어도 링크한다. 실행할 때마다 새 항목을 잇고, 대상이 사라진 스킬 링크를 지운다.
- **FR-AGP-13** 원래 폴더에 `sessions`, `archived_sessions`, `thread-writer-locks` 같은 폴더가 없으면 빈 폴더로 만든 뒤 링크해야 한다(shall). 폴더가 없는 링크로는 codex 가 폴더를 만들지 못한다. codex 가 처음 실행될 때 스스로 만드는 폴더들이다.
- **FR-AGP-14** 아래의 경우에는 겹치지 않고 원래 폴더로 실행해야 한다(shall). 이때 인계는 말로 시킨다(FR-AGP-52).
  1. 로그인을 키체인에 두는 설정(`cli_auth_credentials_store` 가 `keyring` 이나 `auto`)이다. 겹치면 로그인이 풀린 것으로 보인다.
  2. 링크를 하나라도 만들지 못했다. 권한이 없는 Windows 가 그렇다.
- **FR-AGP-15** 여러 탭이 동시에 codex 를 실행해도 겹친 폴더가 깨지지 않아야 한다(shall).

### 3.3 활동 상태

- **FR-AGP-20** 어댑터는 에이전트가 실제로 내는 신호만 선언해야 한다(shall).

| 신호 | codex | omp | pi 1.12 | pi 0.78 |
|---|---|---|---|---|
| 쉼 · 일함 · 끝남 · 종료 · 도구 상세 · 세션 | 있음 | 있음 | 있음 | 있음 |
| 승인·답을 기다림 | 있음 | 있음(`tool_approval_requested`) | 확장이 띄운 질문 창만 | 없음 |
| 서브에이전트 | 있음 | 있음 | 해당 없음 | 해당 없음 |

- **FR-AGP-21** 서브에이전트의 이벤트는 서브에이전트의 활동으로만 보고해야 한다(shall). 부모의 상태와 세션 id 를 바꾸지 않는다. omp 는 `ctx.hasUI` 가 거짓인 자리에서 부모로 보고하지 않는다. 2절 4 의 결함을 고치는 요구다.
- **FR-AGP-22** 끝남은 턴이 정말 끝났을 때만 보고해야 한다(shall). pi 1.12 는 `agent_settled`, omp 는 `session_stop` 을 끝으로 본다. omp 의 `willContinue` 가 참이면 끝이 아니다. pi 0.78 은 `agent_end` 뿐이므로 그것을 쓴다.
- **FR-AGP-23** codex 의 도구 상세는 claude 와 같은 규칙으로 고르고, `apply_patch` 는 고친 파일을 보여야 한다(shall).

### 3.4 중단

- **FR-AGP-30** codex, omp, pi 의 중단은 누가 멈췄는지 모르는 중단으로 보고해야 한다(shall). `AGENT_INTERRUPT_SRS` 의 "사용자가 아닌 중단" 과 같게 다룬다: 상태는 `idle` 이 되고, "중단됨" 알람을 낸다.
- **FR-AGP-31** omp 와 pi 에서는 중단 뒤에 쌓인 메시지를 미루지 않고 건네야 한다(shall).
- **FR-AGP-32** codex 는 중단된 세션의 큐를 꺼내지 않는다. 그래서 codex 에서는 중단 뒤의 글을 서버의 대기열에 두고, 다음 턴이 끝난 뒤 건네야 한다(shall). 보낸 쪽에는 `held` 로 알린다.

### 3.5 글의 전달

- **FR-AGP-40** 서버는 연결을 쓰는 에이전트인지를 어댑터의 선언으로 가려야 한다(shall). 이름이 claude 인지로 가르는 네 자리(2절 3)를 바꾼다.
- **FR-AGP-41** codex, omp, pi 에게 가는 글을 입력창에 붙여 넣지 않아야 한다(shall not). 연결이 없으면 claude 처럼 대기열에 두고 `held` 로 알린다. FR-AGP-7 의 옛 codex 는 예외다.
- **FR-AGP-42** 글을 건네도 사용자가 입력창에 쓰던 초안이 그대로 남아야 한다(shall).
- **FR-AGP-43** codex 에게는 `codex queue` 로 건네야 한다(shall). 때는 아래와 같다.

| 글 | 쉬는 중 | 일하는 중 |
|---|---|---|
| 메시지, 사용자의 채팅, Todo 변경, 안 읽은 글 알림 | 곧바로 큐에 넣는다. codex 가 최대 10초 뒤에 꺼낸다 | 곧바로 큐에 넣는다. 그 턴이 끝나면 들어간다 |

  개정 2026-12-28(`AGENT_PROMPT_SUBMIT_SRS` D-PSM-19). 이전: 사용자의 채팅, Todo 변경, 안 읽은 글 알림은 턴이 끝난 뒤 큐에 넣음. 닿는 때는 같다.

  첫 프롬프트를 받지 않은 codex 에게 가는 글은 대기열에 두고 `held` 로 알린다. 첫 턴이 돌면 건넨다. 그 전에는 세션이 저장되지 않아 큐가 거절한다.

- **FR-AGP-44** `codex queue` 를 부를 때는 shim 이 아닌 진짜 codex 를, 그 탭의 원래 폴더와 세션 id 로, 읽을 수 있는 폴더에서 불러야 한다(shall). 실패하면 글을 대기열에 되돌린다.
- **FR-AGP-45** omp 와 pi 에게는 확장의 `sendUserMessage` 로 건네야 한다(shall). 일하는 중에 온 다른 에이전트의 메시지는 확장이 들고 있다가 턴 경계(`turn_end`)에서 `steer` 로 넣는다. 도구가 끝난 뒤 같은 턴에 들어가 claude 와 같다. 에이전트의 큐에 미리 넣지 않는다. 멈출 때 초안과 섞이기 때문이다(조사 11.5절).
- **FR-AGP-46** 건넨 글이 들어갔는지를 확인해 대기열을 정리해야 한다(shall). 같은 글을 두 번 건네지 않는다. codex 는 `UserPromptSubmit` 훅에 그 글이 오는 것으로 확인한다.
- **FR-AGP-47** 자기를 부른 채팅에 답하지 않고 턴이 끝나면 claude 처럼 한 번 다시 알려야 한다(shall).

### 3.6 도구와 맥락

- **FR-AGP-50** 채팅·Todo MCP 도구를 세 에이전트에 넣고, 쓸 때 허락을 묻지 않게 해야 한다(shall). codex 는 `-c mcp_servers`, omp 와 pi 는 확장이 등록한 도구로 넣는다. 네 판이 같은 방법을 쓴다.
- **FR-AGP-51** 에이전트 자신의 할 일 도구를 꺼야 한다(shall). codex 의 `update_plan` 과 omp 의 Todo 가 대상이다. pi 에는 없다.
- **FR-AGP-52** 메모리(일하는 법), 시작 맥락, 맥락 사용률·Todo·안 읽은 글의 알림을 세 에이전트에 넣어야 한다(shall). 메모리는 줄지 않고 모두 들어가야 한다. codex 에서 인계 스킬을 넣지 못했으면 시작 맥락에 인계 절차 문서의 경로를 적는다.
- **FR-AGP-53** codex 의 `developer_instructions` 와 사용자의 시스템 프롬프트 설정을 덮지 않아야 한다(shall not).
- **FR-AGP-54** 인계 명령을 세 에이전트에 넣어야 한다(shall). codex 는 스킬 `$otterminal:migration`, omp 와 pi 는 `/otterminal:migration` 이다. 절차의 원문은 하나다. 새 세션의 기본 에이전트는 지금 에이전트와 같은 것으로 한다. 띄우는 것이 codex 면 첫 지시를 실행 인자로 준다.
- **FR-AGP-55** 주입하는 글에서 claude 만 가리키는 말은 그 에이전트에 맞게 고쳐야 한다(shall). 메시지가 닿는 때가 다른 codex 의 설명이 그 예다.

### 3.7 사용률

- **FR-AGP-60** 맥락 사용률을 세 에이전트에서 보고해야 한다(shall). omp 와 pi 는 `getContextUsage`, codex 는 대화 기록 파일의 마지막 `token_count` 줄에서 얻는다.
- **FR-AGP-61** codex 의 계정 한도를 같은 줄의 `rate_limits` 에서 읽어, 화면의 한도 줄에 에이전트 이름과 함께 보여야 한다(shall). 값이 없으면 줄을 그리지 않는다. pi 의 한도는 보이지 않는다. codex 계정을 등록했으면 이 줄 대신 계정별 한도를 보인다(`AGENT_ACCOUNTS_SRS` FR-MAC-44).
- **FR-AGP-62** 대화 기록은 끝의 정해진 크기만 읽고, 숫자 말고 다른 내용을 서버에 보내지 않아야 한다(shall).

구현이 위의 요구를 채운 방법이다. 요구는 바뀌지 않았다.

- 사용률은 세 에이전트 모두 "맥락의 토큰 ÷ 창 크기" 다. claude 의 값과 같은 식이다. codex 의 화면은 양쪽에서 12,000 토큰을 빼고 셈하므로 숫자가 조금 다르다.
- 모르는 값은 비워서 보낸다. 새 세션의 첫 보고와 압축 직후가 그렇다. 그래서 같은 탭에서 앞서 돌던 에이전트의 사용률이 새 에이전트의 인계 제안에 쓰이지 않는다.
- codex 의 한도는 그 줄이 계정 한도(`limit_id` 가 `codex`)일 때만 보낸다. codex 는 마지막에 받은 한도 하나만 적으므로, 특정 모델의 한도가 적힐 수 있다.
- 턴의 시작(`SessionStart`·`UserPromptSubmit`)에는 한도를 보내지 않는다. 그때의 값은 앞 턴의 것이라, 다른 탭이 보고한 새 값을 덮을 수 있다.

### 3.8 세션과 일 맡기기

- **FR-AGP-70** 탭을 되살릴 때 codex 는 `codex resume <id>`, pi 는 `--session <id>` 로 재개해야 한다(shall). omp 는 지금과 같다.
- **FR-AGP-71** 재개하기 전에 그 세션이 이미 도는지 알 수 있어야 한다(shall). 알 수 없으면 "모른다" 로 답하고, 지금의 규칙(`RUN_RECOVERY_SRS` FR-RRC-5)을 따른다.
- **FR-AGP-72** `otterctl todo delegate` 에 `--agent <이름>` 을 두어야 한다(shall). 없으면 지금처럼 claude 다. 등록되지 않은 이름은 거절한다. codex 에는 첫 지시를 실행 인자로 준다.

FR-AGP-71 은 서버가 아는 것으로 판정한다. 탭마다 기록한 세션, 열려 있는 연결, 셸의 전경 프로세스다. 같은 세션을 기록한 다른 탭에 에이전트가 있으면 "다른 곳에서 돈다", 있는지 알 수 없으면 "모른다" 다. 세션의 pid 를 적는 등록부는 만들지 않았다. otterminal 탭 밖에서 도는 세션은 알 수 없다(NFR-AGP-7).

### 3.9 텔레그램

- **FR-AGP-80** 세 에이전트의 끝남·실패·중단 알람을 claude 와 같은 모양으로 보내야 한다(shall). 끝남에는 마지막 응답을 싣는다.
- **FR-AGP-81** codex 와 omp 의 승인 요청은 무엇을 승인하는지와 함께 보내야 한다(shall). pi 는 질문 창이 있을 때만 보낸다.
- **FR-AGP-82** 마지막 응답을 읽는 방법은 어댑터가 선언해야 한다(shall). 도구 출력, 생각, 서브에이전트의 글은 싣지 않는다.

구현이 위의 요구를 채운 방법이다. 요구는 바뀌지 않았다.

- 마지막 응답은 어댑터의 `reply_line` 이 대화 기록의 한 줄에서 고른다. codex 는 `response_item` 의 assistant 글을 읽는다. `task_complete` 는 `Stop` 훅보다 늦게 적히므로 쓰지 않는다.
- codex 의 `apply_patch` 승인은 패치 전문이 아니라 고칠 파일의 이름을 보인다. claude 의 `Edit` 과 같다.
- omp 의 승인 이벤트에는 도구의 입력이 없다. 확장이 앞선 `tool_call` 의 입력을 `toolCallId` 로 찾아 함께 보낸다.
- 사용자에게 묻는 도구(codex 의 `request_user_input`, omp 의 `ask`)를 부르면 "기다림" 으로 보고하고, 질문과 선택지를 싣는다. 전에는 "일하는 중" 으로 보였다.
- omp 와 pi 의 오류로 끝난 턴은 실패로 보고한다. 전에는 끝남으로 보였다.
- codex 는 오류로 끝난 턴에 훅을 부르지 않는다. 0.149 는 Esc 로 멈춘 턴에도 그렇다. 그래서 서버가 도는 턴의 대화 기록을 2초마다 보고, 그 턴의 끝이 오류나 중단이면 보고를 대신 만든다(어댑터의 `unreported_end`). 턴이 돌 때만 본다(NFR-AGP-5). 전에는 탭이 "일하는 중" 에 멈췄다.
- 알림은 그 알람을 만든 보고가 브리지에 닿은 뒤에 보낸다(`TELEGRAM_BRIDGE_SRS` FR-TGB-50a). 전에는 claude 의 승인과 오류 알림에도 내용이 빠졌다.

### 3.10 설명서

- **FR-AGP-90** `docs/manual/06-agents.md` 에 에이전트마다 되는 것과 다른 것을 표로 적어야 한다(shall). codex 의 훅 신뢰를 미리 등록하는 것, 겹친 폴더, 메시지가 닿는 때, 중단 뒤의 기다림, pi 의 승인 대기를 꼭 넣는다.

### 3.11 비기능

- **NFR-AGP-1** claude 의 동작을 바꾸지 않아야 한다(shall). 기존 시험이 고치지 않고 통과한다. 단 에이전트 이름으로 가르던 내부 함수의 시험은 예외다.
- **NFR-AGP-2** 훅과 확장은 어떤 실패에서도 에이전트의 일을 막지 않아야 한다(shall). 시간 제한은 claude 의 훅과 같고, codex 의 `SessionEnd`·`Interrupt` 는 3초 이하다.
- **NFR-AGP-3** 에이전트 이름은 어댑터 밖의 실행 코드에 없어야 한다(shall). `check-agent-names` 가 본다.
- **NFR-AGP-4** 로그인 정보의 내용을 읽거나 기록하지 않아야 한다(shall). 링크만 만든다. codex 의 여러 계정은 예외이며 `AGENT_ACCOUNTS_SRS` NFR-MAC-1·2 를 따른다.
- **NFR-AGP-5** 쉬는 동안 서버와 데몬이 외부 프로세스를 띄우거나 주기 작업을 돌리지 않아야 한다(shall). `codex queue` 는 건넬 글이 있을 때만 부른다.
- **NFR-AGP-6** 부팅 JS 의 상한 1,151,500 B(D-UQF-5)를 올리지 않아야 한다(shall).
- **NFR-AGP-7** otterminal 탭 밖에서 실행한 에이전트는 바뀌지 않아야 한다(shall).

## 4. 결정

| ID | 결정 | 이유 |
|---|---|---|
| D-AGP-1 | codex 의 훅 신뢰는 otterminal 의 훅에 한해 미리 등록한다 | 사용자 결정(2026-12-28). 묻는 창 없이 쓰되 사용자의 다른 훅은 지킨다 |
| D-AGP-2 | 텔레그램은 세 에이전트 모두, 계정 한도는 값을 주는 codex 에 넣는다. omp 는 확인하고 정한다. pi 는 뺀다 | 사용자 결정(2026-12-28) |
| D-AGP-3 | 다중 계정은 되는지 확인한 뒤 정한다 | 사용자 결정(2026-12-28). 결과가 D-AGP-4 다 |
| D-AGP-4 | 다중 계정은 claude 와 같은 수준까지 넣는다. 정보보호팀의 승인 범위는 codex·omp·pi 의 계정 모두에 ① 계정별 토큰 저장 ② 한도 조회용 내부 API 자동 호출 ③ 계정 전환 ④ 자동 전환이다 | 사용자 결정과 확인(2026-12-28). 요구는 `AGENT_ACCOUNTS_SRS` 에 둔다 |
| D-AGP-5 | codex 의 인계는 진짜 스킬 `$otterminal:migration` 이다. 겹친 폴더로 넣는다 | 사용자 결정(2026-12-28). `/` 명령은 codex 에 내장된 것뿐이다. 이름을 그대로 쓰고 목록에도 뜬다 |
| D-AGP-6 | codex 에게는 `codex queue` 로만 건넨다 | 사용자 결정(2026-12-28). 전용 서버의 `turn/steer` 는 claude 와 같은 때에 닿지만, 알리고 물었을 때 고르지 않았다(조사 10.4절) |
| D-AGP-7 | 세 에이전트의 중단은 "모름" 이다 | 사용자 결정(2026-12-28). 사용자가 Esc 로 멈춘 직후에 메시지가 에이전트를 다시 돌릴 수 있음을 알고 정했다. codex 는 큐의 한계로 FR-AGP-32 를 따른다 |
| D-AGP-8 | pi 의 기다림은 알려 주는 판에서만 쓴다 | 사용자 결정(2026-12-28) |
| D-AGP-9 | 다중 계정의 스펙을 나눈다 | 저장 형식과 한도 조회가 에이전트마다 다르고, 진짜 계정으로 확인해야 한다. 그것을 기다리느라 본편이 늦어지지 않게 한다. 제안을 사용자가 승인했다(2026-12-28) |
| D-AGP-10 | 겹칠 수 없으면 원래 폴더로 실행하고 인계는 말로 시킨다 | 명령 하나 때문에 로그인이 풀려 보이거나 실행이 막히면 안 된다. 제안을 사용자가 승인했다(2026-12-28) |
| D-AGP-11 | 인계의 기본 에이전트를 지금 에이전트로 한다 | codex 에서 부른 인계가 claude 를 띄우면 같은 일을 잇기 어렵다. claude 에서는 지금과 같다. 제안을 사용자가 승인했다(2026-12-28) |
| D-AGP-12 | pi 의 도구는 두 판 모두 확장이 등록한다 | 0.78 에는 MCP 가 없다. 방법이 하나면 판마다 시험을 나누지 않는다 |
| D-AGP-13 | codex 0.149.0 아래는 전달까지 지금 방식으로 둔다 | 사용자 승인(2026-12-28). 0.131~0.148 은 훅은 있으나 `codex queue` 가 없어 글이 끝내 닿지 않는다 |
| D-AGP-14 | 첫 프롬프트 전의 codex 에게 가는 글은 첫 턴까지 기다린다 | 사용자 승인(2026-12-28). 세션이 저장되지 않아 큐가 거절한다. 띄우며 맡기는 일은 첫 지시를 인자로 준다 |
| D-AGP-15 | omp 의 도구도 확장이 등록한다 | 사용자 승인(2026-12-28). 플러그인의 MCP 도구는 목록에 바로 나오지 않고 이름과 승인이 달라진다 |
| D-AGP-16 | 하위 명령과 codex 의 `exec`·`review` 에는 주입하지 않는다 | 사용자 승인(2026-12-28). pi 는 주입하면 하위 명령의 이름을 모델에 보낸다 |
| D-AGP-17 | codex 0.160.0 이상에는 `--no-daemon` 을 준다 | 사용자 승인(2026-12-28). `-c` 만으로도 그 서버를 쓰지 않으므로 경고만 사라진다 |

### 4.1 구현 전 확인 뒤의 개정 (승인 2026-12-28)

5절의 확인에서 요구와 다르거나 비어 있던 것이다. 근거는 조사 11절이다. 3절의 본문은 고친 뒤의 것이다.

| 번호 | 요구 | 이전 | 새 | 이유 |
|---|---|---|---|---|
| ① | FR-AGP-7 · 41 · 43 | 훅을 모르는 codex 만 `notify` 로 돌아간다. codex 에게는 붙여 넣지 않는다 | codex 0.149.0 이상에만 새 방식을 쓴다. 그 아래는 전달까지 모두 지금 방식(`notify` 와 붙여넣기)으로 둔다 | 0.131~0.148 은 훅은 있으나 `codex queue` 가 없다. 그대로 두면 그 판에는 글이 끝내 닿지 않는다 |
| ② | FR-AGP-43 · 54 · 72 | 쉬는 중이면 곧바로 큐에 넣는다 | 첫 프롬프트를 받지 않은 codex 에게 가는 글은 대기열에 두고 `held` 로 알린다. 첫 턴이 돌면 건넨다. `todo delegate` 와 인계로 띄우는 codex 에는 첫 지시를 실행 인자로 준다 | 첫 프롬프트 전에는 세션이 저장되지 않아 큐가 거절한다 |
| ③ | FR-AGP-50, D-AGP-12 | omp 는 자기 플러그인 폴더의 `.mcp.json` 으로 도구를 넣는다 | omp 도 pi 처럼 확장이 도구를 등록한다 | 플러그인의 MCP 도구는 목록에 바로 나오지 않고 이름과 승인도 달라진다 |
| ④ | FR-AGP-9 | 대화를 열지 않는 하위 명령은 달라지지 않는다 | 하위 명령과 `--help`·`--version` 에는 주입하지 않는다. codex 의 `exec`·`review` 도 넣지 않는다. pi 는 첫 인자가 소문자 한 낱말이면 하위 명령으로 본다 | pi 는 주입하면 `pi list` 의 "list" 를 모델에 보낸다. codex `exec` 는 출력에 훅의 줄이 섞이고, 부른 탭의 상태를 덮는다 |
| ⑤ | FR-AGP-9, 조사 D1 | codex 의 백그라운드 서버 경고 한 건을 받아들인다 | 0.160.0 이상에는 `--no-daemon` 을 함께 주어 경고를 없앤다 | `-c` 만으로도 그 서버를 쓰지 않으므로 동작은 같다 |

## 5. 구현 전에 확인할 것

조사의 "미확인" 가운데 요구가 기대는 것이다. 격리 실행과 가짜 모델로 모두 확인했다. 결과는 조사 11절에 있다.

| ID | 확인할 것 | 기대는 요구 |
|---|---|---|
| PV-AGP-1 | 훅을 모르는 옛 codex 가 `-c hooks…` 에 실패하는가, 무시하는가. 판을 어떻게 가르는가 | FR-AGP-7 |
| PV-AGP-2 | `codex exec`·`login`·`mcp`·`resume` 에 주입 인자를 붙였을 때의 동작 | FR-AGP-9 · 70 |
| PV-AGP-3 | `auth.lock` 과 없는 폴더의 링크, 여러 탭의 동시 실행 | FR-AGP-12 · 13 · 15 |
| PV-AGP-4 | 중단으로 멈춘 큐가 다음 턴 뒤에 꺼내지는가 | FR-AGP-32 · 43 |
| PV-AGP-5 | codex 의 연결을 무엇이 들고 있을지. 후보는 세션과 수명이 같은 주입 MCP 서버다. 서브에이전트가 그것을 또 띄우는지 본다 | FR-AGP-40 · 44 |
| PV-AGP-6 | MCP 도구의 호출과 허락 생략(codex · omp · pi) | FR-AGP-50 |
| PV-AGP-7 | codex 의 `update_plan` 과 omp 의 Todo 가 꺼지는가 | FR-AGP-51 |
| PV-AGP-8 | omp 의 초안 보존과 `steer`, 19.8 의 인계 명령 | FR-AGP-42 · 45 · 54 |
| PV-AGP-9 | omp 19.8 의 확장 주입. bun 1.4.4 이상을 임시 폴더에 두고 돌린다 | FR-AGP-8 |
| PV-AGP-10 | pi 의 재개, 세 에이전트의 세션 pid | FR-AGP-70 · 71 |
| PV-AGP-11 | codex·omp·pi 의 대화 기록에서 마지막 응답의 모양 | FR-AGP-82 |

## 6. 검증

| ID | 자리 | 대상 | 기대 |
|---|---|---|---|
| TC-AGP-1 | `runtimebin/src/tests/shim.rs` | FR-AGP-1~7 · 9 | 에이전트마다의 인자와 환경 변수, 사용자 인자의 보존, 파일이 없을 때, 옛 codex |
| TC-AGP-2 | 〃 | FR-AGP-10~15 | 링크의 목록, 같은 이름의 스킬, 사라진 스킬, 키체인 설정, 링크 실패, 동시 실행. 원래 폴더의 파일이 그대로다 |
| TC-AGP-3 | `agentadapter/tests/adapter.rs` | FR-AGP-6 · 20~23 · 30 | 훅 해시의 고정값, 이벤트마다의 상태, 서브에이전트, 모르는 입력 |
| TC-AGP-4 | 확장의 node 시험 | FR-AGP-8 · 21 · 22 · 45 · 47 | 두 에이전트와 네 판의 이벤트 순서, 실패해도 던지지 않음 |
| TC-AGP-5 | `httpapi/src/tests/inbox.rs` | FR-AGP-31 · 32 · 40~46 | 쉬는 중·일하는 중·중단 뒤의 전달, 연결 없음, 큐 실패, 두 번 건네지 않음 |
| TC-AGP-6 | `otterctl` 시험 | FR-AGP-52 · 55 · 60~62 · 72 | 맥락의 글, 사용률 읽기(깨진 줄·빈 값), `--agent` |
| TC-AGP-7 | `telegram/src` 시험 | FR-AGP-80~82 | 에이전트마다의 마지막 응답과 승인 내용 |
| TC-AGP-8 | `web/js/test` | FR-AGP-61 | 두 에이전트의 한도 줄, 값이 없을 때 |
| V-AGP-1 | e2e, 가짜 에이전트 | FR-AGP-1 · 20 · 41 · 72 | 세 셸에서 실행하고 상태와 메시지가 화면에 맞게 나온다 |
| V-AGP-2 | 격리 실행, 진짜 바이너리와 가짜 모델 | FR-AGP-5~55 | 네 에이전트 판에서 조사 4절의 표를 다시 채운다 |
| V-AGP-3 | 기존 시험 전부 | NFR-AGP-1 | 통과 |
| V-AGP-4 | push 뒤의 CI | Windows · Linux | 통과. Windows 의 링크와 shim 은 여기서 처음 확인된다 |

진짜 모델을 부르는 확인은 계획에 없다. 필요하면 먼저 사용자에게 묻고, 회사가 발급한 API 키로만 한다.

## 7. 하지 않는 것

- 다중 계정. codex 와 pi 는 `AGENT_ACCOUNTS_SRS` 가 다룬다. omp 의 계정과 한도는 만들지 않는다.
- codex 의 `/otterminal:migration`, 전용 서버와 `turn/steer`(D-AGP-6).
- pi 에 도구 승인이나 서브에이전트를 만들어 넣는 일.
- 화면의 글을 읽어 상태를 짐작하는 일.
- claude 의 화면 렌더링 변수를 다른 에이전트에 주는 일. claude 만의 변수다.
- 탭 밖에서 실행한 에이전트의 지원.

## 8. 기존 스펙의 개정

구현하는 커밋이 각 문서에 표시한다.

| 문서 | 이전 | 새 | 이유 |
|---|---|---|---|
| `OMP_AGENT_SUPPORT_SRS` 6절 | codex 를 같은 수준으로 끌어올리는 일은 비목표다 | 이 스펙이 한다 | 사용자 지시(2026-12-28) |
| `OMP_AGENT_SUPPORT_SRS` 2.4 · 6절, FR-OMP-8, D-5 | 승인 대기는 이벤트가 없어 관측하지 않는다 | 확장의 `tool_approval_requested` 로 관측한다 | 훅 API 에는 없지만 확장 API 에는 있다(조사 6절) |
| `OMP_AGENT_SUPPORT_SRS` FR-OMP-14 · 30 | `--plugin-dir <agent-plugin>` 으로 claude 의 명령을 얹는다 | 확장이 `/otterminal:migration` 을 등록한다. `--plugin-dir` 은 주지 않는다 | 플러그인의 글은 기본 에이전트가 claude 다(FR-AGP-54). 둘 다 두면 명령이 겹친다. pi 와 방법이 하나가 된다 |
| `AGENT_EVENT_ABSTRACTION_SRS` 6절 2 · 3 | codex 기동줄을 옮기지 않는다. omp 의 승인 대기를 관측하지 않는다 | 둘 다 한다 | 위와 같다 |
| `AGENT_PROMPT_SUBMIT_SRS` D-PSM-10, `AGENT_MSG_REWAKE_SRS` D-AMW-3 | codex · omp 는 입력창에 붙여 넣는다 | 붙여 넣지 않는다(FR-AGP-41) | 다른 통로를 찾았다 |
| `TODO_CORE_SRS` 의 delegate | claude 를 띄운다 | `--agent` 로 고른다. 기본은 claude | FR-AGP-72 |
| `TODO_CORE_SRS` FR-TDO-20 · 74 | codex · omp 에게는 편집을 입력창으로 전하고, 이어 가라는 글은 보내지 않는다 | 연결과 큐로 전하고, 이어 가라는 글도 보낸다 | D-PSM-10 의 예외가 없어졌다(FR-AGP-40 · 41) |

## 9. 위험

| 내용 | 등급 | 대응 |
|---|---|---|
| codex 가 겹친 폴더에 새 종류의 파일을 만들면 그 파일은 원래 폴더에 남지 않는다 | MEDIUM | 실행할 때 알려진 이름을 모두 잇는다. 판이 오르면 V-AGP-2 로 다시 본다 |
| ChatGPT 로그인의 토큰 갱신이 링크를 거쳐 저장되는지 돌려 보지 못했다. 소스는 링크를 풀고 쓴다 | MEDIUM | `auth.lock` 도 잇는다. 진짜 계정의 확인은 사용자에게 먼저 묻는다 |
| codex 의 `-c` 는 도움말에 "Deprecated" 로 적혀 있다 | MEDIUM | 없어지면 주입이 빠질 뿐 codex 는 실행되어야 한다(FR-AGP-3 · 7) |
| 훅의 해시 계산이 codex 의 판에 따라 바뀔 수 있다 | MEDIUM | 틀리면 codex 가 신뢰할지 묻는다. 안전한 쪽으로 실패한다 |
| codex 에게 가는 메시지가 긴 턴이나 중단 때문에 오래 기다린다 | MEDIUM | 받아들인 결정이다(D-AGP-6). `held` 와 설명서로 알린다 |
| Windows 에서 링크를 만들 권한이 없는 PC 가 많다 | MEDIUM | FR-AGP-14 로 원래 폴더를 쓴다 |
| `codex queue` 는 글을 인자로만 받는다. 그 명령이 도는 동안 같은 PC 의 다른 OS 사용자가 `ps` 로 본문을 볼 수 있다 | MEDIUM | 짧은 알림만 큐에 넣고 본문은 MCP 도구로 읽게 하는 대안을 사용자에게 물어 두었다. 답이 오기 전에는 D-AGP-6 대로 둔다 |
| 중단 직후에 메시지가 omp·pi 를 다시 돌릴 수 있다 | LOW | 받아들인 결정이다(D-AGP-7) |

## 10. 추적

| 기능(조사 3절) | 요구 |
|---|---|
| F1 | FR-AGP-1~16 |
| F2 · F3 · F5 | FR-AGP-20~23 |
| F4 | FR-AGP-30~32 |
| F6 · F7 · F8 | FR-AGP-40~47 |
| F9 · F10 | FR-AGP-50 · 51 |
| F11 · F12 · F13 | FR-AGP-52 · 53 · 55 |
| F14 | FR-AGP-54 |
| F15 · F16 | FR-AGP-60~62 |
| F17 · F18 · F19 | FR-AGP-70~72 |
| F20 | FR-AGP-80~82 |
| F21 | 7절. 하지 않는다 |
| F22 | `AGENT_ACCOUNTS_SRS` |
