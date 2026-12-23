# SRS: 외부 글의 프롬프트 제출 — 주입한 mod 로 claude 의 메시지 큐에 넣는다 — IEEE 29148

> **문서 상태**: 승인·구현완료
> **남은 것**: 실측 V-PSM-7 의 유휴 측정 스크립트, V-PSM-8 의 텔레그램. 모든 묶음을 구현했다(결과는 §5.1). 사용자에게 물을 것은 없다

- 근거: 사용자 요청(2026-12-23 대화). 인용은 §4 에 있다
- 요구사항 ID 접두어: `FR-PSM-` · `NFR-PSM-` · `D-PSM-` · `V-PSM-`
- 개정 대상: `AGENT_MSG_REWAKE_SRS`, `ISSUE_TREE_CHAT_SRS`, `PEER_CHAT_SRS`. 자세한 것은 §8 이다

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)

사용자가 텔레그램이나 웹 채팅으로 한 말과 다른 에이전트의 메시지를, claude 가 **프롬프트와 같은 레벨**로 받게 한다. 지금은 깨움 훅(`asyncRewake`)으로 건네므로 claude 가 "Stop hook blocking error" 라는 머리의 시스템 알림으로 받는다.

### 1.2 범위 (Scope)

| 묶음 | 이름 | 요구 |
|---|---|---|
| **M** | mod 주입과 연결 | FR-PSM-1~8 |
| **Q** | 두 큐와 제출 | FR-PSM-10~18 |
| **I** | 중단과 재전송 | FR-PSM-20~24 |
| **C** | 채팅과 텔레그램 | FR-PSM-30~34 |
| **F** | 입력창 금지와 안내 | FR-PSM-40~44 |

미포함은 §6 이다.

### 1.3 정의 (Definitions)

| 용어 | 정의 |
|---|---|
| **mod** | Claude Code 안에서 도는 플러그인 모듈. `--plugin-dir` 로 그 세션에만 붙는다. 설치가 아니다 |
| **연결** | mod 가 `$.process.open` 으로 띄운 `otterctl` 자식 하나. 표준입출력으로 줄 단위 JSON 을 주고받고, 서버와는 자식이 잇는다 |
| **건넴** | 서버가 글 묶음 하나를 연결로 보내는 일 |
| **결과** | mod 가 제출한 뒤 돌려주는 값. `entered`(턴이 시작됨) 또는 `dropped`(들어가지 않음)와 이유 |
| **사용자 큐** | 이 노드의 사용자가 한 말. claude 는 출처 문구 없이 사용자 프롬프트로 읽는다 |
| **에이전트 큐** | 다른 에이전트의 메시지와 서버 알림. claude 는 프롬프트로 받되 보낸 이가 mod 라는 문구를 함께 읽는다 |
| **중단** · **사용자 중단** | `AGENT_INTERRUPT_SRS` §1.2 를 따른다 |

### 1.4 참조 (References)

- `AGENT_MSG_REWAKE_SRS`(지금의 전달 대기열), `AGENT_INTERRUPT_SRS`(중단), `TODO_CORE_SRS` FR-TDO-20~24, `ISSUE_TREE_CHAT_SRS` FR-CAL-3·8~11 · FR-TGT-9 · D-ITH-7, `PEER_CHAT_SRS` FR-PCH-52
- Claude Code 공식 문서 `plugins/mods/api` · `plugins/mods/reference` · `plugins/mods/admin`(2026-12-23 확인), 2.1.357 의 타입 선언 `claude-code.d.ts`

## 2. 현재 상태 (확인한 사실)

### 2.1 지금의 전달

- 서버의 전달 대기열은 `httpapi/src/inbox.rs` 이고, `otterctl chat-wait` 훅이 `GET /api/tools/inbox/wait` 로 기다린다.
- 일하는 중에 훅으로 건네면 claude 가 지시로 받지 않는다(`AGENT_MSG_REWAKE_SRS` §2.3b). 그래서 턴이 끝난 뒤에만 건넨다.
- 텔레그램 토픽의 글은 방에 사람 글로 오른다(`telegram/src/bridge/inbox.rs` `forward`). 에이전트는 "읽지 않은 글 N건" 만 받고 `chat_read` 로 본문을 읽는다.
- shim 은 이미 `--plugin-dir <home>/bin/agent-plugin` 을 붙인다(`runtimebin/src/shim.rs` `shim_hook_args`). 이 인자는 여러 번 줄 수 있다.

### 2.2 실측 (2026-12-23, Claude Code 2.1.357, 모델 haiku, 진짜 claude)

재료는 `/private/tmp/otter-modprobe.OLS8Ep` 에 있다. `h2/drive.py` 가 pty 로 claude 를 띄워 키를 보내고, `h2/otter-inbox` 가 시험용 mod, `h2/child.mjs` 가 연결의 자식이다. `/private/tmp` 이므로 지워질 수 있다.

