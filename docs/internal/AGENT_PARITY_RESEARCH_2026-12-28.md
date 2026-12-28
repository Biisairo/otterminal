# 조사 — claude 전용 기능을 codex · omp · pi 로 넓힐 수 있는가

- 씀: 2026-12-28. 지시는 [`AGENT_PARITY_HANDOFF.md`](./AGENT_PARITY_HANDOFF.md) 의 착수 블록 3~5 다
- 이 문서는 사실만 적는다. 무엇을 만들지는 인터뷰 뒤의 SRS 가 정한다

## 1. 결론

- 요구("추가 설치와 설정 없이, 실행할 때의 주입만으로")는 **세 에이전트 모두에서 대부분 된다.**
- codex 0.180.0 은 claude 와 거의 같은 형식의 훅을 낸다. `-c` 인자만으로 넣을 수 있다.
- omp 와 pi 는 확장 파일 하나를 함께 쓴다. `-e <파일>` 로 넣는다.
- 같게 되지 않는 것은 5절에 모았다. 처리는 사용자가 정한다.
- 지금 코드의 선언 가운데 둘이 사실과 다르다(6절).

## 2. 확인한 방법

- 설치: `/private/tmp/otter-agent-parity` 아래에만 했다. 설치 스크립트는 껐다(`npm install --ignore-scripts`).
- 실행: 빈 `HOME`, 비운 환경 변수, macOS 샌드박스. 샌드박스는 외부 네트워크, 사용자 홈 읽기, 키체인을 막는다.
- 모델: 로컬의 가짜 서버가 답했다. **진짜 모델은 부르지 않았다.** 소스와 키를 넣지 않았다.
- TUI: 의사 터미널에서 키를 넣고 화면과 훅 기록을 함께 보았다.

> 처음 한 번은 샌드박스의 네트워크 규칙이 틀려 외부 연결이 열려 있었다. 그동안 돌린 것은 `--version`·`--help`·`codex features list` 다. 홈이 비어 있어 보낼 정보는 없었다. 도구가 스스로 외부에 접속했는지는 확인하지 못했다. 그 뒤의 실행은 모두 막힌 것을 확인하고 했다.

| 에이전트 | 확인한 판 | 비고 |
|---|---|---|
| codex | 0.180.0(npm 최신) | 이 PC 에는 없다 |
| omp | 17.4.0(이 PC 의 판), 19.8.15(npm 최신) | 19.8.15 는 bun 1.4.4 이상이 필요하다. 이 PC 의 bun 은 1.3.14 다 |
| pi | 0.78.0(이 PC 의 판), 1.12.0(npm 최신) | 패키지 이름이 `@earendil-works/pi-coding-agent` 로 바뀌었다 |

Windows 와 Linux 에서는 돌리지 않았다. 더 옛날 판도 확인하지 않았다.

## 3. claude 전용 기능의 목록 (조사 1)

| # | 기능 | 자리 |
|---|---|---|
| F1 | PATH shim. 사용자의 함수·alias 에 덮이지 않는다 | `runtimebin/src/shim.rs`, `PolicyInjection.shim` |
| F2 | 활동 상태: idle · working · done · ended · 도구 상세 | `agentadapter/src/claude.rs` `parse_hook` |
| F3 | 승인 대기(waiting) | 위와 같다. `PermissionRequest`·`Notification` |
| F4 | 중단(누가 멈췄는지) | `Interrupt` 훅, `inbox.rs` `interrupt` |
| F5 | 서브에이전트 활동과 목록 | `parse_subagent_hook`, mod 의 `agentWatch` |
| F6 | 쉬는 중의 메시지·채팅·Todo 를 프롬프트로 제출. 입력 중인 초안을 지킨다 | `agentmod/hooks/register.ts`, `otterctl prompt-link`, `inbox.rs` |
| F7 | 일하는 중의 메시지 전달(도구가 끝난 뒤) | mod 의 `turnDoor` |
| F8 | 채팅에 답하지 않고 끝난 턴을 다시 알린다 | mod 의 `chatWatch` |
| F9 | 채팅·Todo MCP 서버. 도구를 묻지 않고 쓴다 | `shim_chat_args` |
| F10 | 에이전트 자신의 Todo 도구를 끈다 | `OWN_TODO_TOOLS` |
| F11 | 메모리(일하는 법) 주입 | `shim_memory_prompt` |
| F12 | 세션 시작 때의 맥락 | `otterctl agent-context` |
| F13 | 맥락 사용률 기준·Todo·안 읽은 글 알림 | `otterctl ctx-hook` |
| F14 | `/otterminal:migration` 명령 | `agentplugin/commands/migration.md` |
| F15 | 맥락 사용률 보고 | `otterctl statusline` |
| F16 | 계정 사용량 한도 표시 | 위와 같다. `web/js/core/activity-list.js:131` 이 `claude` 를 고정해 찾는다 |
| F17 | 세션 재개 | `Adapter.resume` |
| F18 | 세션의 pid 조회(재개 전 "이미 도는가" 판정) | `Adapter.session_pids` |
| F19 | `todo delegate` 가 띄우는 에이전트 | `otterctl/todo.rs:269` |
| F20 | 텔레그램 브리지: 승인 요청·질문·마지막 응답 | `domain/telegram/src/bridge.rs:217`, `transcript.rs` |
| F21 | 전체 화면 렌더링·스크롤 속도 환경 변수 | `agent_render_env.rs` |
| F22 | 다중 계정 | `domain/claudeacct`, `CLAUDE_ACCOUNTS_SRS` |

