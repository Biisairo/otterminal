# 에이전트 중단 · 프롬프트 제출 · Todo · 세션 복원 · 명령 표식 — 인계 문서

## 착수 블록 — 이번 세션이 할 일

> **지금 할 일(2026-12-24)은 이 절이다.** 표의 1~5번은 코드가 모두 끝났다. 아래의 옛 지시와 규약은 그대로 유효하다.

사용자가 허락한 것(2026-12-24). 물음은 둘이었고 답은 **"둘다 확인"** 이다.

1. "`subagentStatusLine`을 mod로 완전히 바꾸는 작업을 진행할까요?"
2. "격리된 시험 인스턴스에 이 PC의 claude 로그인 정보(`~/.claude`, `~/.claude.json`, `~/Library`)를 연결하고, 진짜 claude를 띄워 확인해도 될까요? 구독 사용량이 조금 듭니다."

허락의 범위는 여기까지다. push · 운영 인스턴스(:58146) · 이슈 트리 삭제 · 사용자의 탭은 여전히 허락되지 않았다. 연결은 심볼릭 링크로 한다. 로그인 정보의 내용을 읽거나 복사하거나 출력하지 않는다. 링크를 지울 때 원본을 지우지 않는다(`rm` 은 링크 자체에만, 끝에 `/` 를 붙이지 않는다).

### A. `subagentStatusLine` 을 mod 로 바꾼다 (먼저)

- 순서: `SUBAGENT_USAGE_SRS`(FR-SAU-5~8, D-SAU-5) 개정 → 시험 → 구현.
- 값: `$.agent.list()` 의 `AgentInfo` 가 `id` · `type` · `taskStatus` · `model` · `effort` · `contextWindowSize` · `tokenCount` · `startTime` · `description` 을 준다. 타입 정의(2.1.357)로만 확인했고 돌려 보지 않았다.
- 상태는 `taskStatus` 가 지금 값과 같은 뜻이다. `status` 는 `waiting` · `idle` 을 더 가른다. 카드는 `running` 이 아니면 흐리게 그린다(FR-SAU-22).
- 자리: `rust/crates/shared/runtime/assets/agentmod/hooks/register.ts`. 약 5초마다 읽어 `otterctl` 로 보낸다. 서버는 보고가 15초 없으면 목록을 지우므로(FR-SAU-12) 목록이 있는 동안은 되풀이해 보낸다. 목록이 비면 한 번만 보낸다.
- 보내는 길은 정하지 않았다. 후보는 이미 열린 `otterctl prompt-link` 의 줄에 종류를 더하는 것과 `$.process` 로 보고 명령을 부르는 것이다. 데몬 보고 소켓을 먼저 쓰는 규칙(FR-ARD-23)과 100ms 시한을 지킨다.
- 지울 것: `agentadapter/src/claude.rs` 의 `write_activity_hooks` 가 넣는 키, `otterctl/statusline.rs` 의 서브에이전트 프록시와 하위 명령 찾기, 그 시험과 문서(`commands.md` · `api.md` · 도움말 golden).
- 두 방식을 함께 두지 않는다. mod 를 모르는 옛 claude 에서는 서브에이전트 줄이 보이지 않는다(사용자에게 알렸고 허락받은 방식이다). `--settings` 에 새 훅 이름을 넣지 않는 규칙은 그대로다.
- 시험: `scripts/test-agent-mod.sh` 와 `runtime/tests/agentmod/register.test.ts`. mod API 는 스킬 `plugin-authoring` 이 타입 파일을 준다.
- 실측할 것: 시작할 때의 경고가 사라지는가, 카드에 서브에이전트 줄이 서는가, 끝난 줄이 언제 빠지는가, 사용자가 등록한 `subagentStatusLine` 이 스스로 도는가.

### B. 진짜 claude 실측

- 방법은 `ISSUE_TREE_CHAT_PROGRESS.md` 의 「격리 실측 방법」 1~6 이다. 바이너리는 다시 빌드한다. 격리 홈은 `/private/tmp` 아래에 둔다.
- 잴 것: 아래 「진짜 claude 실측」 행(V-TDO-2·4·5, FR-TDO-53, `STILL_MAX`, `todo delegate` 전체), V-ASR-7, 「2번의 남은 실측」 의 1 · 3, A 의 실측. 텔레그램은 사용자의 봇이 필요해 하지 않는다.
- 끝나면 자기가 띄운 인스턴스를 내리고 링크를 지운다. 결과는 각 SRS 에 적는다.