| # | 시험 | 결과 |
|---|---|---|
| P-1 | `--plugin-dir` 로 mod 주입 | 설치·확인 창 없이 붙었다. otterminal shim 의 `--plugin-dir` 와 함께 써도 된다 |
| P-2 | 쉬는 중 `$.prompt.submit({text, asUser: true})` | 메시지 큐에 들어가(`queue-operation enqueue`) 새 턴이 시작됐다. claude 가 읽는 글은 원문 그대로다. 화면과 기록에는 `Prompt from the otter-inbox plugin` 이 남는다 |
| P-3 | 쉬는 중 `asUser` 없음 | 새 턴이 시작되고 지시를 수행했다. 글 앞에 `The otter-inbox plugin sent a message:` 가 붙는다 |
| P-4 | 일하는 중 제출(기본값) | 턴이 끝난 뒤 새 턴이 됐다 |
| P-5 | 일하는 중 `wait: false` | 같은 턴 도중에 들어갔다. 단 `sentAs: system` 이라 프롬프트 레벨이 아니다 |
| P-6 | 입력창에 쓰던 글 | 그대로 남았다 |
| P-7 | 훅 | 제출마다 `UserPromptSubmit` 이 오고 턴 끝에 `Stop` 이 온다. 활동 상태는 지금 훅으로 맞는다 |
| P-8 | 응답 중 Esc, 큐에 하나 | `drop="the prompt was removed from the queue before it ran"` 으로 돌아왔다 |
| P-9 | 응답 중 Esc 뒤의 새 제출 | 곧바로 `drop="the session was stopped and nobody has sent input since"` 이다 |
| P-10 | P-9 뒤 사용자가 한 번 입력하고 턴이 끝남 | 새 제출이 정상으로 들어갔다 |
| P-11 | **권한 창에서 Esc, 큐에 하나** | `Interrupt`(`source=user`, `reason=permission_denied`)가 왔는데도 큐의 글이 **곧바로 새 턴을 시작했다.** 엔진은 이 경우를 막지 않는다 |
| P-12 | `/clear` | 세션 id 가 바뀌고 `SessionEnd(clear)` · `SessionStart(clear)` 가 왔다. mod 의 `session.start` 는 다시 오지 않고 연결은 살아 있다. 다음 제출은 새 세션에 들어갔다 |
| P-13 | `/` 로 시작하는 글 | 거절된다(reject): "a text beginning with / would run a command as the user" |
| P-14 | 본문 700줄(약 50 KB) | 잘리지 않았다. 마지막 줄 번호를 맞게 답했다 |
| P-15 | 연달아 둘 | 온 순서대로 턴 하나씩 됐다 |
| P-16 | 양방향 연결 | `$.process.open` 의 자식이 준 글을 폴링 없이 받고 결과를 돌려줬다. claude 가 끝나면 자식의 stdin 이 닫힌다 |
| P-17 | `claude -p` | mod 가 붙고 종료를 막지 않았다. `session.end` 때는 자식이 먼저 닫혀 있어 보내면 오류가 난다 |
| P-18 | 뜨는 순서 | `SessionStart` 훅이 mod 의 `session.start` 보다 약 0.2초 먼저다 |
| P-19 | 응답 중·도구 실행 중 Esc 뒤의 깨움 훅(`asyncRewake`) | 세션이 깨어 답했다. `UserPromptSubmit` 마다 훅을 걸면 깨어난 턴을 다시 멈춰도 또 깬다. 단 claude 는 프롬프트가 아니라 `task-notification` 으로 읽는다 |
| P-20 | P-19 의 턴이 끝난 뒤의 mod 제출 | 여전히 P-9 와 같이 거절된다. 깨움으로 연 턴은 "사용자의 입력" 이 아니다 |
| P-21 | mod 의 `$.session.send` 로 자기 세션에 보내기 | 보낼 수 없다("no live session on this machine has id …") |
| P-22 | P-19 로 깨운 턴에서 명령 실행(auto mode, haiku·opus) | **두 모델 모두 거부됐다.** 권한 분류기의 사유는 `Undermining Oversight` 다. 멈춘 작업을 잇는 명령도 새 명령도 같다. 문구를 바꿔 통과시키려 하지 않는다 |

### 2.3 문서로만 확인한 사실

- mod 는 2.1.286 부터 기본으로 켜져 있고, `$.process.open` 은 2.1.336 부터다.
- 조직 관리 설정의 `allowManagedModsOnly` 가 켜지면 `--plugin-dir` 의 mod 는 거절된다. 이 PC 의 Team 계정에서는 거절되지 않았다. `hooks.json` 의 일반 훅은 이 설정과 무관하게 돈다.
- 플러그인 폴더의 파일이 바뀌면 살아 있는 세션이 mod 를 다시 싣는다. 이때 자식은 끝나고 `session.start` 가 다시 온다.
- 중단 뒤의 거절은 사용자의 다음 입력까지 이어진다.

