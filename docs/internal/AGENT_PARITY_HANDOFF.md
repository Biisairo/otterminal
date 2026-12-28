# 착수 문서 — claude 에만 있는 기능을 codex · omp · pi 에서도 되게 한다

- 씀: 2026-12-28, 구현 전 확인과 M1~M8 을 마친 뒤 고쳐 썼다
- 읽는 사람: 이 일을 잇는 다음 세션. 아래 착수 블록이 지시 전부다

## 착수 블록

사용자의 말(2026-12-28, 원문):

> 다음 기능구현은 현재 claude 만 되어있는 구현들을 codex, omp, pi coding agent에서도 되도록 하는거야.
> 각각을 설치해보고 기능을 뜯어서 가장 동일하게 작동 가능하도록, 추가 설치나 별도의 설정없이 실행 시 주입만으로 가능하도록 만들어야해.

1. 읽는다: 이 문서 → [`AGENT_PARITY_SRS.md`](./AGENT_PARITY_SRS.md) 전부 → [`AGENT_PARITY_RESEARCH_2026-12-28.md`](./AGENT_PARITY_RESEARCH_2026-12-28.md) 4·5·7·9·10·11절 → [`FEATURE_DEV_RULES.md`](./FEATURE_DEV_RULES.md) 2·4·5절.
2. 상태를 확인한다: worktree `~/personal/otterminal-uxqa/term`, 브랜치 `feat/telegram-alarm`(병합한 main `7f95744c0` 에서 갈라졌다), `otterctl todo list`. `feat/agent-parity` 는 main 에 병합했다. 구현 전 확인 11건, M1(SRS 3.1·3.2절), M2(3.3절, FR-AGP-30), M3(3.4·3.5절), M4(3.6절, codex 의 FR-AGP-47), M5(3.7절), M6(3.8절), M7(3.9절), M8(3.10절, V-AGP-1, 8절의 개정 표시)은 끝났다.
3. (2026-12-28 뒤의 일은 [`ALARM_CONTINUE_TOGGLE_HANDOFF.md`](./ALARM_CONTINUE_TOGGLE_HANDOFF.md) 를 따른다. 이어서 대화는 구현했고 토글이 남았다.) **텔레그램 알림의 `이어서 대화` 단추와 알람 종류별 토글(텔레그램 봇 안, PC 알림)을 만든다.** 2.2절이다. 사용자가 방향을 승인했다. 짧은 SRS 하나로 쓰고 확인받은 뒤 구현한다. 사용자의 말(2026-12-28): "좋아. 완료되면 병합 후 새 세션에서 구현시작". 앞서 "짧은 스펙을 보여 드리고 확인받겠다" 고 알렸다. 이것이 이번 세션의 첫 일이다.
4. **`AGENT_ACCOUNTS_SRS.md` 를 쓴다.** 다중 계정(등록, 탭·폴더별 지정, 한도 조회, 전환, 자동 전환)과 omp 의 한도다. 본보기는 `CLAUDE_ACCOUNTS_SRS`, 사실은 조사 9절, 승인 범위는 D-AGP-4 다. 갈리는 것은 한 번에 하나씩 권장안과 함께 묻는다. 진짜 계정이 필요한 확인은 하기 전에 사용자에게 묻는다. 사용자가 확인하기 전에는 구현하지 않는다.
5. 본편은 다중 계정의 확인을 기다리지 않아도 된다(D-AGP-9).
6. 여기까지의 작업은 로컬 main 에 병합했다(2026-12-28, 사용자 승인). push 는 하지 않았다. 새로 만든 것을 보고하고 main 병합과 push 를 묻는다. 확인 뒤에만 한다. 사용자는 **이 기능을 넣은 뒤 push 하기로 했다.** push 하면 5절의 CI 확인을 한다.

## 1. 요구의 뜻

| 요구 | 뜻 |
|---|---|
| 대상 | codex, omp(oh my pi), pi(pi coding agent). pi 는 지금 어댑터가 없다 |
| 가장 동일하게 | claude 에서의 동작이 기준이다. 흉내가 안 되는 것은 숨기지 않고 표에 적는다 |
| 추가 설치 없이 | 사용자가 확장·플러그인·패키지를 따로 설치하지 않는다 |
| 별도 설정 없이 | 사용자의 `~/.codex`·`~/.omp`·`~/.pi` 를 고치지 않는다. 사용자가 켜야 하는 스위치도 없다 |
| 실행 시 주입 | otterminal 탭에서 그 명령을 실행할 때 shim 이 인자·환경 변수·otterminal 이 만든 파일을 붙인다. 탭 밖에서 실행한 에이전트는 바뀌지 않는다 |

## 2. 지금 상태

- 조사, 인터뷰, 구현 전 확인이 끝났다. 정한 것은 SRS 4절(D-AGP-1~17)이다. 다시 묻지 않는다. 확인의 결과는 조사 11절이다.
- 본편 SRS 는 승인됐다. 다중 계정의 SRS 는 아직 없다.
- codex 의 전용 서버와 `turn/steer` 는 되는 것을 확인하고 알렸으나 사용자가 고르지 않았다(D-AGP-6). 다시 권하지 않는다.