### C. 작은 것

- `docs/external/getting-started.md:310` 의 "통신은 평문 HTTP 그대로입니다" 가 옛 설명이다. HTTPS 도 같은 포트에서 받는다(`SECURITY.md` §4-1). 다른 두 곳은 `1e47b092` 에서 고쳤다.

끝나면 사용자에게 보고한다. 하지 않은 것: push · 운영 반영 · 이슈 트리 삭제 · 텔레그램 실측 · V-CMK-9.

### 앞 세션까지의 지시

사용자 지시(2026-12-23): **"직접 새 세션으로 넘어가서 하나씩 진행하자."** 아래 순서로 하나씩 한다.

사용자 지시(2026-12-23, 맡기기를 끝낸 뒤): **"작업 완료할 때 까지 물어보지말고 알아서 세션 넘겨가면서 마무리해. 있는 모든 작업을 완료해"**. 아래 표의 3 · 4 · 5번을 모두 끝낼 때까지 이어 간다.

- 진행 여부나 세션을 넘길지는 묻지 않는다. 하나를 끝내면 짧게 보고하고 곧바로 다음으로 간다. 맥락이 기준(50%)쯤 되면 `/otterminal:migration` 으로 넘기고, 이 지시도 함께 넘긴다.
- 설계에서 갈리는 것은 이미 있는 사용자 결정과 코드로 정하고, 정한 것과 이유를 SRS 의 결정 표에 적는다. 끝날 때 모아서 보고한다. 4번의 인터뷰도 이렇게 대신한다.
- 이 지시가 허락하지 않은 것: push, 운영 인스턴스(:58146)에 올리거나 멈추는 일, 이슈 트리를 지우는 일(D-TDO-4), 사용자의 탭을 건드리는 일. 하지 않고 마지막 보고에 남긴다.
- 사용자가 있어야만 하는 것(텔레그램 봇 실측)은 건너뛰고, 하지 않았다고 적는다. 재지 않은 것을 잰 것처럼 적지 않는다.

| 순서 | 일 | 스펙 | 상태 |
|:-:|---|---|---|
| 1 | 에이전트 중단(Esc) 감지 | [`AGENT_INTERRUPT_SRS`](./AGENT_INTERRUPT_SRS.md) | **구현 끝남**(2026-12-23). 결과는 SRS §5.1. FR-AIN-18 도 Todo 의 자동 진행에서 끝났다. 사용자 결정: 중단 뒤의 메시지는 누가 열었든 다음 턴이 끝나면 건넨다(D-AIN-3) |
| 2 | 외부 글의 프롬프트 제출(mod) | [`AGENT_PROMPT_SUBMIT_SRS`](./AGENT_PROMPT_SUBMIT_SRS.md) | **구현 끝남**(2026-12-23, C 는 `56accb2d`, F 는 그다음 커밋). 결과는 SRS §5.1. 아래 실측이 남았다 |
| 3 | Todo | [`TODO_CORE_SRS`](./TODO_CORE_SRS.md) | 코드는 모두 끝남(화면 `1a37b68b`). 진짜 claude 실측만 남았다. 허락받았다(위 B) |
| 4 | 일반 에이전트 탭의 세션 복원 | [`AGENT_SESSION_RESTORE_SRS`](./AGENT_SESSION_RESTORE_SRS.md) | 코드는 모두 끝남(2026-12-24). 진짜 claude 실측(V-ASR-7)만 남았다. 허락받았다(위 B) |
| 5 | 명령 표식(OSC 133) | [`COMMAND_MARKS_SRS`](./COMMAND_MARKS_SRS.md) | **구현 끝남**(2026-12-24). 결과는 SRS §5.1. V-CMK-9(세 OS 의 Chrome 에서 기본 키)만 사람이 재야 한다 |

### 이번 세션이 할 일 — 3번 Todo 의 나머지

사용자 지시(2026-12-23): **"그럼 여기서 커밋하고 새 세션에서 3번 진행하자"**. 3번을 단위로 나눠 진행하고 있다.