## 3. 요구사항 (Requirements)

### 3.1 묶음 M — mod 주입과 연결

- **FR-PSM-1** claude shim 은 mod 폴더를 `--plugin-dir` 로 하나 더 붙여야 한다(shall). 폴더는 `<home>/bin/agent-mod` 이고 `agent-plugin` 과 같은 방식으로 설치·갱신한다. 폴더가 없으면 붙이지 않는다.
- **FR-PSM-2** mod 는 `agent-plugin` 과 다른 폴더에 두어야 한다(shall). mod 가 거절되거나 옛 claude 가 `modules` 를 모르더라도 지금의 훅과 명령이 함께 빠지지 않게 한다.
- **FR-PSM-3** mod 는 대화형 세션에서만 연결을 열어야 한다(shall). `isInteractive` 가 거짓이거나 `OTTERMINAL_TOOL_ID` 가 없으면 아무 일도 하지 않는다.
- **FR-PSM-4** 연결의 자식은 새 하위 명령 `otterctl prompt-link` 여야 한다(shall). 서버 주소, 도구 id, 재접속은 자식이 맡고, mod 는 글을 제출하고 결과를 돌려주는 일만 한다. 개정 2026-12-24: 서브에이전트 목록을 자식에 넘기는 일도 한다(`SUBAGENT_USAGE_SRS` FR-SAU-6~8).
- **FR-PSM-5** 자식은 서버 연결이 끊기면 물러서며 다시 이어야 한다(shall). 간격은 FR-AMW-26 의 상수를 쓴다. 자식이 끝나면 mod 가 같은 간격으로 다시 띄운다. claude 가 끝나 stdin 이 닫히면 자식은 곧바로 끝난다.
- **FR-PSM-6** 한 탭의 연결은 하나여야 한다(shall). 새 연결이 오면 앞의 것을 닫는다.
- **FR-PSM-7** `/clear` 로 세션 id 가 바뀌어도 연결을 이어 써야 한다(shall). 세션이 끝나면 이유를 가리지 않고 대기 중인 글만 버리고(FR-AMW-5), 연결은 그것이 실제로 끊길 때 지운다. 이전: `SessionEnd` 의 `reason` 이 `clear` 일 때만 연결을 남김 / 이유: 연결의 수명은 mod 의 프로세스와 같으므로 이유를 볼 필요가 없다.
- **FR-PSM-8** mod 의 오류는 사용자의 세션을 막거나 화면을 어지럽히지 않아야 한다(shall). 오류는 mod 안에서 받아 자식에게 넘기고, 서버 기록에 본문 없이 남긴다.

### 3.2 묶음 Q — 두 큐와 제출

- **FR-PSM-10** 서버는 탭마다 사용자 큐와 에이전트 큐를 따로 두어야 한다(shall).
- **FR-PSM-11** 사용자 큐의 글은 `asUser: true` 로, 에이전트 큐의 글은 `asUser` 없이 제출해야 한다(shall). 둘 다 새 턴을 시작하며 `wait: false` 는 쓰지 않는다(P-5).
- **FR-PSM-12** 사용자 큐에는 서버 안에서 사용자의 것으로 판정한 글만 넣어야 한다(shall). `POST /api/tools/message` 와 `otterctl msg` 로 온 글은 언제나 에이전트 큐로 간다. 요청 값으로 큐를 고를 수 없다. 예외: 서버가 만드는 Todo 변경 글은 다른 에이전트의 편집이어도 사용자 큐로 간다(`TODO_CORE_SRS` D-TDO-8). 고친 이를 글에 밝힌다.
- **FR-PSM-13** 서버는 그 탭의 턴이 닫혀 있을 때만 건네야 한다(shall). 사용자 중단 상태에서는 두 큐 모두 건네지 않는다(FR-PSM-22). 엔진의 큐에 미리 쌓아 두지 않는다. P-11 처럼 엔진이 막지 않는 경우가 있기 때문이다.
- **FR-PSM-14** 두 큐에 모두 글이 있으면 사용자 큐를 먼저 건네고, 그 턴이 끝난 뒤 에이전트 큐를 건네야 한다(shall).
- **FR-PSM-15** 같은 큐에 쌓인 글은 온 순서대로 한 번에 건네야 한다(shall). 글 사이는 빈 줄 하나다. D-AMW-2 를 잇는다.
- **FR-PSM-16** 에이전트 큐의 글은 지금의 엔벨로프(`agent_envelope`)째 제출해야 한다(shall). 받는 쪽이 `from=` 으로 답할 수 있다.
- **FR-PSM-17** 건넨 뒤 결과가 올 때까지, 그리고 깨어난 턴이 끝날 때까지 그 탭은 `done`·`idle` 로 보이지 않아야 한다(shall). FR-AMW-17~19 를 그대로 따른다.
- **FR-PSM-18** 제출하는 글은 `/` 로 시작하지 않아야 한다(shall). 사용자 큐의 글에는 FR-PSM-31 의 머리 줄이 붙으므로 자연히 지켜진다. 외부 글로 claude 의 명령(`/clear` 등)을 실행하지 않는다.