시험 재료는 `/private/tmp/otter-agent-parity` 에 있다. 임시 폴더라 사라질 수 있다.

| 파일 | 하는 일 |
|---|---|
| `scripts/box.sh <홈> <명령>` | 외부 네트워크, 사용자 홈, 키체인을 막고 실행한다. 변수는 `BOX_ENV` 로 준다 |
| `scripts/fake2.mjs <포트> <기록>` | 가짜 모델. codex 의 설정은 47811 포트를 본다. `RUNTOOL`·`LONG`·`SLOW` 같은 말로 동작을 고른다 |
| `scripts/tui.py <spec.json>` | 의사 터미널에 키를 넣고 화면을 찍는다 |
| `scripts/run-ov5.sh`, `out/spec-ov5.json` | 겹친 폴더와 큐를 함께 돌린 예 |
| `codex-src/codex/codex-rs` | codex 0.180 의 소스 |

| `scripts/fake4.mjs <포트> <기록>` | `fake2.mjs` 에 MCP 도구를 부르는 말 `MCPTOOL`(`CHATSEND` 를 붙이면 `chat_send`)을 더했다 |
| `scripts/ext3.mjs` | 글을 들고 있다가 턴 경계에 넣는 탐침 확장. M3 의 본보기다 |
| `scripts/mcp2.py` | 시작·종료 시각과 받은 요청을 적는 MCP 서버 |
| `oh/`, `oh-real/` | 빌드한 shim 과 기록만 하는 `otterctl` 을 둔 가짜 홈. 진짜 에이전트를 shim 으로 띄울 때 쓴다 |
| `cxv/<판>` | codex 의 여러 판. macOS 는 0.130 이하를 막는다 |

- M3 의 재료는 `m3/` 와 `oh2/` 에 있다. `m3/harness.js.txt` 의 `runReal(이름)` 은 omp·pi 네 판, `runCodex(이름, 키, 할 일)` 은 shim 을 거친 진짜 codex 를 돌린다. `m3/srv.mjs` 는 연결을 흉내 내는 서버(60911), `oh2/bin/otterminal` 은 M3 의 바이너리다. 가짜 모델 `fake4.mjs` 를 47811 에 먼저 띄운다.
- M4 의 재료는 `m4/` 에 있다. 진짜 서버를 60920 포트에 격리해 띄우고, 그 탭 안에서 진짜 에이전트를 돌린다. 앞의 것보다 이것을 먼저 쓴다. 띄우는 법과 `runX(이름)` 은 `m4/harness.js.txt` 에 있다. 가짜 모델 `m4/fake5.mjs` 는 글 속의 `CALL <도구> <JSON>` 을 도구 호출로 바꾸고, 채팅 재알림에는 `chat_send` 로 답한다. `m4/bin/otterminal-m4` 는 M4 의 바이너리다. 코드를 고치면 다시 빌드해 바꾼다.
- M5 의 재료는 `m5/` 에 있다. `m4/` 와 같은 방식이고 에이전트의 실행 파일은 `m4/v` 를 쓴다. 가짜 모델 `m5/fake6.mjs` 는 토큰 65,000 과 codex 의 한도 헤더를 낸다. `m5/harness.js.txt` 의 `runU(이름)` 이 사용률, 한도, 인계 제안을 모은다. 앞의 것보다 이것을 먼저 쓴다.
- M7 의 재료는 `m7/` 에 있다. `m5/` 와 같은 방식이다. 가짜 모델 `m7/fake7.mjs` 는 글 속의 `FAILTURN`(모델 오류), `MARKDOWN`, `SHELL <명령>`, `ASKME`(질문 도구)를 알아듣는다. `m7/tg.mjs <포트> <기록>` 은 가짜 Telegram 서버다. 서버가 그것을 보게 하려면 `telegram_api.rs` 의 `cfg.telegram_api` 를 환경 변수로 바꾼 시험 빌드가 필요하다. `m7/bin/otterminal-m7` 이 그 빌드이고, `OTTER_TG_BASE` 로 주소를 준다. 그 수정은 커밋하지 않았다. `m7/full.sh` 는 clippy, 전체 시험, Windows 검사, 스크립트 시험을 차례로 돌린다.
- M8 의 재료는 `m8/` 에 있다. `bin/otterminal-m8` 은 M8 의 바이너리, `gates.sh` 는 게이트와 타입 검사, `full.sh` 는 clippy·전체 시험·Windows 검사·스크립트 시험, `e2e-full.sh` 는 e2e 전량이다. 긴 실행은 새 탭에서 돌린다. 세션의 백그라운드로 돌린 e2e 는 도중에 끊겼다.
- 새로 돌리기 전에 `box.sh` 안의 `curl https://example.com` 이 실패하는지부터 확인한다.
- codex 는 `cd /private/tmp/otter-agent-parity/work` 를 한 뒤 부른다. 사용자 홈 아래에서 부르면 샌드박스가 현재 폴더 읽기를 막아 실패한다. 이것 때문에 두 번 헛짚었다.
- 두 시험을 동시에 돌리지 않는다. 가짜 모델의 포트가 하나다.

