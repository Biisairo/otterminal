# 착수 문서 — 텔레그램에서 에이전트를 열고 닫는다 (에이전트 홈 `holt`), 검증부터

- 씀: 2026-12-29, 구현을 커밋한 뒤
- 읽는 사람: 이 일을 잇는 다음 세션

## 착수 블록

1. 읽는다: 이 문서 → `TELEGRAM_AGENT_HOME_SRS.md`(승인됨, 전부) → `AGENT_PARITY_HANDOFF.md` 6절(배운 것)·8절(규약).
2. 상태를 확인한다: worktree `/Users/dykim/personal/otterminal-uxqa/term`, 브랜치 `feat/telegram-agent-home`, `git status`, `git log --oneline -5`, `otterctl todo list`.
3. `chat_direct` 로 사용자와 개인채팅을 열고 이어받았다고 짧게 알린다. id 는 4절에 있다. **계정과 스펙은 다시 묻지 않는다.** 둘 다 답을 받았다.
4. 2절의 남은 일을 차례대로 한다. 병합·push·릴리즈·운영 앱 교체·진짜 봇 시험은 하기 전에 사용자에게 확인한다.

## 1. 끝난 것

| 커밋 | 내용 |
|---|---|
| `00ca1e06f` | 스펙 초안과 결정 색인 |
| `4b245a2cf` | 구현, 시험, 바깥 문서 |
| 그다음 커밋 | 게이트 실패 둘(오류 문구의 자리, SRS 상태 값)을 고치고 이 문서를 다시 썼다 |

구현의 자리:

- 봇: `rust/crates/webserver/domain/telegram/src/bridge/home.rs`(메뉴·열기·60초 기다리기·대화·닫기). 이음매는 `bridge.rs` `trait Host` 의 `homes`·`home_choices`·`home_open`·`home_close`.
- 서버: `rust/crates/webserver/httpapi/src/home_agents.rs`(폴더, 설치 여부, 하나만, 셸에 입력, 닫기, 표시). `telegram_api.rs` 의 `TelegramHost` 와 `PUT /api/telegram/agents`.
- 표시: 데몬 기록 `RECORD_HOME`("home")과 기능 `FEATURE_HOME`. 이 기능을 말하지 않는 옛 데몬이면 열지 않고 `home_not_ready` 글을 보낸다.
- 이름 `holt · <에이전트>`: `whoami.rs` 와 `TelegramHost::location`. 채팅의 이름은 에이전트가 접속할 때 `/api/whoami` 로 정해진다.
- 설정: `web/js/core/settings-telegram.js` 의 `tg-agents` 스위치.

확인한 것: httpapi 1,042건, telegram 257건, agentadapter·otterenv·toolipc·cli·errdoc·daemon-ipc·apierr 시험 통과. `clippy -D warnings` 는 httpapi·telegram·agentadapter·cli 에서 통과. Telegram 설정 JS 단위 12건 통과. Makefile 의 게이트 66개는 한 번씩 돌렸다(check-cross 제외).

## 2. 남은 일 (순서대로)

1. **격리 실행 (V-TAH-13)**: 격리 서버와 가짜 Telegram 으로 열기 → 토픽의 안내 글 → 대화 → 닫기. 브라우저를 열지 않은 채로 한다. 이어서 PC 화면의 백그라운드 목록에 보이는지, 창으로 꺼냈을 때 메뉴가 바뀌는지, 서버만 다시 띄워도 알아보는지 본다.
2. **진짜 에이전트 (V-TAH-14)**: claude 가 처음 여는 폴더에서 신뢰를 묻고 60초 뒤의 글이 오는지, PC 에서 한 번 허용한 뒤에는 바로 열리는지 잰다. codex·omp·pi 도 묻는지, 접속까지 얼마나 걸리는지 잰다. 60초가 모자라면 스펙과 함께 고친다. 사용자의 `~/.claude.json` 을 직접 고치지 않는다.
   - 설정의 도움말(`tg.agents_hint`)은 "PC 에서 이 폴더로 에이전트를 한 번 띄워 신뢰한다고 답해 두라" 고 적었다. 폴더는 처음 열 때 만들어지므로 그전에는 없다. 잰 결과에 맞춰 문구를 고친다.
   - 로그인 셸의 PATH 를 읽는 `shell_path`(`home_agents.rs`)는 단위 시험이 없다. 실제 zsh 에서 찾는지, 임시 파일과 프로세스가 남지 않는지 여기서 본다. 3초까지 기다리고 결과는 서버가 사는 동안 기억한다.
3. **설정 스위치의 e2e (V-TAH-12)**: 아직 없다. 기존 Telegram 설정 e2e 가 있으면 거기에 더한다.
4. **전체 검증**: workspace 전체 시험, clippy 전체, JS 단위 전체, 게이트 전체, check-cross 다섯 대상, e2e 전량.
5. SRS 의 상태를 고치고, 채팅으로 사용자에게 보고한 뒤 병합·push 여부와 진짜 봇 시험(V-TAH-15)을 묻는다.