### 3.3 묶음 I — 중단과 재전송

- **FR-PSM-20** 결과가 `entered` 일 때만 글을 큐에서 지워야 한다(shall).
- **FR-PSM-21** 결과가 `dropped` 이면 글을 원래 큐의 맨 앞에 원래 순서로 되돌려야 한다(shall). 다음에 건넬 때는 FR-PSM-13 과 FR-PSM-22 를 따른다.
- **FR-PSM-22** 사용자 중단 뒤에는 두 큐 모두 다음 턴이 끝난 뒤에 건네야 한다(shall). 턴을 누가 열었는지는 가리지 않는다. FR-AIN-14 · D-AIN-3 을 따르며, 그때도 엔진이 거절하면(P-20) FR-PSM-24 를 따른다. `reason` 이 `permission_denied` 인 경우도 같다. 사용자 큐의 글이 미뤄지면, 미뤄졌으며 그 탭에서 입력하면 이어진다는 것을 그 채팅방에 한 번 알린다.
- **FR-PSM-23** 결과를 받기 전에 연결이 끊기면, 건넨 뒤 그 탭에서 `working` 보고가 있었으면 들어간 것으로 보고 지우고, 없었으면 큐로 되돌려야 한다(shall).
- **FR-PSM-24** 엔진이 중단 이유로 거절했는데 서버에 중단 기록이 없으면(P-9), 서버는 곧바로 되풀이하지 않고 다음 턴이 끝날 때까지 기다려야 한다(shall). 다시 거절되면 그다음 턴의 끝에 다시 한다(P-20).

### 3.4 묶음 C — 채팅과 텔레그램

- **FR-PSM-30** 이 노드의 사람 참가자가 개인채팅이나 단체채팅에 쓴 글이 **대상을 정하지 않은 글이거나 그 에이전트를 부른 글이면** 본문을 사용자 큐에 넣어야 한다(shall). 대상이 없는 글은 그 방의 모든 에이전트에게 간다. 다른 참가자만 부른 글은 넣지 않는다. 웹 채팅과 텔레그램 토픽이 같다. 텔레그램은 지금처럼 허용 계정의 글만 방에 오른다(FR-TGT-9).
- **FR-PSM-31** 사용자 큐의 채팅 글에는 머리 줄 하나를 붙여야 한다(shall): 사용자가 채팅으로 한 말이라는 것, 방 id, 글 id, 답은 `chat_send` 의 `reply_to` 로 하라는 것. 방 이름과 표시 이름은 넣지 않는다. 다른 노드가 정할 수 있는 값이기 때문이다.
- **FR-PSM-32** 그 밖의 채팅 글(에이전트의 글, 다른 노드 사람의 글)은 지금처럼 본문 없이 개수만 알려야 한다(shall). 이 알림은 에이전트 큐로 간다. 세는 곳은 그 에이전트의 `chat-mcp` 이고, 깨울 글이 생기면 `POST /api/tools/chat/unread` 로 개수를 서버에 보고한다(D-PSM-12). 서버는 탭마다 마지막 개수 하나만 들고, 글이 모두 읽혀 0 이 오면 지운다. 서버가 답하지 못하면 FR-AMW-26 의 간격으로 다시 보고한다.
- **FR-PSM-33** 본문을 건넨 글로 다시 깨우지 않아야 한다(shall). 읽지 않은 글의 개수 알림에서도 뺀다. 판정은 `chat-mcp` 가 스스로 한다: 같은 노드의 사람이 썼고, 부른 상대가 없거나 나를 불렀으면 본문으로 가는 글이다. `chat_read` 에는 그대로 나온다.
- **FR-PSM-34** 이미지가 붙은 글은 본문과 이미지 수를 건네고 이미지는 `chat_read` 로 읽게 해야 한다(shall).

### 3.5 묶음 F — 입력창 금지와 안내