| 단위 | 요구 | 상태 |
|---|---|---|
| 저장소 · 전달 · 수명 | FR-TDO-1·3·7·10~12·20~22·24·51·52·60~67 | 끝남(`25124ded`, `8ec82990`) |
| 도구(MCP · `otterctl todo`) | FR-TDO-2·50·53·68 | 끝남(`8ec82990`, `f7dacb13`) |
| 자동 진행 | FR-TDO-30~33·70~77, `AGENT_INTERRUPT_SRS` FR-AIN-18 | 끝남(`8a3713c1`). 설계는 SRS §3.7 |
| 맡기기 | FR-TDO-5·6·40~42·80~87 | 끝남(`628f7f24`). 설계는 SRS §3.8 |
| 화면(탭) | FR-TDO-4·23·90~96 | 끝남. 설계는 SRS §3.9 |
| 진짜 claude 실측 | V-TDO-2·4·5, FR-TDO-53, FR-TDO-32 의 횟수(`STILL_MAX`), `todo delegate` 의 처음부터 끝까지 | 허락받았다(위 B). 2번의 남은 실측 1번을 함께 잰다 |

> 2026-12-23 에는 로그인 정보를 잇는 명령이 권한 확인에 걸려 시작하지 못했다. 2026-12-24 에 사용자가 허락했다.

1. `TODO_CORE_SRS` 전체를 읽는다. 구현과 맞춰 두었다. §3.6 이 지금 설계다.
2. (끝남) 화면. 열린 화면은 토픽 `todo:<도구 id>` 를 구독하고, 저장소의 `on_change` 한 자리가 모든 변경을 알린다.
3. 격리 인스턴스에서 진짜 claude 로 잰다. 할 일 탭을 함께 열어 `waiting`(`turn`·`stopped`·`unlinked`)이 사실과 맞는지, 맡은 이의 이름과 그 탭으로 가기가 되는지도 본다. `otterctl todo delegate` 는 가짜 서버로만 확인했다. 새 탭 열기 · 기동 · 첫 전달 · 완료 보고 · 탭 닫기 · claude 만 종료 · `/clear` 를 모두 본다. 자동 진행의 상한 `STILL_MAX`(지금 3)도 여기서 정한다.
4. 실측을 기다리지 않는다. 4번은 끝났고 다음은 5번이다.

### 5번의 결과

- 화면: 지연 묶음 `cmdmark`(`web/js/ui/cmdmark.js` · `core/constants-cmdmark.js` · `style-cmdmark.css`). 부팅에는 신호를 모으는 자리만 있다(`term-pane.js` 의 `_onMark` · `marksOn`). 묶음은 명령이 시작되거나 표식이 있는 스냅숏(`SEQ` 깃발 8)이 오면 싣는다.
- 알림: 판정은 `toolhub/src/cmdalarm.rs`, 까닭은 `cmd_done:<ms>` · `cmd_failed:<ms>`, 설정은 `cmdAlarmSec`(0 이 끔)이다. 설정은 데몬 연산 `screenconfig` 로 간다.
- 동작 변경: 터미널 우클릭 메뉴의 본체를 `uiact` 묶음으로 옮겼다. 첫 우클릭만 묶음을 받은 뒤 뜬다.
- 부팅 JS 는 213바이트 남았다(ko 1,151,287 / 1,151,500).

5번이 끝나면 남는 것은 사용자의 허락이 필요한 실측뿐이다. 마지막 보고에 하지 않은 것(push · 운영 반영 · 이슈 트리 삭제 · 3번과 4번의 실측 · 텔레그램 실측 · `subagentStatusLine` 안내)을 모두 적는다.

#### 마지막 보고에 함께 적을 것 (5번에서 한 일)

- 표식과 무관한 기존 결함 넷을 고쳤다. 긴 줄이 걸친 채 폭을 좁히면 줄 앞부분이 사라짐, vim 같은 대체 화면 안에서 폭을 좁히면 주 화면의 오래된 줄이 사라짐(시험에서 600줄 중 228줄), 데몬 교체 뒤 감긴 줄이 둘로 갈라짐, bash 에서 사용자의 `PROMPT_COMMAND` 가 보는 `$?` 가 늘 0 임.
- 줄 자리의 남은 한계(SRS §2.4): 2,000 seed 의 무작위 시험에서 8건이 어긋났고 원인을 하나씩 확인하지 않았다.
- 전체 Rust 시험은 `2c468755` 직전에 한 번 돌렸다. `24f3dd39` 에서는 바뀐 crate 만 돌렸다. U · N 이 끝난 뒤 전체를 한 번 돌린다.
- 가끔 실패하는 시험 둘: `auto_reconnect_to_replacement`(5번 전 커밋에서도 72번 중 2번 실패. 연결된 뒤 횟수를 올리기 전에 시험이 읽는다), `find_orphans_matches_child_shells`(한 번 실패, 다시 8번은 통과. 원인은 확인하지 않았다). 둘 다 고치지 않았다.

