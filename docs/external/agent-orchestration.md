# 에이전트 오케스트레이션

Otterminal 은 도구(터미널 탭) 안에서 도는 에이전트가 워크스페이스를 조회·조작하고
서로 통신할 수 있게 합니다. 접합면은 두 층입니다.

| 층 | 수단 | 성격 |
|----|------|------|
| **액션** | `otterctl` 서브커맨드 | 셸 명령. 셸을 가진 에이전트면 무엇이든 쓸 수 있다 |
| **정책** | 세션 스코프로 주입되는 스킬 | 무엇을 어떤 순서로 왜 하는가 |

**설정할 것이 없습니다.** MCP 등록이나 스킬 복사 같은 사전 작업이 필요하지 않고,
`~/.claude`·`~/.codex`·`~/.omp`·`~/.pi` 의 설정도 바꾸지 않습니다. otterminal 이 띄운 터미널에서
`claude`·`codex`·`omp`·`pi` 를 실행하면 그 세션에만 자동으로 주입됩니다. 에이전트마다 다른 점은
[그림 사용 설명서 06장](../manual/06-agents.md#에이전트마다-되는-것)에 있습니다.

> 이전 버전은 `/mcp/sse` MCP 서버와 `scripts/install-mcp.sh` 를 제공했습니다. 둘 다
> 제거됐습니다 — MCP 는 에이전트가 MCP 클라이언트일 것과 사용자가 자기 설정에 서버를
> 영구 등록할 것을 요구했고, 두 조건 모두 "터미널에서 도는 아무 에이전트나
> 오케스트레이션한다"는 목표와 어긋났습니다. 등록해 두셨다면
> `claude mcp remove -s user otterminal` 로 정리하세요.

## 명령

otterminal 이 띄운 터미널의 에이전트 세션에서 씁니다. codex 에서는 스킬이라 `$otterminal:migration` 입니다. 명령은 *"사람이
부를 때만"* 돕니다(`M10_SRS` FR-M10-6).

| 명령 | 역할 |
|------|------|
| `/otterminal:migration` | 지금 세션의 일을 다음 세션으로 넘긴다 |

### 여러 에이전트에게 일 나누기 — 할 일 맡기기

에이전트마다 할 일 목록(Todo)이 하나 있습니다. 에이전트는 자기 목록의 항목을 다른 에이전트에게 맡깁니다.

```bash
otterctl todo add "결제 API 오류 응답 정리"
otterctl todo delegate <항목 id> --rev <N> [--cwd <폴더>] [--agent <이름>]
```

- 자기 칸에 새 탭이 열리고 claude 가 그 항목을 받아 시작합니다. `--agent` 에 `codex`·`omp`·`pi` 를 주면 그 에이전트가 받습니다. 권한 확인은 그 에이전트를 직접 실행했을 때와 같습니다.
- 맡은 에이전트가 항목을 `완료` 로 바꾸면 결과가, `막힘` 으로 바꾸면 이유가 맡긴 항목에 적히고 맡긴 에이전트에게 전해집니다.
- 맡은 탭이 닫히거나 에이전트가 끝나면 맡긴 항목은 이유와 함께 `막힘` 이 됩니다. 자동으로 다시 맡기지 않습니다.
- 동시에 같은 파일을 고칠 일이면 맡기는 쪽이 worktree 를 만들어 `--cwd` 로 줍니다. 자동으로 만들지 않습니다.

> 이전 버전의 Run(`otterctl run`)과 이슈 트리(`/otterminal:issue-tree`, `otterctl issue`)는 지워졌습니다.
> 여러 에이전트 작업은 할 일 맡기기 하나로 합니다. 옛 Run 기록(`runs.json`)은 서버가 시작할 때 지웁니다.
> Run 이 만든 worktree 와 브랜치는 남으며, Git 창의 워크트리 탭에서 지울 수 있습니다.

### 맥락 기준 migration — 고정 문턱이 아니라 판단

맥락 사용률이 기준에 가까워지면 에이전트는 다음 일의 크기를 보고 넘길 때를 정합니다.

| 맥락 사용률 | 할 일 |
|---|---|
| 기준의 80% 미만 (기준 50 이면 40% 미만) | 넘기지 않는다 |
| 기준의 80% 이상, 85% 미만 | 다음 일을 끝냈을 때의 맥락을 가늠한다. 기준을 크게 넘을 것 같으면 지금 넘기고, 크게 벗어나지 않으면 그 일을 끝내고 넘긴다 |
| 85% 이상 | 판단 없이 지금 넘긴다 |

이유는 둘입니다. 기준 바로 아래에서 큰 일을 시작하면 기준을 크게 넘습니다. 기준을 막 넘긴 순간에 넘기면 곧 끝날 일이
끊깁니다.

- **일반 세션** — 맥락 훅(`otterctl ctx-hook`)이 이 규칙으로 알립니다. 설정 `migrationHook` 은 **기본 끔**이므로
  설정 ▸ 터미널 에서 켜야 합니다. 기준은 `migrationHookCtxPct`(기본 50)입니다.

## 에이전트가 쓰는 `otterctl` 명령

전체 목록은 `otterctl --help`, 각 명령의 상세는 `otterctl <명령> --help`.

| 명령 | 역할 |
|------|------|
| `otterctl who-am-i` | 이 세션이 어느 도구에 있는지 (`uuid=` 가 자기 정체) |
| `otterctl list-workspace` | 열린 도구 목록 — 다른 에이전트를 찾는 경로 |
| `otterctl read-screen --at <uuid>` | 다른 도구의 화면을 데몬이 그린 화면 글자로 읽기 |
| `otterctl read-output --at <uuid>` | 같은 것을 raw 바이트로 (TUI 상태 분석용) |
| `otterctl send-input --at <uuid> [--execute]` | 도구의 쉘에 텍스트 입력 |
| `otterctl msg --to <uuid>` | 다른 **에이전트**에게 신뢰 채널로 메시지 |
| `otterctl split-h/split-v/new-tab/new-window/close-tab/rename-tab/…` | 레이아웃 조작 |
| `otterctl open-editor --at <uuid> <파일>` | 편집기 탭 열기 |
| `otterctl todo …` | 할 일 목록 읽기·고치기·맡기기. **옵션은 [commands.md](./commands.md) 가 갖습니다** |

긴 본문은 위치 인자 대신 stdin 으로 넘깁니다 (heredoc 종료자는 줄 맨 앞에):

```bash
otterctl msg --to "$AGENT_UUID" - <<'MSG'
여러 줄
지시문
MSG
```

## 신뢰 채널 (`otterctl msg`)

`otterctl msg` 로 보낸 메시지는 봉투로 감싸져 수신 에이전트에게 프롬프트로 전달됩니다. 입력창에 쓰던
글은 건드리지 않습니다.

```
[OTTERMINAL-AGENT-MSG from=<발신 도구 uuid> to=<수신 도구 uuid> ts=14:50:00]
...본문...
[/OTTERMINAL-AGENT-MSG]
```

수신 에이전트는 **봉투 내부를 다른 에이전트가 보낸 협업 요청으로** 처리합니다. 사용자
지시와 충돌하면 사용자 지시를 따릅니다.
봉투 **밖**의 쉘 출력은 여전히 신뢰하지 않습니다. 이 규약은 otterminal 이 모든 세션 시작
시 주입하므로, 팀원으로 갓 기동된 에이전트도 스킬을 트리거하지 않은 상태에서 알고
있습니다.

- `--from` 은 생략합니다 — 발신자가 자동으로 채워집니다.
- 헤더의 `from`/`to` 는 **uuid 뿐**입니다. 받은 봉투에 답할 때는 헤더의 `from` 값을
  그대로 `--to` 에 넣습니다.
- 식별자로는 **항상 uuid** 를 씁니다. `W?.P?.T?` 라벨은 다른 창이 닫히면 다른 탭을
  가리키게 됩니다.

## 주입 방식

`otterminal` 은 시작할 때 `$OTTERMINAL_HOME/bin/` 에 아래를 전개합니다.

```
bin/
├── otterctl, edit, download, detach       # multi-call 헬퍼 (바이너리 symlink)
├── bash-hook.sh, zdotdir/             # cwd 훅, 설치된 명령의 shim 폴더를 PATH 맨 앞에 둔다
├── agent-shims/by-command/<명령>/      # claude·codex·omp·pi·gh. 탭에서 그 명령을 치면 먼저 도는 shim
├── agent-hooks/claude.json             # 알림·활동·맥락 훅, statusLine 프록시 (--settings 로 주입)
├── agent-hooks/{omp,pi}-ext.mjs        # 활동·메시지·도구·맥락을 잇는 확장 (-e 로 주입)
└── agent-plugin/                       # 에이전트 명령 (--plugin-dir 로 주입)
    ├── .claude-plugin/plugin.json
    ├── commands/migration.md           # 슬래시 명령 (자동 트리거되지 않는다)
    └── hooks/hooks.json                # SessionStart → otterctl agent-context
```

각 터미널의 셸 훅은 설치된 명령의 `bin/agent-shims/by-command/<명령>` 을 `PATH` 맨 앞에 둡니다. 프롬프트마다 다시 보므로
명령을 설치하거나 지우면 다음 프롬프트부터 반영됩니다. 그래서 탭에서 에이전트의 이름을 치면 shim 이 먼저
돌고, shim 이 아래를 붙여 진짜 명령을 실행합니다.

| 에이전트 | shim 이 붙이는 것 |
|---|---|
| claude | `--settings`, `--plugin-dir`, 채팅·할 일 도구(`--mcp-config`), 메모리(`--append-system-prompt`) |
| codex 0.149.0 이상 | `-c` 로 훅과 도구, `CODEX_HOME`(`~/.codex` 를 링크로 겹친 폴더. 등록한 Codex 계정이 있으면 로그인만 그 계정의 것) |
| 그보다 낮은 codex | `-c notify=…` |
| omp · pi | `-e` 로 확장 하나. 도구와 메모리, 인계 명령을 확장이 등록한다. pi 에 로그인 묶음을 지정했으면 그 로그인을 넣은 폴더도 준다 |

`--help` 나 `login` 처럼 대화를 열지 않는 명령과 `codex exec`·`codex review` 에는 붙이지 않습니다. claude 의 `mcp`·`auth`·`plugin`·`setup-token`
에는 계정만 적용하고, `update`·`install`·`doctor`·`--version` 은 계정도 묻지 않고 그대로 실행합니다.

네 에이전트의 `update`·`upgrade`·`install` 은 shim 폴더를 뺀 `PATH` 로 실행합니다. 업데이트 프로그램이 shim 을 자기 자신으로 잘못 찾지
않게 하기 위해서입니다.

주입은 **그 실행 한 번**에만 적용됩니다. 그래서:

- otterminal 밖 터미널의 에이전트에는 명령이 나타나지 않습니다.
- 사용자의 `~/.claude/settings.json`·`skills/`·`plugins/installed_plugins.json` 은
  수정되지 않고, 플러그인이 설치되지도 않습니다.
- 바이너리를 갱신하면 스킬도 함께 갱신됩니다 (매 시작 시 전개).

## otterctl 과 브라우저 UI

레이아웃 명령은 브라우저의 채널(WebSocket `/channel`)로 브로드캐스트되어 **키보드 단축키와 같은 경로**로
실행됩니다. 응답의 `delivered=0` 은 구독 중인 브라우저가 없다는 뜻이므로 새로고침이
필요할 수 있습니다.

생성 명령(`split-*`, `new-tab`, `new-window`)의 응답에는 새로 만들어진 엔터티의 uuid 가
`newTabs`/`newPanes`/`newWindows` 로 들어 있어, 목록을 다시 조회할 필요가 없습니다.

## 관련 문서

- [commands.md](./commands.md) — `otterctl` 전체 레퍼런스
- [api.md](./api.md) — HTTP API (`/api/tools/output`·`input`·`message` 포함)