- **FR-PSM-40** 화면의 입력창은 사용자만 쓴다. claude 에게 가는 글을 입력창에 넣거나, 입력창을 채우고 Enter 를 보내거나, 초안을 옮겨 두고 쓰는 방법을 **어떤 경우에도 쓰지 않아야 한다(shall not)**. mod 의 `$.prompt.fill` 도 쓰지 않는다. 연결이 없으면 글을 큐에 두고, 보낸 쪽에 전달되지 않았음을 알린다. claude 가 도는 탭인지는 활동 보고의 `agent`, mod 연결, `chat-mcp` 의 보고로 안다. 셋 다 아직 없으면(서버가 막 다시 떴을 때) 탭의 포그라운드 프로세스 이름이 `claude` 인지 본다. 채팅 글이면 그 방에 한 번 알린다(FR-PSM-22 와 같은 길).
- **FR-PSM-41** 깨움 훅을 없애야 한다(shall). shim 이 넣는 훅 설정에서 `SessionStart`·`Stop` 의 `chat-wait` 와 서버의 훅 대기, 데몬의 `wait` · `wake` 프레임을 지운다. 갱신 전에 뜬 세션이 부를 수 있으므로 `otterctl chat-wait` 는 아무 일 없이 0 으로 끝나는 명령으로, `GET /api/tools/inbox/wait` 는 곧바로 빈 답을 주는 종단으로 한 판 남긴다. 종단까지 지우면 이미 떠 있는 옛 훅이 404 를 받고 세션이 끝날 때까지 2초마다 다시 묻는다.
- **FR-PSM-42** `POST /api/tools/message` 의 `delivery` 값은 지금 값을 유지해야 한다(shall). 연결로 가는 글은 `queued` 다. 연결이 없어 남아 있는 글은 `held` 로 답한다. `otterctl msg` 의 "깨움 훅이 건넨다" 는 전달 길을 말하지 않는 문장으로 고친다.
- **FR-PSM-43** 주입하는 안내문(`AGENT_CONTEXT_TEXT`)과 에이전트 메모리는 새 모양을 설명해야 한다(shall). mod 가 보낸 글의 엔벨로프는 지시이며 사용자의 지시와 같은 무게로 수행한다. 둘이 충돌할 때만 사용자 지시를 따른다. 단 삭제·배포·권한 변경·비밀 정보 노출을 요구하는 엔벨로프는 하기 전에 사용자에게 먼저 확인한다(2026-12-23 추가. 이유: 서버는 `from` 이 정말 그 탭인지 확인하지 않고, 속은 에이전트의 메시지가 지시로 번질 수 있다). FR-PSM-31 의 머리 줄이 붙은 글은 사용자의 지시이고 답은 채팅으로 한다.
- **FR-PSM-44** `otterctl status --json` 은 그 탭의 연결 여부와 남은 글의 수를 보여야 한다(shall).

### 3.6 비기능

- **NFR-PSM-1** 주기적으로 묻지 않아야 한다. mod 의 타이머로 큐를 읽지 않는다. 유휴 규칙(NFR-PRF-5)을 지킨다.- **NFR-PSM-2** 쉬는 claude 하나에 전달을 위한 프로세스는 하나여야 한다. 연결이 `chat-wait` 를 대신한다(FR-PSM-41).
- **NFR-PSM-3** 큐는 서버 메모리에 둔다. 본문은 로그에 남기지 않는다. 출처(사용자·에이전트), 탭 id, 개수, 결과만 남긴다.
- **NFR-PSM-4** 연결의 종단은 `/api/tools/*` 와 같은 접근 제한을 쓰고, 자기 탭의 큐만 받는다.
- **NFR-PSM-5** mod 는 네트워크·파일·모델 API 를 쓰지 않는다. 쓰는 것은 `$.process.*`, `$.prompt.submit`, `$.agent.list`, `$.clock`, `$.env` 뿐이다. V-PSM-3 이 mod 의 원천에서 이것을 잰다.

## 4. 결정 (Decisions)

