# SRS: 서브에이전트 사용량 — mod 의 보고와 Activity 카드 — IEEE 29148

> **문서 상태**: 승인·구현완료
> **확인**: Go·JS 단위 시험과 e2e(TC-SAU-1~9)가 통과했다(2026-11-09). 개정분은 진짜 claude 로 확인했다(2026-12-24, §5.1)
> **개정 2026-12-24**: 이전 — flag 설정의 `subagentStatusLine` 에 건 프록시(`otterctl subagent-statusline`)가 값을 보고했다 / 지금 — 주입한 mod 가 `$.agent.list()` 를 읽어 `otterctl prompt-link` 로 보고한다. 프록시와 그 설정은 없다(FR-SAU-5~9·12, D-SAU-5~9) / 이유 — Claude Code 2.1.332 부터 `subagentStatusLine` 이 폐기 예정이라는 경고가 시작할 때 뜨고, 앞으로 동작하지 않는다. 서버와 화면의 요구는 그대로다
> **입력**: 2026-11-09 대화. 사용자 결정 둘 — ① 서브에이전트의 모델·effort·맥락 사용량을 statusLine 경로로 가져온다 ② Activity 에이전트 카드 안에 서브에이전트마다 한 줄을 그리고, 끝난 것은 Claude Code 가 지울 때까지 흐리게 보인다 (D-SAU-1)

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)

Claude Code 의 화면은 main 세션의 모델·effort·맥락만 보인다. 서브에이전트의 값은 보이지 않는다. Claude Code 는 이 값을 mod 의 `$.agent.list()` 로 준다. 이 SRS 는 그 값을 otterminal 서버에 남기고, Activity 에이전트 카드에 서브에이전트마다 한 줄로 그린다.

### 1.2 범위 (Scope)

- 주입한 mod(`AGENT_PROMPT_SUBMIT_SRS` FR-PSM-1): 서브에이전트에 일이 있을 때 목록을 읽어 연결의 자식(`otterctl prompt-link`)에 넘긴다.
- `otterctl prompt-link`: 받은 목록에서 허용 목록의 값만 꺼내 서버에 보고한다.
- 서버: 도구별 서브에이전트 목록을 메모리에 둔다. `GET /api/tools/activity` 와 `otterctl status --json` 으로 내보낸다.
- 클라이언트: 에이전트 카드에 서브에이전트 줄을 그린다.

**미포함:** §6 비목표.

### 1.3 정의 (Definitions)

| 용어 | 정의 |
|---|---|
| **subagentStatusLine** | Claude Code 설정 키. 등록한 명령은 stdin 으로 `tasks` 배열을 받고, stdout 의 JSON 줄로 서브에이전트 행을 바꾼다. 폐기 예정이며 otterminal 은 쓰지 않는다 (D-SAU-6) |
| **끝난 서브에이전트** | `taskStatus` 가 `completed` · `failed` · `killed` 인 것 |
| **서브에이전트 항목** | `tasks` 의 원소 하나에서 허용 목록(FR-SAU-2)의 값만 꺼낸 것 |
| **서브에이전트 목록** | 한 도구의 마지막 보고에 담긴 서브에이전트 항목들과 받은 시각 |
| **신선** | 서브에이전트 목록이 있고 그 탭의 mod 연결이 살아 있는 상태 (FR-SAU-12) |
| **서브에이전트 줄** | 카드에서 서브에이전트 항목 하나를 그리는 줄 (FR-SAU-20) |

### 1.4 참고 (References)

- `ISSUE_AGENT_TREE_SRS.md` FR-SLP-* — statusLine 프록시, 허용 목록, `/api/tools/usage`
- `AGENT_PROMPT_SUBMIT_SRS.md` FR-PSM-1~8, NFR-PSM-1·5 — mod 의 주입과 연결
- `AGENT_RECORD_DAEMON_SRS.md` FR-ARD-23 — 보고 소켓을 먼저 쓰는 규칙
- `ACTIVITY_CARD_USAGE_SRS.md` FR-ACU-* — 카드의 사용량 줄, `cardUsage`, 맥락 등급
- Claude Code 2.1.357 의 mod 타입 정의 — `AgentInfo`, `$.agent.list`, `turn.*`, `tool.call`

