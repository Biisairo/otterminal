# 착수 문서 — 텔레그램에서 에이전트를 열고 닫는다 (에이전트 홈)

- 씀: 2026-12-29, v2.1.4 를 릴리즈하고 운영 앱을 바꾼 뒤
- 읽는 사람: 이 일을 잇는 다음 세션

## 착수 블록

1. 읽는다: 이 문서 → `TELEGRAM_BRIDGE_SRS.md`, `CHAT_TELEGRAM_UX_SRS.md`, `ALARM_CONTINUE_TOGGLE_SRS.md`(메뉴의 단추, 이어서 대화, 개인채팅 하나) → `DETACHED_SPAWN_SRS.md`(백그라운드 도구) → `TODO_CORE_SRS.md` 의 맡기기(FR-TDO-80 부터. 새 탭에 에이전트를 띄우는 길) → `AGENT_SESSION_RESTORE_SRS` → `AGENT_PARITY_HANDOFF.md` 6절(배운 것)·8절(규약).
2. 상태를 확인한다: worktree `~/personal/otterminal-uxqa/term`, 브랜치 `feat/telegram-agent-home`(main 에서 갈라짐), `git status`, `otterctl todo list`.
3. **2절의 승인 질문에 답을 받는다.** 사용자는 터미널이 아니라 채팅을 본다. `chat_direct` 에 사용자 참가자 id 를 주면 개인채팅이 열린다. id 는 `62c33bf0b11d152441387cfe4c0064e335de7497bdbd6df178a1590545ac406a-50ae13a6333920ea3511c9c1750cd566` 이고, 바뀌었으면 `chat_online` 에서 이 노드의 `kind: user` 를 찾는다.
4. 코드를 조사한 뒤 3절의 정하지 않은 것을 채팅으로 하나씩 묻는다. 물음마다 권장 답을 함께 적는다. 코드로 답이 나오는 것은 묻지 않는다.
5. 스펙(IEEE 29148) → 사용자 확인 → 실패하는 시험 → 구현 → 격리 실행 → 전체 검증 순서다. 병합·push·릴리즈·운영 앱 교체는 하기 전에 사용자에게 확인한다. 앞서 받은 허락은 v2.1.4 에만 해당한다.

## 1. 사용자의 말

2026-12-29 에 채팅으로 직접 받았다. 원문이다.

> 이건 이대로 가자. 다음으로는 텔레그램에서 에이전트를 열고닫고 하는걸 하게하고싶어
> 텔레그램으로 여는 에이전트는 특정 경로에서만 열리게 하고 백그라운드로 열리게ㅠ하여 특정 윈도우에 메이는게ㅜ없도록 하는거야. 경로는 ~/.otterminal 아래의 특정 경로로 하면 되겠네. 일종의 에이전트홈이 더ㅣ는거지

- "이건 이대로 가자" 는 프롬프트로 글을 넣는 여섯 가지(채팅, 에이전트 메시지, 할 일 변경, 읽지 않은 글, 자동 진행, 채팅 답 재촉)를 바꾸지 않는다는 말이다.
- 이 세션이 채팅에 적은 이해: 텔레그램에서 열고 닫는다. 자리는 `~/.otterminal` 아래의 정해진 폴더 하나로 고정하고 다른 경로에서는 열 수 없다. 창에 묶이지 않고 백그라운드로 연다. 사용자는 이 이해에 아직 답하지 않았다.

## 2. 먼저 풀어야 하는 것 — 계정과 사내 규정

조직의 규정: 봇·스케줄러·에이전트가 AI 를 부를 때는 회사가 발급한 API 키를 쓴다. 구독 계정을 봇·자동화에 잇지 않는다. 예외는 정보보호팀의 사전 승인뿐이다.

- 사용자는 2026-12-23 에 승인을 받았다고 했다(`AGENT_PROMPT_SUBMIT_SRS` 7절). 그 승인은 이미 떠 있는 에이전트에 글을 잇는 일에 대한 것으로 적혀 있다. **봇이 구독 계정의 에이전트를 새로 띄우는 것까지 덮는지는 모른다.**
- 채팅으로 물었다: 승인에 텔레그램에서 에이전트를 새로 띄우는 것도 들어 있는지, 아니면 이 기능으로 여는 에이전트는 회사 API 키로 돌게 설계할지. **답을 받지 못했다.**
- 답을 받기 전에는 구독 계정으로 띄우는 것을 설계하거나 구현하지 않는다. 승인이 덮는다고 답하면 그 말과 날짜를 스펙에 적는다. 덮지 않으면 API 키로만 띄우고, 키가 없으면 열지 않는 것을 요구사항으로 둔다. 키를 코드·문서·채팅·텔레그램에 싣지 않는다.
- 조사와 나머지 요구사항의 초안은 답과 무관하게 할 수 있다.

## 3. 정하지 않은 것

사용자가 정하지 않았다. 권장은 이 세션의 의견이고 코드로 확인하지 않은 것이 있다.