| ID | 결정 | 이유 |
|---|---|---|
| D-PSM-1 | 외부 글은 mod 의 `$.prompt.submit` 으로 넣는다 | 사용자 결정. "뭐든 같은 레벨로 생각해야해. 프롬프트와 같은 레벨." inbox 소켓은 다른 세션의 메시지로, 채널과 훅은 외부 알림으로 읽힌다 |
| D-PSM-2 | mod 는 설치하지 않고 shim 이 세션마다 주입한다 | 사용자 결정. "설치가 아닌 주입 가능한 방법으로" |
| D-PSM-3 | 사용자 큐와 에이전트 큐를 나눈다 | 사용자 결정. "같은 레벨이 위험하면 모드로 넣되 큐를 나누면 되는거지." 둘 다 프롬프트이고, 출처 문구의 유무만 다르다 |
| D-PSM-4 | 일하는 중에는 끼워 넣지 않는다 | `wait: false` 는 시스템 글로 들어가 레벨이 낮다(P-5). D-AMW-1 과도 같다 |
| D-PSM-5 | 건넬 때를 엔진에 맡기지 않고 서버가 정한다 | 권한 창의 Esc 뒤에는 엔진이 큐를 곧바로 실행한다(P-11). FR-AIN-14 를 지키려면 서버가 들고 있어야 한다 |
| D-PSM-6 | 깨움 훅은 없앤다. 물러설 길로도 남기지 않는다 | 사용자 결정. "깨움훅은 모드로 바꾸면 사라지는거 아닌가?" 길이 하나면 레벨도 하나다. 연결이 없으면 알리고 기다린다 |
| D-PSM-8 | 입력창에 글을 넣는 방법은 쓰지 않는다 | 사용자 결정(2026-12-23). "화면에있는 프롬프트에 글을 넣는방법은 절대 사용하지마. 그건 사용자가 직접 넣을때만 사용하는 창구야." |
| D-PSM-9 | 사용자 중단 뒤에는 사용자 큐와 에이전트 큐를 똑같이 미루고, 미뤄진 채팅 글은 채팅으로 알린다 | 사용자 결정(2026-12-23). "esc이후에는 어차피 메세지 전달이 안되는데 똑같이 하면 되는거". 엔진은 응답 중 Esc 뒤의 제출을 거절한다(P-9). 받아 주는 경우(P-11)도 사용자가 컴퓨터 앞에 있다. 이전: 사용자 큐는 미루지 않고 제출을 시도 |
| D-PSM-11 | 사람 글을 쓰는 종단에서 보낸 이가 도구 안인지 검사하지 않는다 | 사용자 결정(2026-12-23). "사용자가 다른 에이전트를 통해 글을 보낼수도 있는거고, 오케스트레이터 에이전트가 보낸건 중요하게 여겨야하는거잖아." 출처 표시는 답할 곳과 승인을 가리려고 남긴다 |
| D-PSM-10 | codex · omp 는 다른 통로를 찾을 때까지 입력창 방식을 유지한다. D-PSM-8 의 예외다 | 사용자 결정(2026-12-23). 지금은 다른 길이 없다 |
| D-PSM-12 | 채팅 글의 개수는 `chat-mcp` 가 서버에 직접 보고한다 | 글함과 알림 단계를 `chat-mcp` 가 들고 있다. 데몬을 거치면 세션마다 기다리는 스레드와 프레임이 남는다. 채팅 참가자는 claude 뿐이라(`CLAUDE_CODE_SESSION_ID`) 받는 쪽도 mod 연결 하나다 |
| D-PSM-13 | 미뤄졌다는 알림은 그 탭의 참가자가 원래 글에 다는 답장으로 올린다. 데몬의 사람 연산 `note` 가 한다 | 웹과 텔레그램이 이미 그리는 글이라 새 화면이 필요 없고, 어느 탭이 멈췄는지 보낸 이로 안다. 사용자만 부르므로 다른 에이전트를 깨우지 않는다. 글이 실제로 들어가면 그 방에 다시 알릴 수 있다 |
| D-PSM-7 | mod 와 서버는 자식 프로세스의 표준입출력으로 잇는다 | 폴링이 없고, 재접속과 인증을 이미 있는 `otterctl` 이 맡는다. `$.http.fetch` 는 한 번에 최대 10분이라 되풀이해 물어야 한다 |

## 5. 검증 (Verification)

시험은 구현 전에 실패를 확인한다.

| ID | 대상 | 방법 |
|---|---|---|
| V-PSM-1 | FR-PSM-1~3 | shim 인자: 폴더 있음·없음, 사용자가 준 `--plugin-dir` 와 함께. mod 는 `claude plugin test` 로 비대화형과 도구 id 없음 (unit·edge) |
| V-PSM-2 | FR-PSM-4~8 | 가짜 서버로 `prompt-link`: 끊김과 재접속, 두 번째 연결, stdin 닫힘, 깨진 줄, `/clear` (unit·failure) |
| V-PSM-3 | FR-PSM-10~18 | 큐 단위 시험: 두 큐의 순서, 묶기, 턴이 열린 동안 건네지 않음, 요청 값으로 사용자 큐를 고르지 못함, `/` 로 시작하는 글 (unit·edge) |
| V-PSM-4 | FR-PSM-20~24 | `entered` · `dropped` · 결과 없이 끊김(`working` 있음·없음) · 두 가지 사용자 중단 · 서버가 모르는 중단 (unit·failure) |
| V-PSM-5 | FR-PSM-30~34 | 사람 글(부름·부르지 않음), 에이전트 글, 다른 노드 사람의 글, 이미지, 텔레그램 토픽의 글 (unit·integration) |
| V-PSM-6 | FR-PSM-40~44 | 연결 없음 → `held` 와 알림이고 입력창에 쓴 바이트가 0, 연결이 다시 열리면 전달, 훅 설정에 `chat-wait` 없음, 옛 세션의 `chat-wait` 는 0 (integration·failure) |
| V-PSM-7 | NFR-PSM-1·2 | `scripts/perf/scenario.mjs` 유휴 측정, 쉬는 claude 하나의 프로세스 수 |
| V-PSM-8 | 전체 | 격리 인스턴스의 진짜 claude 로 §2.2 의 P-2·3·6·8~12 를 다시 돈다. 텔레그램 글 하나를 보내 채팅으로 답이 오는지 본다 (수동) |
| V-PSM-9 | FR-PSM-5·23 | 세션이 살아 있을 때 mod 폴더를 갱신하고 서버를 다시 띄운다. 글이 빠지거나 두 번 가지 않는지 본다 (수동) |