### 1.5 개요 (Overview)

§2 는 지금의 사실과 실측, §3 은 요구, §4 는 결정, §5 는 검증, §6 은 비목표, §7 은 위험이다.

## 2. 현황 (Identified Issue)

### 2.1 지금 있는 것

- otterminal 은 띄운 claude 세션에 flag 설정으로 `statusLine` 프록시(`otterctl statusline`)를 건다 (`agentadapter/claude_install.go`).
- 프록시는 main 세션 값만 받는다. 서브에이전트 값은 그 입력에 없다.
- 카드의 사용량 줄(FR-ACU-10)은 main 세션 값이다.

### 2.2 실측 (2026-11-09, 이 세션)

사용자 설정에 입력을 기록만 하는 명령을 `subagentStatusLine` 으로 걸고, 백그라운드 서브에이전트(Explore, haiku) 하나를 실행했다.

- 입력의 최상위 키: `session_id`·`transcript_path`·`cwd`·`prompt_id`·`columns`·`tasks`.
- `tasks` 원소: `id`·`type`(`local_agent`)·`agentType`·`status`·`description`·`label`·`startTime`(ms)·`model`(id, 예: `claude-haiku-5-5`)·`contextWindowSize`·`tokenCount`·`tokenSamples`·`cwd`. effort 를 지정하지 않은 서브에이전트는 `effort` 가 없다.
- 틱은 약 5초 주기다. main 세션이 쉬어도 돈다.
- `tokenCount` 의 마지막 값(19,250)은 서브에이전트의 마지막 응답 토큰 합(입력+캐시 생성+캐시 읽기+출력 = 19,139)과 가깝다. 맥락 크기로 쓴다.
- 끝난 서브에이전트는 `status: "completed"` 로 약 25초(5틱) 더 들어온다.
- 보일 행이 없으면 **틱이 멈춘다.** 빈 `tasks` 입력은 오지 않는다.
- 명령이 아무것도 출력하지 않아도 Claude Code 의 기본 행은 그대로 보였다.
- 사용자 설정을 고친 직후 다시 시작하지 않아도 적용됐다.

### 2.3 mod 가 주는 값 (2026-12-24, Claude Code 2.1.357 의 타입 정의)

타입 정의로 확인했다. 진짜 claude 로 재지 않은 것은 TC-SAU-10 이 잰다.

- `$.agent.list()` 는 이 세션의 서브에이전트와 teammate 를 모두 준다. 끝난 것은 Claude Code 가 버릴 때까지 남는다. **버리는 때는 정해져 있지 않다.** `hasRow` 는 끝난 뒤에도 버릴 때까지 참이라 화면에서 사라졌는지 알 수 없다.
- 원소(`AgentInfo`)와 §2.2 의 입력은 이름만 다르다: `type` = `agentType`, `taskStatus` = `status`. `id` · `description` · `startTime` · `model` · `effort` · `contextWindowSize` · `tokenCount` 는 이름도 같다.
- `status` 는 `taskStatus` 를 `waiting` · `idle` 로 더 가른 값이다. 지금까지 쓴 값은 `taskStatus` 와 같다.
- 서브에이전트의 턴과 도구 실행은 `turn.start` · `turn.complete` · `tool.call` 이 `agentId` 와 함께 알린다.
- **`classic.*` 사건은 쓰지 못한다.** 진짜 claude 로 재니 내장 보안 mod(`cc-plugin-sec-default`)가 사용자 mod 를 건너뛴다(디버그 로그의 `bypassed by cc-plugin-sec-default`). `claude plugin test` 에는 이 mod 가 없어 시험은 통과했다.