서버에서 claude 를 이름으로 가르는 자리는 넷이다: `toolio.rs:150`(`shows_claude`), `todos_api.rs:447`, `attention.rs:490`, `inbox.rs` 의 `Slot.claude`. F6·F7 을 넓히려면 "이름이 claude 인가" 를 "프롬프트 연결을 쓰는가" 라는 어댑터의 선언으로 바꿔야 한다.

## 4. 기능 × 에이전트 (조사 2)

**같음** = 돌려서 같은 결과를 보았다. **다름** = 되지만 차이가 있다(5절). **안 됨** = 길이 없거나 찾지 못했다. **미확인** = 근거는 있으나 돌려 보지 않았다.

| # | 기능 | codex 0.180 | omp 17.4 · 19.8 | pi 1.12 | pi 0.78 |
|---|---|---|---|---|---|
| F1 | PATH shim | 다름(D1) | 미확인. 인자 주입이므로 될 것이다 | 미확인. 왼쪽과 같다 | 미확인 |
| F2 | 활동 상태 | 같음 | 같음 | 같음 | 같음 |
| F3 | 승인 대기 | 같음 | 같음(`tool_approval_requested`) | 다름(D2) | 안 됨(D2) |
| F4 | 중단 | 다름(D3) | 다름(D3) | 다름(D3) | 다름(D3) |
| F5 | 서브에이전트 | 같음(훅에 `agent_id`) | 같음(`task:subagent:lifecycle`) | 해당 없음. 내장 서브에이전트가 없다 | 해당 없음 |
| F6 | 쉬는 중의 제출 | 같음(`codex queue`) | 같음(`sendUserMessage`). 초안 보존은 미확인 | 같음 | 같음 |
| F7 | 일하는 중의 전달 | 다름(D4). 턴이 끝난 뒤에 닿는다 | 미확인. pi 와 같은 API 다 | 같음(`steer`) | 같음(`steer`) |
| F8 | 답하지 않은 채팅 알림 | 미확인. `Stop` 훅과 F6 으로 만든다 | 미확인. 확장으로 만든다 | 미확인 | 미확인 |
| F9 | MCP 서버 | 연결과 도구 목록까지 확인(`-c mcp_servers…`). 호출과 허락 생략은 미확인 | 연결과 도구 목록까지 확인(`--plugin-dir` 의 `.mcp.json`). 호출은 미확인 | 미확인(`registerMcpServer` 있음) | 다름(D5) |
| F10 | 자기 Todo 끄기 | 미확인. 끄는 설정(`tools.update_plan`)은 받지만, 가짜 모델에서는 넣지 않아도 그 도구가 없었다 | 미확인(`todo.enabled` 설정이 있다) | 해당 없음. Todo 가 없다 | 해당 없음 |
| F11 | 메모리 | 같음(`SessionStart` 의 맥락) | 같음(`before_agent_start`) | 같음 | 같음 |
| F12 | 시작 맥락 | 같음 | 같음 | 같음 | 같음 |
| F13 | 도중의 알림 | 같음(`PostToolUse`·`UserPromptSubmit`) | 같음(`tool_result`) | 같음 | 같음 |
| F14 | migration 명령 | 다름(D6). `$otterminal:migration` 으로 된다 | 17.4 는 같음. 19.8 은 미확인(시험의 입력이 섞였다) | 같음 | 같음 |
| F15 | 맥락 사용률 | 다름(D7) | 같음(`getContextUsage`) | 같음 | 같음 |
| F16 | 계정 한도 | 다름(D7) | 미확인 | 안 됨. API 를 찾지 못했다 | 안 됨 |
| F17 | 재개 | 같음(`codex resume <id>`) | 이미 있다 | 미확인(`--session <id>`) | 미확인 |
| F18 | 세션 pid | 미확인. 훅의 부모 프로세스다 | 미확인. 확장의 `process.pid` 다 | 미확인 | 미확인 |
| F19 | delegate | 미확인. F2·F6 이 되면 명령만 바꾸면 된다 | 왼쪽과 같다 | 왼쪽과 같다 | 왼쪽과 같다 |
| F20 | 텔레그램 | 미확인. `PermissionRequest` 와 마지막 응답이 온다 | 미확인. 승인·응답 이벤트가 있다 | 미확인. 응답만 있다 | 왼쪽과 같다 |
| F21 | 렌더링 변수 | 해당 없음(claude 의 변수다) | 해당 없음 | 해당 없음 | 해당 없음 |
| F22 | 다중 계정 | 실행 때의 지정은 됨(9절) | 폴더 분리는 됨. 계정이 갈리는 것은 미확인(9절) | 실행 때의 지정은 됨(9절) | 왼쪽과 같다 |