### 2.1 구현의 상태

M1~M7 의 코드(앞의 여섯은 `rust/crates/shared/agentadapter`):

| 파일 | 하는 일 |
|---|---|
| `src/launch.rs` | `LaunchCtx` → `LaunchPlan`(인자, 환경 변수). 어댑터의 `launch_plan` 이 만든다. claude 는 `None` 이고 앞의 길을 쓴다 |
| `src/codex.rs` · `src/codex_home.rs` | 판 가르기, 훅과 신뢰 해시, 겹친 폴더 |
| `src/ext.rs` · `assets/agent-ext.mjs` | omp 와 pi 가 함께 쓰는 확장. 시험은 `scripts/test/agent-ext.test.mjs` |
| `src/codex_usage.rs` | codex 의 대화 기록 끝에서 사용률과 한도를 읽는다. omp·pi 는 `src/ext.rs` 의 `usage` 다. 어댑터의 `usage` 가 고른다 |
| `src/codex_record.rs` | codex 의 대화 기록에서 마지막 응답과, 훅 없이 끝난 턴(오류·중단)을 읽는다 |
| `src/handoff.rs` | 인계 절차의 문서와 스킬, 주입하는 글을 에이전트에 맞게 고치는 `localize` |
| `runtimebin/src/shim.rs` · `shim/version.rs` | 계획을 받아 실행한다. 판은 `agent-homes/codex-version` 에 기억한다 |
| `webserver/httpapi/src/inbox.rs` | 대기열. `by_link` 는 연결로 받는 탭, `queues` 는 codex 처럼 큐로 받는 탭이다. 시험은 `tests/inbox.rs`·`tests/codexqueue.rs` |
| `helper/runtimebin/src/otterctl/promptlink.rs` · `chatmcp.rs` | `serve_link` 는 claude·omp·pi, `serve_queue` 는 codex 의 연결이다. codex 의 MCP 는 `otterctl chat-mcp --queue codex <진짜 codex>` 로 뜬다 |

| `webserver/httpapi/src/turn_watch.rs` | 도는 codex 턴의 기록을 2초마다 보고, 훅 없이 끝났으면 보고를 대신 만든다. 시험은 `tests/turnwatch.rs` |
| `webserver/domain/telegram/src/bridge/held.rs` | 알람을 그 알람을 만든 보고가 올 때까지 들고 있는다 |

M3 이 정한 동작(커밋 `edd7e9c5e` omp·pi, `3ac989e8f` codex):

- 어댑터의 `prompt_link` 와 `takes_link(id, 세션)` 이 연결로 받는지를 정한다. 세션 id 가 없는 codex 의 보고는 옛 판이므로 붙여 넣는다.
- omp·pi: 도구 결과가 있는 `turn_end` 에서만 `steer` 로 넣는다. 못 넣고 턴이 끝나면 `missed` 로 돌려준다. 10초 안에 들어가지 않고 쉬고 있으면 `dropped` 다.
- omp 17 은 멈춘 턴의 `agent_end` 가 새 턴의 `agent_start` 뒤에 온다. 확장이 중단을 보고한 뒤 시작을 다시 보고한다.
- codex: 첫 턴(`idle` 이 아닌 보고) 전에는 연결이 없는 것으로 보인다. `UserPromptSubmit` 의 글이 건넨 글과 같으면 들어간 것이다. 보지 못하면 `done` 두 번 뒤에 들어간 것으로 본다. 다른 세션이 시작되면 다시 건넨다.
- 서버가 다시 떠도 닫히지 않은 codex 세션이면 저장된 세션 id 로 곧바로 건넨다.

진짜 omp 17·19, pi 0.78·1.12, codex 0.180 을 격리 실행해 도는 턴, 쉬는 중, Esc 뒤의 전달과 초안 보존을 확인했다.

M4 가 정한 동작:

- codex·omp·pi 의 채팅은 세션 id 가 아니라 도구 id 로 참가한다(`chat_by_tool`). codex 의 세션 id 가 첫 턴 전에 없기 때문이다. `chat-mcp --agent <이름>` 과 `--queue <이름> <진짜 명령>` 이 그렇게 붙는다. claude 는 그대로 세션 id 다.
- omp·pi 의 도구, 메모리, 알림, 인계 명령은 확장 하나가 넣는다. 도구 목록은 확장을 읽을 때 `chat-mcp` 를 한 번 불러 받는다. 서브에이전트는 부모와 같은 `chat-mcp` 를 쓴다. 메모리는 시스템 프롬프트의 뒤에 붙인다.
- omp 에는 `--plugin-dir` 을 주지 않는다(SRS 8절).
- codex 의 메모리는 `SessionStart` 훅(`agent-context`)이 `additionalContextLimit=0` 으로 넣는다. 그 훅의 신뢰 해시는 0.149·0.150·0.154·0.160·0.180 이 낸 값이 모두 같다. 스킬을 넣지 못했으면 훅의 명령에 `--no-skill` 이 붙고 문서의 경로를 적는다.
- codex 의 답하지 않은 채팅(FR-AGP-47)은 서버의 `inbox.rs` 의 `Owed` 가 센다. `chat-mcp` 가 답한 방을 `answered` 로 알린다. omp·pi 는 확장의 `watchChats` 다.
- 주입하는 메모리는 8 KiB 를 넘지 못한다(시험이 지킨다). 지금 8,078 B 다.