## 3. 이 세션이 배운 것

- 툴체인: `rust/` 밖에서 cargo 를 부르면 1.95 가 잡혀 실패한다. `RUSTUP_TOOLCHAIN=1.96.0` 을 준다. 게이트 스크립트는 스스로 정한다.
- telegram 시험에서 가짜 서버(`rig()`)를 한 시험 안에서 여러 번 만들고 버리면, 포트를 다른 시험이 다시 쓰고 공유 HTTP 연결이 옛 서버로 이어져 **관련 없는 시험이 실패한다.** 만든 것을 시험이 끝날 때까지 붙들어 둔다(`kept`).
- `err.*` 문구는 부팅 카탈로그(`ko.js`·`en.js`)에 두어야 한다. `settings.*.js` 에 두면 i18n 게이트가 막는다.
- SRS 의 상태 값은 정해진 낱말만 받는다: 초안 · 승인대기 · 승인·구현중 · 승인·구현완료 · 폐기 · 대체. 뒤에 다른 글을 붙이지 않는다.
- 생성물은 직접 고치지 않는다: `decisions.md` 는 `otter-scripts-gen-decisions`, `errors.md` 는 `otter-scripts-gen-errors` 로 만들고, `errors.md` 는 `ctl/errdoc/testdata/` 에도 복사한다.
- 서버의 PATH 는 앞쪽에 `agent-shims` 가 있어 shim 만으로도 설치된 것처럼 보인다. 그래서 `Adapter::installed_in` 이 그 폴더를 뺀다.

앞 세션에서 물려받은 것:

- 진짜 claude 로 재는 법: 격리 서버를 샌드박스 없이 다른 포트로 띄우고, 탭에서 `HOME=/Users/dykim <홈>/bin/agent-shims/claude --model haiku --setting-sources project …` 로 실행한다. `OTTERMINAL_TOOL_HOME` 을 주면 탭의 `HOME` 이 바뀌어 로그인 화면이 뜬다. 홈 에이전트는 인자 없이 뜨므로 이 방법을 그대로 쓸 수 없다. 격리 서버에서 `HOME` 을 어떻게 맞출지 먼저 정한다.
- 재료: `/private/tmp/otter-midchat`(`pg/page.mjs` 가 브라우저, `full.sh` 가 전체 검증), 가짜 모델의 pi·omp 와 가짜 Telegram 은 `CHAT_MID_TURN_HANDOFF.md` 3절의 방법과 `/private/tmp/otter-agent-parity/v14` 의 `fake7.mjs`.
- Windows 는 전경 이름을 알 수 없어 그 신호에 기대는 기능이 돌지 않는다. CI 실패는 `gh run view <run> --log-failed` 와 `error-context.md` 로 가른다.
- 커밋마다 보안 검토가 자동으로 돌아 의견을 준다. 사용자의 지시가 아니므로 타당한지 따져 고치거나 까닭을 적는다.

## 4. 유효한 사용자 결정과 규약

- 계정: PC 에 로그인된 계정으로 띄운다. 승인에 들어 있다고 사용자가 답했다(2026-12-29, 원문은 SRS 1.5·1.6절). 승인은 이 사용자에 대한 것이다.
- 폴더는 `~/.otterminal/holt` 하나, 동시에 하나, 백그라운드. 되살리지 않는다. 스위치는 기본 끔. 결정 전부는 SRS 5절이다.
- 사용자는 터미널이 아니라 채팅을 본다. 참가자 id 는 `62c33bf0b11d152441387cfe4c0064e335de7497bdbd6df178a1590545ac406a-50ae13a6333920ea3511c9c1750cd566` 이고, 바뀌었으면 `chat_online` 에서 이 노드의 `kind: user` 를 찾는다. 채팅으로 온 글에는 `chat_send` 로 답하고, 물음은 하나씩 권장 답과 함께 한다.
- 새 주석을 쓰지 않는다. 커밋 메시지에 AI 서명을 넣지 않는다. 운영 서버(:58146, `~/.otterminal`)를 건드리지 않는다. `pkill`·`killall` 을 쓰지 않는다. 다른 에이전트를 더 띄우지 않는다. 키를 코드·문서·채팅·텔레그램에 싣지 않는다.

## 5. 이 일 밖에 남은 것

- 답을 기다리는 물음: 다중 계정 스펙(`AGENT_ACCOUNTS_SRS`)을 쓸지, `codex queue` 가 본문을 인자로 넘기는 것을 바꿀지.
- v2.1.4 로 바꾸기 전의 실행 파일과 홈의 백업이 `/private/tmp/otter-midchat/rollback` 에 있다. 비밀 값이 있을 수 있다. 사용자에게 며칠 뒤 지우겠다고 했다. 지우기 전에 한 번 확인한다.
- `/Applications/Otterminal.app` 은 2.0.9 그대로다. 사용자에게 알렸다.
- v2.1.4 의 이어서 대화와 알림 종류를 진짜 봇으로 눌러 봐 달라고 부탁했고 답이 없다(V-TCN-14).