## 5. 같게 되지 않는 것

| # | 무엇이 다른가 | 고를 수 있는 처리 |
|---|---|---|
| D1 | codex 에 `-c` 를 붙이면 공유 백그라운드 서버를 쓰지 않는다. 시작할 때 "Running without the shared background server" 경고가 한 건 뜬다. **지금의 `-c notify=…` 도 이미 그렇다.** 또 `-c` 는 도움말에 "Deprecated" 로 적혀 있다. `hooks`·`mcp_servers`·`tools` 는 지금 판이 받는 키다 | 받아들인다 / 주입하지 않는다 |
| D2 | pi 에는 도구 승인이 없다. 묻지 않고 실행한다. 1.12 는 확장이 띄운 대화상자(`ui_prompt_start`)만 알린다. 0.78 에는 그것도 없다 | 선언을 비운다 / 1.12 의 대화상자만 waiting 으로 본다 |
| D3 | 중단은 오지만 누가 멈췄는지(`source`)가 없다. claude 는 사용자가 멈춘 경우 다음 턴이 끝날 때까지 전달을 미룬다 | 사용자의 중단으로 본다 / 모름으로 둔다 |
| D4 | codex 의 도중 전달은 두 길이 있다. 터미널에 붙여 넣으면 codex 가 "다음 도구 뒤" 에 넣지만 입력 중인 초안과 섞인다. `PostToolUse` 훅의 맥락으로 넣으면 섞이지 않지만 화면에 사용자 글로 보이지 않는다. `codex queue` 는 일하는 중에도 받지만, 지금 턴이 끝난 뒤에 꺼낸다(10절) | 큐 / 훅의 맥락 / 붙여넣기 |
| D5 | pi 0.78 에는 MCP 가 없다. 확장이 도구를 직접 등록해 `otterctl chat-mcp` 로 잇는 길이 있다(도구 등록은 확인했다) | 네 판 모두 확장의 도구로 통일 / 판마다 다르게 |
| D6 | codex 의 `/` 명령은 내장된 것뿐이고, 스킬 폴더를 인자로 지정하는 길은 없다. 설정 폴더를 겹쳐 만들면 스킬이 된다(10절) | 겹친 폴더의 스킬 / 훅이 알아보는 `/otterminal/migration` / 말로 시킨다 |
| D7 | codex 는 사용률을 훅으로 주지 않는다. 대화 기록 파일의 `token_count` 줄에 토큰·창 크기·`rate_limits` 가 있다. 가짜 서버라 한도 값은 비어 있었다 | 훅이 올 때 기록의 끝을 읽는다 / 제외한다 |