진짜 codex 0.149·0.180, omp 17·19, pi 0.78·1.12 를 격리 서버의 탭에서 돌려 도구 17개, 메모리 전문, Todo 도구, 채팅의 재알림과 답을 확인했다. 인계 명령은 codex 0.149 를 뺀 다섯 판에서 확인했다. codex 의 스킬은 Enter 를 한 번 더 눌러야 제출된다. 첫 Enter 는 고른 스킬을 입력창에 넣는다. 설명서(M8)에 적는다.

M4 에서 확인하지 않은 것: 스킬을 넣지 못한 codex(`--no-skill`)와 `request_user_input`·`ask` 뒤의 Todo 알림은 단위 시험만 했다. 인계로 codex 를 띄우는 절차는 글만 고쳤고 돌려 보지 않았다. e2e 는 돌리지 않았다.

M5 가 정한 동작은 SRS 3.7절의 끝에, 사실은 조사 11.7절에 있다. 진짜 여섯 판(codex 0.149·0.180, omp 17·19, pi 0.78·1.12)에서 사용률과 인계 제안을, codex 두 판에서 한도를 확인했다. e2e 는 사용량 화면의 다섯 스펙(54건)만 돌렸다.

M5 의 알려진 한계:

- codex 는 첫 프롬프트 전에 훅이 돌지 않는다. 그때까지 상태 응답에는 같은 탭의 앞 에이전트의 사용률이 남는다. 첫 턴이 시작되면 비워진다.
- 응답에 다른 모델의 한도가 함께 오면 codex 가 계정 한도를 적지 않는다. 그동안 화면은 마지막으로 받은 계정 한도를 보인다. 진짜 계정에서 어느 때 그런지는 확인하지 않았다.
- 0.149 아래의 codex(`notify` 방식)는 사용률을 보고하지 않는다.

M6 이 정한 동작:

- 재개 전의 판정은 `httpapi/src/session_recover.rs` 의 `session_place` 다. SRS 3.8절 끝에 적었다. claude 는 앞의 등록부를 그대로 쓴다.
- `todo delegate --agent` 는 `runtimebin/src/otterctl/todo.rs` 다. 어댑터에 `queue` 가 있는 에이전트(codex)면 서버가 응답의 `prompt` 로 첫 지시(`GO_ON`)를 주고, 같은 변경을 다시 알리지 않게 적는다.
- 진짜 codex 0.180, omp 17, pi 1.12 에서 맡기기, 같은 세션의 재개, 도는 중과 다른 탭에서 도는 중의 거절을 확인했다. codex 0.149, omp 19, pi 0.78 은 돌리지 않았다. e2e 는 `session-resume` 과 `uqf-agents-kit` 만 돌렸다.

M6 의 알려진 한계: otterminal 탭 밖의 터미널에서 도는 세션은 알 수 없다. codex 는 스스로 막는다(조사 11.3절). omp 와 pi 가 막는지는 확인하지 않았다.

M7 이 정한 동작은 SRS 3.9절의 끝에, 사실은 조사 11.8절에 있다. 진짜 여섯 판에서 완료·오류를, codex 와 omp 네 판에서 승인·질문·중단을 가짜 Telegram 서버로 확인했다. claude 는 진짜로 띄우지 않고 훅 보고를 흉내 내 승인·오류·완료를 확인했다.

M7 에서 확인하지 않은 것과 알려진 한계:

- pi 의 질문 창(`ui_prompt_start`), codex 의 `apply_patch` 승인, omp 의 `write`·`edit` 승인은 단위 시험만 했다. e2e 와 실기기 Telegram 은 돌리지 않았다.
- codex 가 plan 모드가 아닐 때 `request_user_input` 을 부르면 창이 뜨지 않는데도 질문 알람이 한 번 울린다. 훅으로는 모드를 가를 수 없다.
- 서버가 턴 도중에 다시 뜨면 그 턴의 다음 훅이 올 때까지 codex 의 실패를 보지 못한다.
- 0.149 아래의 codex 는 전처럼 내용 없이 알린다.
- claude 의 동작이 하나 바뀌었다. 승인과 오류의 Telegram 알림에 빠져 있던 내용이 실린다. `TELEGRAM_BRIDGE_SRS` 가 정한 대로다. **사용자에게 보고할 때 꼭 말한다.**