## 3. 요구 (Requirements)

### 3.1 허용 목록

- **FR-SAU-1** 서브에이전트 항목의 허용 목록은 `internal/shared/statusline` 의 타입 한 벌이다. 프록시와 서버가 같은 타입을 쓴다 (FR-SLP-2 와 같은 규칙). 2026-12-24 부터 프록시 자리는 `prompt-link` 다.
- **FR-SAU-2** 허용 목록의 필드는 아래와 같다. 입력 이름은 mod 가 보내는 줄(FR-SAU-7)의 이름이다. 값이 없거나 타입이 다르면 그 필드를 싣지 않는다.

  | 내보내는 이름 | 입력 이름 | 타입 |
  |---|---|---|
  | `id` | `id` | string |
  | `agentType` | `agentType` | string |
  | `status` | `status` | string |
  | `model` | `model` | string |
  | `effort` | `effort` | string (입력이 string 일 때) |
  | `effortBudget` | `effort` | number (입력이 number 일 때) |
  | `windowTokens` | `contextWindowSize` | number |
  | `tokens` | `tokenCount` | number |
  | `startTime` | `startTime` | number |

- **FR-SAU-3** `description`·`label`·`name`·`cwd`·`tokenSamples` 와 최상위의 경로(`transcript_path`·`cwd`)는 싣지 않는다.
- **FR-SAU-4** `id` 가 없는 원소는 버린다. 목록은 앞에서부터 최대 `subagentMaxTasks`(32)개만 싣는다.

### 3.2 mod 의 보고

FR-SAU-5~8 은 2026-12-24 에 바뀌었다. 이전 내용은 프록시의 설정 · 보고 · 하위 명령 찾기 · 출력 넘기기였다.

- **FR-SAU-5** otterminal 이 claude 세션에 넘기는 flag 설정에 `subagentStatusLine` 을 넣지 않아야 한다(shall not). `otterctl subagent-statusline` 명령은 없다. 사용자가 등록한 `subagentStatusLine` 은 Claude Code 가 직접 실행한다.
- **FR-SAU-6** mod 는 연결을 여는 세션(FR-PSM-3)에서 아래 일이 있을 때만 목록을 읽어야 한다(shall). 주기적으로 읽지 않는다(shall not).
  - 연결이 열렸을 때. 다시 열릴 때도 같다
  - 서브에이전트의 턴이 시작하거나 끝났을 때(`turn.start` · `turn.complete`)
  - 서브에이전트의 도구 실행이 시작하거나 끝났을 때(`tool.call`)
  - 보고한 목록이 비어 있지 않으면, main 의 같은 사건
  - 서브에이전트의 턴이 끝나고 1초 뒤 한 번. 끝을 알리는 사건이 목록의 `taskStatus` 보다 먼저 올 수 있다
  - 끝난 서브에이전트를 뺄 때(FR-SAU-8)

  읽는 동안 온 사건은 한 번으로 합쳐 다시 읽는다.
- **FR-SAU-7** mod 는 읽은 값이 마지막으로 보낸 값과 다를 때만 연결의 자식에 `{"t":"agents","tasks":[…]}` 한 줄을 보내야 한다(shall). `tasks` 의 원소는 `id` · `agentType` · `status`(`taskStatus` 의 값) · `description` · `model` · `effort` · `contextWindowSize` · `tokenCount` · `startTime` 이다. 연결이 열리면 목록이 비어 있어도 한 번 보낸다. 같은 탭의 앞 claude 가 남긴 목록을 바꾸기 위해서다. 읽기에 실패하면 자식에 오류를 한 번 넘긴다(FR-PSM-8).
- **FR-SAU-8** 끝난 서브에이전트는 mod 가 끝난 것을 처음 본 때부터 25초 뒤에 빼야 한다(shall). 한 번만 울리는 타이머를 쓴다. 그 전에 다시 돌면 타이머를 거둔다. Claude Code 가 먼저 버리면 다음 읽기에서 빠진다. 서버는 목록에서 빠진 서브에이전트의 끝난 활동(FR-ASV-11)도 함께 지운다. 값이 없는 줄이 그 뒤에 남지 않게 한다.
- **FR-SAU-9** `otterctl prompt-link` 는 `agents` 줄에서 허용 목록(FR-SAU-2)의 값만 꺼내 `{toolId, tasks}` 를 보고해야 한다(shall). 보고 소켓을 먼저 쓰고, 안 되면 `POST /api/tools/subagents` 로 보낸다(FR-ARD-23). 시한은 둘을 합쳐 `hookBudget`(2초)이다. `tasks` 가 배열이 아니면 보내지 않는다. 글의 제출 결과를 서버에 다시 보내는 동안에도 이 보고는 막히지 않는다.