### 4번의 결과

- 코드: `domain/agentsession`(저장소, `agent-sessions.json`), `httpapi/src/sessions_api.rs`(기록 · 끝남 판정 · 정리 · 종단 둘), `runs_recover.rs` 의 `recover_one` 을 함께 쓴다, `runtimebin/src/otterctl/session.rs`, `web/js/core/session-resume.js`(묶음 `uiact`).
- 정한 것: 셸 PID 가 바뀌었으면 끝낸 세션으로 적지 않는다(D-ASR-6). 전경 이름과 셸 판정을 함께 본다(D-ASR-7). 화면 본체는 지연 묶음에 둔다(D-ASR-8).
- 재지 않은 것: 데몬이나 PC 가 꺼질 때 claude 가 SessionEnd 를 보내는지, 되살아난 탭에서 진짜 claude 를 이어 열고 Todo 가 이어지는지, 샌드박스 창의 기록 정리.
- 격리 실측 재료: `/private/tmp/otter-tdo`(`otterminal-tdo` 는 `1a37b68b` 의 빌드라 4번이 없다. 다시 빌드한다). 인스턴스는 내렸다. 로그인 정보는 잇지 않았다.

코드: `domain/todo`(저장소 · 변경 합치기 · 전달 글, `delegate.rs` 는 맡긴 두 항목의 이음), `httpapi/src/todos_api.rs`(종단 · 정리 · 붙여넣기), `httpapi/src/inbox.rs`(`take_todo` · `TodoFlight` · `end_turn`), `httpapi/src/todopace.rs`(이어 갈지와 멈출지의 판정, `STILL_MAX`), `runtimebin/src/otterctl/todo.rs`(CLI 와 MCP 가 함께 쓰는 `call`), `otterctl/chatmcp.rs`(`todo_tools`). 화면은 `web/js/ui/todo-tabs.js`(부팅 쪽, 탭 열기) · `todo-view.js` · `todo-form.js` · `todo-model.js`(묶음 `[todo]`), 토픽은 `httpapi/src/state_topics.rs`(`wire_todo_topic`)다.

### 2번의 남은 실측 (이번 세션의 일이 아니다)

코드는 끝났고 진짜 claude 와 텔레그램으로 재지 않은 것만 남았다. 사용자가 실측을 앞세우지 않고 3번으로 가기로 했다(2026-12-23). Todo 의 실측을 할 때 1번을 함께 재면 된다 — 같은 길을 쓴다.

1. 웹 채팅 글 하나 → 사용자 프롬프트로 들어가고 채팅으로 답이 온다. Esc 뒤의 글 → 그 방에 미뤄졌다는 답장이 한 번 온다.
2. 텔레그램 토픽의 글 하나 → 채팅으로 답이 온다. 봇이 필요하므로 사용자와 함께 한다.
3. 권한 창의 Esc(P-11), 세션이 살아 있을 때의 mod 폴더 갱신(V-PSM-9), 유휴 측정(V-PSM-7).

운영에 올릴 때: 갱신 전에 뜬 claude 는 mod 연결이 없어 글을 받지 못한다(`held`). 그 탭의 claude 를 다시 띄워야 한다.

사용자에게 이미 보고한 것: claude 2.1.357 이 시작할 때 "subagentStatusLine is deprecated in favor of mods and will stop working in a future release" 를 띄운다. `agentadapter/src/claude.rs` 의 `write_activity_hooks` 가 넣는 설정이다. 위 A 에서 고친다.

## 어디까지 왔나

- `7b3027ac` — 1번 구현(FR-AIN-1~17). `b7771de5` — 중단 보고의 바깥 값을 거른다. 모두 push 하지 않았다.
- `ce6d882f` · `1e1ccd7b` 와 그 뒤의 `docs(srs)` 커밋 — 스펙. 운영 인스턴스에는 새 빌드를 올리지 않았다.

- `b7193ee7` — 2번의 M · Q · I. 그다음 커밋 — `status` 의 `linked` · `queued`, 문서. 실측에 쓴 재료는 `/private/tmp/otter-psm`(`otterminal-psm` 바이너리, `br.mjs`, `key.mjs`)이고 인스턴스는 내렸다.