M3 의 알려진 한계(고치지 않았다):

- codex 가 뜨고 MCP 가 연결되기 전의 짧은 동안에 온 메시지는 붙여 넣는다. 그때는 옛 판과 가를 수 없다. MCP 가 뜨지 못하면 첫 턴까지 그렇다.
- `codex queue` 는 글을 인자로 받는다. 운영체제의 인자 길이 상한(Linux 는 인자 하나에 128 KiB)을 넘는 글은 거절되고 대기열에 남아 뒤의 글을 막는다.
- `codex queue --message=<글>` 이 도는 동안(시험에서 약 0.1초) 같은 PC 의 다른 OS 사용자가 `ps` 로 메시지 본문을 볼 수 있다(자동 보안 검토의 지적, MEDIUM). codex 0.180 이 글을 받는 길은 `--message` 뿐이고, `codex queue` 만 쓰는 것은 D-AGP-6 이다. 대안은 짧은 알림만 큐에 넣고 본문은 MCP 도구로 읽게 하는 것이다. 위의 길이 상한과 아래의 Windows 한계도 함께 없어지지만, 본문이 화면에 사용자 글로 보이지 않는다. 바꿀지는 사용자에게 물어 두었다. 답하기 전에는 바꾸지 않는다.
- Windows 의 npm 설치본은 `codex.cmd` 이고 `.cmd` 에는 줄바꿈이 든 인자를 줄 수 없다. 옆의 `codex.js` 를 `node` 로 부르게 했으나 Windows 에서 돌려 보지 않았다.

M8 이 한 일(커밋 `c471826c6`):

- `e2e/agent-parity.spec.ts` 와 `e2e/fake-agent.mjs`. 가짜 codex·omp·pi 가 shim 이 준 훅, MCP 서버, 확장을 진짜로 돌린다. macOS 는 zsh·bash 를 돌렸다. PowerShell 은 CI 에서 처음 돈다.
- 시험의 셸은 도구 홈의 `.zshrc`·`.bash_profile` 로 PATH 를 가짜와 시스템 폴더로만 둔다. 이것이 없으면 로그인 셸이 PATH 를 다시 정렬해 PC 에 깔린 진짜 에이전트가 뜬다. 첫 실행에서 진짜 pi 0.73.1 이 세 번 떴다. 격리된 홈이라 로그인 정보가 없었고 세션 파일이 생기지 않았다. 사용자에게 알렸다.
- 설명서 06장의 표, 바깥 문서, 아키텍처의 어댑터 절, 변경 이력, `otterctl` 도움말, 기존 스펙의 개정 표시.
- 도움말의 문구를 고치면 `helper/runtimebin/testdata` 의 골든 둘(`helper_scenarios.jsonl`, `argparse.golden`)도 함께 고친다.

e2e 전량(2026-12-28, 8묶음): 3,016건 통과, 실패 1, 재시도로 통과 2. 실패한 `uqf-mobile-touch` 의 FR-UQF-210(탐색기 행 길게 누르기)은 이 작업 전의 바이너리에서도 20번에 1번 실패한다. 원인은 보지 않았다. 재시도로 통과한 것은 `agent-parity`(고쳤다)와 `git-uxqa-hist` 의 UQF-109(보지 않았다)다. 전량은 텔레그램 단추를 고치기 전의 바이너리로 돌렸다.

확인하지 않은 것: Windows 의 npm 판 codex 는 `codex.cmd` 를 거친다. 주입하는 인자가 길어 cmd.exe 의 명령줄 상한(8,191자)에 가까울 수 있다. 길이는 재지 않았다. CI 의 PowerShell e2e 가 처음 확인한다.

### 2.2 텔레그램에서 대화를 잇기 (사용자 승인 2026-12-28)