### 3.3 서버

- **FR-SAU-10** `POST /api/tools/subagents` 는 `{toolId, tasks}` 를 받아 그 도구의 서브에이전트 목록을 통째로 바꾸고 받은 시각을 붙인다. 허용 목록 밖의 필드는 디코딩에서 떨어진다. 도구 식별은 `/api/tools/usage` 와 같다(`callerToolID`).
- **FR-SAU-11** 서브에이전트 목록은 메모리에만 둔다. 살아 있지 않은 도구의 목록은 사용량과 같은 수거 주기에 지운다.
- **FR-SAU-12** 서버는 그 탭의 mod 연결(FR-PSM-6)이 있을 때만 서브에이전트 목록을 내보낸다. 연결이 생기거나 끊기면 활동 토픽을 다시 계산한다. 시간으로 지우지 않는다. 이전: 받은 지 15초(`subagentStaleMs`)가 지나면 없는 것으로 봄 / 이유: 바뀔 때만 보고하므로 긴 도구 실행 동안 보고가 없다. 서버가 다시 떠도 자식이 스스로 다시 이어 목록이 돌아온다.
- **FR-SAU-13** `GET /api/tools/activity` 항목은 신선한 목록이 비어 있지 않으면 `subagents` 필드를 더한다. 원소는 아래와 같고, 값이 없는 필드는 싣지 않는다.

  | 필드 | 출처 |
  |---|---|
  | `id`·`agentType`·`status`·`model`·`effort`·`tokens`·`windowTokens`·`startTime` | 항목 그대로. `tokens`·`windowTokens` 는 툴팁의 정확한 값이다 (FR-SAU-23) |
  | `effort` | 항목에 `effort` 가 없고 `effortBudget` 이 있으면 그 수를 글자로 |
  | `ctxPct` | `tokens / windowTokens × 100`. 둘 다 있고 `windowTokens > 0` 일 때만 |
  | `ctxLevel` | `ctxPct` 가 있을 때 맥락 정책으로 정한 등급 (FR-ACU-3 과 같은 함수) |

- **FR-SAU-14** `subagents` 는 `startTime` 오름차순이다. `startTime` 이 없는 원소는 끝에 받은 순서로 둔다.
- **FR-SAU-15** `otterctl status --json` 의 도구 상태는 신선한 목록이 있으면 `subagents` 필드에 허용 목록 항목(FR-SAU-2) 그대로를 싣는다.

### 3.4 클라이언트