### 5.1 정해야 할 보안 문제 — codex 의 훅 신뢰

codex 는 새 훅을 처음 만나면 사용자에게 신뢰할지 묻는다. 주입한 훅도 그 대상이다. 묻지 않게 하는 길은 둘이다.

| 길 | 결과 |
|---|---|
| 우리 훅의 해시를 `-c hooks.state…trusted_hash` 로 함께 넣는다 | 우리 훅만 신뢰된다. **사용자의 다른 훅에는 codex 가 그대로 묻는 것을 확인했다.** 해시는 shim 이 계산할 수 있다(sha256, 직접 계산한 값과 일치) |
| `--dangerously-bypass-hook-trust` | 사용자의 다른 훅까지 모두 풀린다. 쓰지 않는다 |

첫째 길도 codex 의 확인 절차를 사용자 대신 통과하는 것이다. 그래서 사용자의 승인이 필요하다.

## 6. 지금 코드와 다른 사실

1. **omp 의 승인 대기는 관측된다.** `omp.rs` 는 `waiting: false` 로 선언하고 `OMP_AGENT_SUPPORT_SRS` 2.4 는 이벤트가 없다고 적었다. `--hook` 의 훅 API 에는 없지만, 같은 판의 확장 API 에는 `tool_approval_requested` 가 있다.
2. **codex 의 훅은 이제 claude 급이다.** `codex.rs` 는 `done` 만 선언한다.
3. **결함: omp 의 서브에이전트가 부모를 덮는다.** omp 는 서브에이전트에도 같은 훅 파일을 다시 싣는다. 지금 배포하는 shim 은 가리지 않는다. 실제 shim 을 17.4.0 에서 돌렸더니 서브에이전트의 `session_start`·`agent_end` 와 **세션 id** 가 부모의 탭으로 보고됐다. 상태가 일찍 done 이 되고, 재개할 세션이 바뀔 수 있다. 확장에서는 `ctx.hasUI` 가 거짓인 것으로 가린다.

## 7. 구현에 쓸 사실

- codex 훅의 stdin 은 claude 와 필드가 거의 같다. `parse_hook` 을 함께 쓸 수 있다. 다른 점: `prompt_id` 대신 `turn_id`, 파일 편집의 도구 이름이 `apply_patch`, `Interrupt` 에 `source`·`reason` 이 없다. 시간 제한은 `SessionEnd`·`Interrupt` 가 3초 이하다.
- codex 훅의 키는 `/<session-flags>/config.toml:<이벤트>:<묶음>:<순번>` 이다. Windows 는 앞이 `C:\` 다(소스에서 읽었다).
- codex 는 긴 맥락의 가운데를 줄인다(기본 2,500 토큰). `additionalContextLimit=0` 이면 모두 들어간다. 메모리 글에 필요하다.
- codex 의 `developer_instructions` 는 쓰지 않는다. 사용자의 값을 덮는다.
- `codex queue` 는 내장 모드의 TUI 에도 닿는다. **공유 데몬이 떠 있을 때는 확인하지 못했다.** 정식 데몬은 샌드박스가 막았다. 대신 `app-server --listen unix://` 를 띄우고 해 보았을 때는 닿았으나, 그 서버를 거쳤는지는 확인하지 못했다. 사용자가 codex 데스크톱 앱을 함께 쓰면 생길 수 있는 상황이다.
- omp·pi 의 `agent_end` 는 마지막이 아닐 수 있다. pi 1.12 는 `agent_settled`, omp 는 `session_stop` 이 끝을 뜻한다. omp 는 배경 작업이 남으면 `willContinue` 가 참이다. pi 0.78 은 `agent_end` 뿐이다.
- omp 는 `before_agent_start` 의 `systemPrompt` 가 배열이고 pi 는 문자열이다.
- omp 의 플러그인에 `.mcp.json` 을 넣을 때는 claude 의 `agent-plugin` 과 폴더를 나눈다. 같은 폴더면 claude 도 읽는다.
- 시험 재료는 `/private/tmp/otter-agent-parity/scripts` 에 있다. 가짜 서버 `fake2.mjs`, 의사 터미널 `tui.py`, 공용 확장 `otter-ext.mjs`. 임시 폴더이므로 사라질 수 있다.