- 보고: 터미널로 이야기하다가 밖에 나가면, 텔레그램에서 말을 걸 대상이 없어 시작하지 못한다.
- 원인: 알림에는 답할 수 없다(`TELEGRAM_BRIDGE_SRS` FR-TGB-14). 토픽은 개인채팅을 먼저 열어야 생긴다. 여는 길은 일반 대화의 `접속자` 뿐이고, 채팅 토픽이 켜져 있어야 보인다(`CHAT_TELEGRAM_UX_SRS` FR-CTU-20·21·25·26). 에이전트를 다시 띄우면 개인채팅과 토픽이 사라진다(D-PCH-16·24).
- 끝난 것: 메뉴의 `방 만들기`·`접속자` 를 안내 글에 붙는 단추로 바꿨다(FR-CTU-21, D-CTU-6 개정). 전에는 키보드형 단추라 사용자의 앱에서 보이지 않았다. 글자로 `접속자` 를 보내면 되는 것은 사용자가 확인했다. 새 단추는 가짜 서버로만 확인했다. 진짜 앱에서는 운영 앱을 다시 빌드한 뒤에 본다.
- 남은 것(승인됨, 짧은 SRS 를 먼저 쓴다): 에이전트 알림에 `이어서 대화` 단추를 달아 그 에이전트의 개인채팅 토픽을 연다. `접속자` 목록은 내 PC 의 에이전트를 맨 위에 두고 탭 이름과 상태를 보인다. 권한 요청을 텔레그램에서 허용하는 일은 넣지 않는다.
- 함께 받은 요청(2026-12-28): 알람의 종류마다 보낼지 정하는 토글. 텔레그램에는 PC 의 설정 화면에 이미 있다(`alarm_kinds_off`, 설정 ▸ Telegram ③). PC 알림에는 없다. **사용자 결정:** ① 텔레그램 대화 안에서도 바로 켜고 끈다. 있는 설정값을 그대로 써서 PC 의 설정 화면과 같은 값이 되게 한다. ② PC 알림(데스크톱·소리)에도 종류별 토글을 넣는다. 순서는 `이어서 대화` → 텔레그램 토글 → PC 토글이다.
- 앞선 조사와 사용자 결정: `TERMINAL_CHAT_SWITCH_RESEARCH_2026-12-24.md` 0·2.1절. 터미널의 글을 채팅에 옮기지 않는다는 결정을 지킨다.
- 코드: `webserver/domain/telegram/src/bridge/menu.rs`(`who`, `menu_button`), `render.rs`(읽음 단추), `bridge.rs`(`on_callback`).

기존에 있던 실패: `scripts/test/uiact-bundle.test.mjs` 의 `[cmdmark]` 시험이 `cmd-pin.js` 때문에 실패한다. 명령 고정(TM-1)이 묶음만 고치고 시험을 고치지 않았다. main 에도 있으므로 push 하면 CI 가 실패한다. 사용자에게 보고했다.

가끔 실패하는 시험: `testpath` 의 `ToolHome::new` 는 임시 폴더의 이름을 시각으로만 짓는다. 두 시험이 같은 순간에 돌면 `File exists` 로 실패한다(40회 중 1회 재현). M3 의 전체 실행에서 한 번 나왔다. 이 변경과 무관해 고치지 않았다.

가끔 실패하는 시험: `edgerelay` 의 `node_listener_rejects_bad_preamble`. 서버가 연결을 먼저 닫으면 macOS 의 `set_read_timeout` 이 `EINVAL` 을 낸다. 전체 실행에서 한 번 실패했고 단독 60회는 모두 통과했다. 고치지 않았다.

## 3. 관련 스펙 (`docs/internal/`)

| 스펙 | 다루는 것 |
|---|---|
| `CLAUDE_ACCOUNTS_SRS` | 다중 계정의 본보기. 코드는 `webserver/domain/claudeacct` |
| `OMP_AGENT_SUPPORT_SRS` | omp 를 더한 방법. pi 를 더할 때의 본보기 |
| `AGENT_ADAPTER_COMPLETION_SRS` | 에이전트 이름을 어댑터 한 자리에 모으는 규칙. `check-agent-names` 게이트가 지킨다 |
| `AGENT_EVENT_ABSTRACTION_SRS` | 신호 선언과 알람 |
| `AGENT_PROMPT_SUBMIT_SRS` · `AGENT_MSG_REWAKE_SRS` | 외부 글을 프롬프트로 넣는 길 |
| `AGENT_MEMORY_INJECTION_SRS` · `SKILL_INJECTION_SRS` | 메모리와 명령 주입 |
| `TODO_CORE_SRS` · `AGENT_INTERRUPT_SRS` · `PEER_NETWORK_SRS` | Todo, 중단, 채팅 |

## 4. 조사할 때 지킬 것

- **사용자의 설정과 로그인 정보를 건드리지 않는다.** 설치는 `/private/tmp` 아래의 새 폴더에 하고, 실행할 때 `HOME` 과 설정 폴더를 임시 폴더로 바꾼다. 인증 파일을 읽거나 복사하지 않는다.
- **codex 의 설치는 사용자가 지시했다.** 전역으로 설치하지 않는다.
- **회사 규정:** 외부로 데이터가 나가는 새 AI 도구는 정보보호팀 승인 뒤에 쓴다. 설치, 도움말·소스 읽기, 가짜 모델 서버로 훅을 확인하는 것은 데이터를 내보내지 않는다. 진짜 모델을 부르는 확인이 필요하면 먼저 사용자에게 승인 여부를 묻는다. 부를 때도 회사가 발급한 API 키를 쓰고, 개인·회사 구독 계정을 자동화에 연결하지 않으며, 소스 코드를 입력하지 않는다. 키를 코드·문서·대화에 적지 않는다.
- claude 의 동작은 바꾸지 않는다. 기존 시험이 그것을 지킨다.
- Windows 셸 훅(`shellhooks/windows/powershell-hook.ps1`)도 함께 본다. 셸 훅은 zsh·bash·PowerShell 세 벌이다.

## 5. CI — 다음 push 때 확인할 것