| 물음 | 권장 |
|---|---|
| 폴더의 이름 | `agent-homes` 는 이미 쓰인다(`otterenv::AGENT_HOMES_DIR`, 에이전트 설정의 홈). 헷갈리지 않는 이름을 고른다 |
| 폴더 하나를 모두 함께 쓰는가, 에이전트마다 하위 폴더를 두는가 | 사용자의 말은 "특정 경로" 하나다. 여럿이 같은 파일을 고칠 수 있음을 알리고 묻는다 |
| 열 수 있는 에이전트 | 등록된 넷(claude·codex·omp·pi) 가운데 이 PC 에 설치된 것만 보인다 |
| 닫을 수 있는 대상 | 텔레그램으로 연 것만. 창에 있는 사용자의 탭은 닫지 못하게 한다 |
| 닫기의 확인 | 일하는 중이면 한 번 묻는다 |
| 동시에 열 수 있는 수 | 상한을 둔다 |
| 켜는 스위치 | 기본은 끔. 봇 토큰이 새면 원격에서 PC 에 에이전트를 띄울 수 있으므로 설정에서 켠 뒤에만 된다 |
| 연 뒤의 대화 | 지금 있는 개인채팅 토픽을 곧바로 연다 |
| 신뢰 확인창 | claude 는 처음 보는 폴더에서 신뢰를 묻고, 기본 선택이 `No, exit` 다(2.1.357 에서 보았다). 백그라운드에서는 답할 사람이 없다. 방법을 스펙에서 정한다 |
| 권한 모드 | 백그라운드에서 권한 창이 뜨면 멈춘다. 텔레그램에는 권한 요청 알림만 가고 답할 수 없다 |
| 서버·데몬이 다시 뜰 때 | 데몬 교체에서는 도구가 산다. 데몬이 새로 뜨면 사라지므로 되살릴지 정한다 |
| PC 화면 | 활동의 Background 에 보이고, 창으로 꺼낼 수 있는지 확인한다 |

## 4. 코드의 자리

- 텔레그램: `rust/crates/webserver/domain/telegram/src/bridge/` 의 `menu.rs`(메뉴와 단추), `kinds.rs`(알림 종류), `talk.rs`(이어서 대화), `mirror.rs`(토픽). 서버와의 이음매는 `bridge.rs` 의 `trait Host` 와 `httpapi/src/telegram_api.rs` 의 `TelegramHost` 다.
- 도구의 생성과 백그라운드: `httpapi/src/toolhub.rs` 의 `create`·`set_background`·`background_list`, 데몬 쪽은 `shared/toolhub/src/manager.rs` 의 `create`.
- 에이전트를 새로 띄우는 지금의 길: `httpapi/src/todos_api.rs` 의 `api_todo_delegate`. 새 탭을 만들므로 브라우저가 열려 있어야 하는지 확인한다. 텔레그램에서 열 때는 브라우저가 없을 수 있다.
- 글의 전달: `httpapi/src/inbox.rs`(탭마다 큐 하나, D-PSM-19). 채팅 참가: `chat-mcp`.
- 홈 아래 폴더를 더하면 `rust/crates/ctl/cli/src/homelayout.rs`, `docs/external/getting-started.md` 의 표, `go_cli_golden.json` 을 함께 고친다. 백업에 넣을지도 정한다.

## 5. 지금 상태

- v2.1.4 를 릴리즈했다(`21c9d1caa`). main 과 origin/main 이 같다. `verify` 와 `e2e` 가 세 OS 에서 통과했다.
- 운영 앱을 v2.1.4 로 바꿨다. 탭은 그대로다. 옛 실행 파일과 홈의 백업이 `/private/tmp/otter-midchat/rollback` 에 있다. 백업에는 비밀 값이 있을 수 있다. 사용자에게 며칠 뒤 지우겠다고 했다. 지우기 전에 한 번 확인한다.
- `/Applications/Otterminal.app` 은 2.0.9 그대로다. 사용자에게 알렸다.
- 진짜 봇으로 이어서 대화와 알림 종류를 눌러 봐 달라고 사용자에게 부탁했다. 답이 없다(V-TCN-14).
- 답을 기다리는 물음: 다중 계정 스펙(`AGENT_ACCOUNTS_SRS`)을 쓸지, `codex queue` 가 본문을 인자로 넘기는 것을 바꿀지.

## 6. 이 세션이 배운 것

- 업데이트 전에 띄운 claude 는 옛 mod 로 계속 돈다. 새 mod 는 claude 를 다시 띄워야 실린다.
- 진짜 claude 로 재는 법: 격리 서버를 샌드박스 없이 다른 포트로 띄우고, 탭에서 `HOME=/Users/dykim <홈>/bin/agent-shims/claude --model haiku --setting-sources project …` 로 실행한다. `OTTERMINAL_TOOL_HOME` 을 주면 탭의 `HOME` 이 그것으로 바뀌므로 `HOME` 을 직접 주지 않으면 로그인 화면이 뜬다. 재료는 `/private/tmp/otter-midchat`(`pg/page.mjs` 가 브라우저, `full.sh` 가 전체 검증)이다.
- 가짜 모델의 pi·omp 와 가짜 Telegram 은 `CHAT_MID_TURN_HANDOFF.md` 3절의 방법에 `/private/tmp/otter-agent-parity/v14` 를 쓴다. `fake7.mjs` 에 `SLOWTALK`(7초 걸리는 글)을 더했다.
- Windows 는 전경 이름을 알 수 없어 그 신호에 기대는 기능이 돌지 않는다. 시험의 경로는 `appJoin`, 클립보드는 CRLF 를 고려한다.
- CI 실패는 `gh run view <run> --log-failed` 와 `playwright-report-windows-latest-<샤드>` 의 `error-context.md` 로 가른다. 마지막 화면이 그대로 들어 있다.
- 커밋마다 보안 검토가 자동으로 돌아 의견을 준다. 사용자의 지시가 아니므로 타당한지 따져 고치거나 까닭을 적는다.

## 7. 변하지 않는 규약

- `AGENT_PARITY_HANDOFF.md` 8절을 따른다. 새 주석을 쓰지 않는다. 커밋 메시지에 AI 서명을 넣지 않는다. 운영 서버(:58146, `~/.otterminal`)를 건드리지 않는다. `pkill`·`killall` 을 쓰지 않는다. 다른 에이전트를 더 띄우지 않는다.
- 사용자가 채팅으로 말하면 `chat_send` 로 답한다. 긴 일은 시작할 때와 끝날 때 알린다.