## 8. 인터뷰에서 정한 것

| # | 결정 | 날짜 |
|---|---|---|
| D-AGP-1 | codex 의 훅 신뢰: **otterminal 의 훅에 한해** 해시를 함께 넣어 묻지 않게 한다. 사용자의 다른 훅은 codex 가 그대로 묻는다. `--dangerously-bypass-hook-trust` 는 쓰지 않는다. 설명서에 밝힌다 | 2026-12-28 |
| D-AGP-2 | 범위: 텔레그램 연동은 세 에이전트 모두, 계정 한도는 값을 주는 codex(omp 는 확인해 보고 정한다)에 넣는다. pi 의 한도는 뺀다 | 2026-12-28 |
| D-AGP-3 | 다중 계정은 되는지 확인한 뒤 정한다. 확인 결과는 9절이다 | 2026-12-28 |
| D-AGP-4 | 다중 계정은 claude 와 같은 수준까지 넣는다: 등록, 탭·폴더별 지정, 한도 조회, 자동 전환. 정보보호팀의 승인 범위는 사용자가 확인했다: **codex·omp·pi 의 계정 모두에 ① 계정별 토큰 저장 ② 한도 조회용 내부 API 자동 호출 ③ 계정 전환 ④ 자동 전환.** 2026-11-13 의 Claude 승인(`CLAUDE_ACCOUNTS_SRS`)과 같은 네 가지다 | 2026-12-28 |
| D-AGP-5 | codex 의 인계 명령(D6)은 진짜 스킬 `$otterminal:migration` 으로 넣는다. 탭의 codex 는 `~/.codex` 를 링크로 겹친 폴더로 실행한다. 로그인을 키체인에 두는 설정과 Windows 의 링크가 위험이라는 것을 알리고 정했다 | 2026-12-28 |
| D-AGP-6 | 일하는 중인 codex 에게 온 메시지(D4)는 `codex queue` 로만 넣는다. 지금 턴이 끝난 뒤에 닿는 것을 받아들인다. 전용 서버 방식(10.4)과 중단 뒤에 큐가 멈추는 사실을 알리고 다시 물었고, 사용자가 이 결정과 D-AGP-5 를 유지했다. 그래서 codex 에서는 중단 뒤에 온 메시지가 다음 턴까지 기다린다 | 2026-12-28 |
| D-AGP-7 | 누가 멈췄는지 모르는 중단(D3)은 **모름으로 둔다.** 사용자의 중단이 아닌 것과 같게 다룬다. "중단됨" 알람을 내고, 쌓인 메시지를 미루지 않는다. 사용자가 Esc 로 멈춘 직후에 메시지가 에이전트를 다시 돌릴 수 있다는 것을 알리고 정했다 | 2026-12-28 |
| D-AGP-8 | pi 의 대기 중(D2)은 알려 주는 판(1.12)에서만 쓴다. 0.78 에서는 나오지 않는다. 설명서에 차이를 적는다 | 2026-12-28 |

인터뷰는 끝났다. D1 은 지금도 그렇게 동작하므로 그대로 둔다. D5 와 D7 은 화면에 드러나지 않는 구현 방법이라 스펙에서 정한다.

## 9. 다중 계정 (2026-12-28 추가 조사)

claude 의 다중 계정은 두 부분이다. 하나는 계정마다 설정 폴더를 나누고 실행할 때 `CLAUDE_CONFIG_DIR` 로 지정하는 것, 다른 하나는 계정 전환·한도 조회·토큰 갱신·자동 전환·제한 초기화다.

가짜 키 두 개로 두 "계정" 을 띄워, 서버가 받은 인증 값을 보았다.