- **FR-SAU-20** 카드는 `subagents` 의 원소마다 사용량 줄(FR-ACU-10) 아래에 서브에이전트 줄을 그린다. 줄은 왼쪽부터 `↳` · `agentType` · 모델·effort · 맥락 막대와 `NN%` 이다.
- **FR-SAU-21** 모델은 id 의 앞 `claude-` 를 뗀 글자다. 각 부분은 값이 있을 때만 선다. `agentType` 이 없으면 `agent` 라고 쓴다.
- **FR-SAU-22** `status` 가 `running` 이 아닌 줄은 흐리게 그린다. 막대 색은 `ctxLevel` 을 따른다 (FR-ACU-13 의 클래스·토큰 재사용).
- **FR-SAU-23** 서브에이전트 줄의 툴팁은 영어로 정확한 값을 보인다. 예: `Explore · claude-haiku-5-5 · effort low · 19,250 / 1,000,000 tokens · running`.
- **FR-SAU-24** 카드의 재조정 근거(`sig`)에 서브에이전트 줄마다 그려지는 값(`id`·`agentType`·`status`·모델 글자·effort·반올림한 `ctxPct`·`ctxLevel`)을 넣는다.
- **FR-SAU-25** SSE `tool_activity` 로 항목을 덮어쓸 때 기존 `subagents` 를 지우지 않는다. `_activityRestore` 는 응답의 `subagents` 를 그대로 담고, 없으면 지운다 (FR-ACU-16·17 과 같은 규칙).

### 3.5 비기능

- **NFR-SAU-1** 이 묶음은 주기 작업을 두지 않는다. 타이머는 한 번만 울리는 것(FR-SAU-6 의 1초, FR-SAU-8 의 25초)뿐이다. 보고는 새 프로세스를 띄우지 않는다.
- **NFR-SAU-2** 서브에이전트 줄은 패널 최소 폭에서 카드 폭을 넘지 않는다. 넘치면 `agentType` 과 모델·effort 가 말줄임으로 줄고, 막대와 백분율은 줄지 않는다.
- **NFR-SAU-3** 새 조회 주기·새 SSE 이벤트를 만들지 않는다. 카드는 FR-SAU-6 의 사건이 있을 때 바뀐다. 도구를 오래 실행하는 동안에는 토큰 값이 그대로다.

## 4. 결정 (Decisions)

| ID | 결정 | 이유 |
|---|---|---|
| D-SAU-1 | 카드 안에 서브에이전트마다 한 줄을 두고, 끝난 것은 흐리게 보인다 | 사용자가 골랐다. Claude Code 화면과 같은 목록을 보인다 |
| D-SAU-2 | 끝난 줄을 지우는 시점은 Claude Code 가 정한다 (**폐기 2026-12-24**, D-SAU-8) | Claude Code 가 끝난 행을 빼면 다음 틱 입력에 없다. 마지막 행이 빠지면 틱이 멈추므로 FR-SAU-12 의 기한이 지운다 |
| D-SAU-3 | `description`·`label` 은 싣지 않는다 (2026-11-10 `ACTIVITY_STATE_SUBAGENT_SRS` D-ASV-4 가 `description` 을 싣도록 바꿨다) | 모델이 쓴 자유 글이다. FR-SLP-2a 의 "본문은 싣지 않는다" 를 따른다. 종류(`agentType`)로 구별한다 |
| D-SAU-4 | 맥락 사용률은 `tokenCount / contextWindowSize` 로 셈한다 | Claude Code 문서가 이 셈을 말하고, 실측도 마지막 요청 토큰과 맞는다 (§2.2) |
| D-SAU-5 | 프록시는 `statusLine` 프록시와 같은 하위 명령 찾기를 쓴다 (**폐기 2026-12-24**, D-SAU-6) | 두 키의 우선순위·`disableAllHooks` 규칙이 같다 (Claude Code 문서). 함수 하나가 키를 받는다 |
| D-SAU-6 | 값은 mod 로만 가져온다. 프록시를 함께 두지 않는다 | `subagentStatusLine` 은 폐기 예정이고 시작할 때마다 경고가 뜬다. mod 를 모르는 옛 claude 에서는 토큰 · 모델이 보이지 않고, 훅이 주는 활동(FR-ASV-14)만 보인다 |
| D-SAU-7 | 보고는 이미 열린 `prompt-link` 의 줄로 보낸다 | 보고마다 프로세스를 띄우지 않는다. 도구 id · 서버 주소 · 보고 소켓을 자식이 이미 안다. `$.process` 로 명령을 부르는 안은 보고마다 프로세스를 하나씩 만든다 |
| D-SAU-8 | 끝난 줄은 mod 가 25초 뒤에 뺀다 | Claude Code 가 목록에서 버리는 때가 정해져 있지 않다(§2.3). 기대면 끝난 줄이 오래 남는다. 25초는 지금까지 화면에서 본 시간이다(§2.2) |
| D-SAU-9 | 주기적으로 읽지 않고 사건에만 읽는다 | 사용자 결정(2026-12-24). "폴링은 최대한 안쓰기로 했잖아". 토큰은 모델 요청마다 바뀌고, 그 앞뒤에 언제나 턴이나 도구의 사건이 있다. `turn.step` 은 쓰지 않는다. main 의 응답 조각까지 모두 mod 를 지나게 된다 |