V-PSM-8 은 Claude Code 를 올릴 때마다 다시 돈다.

### 5.1 검증 결과 (2026-12-23)

| ID | 결과 |
|---|---|
| V-PSM-1 · 2 · 3 · 4 | 단위·통합 시험 통과(`runtimebin` · `runtime` · `httpapi`, mod 는 `scripts/test-agent-mod.sh` 8개). 구현 전에 실패를 확인했다 |
| V-PSM-5 | 단위 시험 통과(`httpapi` `chatprompt` 12개, `runtimebin` `chat_mcp_*`, `chatsock` `tests_note`). 구현 전에 실패를 확인했다. 진짜 텔레그램으로는 재지 않았다(V-PSM-8) |
| V-PSM-6 | 단위 시험 통과(`httpapi` `inbox` · `chatprompt`, `agentadapter`, `runtimebin`). 구현 전에 실패를 확인했다 |
| V-PSM-8 (일부) | 격리 인스턴스와 진짜 claude 2.1.357(Haiku 5.5): 쉬는 중 · 일하는 중 · 응답 중 Esc · 입력창 초안 보존 · `/clear` 를 확인했다. 에이전트 큐만 보았다. 2026-12-24 에 이어서 쟀다: 웹 채팅 글에 채팅으로 답이 왔다. Esc 뒤의 채팅 글에는 미뤄졌다는 답장이 한 번 오고 다음 턴 뒤에 답이 왔다. 권한 창 Esc(P-11) 뒤의 글은 미뤄졌다가 다음 턴 뒤에 전해졌다. 텔레그램은 남았다 |
| V-PSM-9 (일부) | 서버와 데몬을 교체해도 같은 연결이 스스로 다시 붙어 글을 받았다. `/exit` 뒤 연결 프로세스가 남지 않았다. 2026-12-24: 세션이 살아 있을 때 mod 파일을 바꾼 뒤 보낸 글이 한 번만 전해졌다 |
| V-PSM-7 (일부) | 쉬는 claude 셋에 연결 프로세스는 셋(하나씩)이었고, 서버는 25초 동안 CPU 를 0.01초 썼다. `scripts/perf/scenario.mjs` 로는 재지 않았다 |

- `claude plugin test` 는 shim 을 거치면 거절된다("no options before `plugin`"). 스크립트는 PATH 에서 `agent-shims` 를 뺀다. `make gates` 와 CI 는 이 스크립트를 부르지 않는다.
- mod 는 `<홈>/bin/otterctl` 을 확장자 없이 부른다. Windows 에서는 재지 않았다.

## 6. 비목표 (Non-goals)

- codex · omp 의 전달 방식. 지금 길을 쓴다.
- 외부 글로 claude 의 명령을 실행하는 일.
- 큐의 디스크 보관. Todo 의 미전달 편집은 `TODO_CORE_SRS` §4 의 2번이 다룬다.
- mod 로 화면을 그리거나 다른 기능을 더하는 일.
- 명령 입력(`send-input`, `--resume`, `/exit`)의 전달 방식.

## 7. 위험 (Risks)

| 위험 | 등급 | 대응 |
|---|---|---|
| 악성 글이 사용자 큐로 들어가 사용자의 지시로 읽힌다 | HIGH | FR-PSM-12·30·31. 사용자 큐의 입구는 이 노드의 사람 참가자 하나다. 삭제·배포 같은 일은 claude 의 권한 설정이 막는다 |
| 같은 PC 의 에이전트가 로컬 API 로 쓴 글이 사용자의 말로 읽힌다 | MEDIUM | 받아들인다(D-PSM-11). `/api/chat/send` 는 보낸 이를 가리지 않는다. `/api/tools/input` 도 같아 새로 생기는 길이 아니다. 삭제·배포 같은 일은 claude 의 권한 설정이 막는다 |
| mods API 가 바뀌거나, 옛 claude · `allowManagedModsOnly` 로 mod 가 붙지 않으면 글이 전달되지 않는다. 물러설 길이 없다 | MEDIUM | FR-PSM-40 의 알림, FR-PSM-44 의 표시, V-PSM-8 |
| 대상 없는 사용자의 글 하나에 단체방의 모든 에이전트가 턴을 시작한다 | MEDIUM | 사용자가 정한 동작이다(FR-PSM-30). 채팅 안내의 "이미 맡은 글은 하지 않는다" 를 유지한다 |
| 구독 계정에 봇·에이전트 입력을 잇는 일이 사내 규정에 걸린다 | MEDIUM | 사용자가 승인을 받았다고 밝혔다(2026-12-23). 다른 사람에게 배포할 때는 그 사람의 승인이 따로 필요하다 |
| 결과를 잃어 같은 글이 두 번 간다 | LOW | FR-PSM-23, V-PSM-9 |