- `56accb2d` — 2번의 C. 사람의 글은 `chat_api.rs` 의 `submit_user_chat` 한 자리로 모인다(웹 · 텔레그램). 개수는 `chat-mcp` 가 `/api/tools/chat/unread` 로 보고한다. 미뤄진 글은 데몬 연산 `note` 가 그 탭의 이름으로 답장한다.
- `1ecfa237` — 2번의 F. 깨움 훅과 서버 · 데몬의 훅 대기를 지웠다. 그다음 커밋 — 안내문에 확인 규칙을 더했다. push 하지 않았고 운영에도 올리지 않았다.

## 유효한 사용자 결정

- **Todo 의 사용자 편집은 사용자 큐로 보낸다**(D-TDO-7, 2026-12-23).
- **Todo 의 변경은 누가 했든 사용자 입력과 같은 무게다**(D-TDO-8, 2026-12-23). 다른 에이전트의 편집도 사용자 큐로 가고, 글에는 고친 이를 사실대로 적는다.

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

- **부팅 JS 상한이 213바이트 남았다**(ko 1,151,287 / 1,151,500, NFR-PRF-12). 부팅 묶음에 문구 하나만 더해도 넘는다. 상한은 사용자 결정으로만 고친다. 새 화면 코드와 문구는 지연 묶음(`uiact` 등)에 두고, 묶음 목록은 `scripts/test/uiact-bundle.test.mjs` 도 고친다. `node scripts/check-boot-bytes.mjs` 로 먼저 잰다.
- API 경로 문자열은 `web/js/ui`·`git` 에 두지 못한다(`check-fetch.sh`). `core/` 에 둔다.
- `run_env` 시험 환경은 데이터 폴더를 만들지 않는다. 파일을 쓰는 시험은 폴더를 먼저 만든다(`tests/sessions.rs` 의 `seated`).
- `make -k gates` 는 막힌 것을 한 번에 다 보여 준다. 캐시가 있으면 3분쯤이다.

- 화면을 더할 때 게이트가 막는 것: z-index 숫자, `[hidden]` 의 display, 100줄 넘는 함수, 묶음 전역을 부팅 코드가 읽는 일(`scripts/lazy-entries.txt`), 결정 색인. 새 탭 종류는 `web/js/test` 의 가짜 전역 다섯 곳에도 넣는다.
- 맡긴 탭의 화면 e2e 는 `npx playwright test e2e/todo-tab.spec.ts` 다. 첫 실행은 빌드 때문에 2분쯤 걸린다.

- 자동 진행 중에는 턴이 끝날 때마다 완료 알람이 울린다. 바꾸지 않았고 사용자에게 알렸다. 실측 때 얼마나 거슬리는지 본다.
- `StopFailure` 도 `done` 으로 온다. 정상 종료인지는 `TurnNote.failed` 로 가른다. 세션 끝(`ended`)은 `/clear` 에서도 오므로 포그라운드 프로세스로 다시 확인한다(`watch_worker_exit`).
- 탭에 입력하는 값에는 제어 문자가 없어야 한다. 인용만으로는 막지 못한다(`ed380468`, 보안 검토가 찾았다).
- `download_and_edit` 시험은 포트 60999 가 비어 있다고 가정해 드물게 실패한다. 다시 돌리면 통과한다.
- Serena 는 `otterminal` 프로젝트를 활성화한 뒤 `replace_content`(literal)로 고치면 빠르다.

- 커밋하면 보안 검토가 자동으로 돌고 결과가 알림으로 온다. Todo 에서 세 건을 고쳤다: 모르는 이를 사용자로 적지 않는다, 넘긴 항목의 출처를 알린다, MCP 도구는 자기 목록만 고친다(권한 확인 없이 돌기 때문이다). 맡기기를 설계할 때 이 셋을 지킨다.
- 지금 도는 운영 인스턴스는 옛 판이다. `otterctl todo` 와 `todo_*` 도구는 격리 인스턴스에서만 쓸 수 있다.
- 오류 코드는 본문이 아니라 `X-Error-Code` 헤더로 간다.
- 새 상태 파일을 만들면 `home_layout()` · `getting-started.md` 표 · `go_cli_golden.json` 의 backup 도움말을, 새 crate 를 만들면 `architecture.md` 표를 함께 고친다.
- `claude -p` 의 도구 목록에는 할 일 도구가 없다(2.1.357). 끄는 인자의 효과는 대화형에서만 잴 수 있다.
- 게이트는 두 번에 나눠 걸린다: 첫 실행은 9분, 그다음은 1분 안팎이다. `make gates | tail` 은 실패해도 0 으로 끝나므로 `pipefail` 을 켠다.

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

- 없음. `subagentStatusLine` 은 mod 로 바꾸기로 정했다(위 A).