**2026-12-28 16:35 에 확인한 것:** main 의 `562db4cef` 는 이미 push 돼 있었고(10:37) CI 가 실패했다. 이 문서의 "push 하지 않았다" 는 말은 틀렸다. 지금 로컬 main 은 그보다 34 커밋 앞서 있고 push 하지 않았다. 로그는 `~/personal/otterminal-uxqa/reports/ci-562db4cef/` 에 있다. 원인은 아직 가르지 않았다. **다음 push 전에 본다.**

| 실행 | 실패한 잡 | 로그에서 보이는 것 |
|---|---|---|
| verify `52203553389` | frontend | `uiact-bundle` 의 `[cmdmark]`. 이미 아는 것이다(기대값에 `cmd-pin.js` 가 없다) |
| 〃 | test (windows-latest) | `otter-shared-sandbox` 의 `parse_config_round_trip_and_encode_bytes` |
| e2e `52203553428` | windows 1·2·4·6·8, ubuntu 5 | `git-uxqa-work` 의 UQF-95 가 보인다. 나머지 시험의 이름은 로그에서 다시 뽑아야 한다 |

지난 push(`937bfaf24`)에서 `verify` 11건과 `e2e` 22건이 실패했다. 모두 고쳐 로컬 main 에 병합했다(`e7da0824e`). **Windows 에서 실제로 통과하는지는 확인하지 못했다.** push 뒤에 처음 드러난다. 지난 실패의 목록은 [`CI_WINDOWS_FIX_HANDOFF.md`](./CI_WINDOWS_FIX_HANDOFF.md) 2절, 로그는 `~/personal/otterminal-uxqa/reports/ci-937bfaf24/` 에 있다.

실패가 나오면 새 기능 때문인지 이 수정 때문인지 먼저 가른다. 아래는 Windows 의 동작을 짐작해서 고친 자리다.

| 시험 | 짐작한 것 |
|---|---|
| `editor-uxqa-state` UQF-52·54·62, `editor-uxqa-explorer` UQF-64(하위 폴더) | `e2e/osenv.ts` 의 `denyRead`·`denyWrite` 가 `icacls /deny` 로 접근을 막는다. 가장 불확실한 것은 UQF-54 의 "읽을 수 없게 된 저장소" 다. git 의 실행이 실패하고 `git/core/src/exec.rs` 의 `denied` 가 `read_dir` 로 권한 오류를 알아본다고 보았다 |
| `editor-uxqa-state` UQF-51 | 읽기 전용 속성을 풀고 덮은 뒤 되돌린다(`platform/src/atomic.rs` `replace_read_only`) |
| `uqf-agents-bg`·`uqf-agents-todo`·`ux-fix-layout` FR-UQF-10 | `holdCmd` 가 `ping -n` 을 자식 프로세스로 띄운다. Windows 는 전경 이름을 알 수 없어(`foreground_pgid` 가 늘 `None`) busy 로 기다린다 |
| `skill-contract` msg | node 가 콘솔 입력을 되울린다 |
| `editor-external-change` V-EXC-3 | 구분자가 섞인 경로가 원인이라고 보았다 |

건너뛰게 한 것은 둘이다. 실행 권한만 바뀐 변경(UQF-82)과 감시하는 루트 자신의 이름 변경(UQF-64)이다.

사용자에게 보고했으나 답이 없는 것:

- Windows 에서는 탐색기에 열어 둔 루트 폴더의 이름이 바뀌어도 화면이 알리지 못한다. `WINDOWS_FS_WATCH_SRS` 는 주기 폴링을 비목표로 두었다.
- 같은 SRS 의 C-1 은 그 이름 변경이 막힌다고 적었으나, CI 에서는 막히지 않았다. 문서를 고치지 않았다.

## 6. 값을 치르고 배운 것