| | codex 0.180 | pi 0.78 · 1.12 | omp 17.4 · 19.8 |
|---|---|---|---|
| 폴더를 바꾸는 환경 변수 | `CODEX_HOME` | `PI_CODING_AGENT_DIR` | `PI_CODING_AGENT_DIR`, `OMP_PROFILE` |
| 로그인 저장 | `auth.json`(설정에 따라 키체인. 키 이름에 폴더 경로의 해시가 들어가 갈린다 — 소스에서 읽었다) | `auth.json` | `agent.db`(SQLite). 설정·사용 기록과 한 파일이다 |
| 두 계정을 동시에 | **됨.** 저마다 자기 키를 보냈다 | **됨.** 두 판 모두 | 폴더가 갈리는 것까지 확인. 인증은 미확인 |
| 설정·대화 기록을 함께 쓰기 | **됨.** `config.toml` 과 `sessions` 를 링크로 이었다. codex 가 설정을 고쳐 써도 링크가 남았다. 계정 a 의 대화를 b 로 재개했다 | 링크로 이어 실행됨. 계정을 넘는 재개는 미확인 | 로그인과 설정이 한 파일이라 링크로 나눌 수 없다 |
| 도구 자신의 다중 계정 | 없음(`chatgpt_account_switching` 이 개발 중이다) | 찾지 못했다 | 있다. 도움말에 따르면 `omp usage` 가 로그인한 모든 계정의 한도를 보인다 |

- **실행할 때의 계정 지정**(등록, 탭·폴더별 계정)은 codex 와 pi 에서 claude 와 같은 방법으로 된다.
- **계정 전환·한도 조회·자동 전환**은 에이전트마다 새로 만들어야 한다. 지금 코드(`claudeacct`)는 Claude 의 자격증명 형식과 서버에 묶여 있다. codex 는 app-server 에 `account/rateLimits/read` 가 있으나 불러 보지 않았다.
- pi 와 omp 의 로그인은 회사(제공자)마다 하나씩이다. "계정" 이 claude 처럼 하나가 아니라 로그인 묶음이 된다.
- 회사 규정은 구독 계정을 자동화에 연결하는 것을 금지한다. 서버가 사용자의 토큰으로 한도를 조회하거나 계정을 자동으로 바꾸는 것은 정보보호팀의 승인이 필요하며, 승인 범위는 D-AGP-4 에 적었다. 사용자가 고른 폴더로 실행만 하는 것은 토큰을 다루지 않는다.

## 10. codex 의 명령과 큐 (2026-12-28 추가 확인)

인터뷰 중에 사용자가 되물은 것을 2절과 같은 방법(격리 실행, 가짜 모델)으로 codex 0.180.0 에서 확인했다.

### 10.1 명령

| 방법 | 결과 |
|---|---|
| `/otterminal:migration` | 안 됨. codex 가 "Unrecognized command" 로 막고 제출하지 않는다. 훅도 돌지 않는다 |
| `/otterminal/migration` | 됨. 이름에 `/` 가 더 있으면 막지 않는다. 주입한 `UserPromptSubmit` 훅이 글을 받고, 훅의 맥락이 모델 요청에 실렸다 |
| 스킬 없이 `$otterminal:migration` | 쓰기 나쁨. "no matches" 창이 떠서 Enter 한 번으로는 제출되지 않는다 |
| 겹친 `CODEX_HOME` 의 스킬(이름 `otterminal:migration`) | **됨.** `$otter` 를 치면 `migration (otterminal)` 이 설명과 함께 뜬다. 제출하면 스킬 본문이 모델 요청에 실린다. 링크로 이은 사용자의 스킬도 함께 뜬다 |
| app-server 의 `skills/extraRoots/set` | 됨. 겹친 폴더 없이 `$otter` 목록에 스킬이 떴다(10.4) |

- 스킬을 읽는 자리는 `$CODEX_HOME/skills`, `~/.agents/skills`, 시스템 폴더, 프로젝트의 `.codex/skills`·`.agents/skills`, 설치한 플러그인이다. `-c` 인자의 층은 빠져 있다(`ext/skills/src/host_roots.rs`).
- 플러그인은 `$CODEX_HOME/plugins/cache` 에 설치된 것만 읽는다.
- `auth.json` 을 쓰는 코드는 링크를 먼저 풀고 그 대상을 바꾼다(`login/src/auth/storage.rs`). 소스에서 읽었고 돌려 보지 않았다.
- 로그인을 키체인에 두면 키 이름에 폴더 경로의 해시가 들어간다. 겹친 폴더에서는 다른 키를 찾으므로 로그인이 풀린 것으로 보인다.