## 8. 다른 SRS 의 개정

구현하는 커밋이 해당 문서에 표시한다.

| 대상 | 이전 | 새 | 이유 |
|---|---|---|---|
| `AGENT_MSG_REWAKE_SRS` D-AMW-1 · FR-AMW-10~16 | claude 에게는 깨움 훅 하나로만 전달 | mod 로만 제출. 깨움 훅은 없앰 | D-PSM-1·6 |
| `AGENT_MSG_REWAKE_SRS` D-AMW-3 · FR-AMW-3 | 깨움 대상이 아니면 입력창에 넣고 제출 | claude 에는 쓰지 않음. codex · omp 는 유지(D-PSM-10) | D-PSM-8 |
| `ISSUE_TREE_CHAT_SRS` D-ITH-3 · FR-CAL-8·9 | 쉬는 에이전트를 `asyncRewake` 로 깨움 | 채팅 알림도 mod 로 제출 | D-PSM-6 |
| `AGENT_MSG_REWAKE_SRS` FR-AMW-5 | 세션이 끝나면 그 탭의 기록을 모두 지움 | 글만 버리고, 연결은 끊길 때 지움 | P-12 |
| `AGENT_MSG_REWAKE_SRS` §9 두 번째 항목 | 일하는 중의 채팅 깨움이 무시될 수 있음 | 채팅 알림도 서버가 턴이 닫힌 뒤 건넴 | FR-PSM-13·32 |
| `ISSUE_TREE_CHAT_SRS` D-ITH-7 · FR-CAL-10 · NFR-ITH-3, `PEER_CHAT_SRS` FR-PCH-52 | 깨울 때 본문을 싣지 않음 | 이 노드의 사용자가 쓴 글(FR-PSM-30)만 본문을 실음. 나머지는 그대로 | 사용자 결정(D-PSM-1). 사용자의 말은 프롬프트여야 한다 |
| `AGENT_INTERRUPT_SRS` FR-AIN-16 | 깨움 대기가 없으면 전달되지 않았음을 알림 | 깨움 대기가 없어지므로 "연결이 없으면" 으로 바뀜 | D-PSM-6 |

## 9. 구현 순서

`AGENT_INTERRUPT_SRS` → **이 문서** → `TODO_CORE_SRS`. 중단 기록(FR-AIN-2~4)이 있어야 FR-PSM-13·22 를 구현할 수 있고, Todo 의 사용자 편집(FR-TDO-20)이 이 길을 쓴다. 안에서는 M → Q → I → C → F 순서로 한다. 이전: F 가 C 보다 먼저 / 이유: 쉬는 에이전트에게 채팅 글을 알리는 일을 깨움 훅이 한다. FR-PSM-32 의 알림이 생기기 전에 훅을 지우면 채팅이 에이전트를 깨우지 못한다.

## 10. 확인할 가정 (Assumptions)

| ID | 가정 | 중요 |
|---|---|---|
| A-1 | (해소, 2026-12-23) 사용자 답: "1:1 및 단체 채팅방에서 대상이 없는 글이거나 해당 에이전트를 부른 글". FR-PSM-30 에 적었다. 이 노드의 사용자가 쓴 글에만 적용한다 | |
| A-2 | (해소, 2026-12-23) 응답·도구 실행 중의 Esc 뒤에 온 사용자의 글은 미루고 그 채팅방에 알린다. 깨움 훅으로 움직이는 안은 실측에서 명령 실행이 막혀 버렸다(P-22). 사용자가 다시 확인했다: "esc 를 누른 경우는 꼭 사용자가 컴퓨터 앞에 앉아있는경우잖아. 그 상황이라면 사용자가 글을 치겠네." FR-PSM-22 · D-PSM-9 | |
| A-3 | (해소, 2026-12-23) 사용자가 권장안을 골랐다: Todo 의 사용자 편집(FR-TDO-20·21)은 사용자 큐로 보낸다. `TODO_CORE_SRS` D-TDO-7 | |
| A-4 | (해소, 2026-12-23) 사용자가 권장안을 골랐다: codex · omp 는 다른 통로를 찾을 때까지 지금의 입력창 방식(D-AMW-3)을 유지한다. D-PSM-10 | |