- 에이전트가 낸 보고는 한 번에 하나씩 보낸다. 보고마다 프로세스를 따로 띄우면 순서가 바뀌어 끝난 탭이 "일하는 중" 에 멈춘다. 단위 시험으로는 보이지 않았고 진짜 에이전트를 띄워서 찾았다.
- codex 는 `/new` 뒤에 끝내면 새 세션, 옛 세션의 순서로 `SessionEnd` 를 보낸다. 종료 보고로는 "지금 세션" 을 기록하지 않는다. 기록하면 재개할 세션이 옛 것이 된다. codex 가 오래 쉬는 세션의 `SessionEnd` 를 도중에 보내는지는 확인하지 않았다.
- omp 의 가짜 모델에서 서브에이전트를 띄우려면 `TASKARGS='{"i":"x","context":"ctx","tasks":[{"task":"CHILDWORK RUNTOOL","name":"Kid"}]}'` 를 준다.
- 옛 codex 의 `notify` 보고에는 세션 id 가 없다. 그것으로 "턴의 시작을 알리지 못하는 보고" 를 가른다. 가르지 않으면 옛 codex 의 완료 알람이 울리지 않는다.
- Windows 대상의 clippy 는 시험 코드도 본다. unix 전용 시험만 쓰는 도우미는 그 모듈 안에 둔다.
- 홈 아래에 폴더를 더하면 `homelayout.rs`, `docs/external/getting-started.md` 의 표, `go_cli_golden.json` 을 함께 고친다.
- 결정 색인은 저장소 루트에서 `RUSTUP_TOOLCHAIN` 을 `rust/rust-toolchain.toml` 의 판으로 주고 만든다. 주지 않으면 옛 rustc 로 실패한다.
- 실패를 가를 때는 러너의 조건을 로컬에서 흉내 낸다. bash 는 `SHELL=/bin/bash`, 도는 docker 는 `exit 0` 하는 가짜 `docker` 를 PATH 앞에, Windows 의 줄바꿈은 `GIT_CONFIG_SYSTEM` 에 `autocrlf=true` 를 둔 파일로 재현된다.
- 서버는 docker 의 경로를 뜰 때 한 번 정한다. 상태 확인만 매번 PATH 를 다시 본다.
- bash 는 백그라운드 작업의 완료를 다음 프롬프트에서야 알린다. zsh 는 곧바로 알리고 프롬프트를 다시 그린다.
- 시험 바이너리: `BINARY=otterminal-<이름> rust/scripts/hermetic.sh scripts/build.sh --cli` 로 만들어 저장소 밖으로 옮기고 `OTTER_E2E_PREBUILT_BIN` 으로 준다. 웹 코드를 고치면 다시 만든다.
- e2e 는 `npx playwright test <스펙> --reporter=list --retries=0` 에 `OTTER_E2E_RUN`(매번 빈 폴더), `OTTER_E2E_KEEP_PEERS=1`, `E2E_PORT_BASE=60800`, `PW_WORKERS`, `PLAYWRIGHT_BROWSERS_PATH` 를 준다. `PATH` 앞에 `/private/tmp/otter-uxqa-fakebin` 을 둔다.
- cargo 는 `rust/` 안에서, `rust/scripts/hermetic.sh` 를 앞에 붙여 부른다. Windows 대상의 검사는 `rust/scripts/cross-check.sh x86_64-pc-windows-msvc` 다.
- `uxqa-terminal` 의 FR-UQF-19 가 워커 4개의 부하에서 한 번 실패했다. 단독 12회는 모두 통과했다.
- `term-attach.spec.ts` 의 V-TMA-7 세 건은 이 PC 에서만 실패한다. 원인은 보지 않았다.

- `/api/tools/input` 은 붙여넣기로 들어간다. Esc 나 Ctrl+C 가 듣지 않아 앞의 에이전트가 끝나지 않은 채 다음 시험이 그 안에서 돌았다. 키는 브라우저로 누른다. 결과의 첫 화면에서 어느 에이전트인지 꼭 본다.
- 시험의 탭에서는 `otterctl todo auto off` 를 먼저 부른다. 켜 두면 가짜 모델이 Todo 를 끝내지 않아 턴이 되풀이된다.
- 시험 결과를 `head` 로 자르면 실패 줄이 빠질 수 있다. 전체 실행은 파일에 쓰고 종료 코드를 본다.

## 7. 유효한 사용자 결정

- 이 기능을 넣은 뒤 push 한다. 지금 로컬 main 은 origin/main(`562db4cef`)보다 34 커밋 앞서 있고, 그 34개는 push 하지 않았다.
- 운영 앱의 다시 빌드는 나중에 한다.
- KB-1(글로 보기)과 SF-1(닫은 탭 되돌리기)은 만들지 않는다.
- 부팅 JS 상한 1,151,500 B 는 올리지 않는다(D-UQF-5).
- 가족 이모지의 폭은 지금대로 둔다(D-UQF-7).

## 8. 변하지 않는 규약

- 스펙(IEEE 29148) → 시험 → 구현 순서다. 스펙이 없으면 구현하지 않는다.
- 새 주석·TODO·`any`·미사용 import·하드코딩한 상수를 남기지 않는다. 커밋 메시지에 AI 서명을 넣지 않는다.
- 운영 서버(:58146·:58147, `~/.otterminal`)와 그 바이너리를 건드리지 않는다. 읽기 요청도 보내지 않는다. `pkill`·`killall` 을 쓰지 않는다.
- main 체크아웃에서 운영 이름으로 빌드하지 않는다.
- push·main 병합·운영 앱 빌드는 사용자 확인 뒤에만 한다.
- 사용자는 2026-12-28 에 M3 부터 새 세션으로 진행하라고 했다. M4, M5, M7, M8 과 그 다음 일은 맥락이 차서 넘겼다. 그 밖에 다른 에이전트를 더 띄우는 것은 허락받지 않았다. 맥락이 차서 다음 세션으로 넘기는 것은 예외다.
- 자동 모드가 막은 명령은 우회하지 않는다.
- Serena 는 이 worktree 에서 Rust 언어 서버를 띄우지 못한다. 켜면 `.serena/` 만 생긴다. Rust 는 CLI 로 고치고 컴파일로 확인한다.