### 10.2 큐

- 도구가 도는 중에 `codex queue --thread <id> --message <글>` 을 부르면 받아들인다. 그 턴이 끝난 뒤에 새 턴으로 제출된다. 도구가 끝난 직후의 모델 요청에는 실리지 않았다.
- 화면에 사용자 글로 보인다. 입력창의 초안은 그대로 남았다. `UserPromptSubmit` 훅도 돈다.
- `thread/queue/reorder` 는 큐에 있는 것끼리의 순서만 바꾼다. `thread/queue/start` 는 쉬는 중에만 된다(소스에서 읽었다).
- `codex queue` 는 부른 자리의 폴더를 읽는다. 읽지 못하면 실패한다.
- **Esc 로 멈춘 세션에서는 큐가 꺼내지지 않는다.** 멈추기 전에 넣은 것도, 멈춘 뒤에 넣은 것도 12초를 기다리는 동안 전달되지 않았다. 소스도 중단된 세션을 건너뛴다(`ext/queue/src/service.rs`). 사용자가 다시 말을 건 뒤에 꺼내지는지는 확인하지 않았다.
- 밖에서 넣은 큐를 codex 는 10초마다 확인한다(소스). 쉬는 중에는 최대 10초 늦게 닿는다.

### 10.3 겹친 폴더

`CODEX_HOME` 을 otterminal 의 폴더로 두고, `skills` 를 뺀 항목을 `~/.codex` 로 링크했다. `skills` 는 진짜 폴더로 두고 사용자의 스킬을 하나씩 링크했다.

| 확인한 것 | 결과 |
|---|---|
| 로그인 저장 | 대상이 아직 없는 링크로도 `~/.codex/auth.json` 에 저장된다. 링크가 남는다. API 키 로그인으로 확인했다. ChatGPT 로그인의 토큰 갱신은 확인하지 못했다 |
| DB 파일 | 링크만으로는 갈린다. `~/.codex` 에 DB 가 없으면 겹친 폴더에 따로 생긴다. 이때 탭 밖에서 넣은 큐는 탭 안에 닿지 않았다 |
| `CODEX_SQLITE_HOME=~/.codex` 를 함께 줌 | **갈리지 않는다.** DB 가 모두 `~/.codex` 에 생기고, 겹치지 않은 `CODEX_HOME` 으로 부른 `codex queue` 가 탭 안의 codex 에 닿았다 |
| 대화 기록 | `~/.codex/sessions` 에 쌓인다. 겹치지 않은 폴더로 `codex resume` 이 된다(DB 가 갈린 상태에서 확인했다) |
| 겹친 폴더에만 남은 것 | `.sandbox_migration`, `.tmp`, `skills` |

- 잠금 파일 `auth.lock` 도 링크해야 한다. 링크하지 않으면 탭 안팎의 codex 가 서로 다른 잠금을 쓴다.
- `auth.lock`·`history.jsonl`·`installation_id` 처럼 아직 없는 파일도 미리 링크해 두면 원래 폴더에 생긴다. `auth.lock` 은 원래 폴더에 생기는 것까지 보지 못했다(그 실행은 로그인하지 않았다).
- Windows 의 링크와 키체인 로그인은 확인하지 못했다.

### 10.4 전용 서버와 `turn/steer` (쓰지 않기로 함)

`codex app-server` 를 띄우고 TUI 를 `--remote` 로 붙인 뒤, 다른 연결에서 요청을 보냈다. 연결은 로컬 포트의 WebSocket 이었다.

- `turn/steer` 로 보낸 글은 도는 도구가 끝난 직후 같은 턴에 들어갔다. 사용자 글로 보였고 초안도 남았다. claude 와 같다.
- `skills/extraRoots/set` 으로 넣은 스킬이 목록에 떴다. `~/.codex` 를 겹치지 않아도 된다.
- 확인하지 않은 것: 메모리 사용량, 유닉스 소켓 연결(샌드박스가 막았다), 중단 뒤의 전달, Windows.
- 탭마다 프로세스가 하나 늘고 codex 가 실험적이라고 적은 기능에 기댄다. 사용자는 이 방식을 고르지 않았다(D-AGP-6).