## 5. 검증 (Verification)

| TC | 대상 | 방법 | 기대 |
|---|---|---|---|
| TC-SAU-1 | FR-SAU-1~4 | Go: §2.2 실측 입력에 모르는 필드·경로·`description` 을 더해 꺼냄 | 허용 필드만 남는다. `effort` 가 string/number 일 때 각각 `effort`/`effortBudget` 이다. `id` 없는 원소는 없다. 33개 입력은 32개다 |
| TC-SAU-2 | FR-SAU-5 | Rust: claude 설치 설정 / `otterctl subagent-statusline` | `subagentStatusLine` 키가 없다 / 모르는 명령으로 2 다 |
| TC-SAU-3 | FR-SAU-9 | Rust: 시험 서버와 가짜 보고 소켓으로 `prompt-link` 에 `agents` 줄을 넣음. 빈 목록 · 배열이 아닌 `tasks` · 결과 종단이 503 인 동안 | 소켓이 있으면 소켓으로, 없으면 `/api/tools/subagents` 로 허용 필드만 간다. 빈 목록도 간다 / 보내지 않는다 / 막히지 않는다 |
| TC-SAU-4 | FR-SAU-6~8 | `claude plugin test`: 연결이 열림 · 다시 열림, 사건마다의 읽기, 같은 값, 사건 없는 10분, 늦게 바뀐 상태, 끝난 뒤 25초, 다시 도는 것, 읽기 실패, 비대화형 | 값의 이름이 맞다. 사건이 없으면 읽지 않는다. 같은 값은 보내지 않는다. 끝난 줄은 25초 뒤에 빠진다 |
| TC-SAU-5 | FR-SAU-10·12·13·14 | Go: 보고 후 `/api/tools/activity` 를 연결을 바꿔 호출 | 연결이 있으면 오래된 목록도 `subagents` 가 `startTime` 순으로 있고 `ctxPct`·`ctxLevel` 이 맞다. 연결이 끊기면 필드가 없고, 다시 이으면 돌아온다. 빈 목록 보고 뒤에도 없다 |
| TC-SAU-6 | FR-SAU-11·15 | Go: 도구가 죽은 뒤 수거 / `otterctl status --json` 응답 | 목록이 지워진다 / `subagents` 가 허용 목록 항목이다 |
| TC-SAU-7 | FR-SAU-20~23 | JS 단위: 서브에이전트 조합별 카드 | 원소마다 줄이 서고, 모델 글자에 `claude-` 가 없고, `running` 이 아닌 줄에 흐림 클래스가 붙고, 툴팁이 영어다 |
| TC-SAU-8 | FR-SAU-24·25 | JS 단위: `ctxPct` 2.1→2.3 / status 변경 / SSE 덮어쓰기 / `subagents` 없는 복원 | `sig` 같음 / 다름 / 남음 / 지워짐 |
| TC-SAU-9 | FR-SAU-20·NFR-SAU-2 | e2e: 서브에이전트를 보고한 도구로 패널을 열고 최소 폭으로 줄임 | 줄이 보이고 카드 폭을 넘지 않는다 |
| TC-SAU-10 | FR-SAU-5~9, §2.3 | 수동: 새로 빌드한 otterminal 에서 띄운 claude 세션이 서브에이전트를 실행 | 시작할 때 폐기 경고가 없다. Activity 카드에 줄이 서고 끝난 줄이 빠진다. 사용자가 등록한 `subagentStatusLine` 이 스스로 돈다 |

### 5.1 개정의 검증 결과 (2026-12-24)

| TC | 결과 |
|---|---|
| TC-SAU-2 · 3 | 단위 시험 통과(`agentadapter` · `runtimebin` `promptlink`). 구현 전에 실패를 확인했다. 없어진 명령이 2 로 끝나는 것은 시험을 두지 않았다. 모르는 명령의 공통 처리다 |
| TC-SAU-4 | `scripts/test-agent-mod.sh` 17개 통과(새 시험 9개). "다시 도는 것"과 "비대화형" 말고는 구현 전에 실패를 확인했다 |
| TC-SAU-5 · 6 | 단위 시험 통과(`httpapi`). 연결에 따라 보이고 사라지는 시험은 구현 전에 실패를 확인했다 |
| TC-SAU-9 | e2e 통과. 목록을 보이려고 시험이 연결을 하나 연다. `ACTIVITY_STATE_SUBAGENT_SRS` TC-ASV-15 도 같다 |
| TC-SAU-10 | 격리 인스턴스와 진짜 claude 2.1.357(Haiku 5.5)로 통과. 폐기 경고가 없다. 도구마다 토큰이 바뀐다(18,989 → 19,377 → 25,007 → 25,410 → 25,966). 끝난 줄은 25초 뒤에 한 번에 빠진다. 프로젝트 설정에 등록한 `subagentStatusLine` 이 스스로 돌았다. 이 실측이 결함 둘을 찾아 고쳤다: `classic.*` 사건이 오지 않음(§2.3), 값이 빠진 뒤 이름만 남은 줄이 5초쯤 더 보임(FR-SAU-8). 서브에이전트가 도는 동안 서버를 다시 띄우는 것은 재지 않았다 |

## 6. 비목표 (Non-goals)

- 서브에이전트의 비용·`tokenSamples` 추이·설명 글 표시 (D-SAU-3)
- Claude Code 화면의 서브에이전트 행 모양 바꾸기 (mod 는 화면을 그리지 않는다)
- otterminal 이 띄우지 않은 claude 세션의 서브에이전트
- Claude 외 에이전트(codex 등)의 서브에이전트
- 서브에이전트 줄 클릭 동작 (카드 클릭과 같다)

## 7. 위험 (Risks)

| ID | 위험 | 등급 | 대응 |
|---|---|---|---|
| R-1 | mod 를 모르는 옛 claude 나 mod 를 막은 설정에서는 토큰 · 모델이 보이지 않는다 | LOW | 받아들인다(D-SAU-6). 훅이 주는 활동은 그대로 보인다 |
| R-2 | mods API(`$.agent.list` 와 FR-SAU-6 의 사건)와 내장 보안 mod 의 규칙가 바뀐다 | LOW | 읽기에 실패하면 서버 기록에 남긴다(FR-SAU-7). Claude Code 를 올릴 때 TC-SAU-10 을 다시 돈다 |
| R-5 | 갱신 전에 뜬 claude 는 없어진 명령을 5초마다 부른다 | LOW | 명령은 서버에 아무것도 보내지 않고 2 로 끝난다. stdout 이 비어 Claude Code 의 기본 행이 그대로다. 그 세션은 다시 띄울 때까지 값이 보이지 않는다 |
| R-3 | `tokenCount` 의 뜻이 문서에 정확히 없다 | LOW | 실측으로 맥락 크기와 가깝다(§2.2). 툴팁에 원래 수를 함께 보인다 |
| R-4 | 서브에이전트가 많으면 카드가 길어진다 | LOW | 끝난 것은 25초 뒤에 빠진다(FR-SAU-8). 32개로 자른다 (FR-SAU-4) |
