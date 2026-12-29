# 착수 문서 — 알림 "나중에 보기" · 텔레그램에서 답하기 · 바로 답하기 · 여러 계정 (네 기능)

> **이 일은 [`AGENT_ACCOUNTS_HANDOFF.md`](./AGENT_ACCOUNTS_HANDOFF.md) 로 옮겨 갔다(2026-12-29).** 네 기능 가운데 다중 계정만 한다. 5절·6절·7절은 여전히 유효하다.

- 씀: 2026-12-29. 두 번째 세션이 사용자와 범위를 다시 정한 뒤 고쳤다
- 읽는 사람: 이 일을 잇는 다음 세션

## 착수 블록

1. 읽는다: 이 문서 전부 → `UX_DIRECTION_RESEARCH_2026-12-28.md` 4.5절(AG-1·AG-2), 4.8절(MB-1), 6절(사용자가 하지 않기로 한 것) → `AGENT_PARITY_HANDOFF.md` 6절·8절(배운 것과 규약).
2. 상태를 확인한다: worktree `/Users/dykim/personal/otterminal-uxqa/term`, 브랜치 `feat/agent-review-answer`, `git status`, `otterctl todo list`.
3. `chat_direct` 로 사용자와 개인채팅을 열어 이어받았다고 짧게 알린다. id 는 5절에 있다. **방은 세션마다 따로다.** 앞 세션의 방에 온 답은 `chat_history` 로 볼 수 없다. 그 밖의 앞 이야기는 이 문서에 원문으로 적었다.
4. 2절의 기능을 2번부터 차례로 한다. 2번은 스펙이 있으므로 첫 글에서 요약을 보이고 확인을 받는다. 기능마다 스펙(IEEE 29148) → 채팅으로 요약을 보이고 확인 → 시험 → 구현의 차례다. 확인을 받기 전에는 구현하지 않는다. 답을 기다리는 동안 다음 번호의 조사와 스펙을 해도 된다.
5. 병합·push·릴리즈·운영 앱 교체는 하기 전에 사용자에게 확인한다. 지난번의 승인은 v2.1.5 에 대한 것이다.

## 1. 끝난 것

| 커밋 | 내용 |
|---|---|
| `4b245a2cf`·`332984b90`·`b7d9f318a` | 텔레그램에서 에이전트를 `holt` 에 열고 닫기, 메뉴의 설치 판정, 설정 스위치 e2e |
| `a58f11e8f` | zsh 탭이 사용자의 시작 파일을 모두 읽는다(`ZSH_STARTUP_FILES_SRS.md`) |
| `668691e3f`·`c417d3a34` | main 병합, v2.1.5. main 의 verify·e2e 와 태그의 e2e·release 가 모두 성공했다 |

이 PC 의 운영 서버도 v2.1.5 다. `~/.otterminal/holt` 는 claude 화면에서 한 번 허용해 두었다.

이 브랜치에서 한 일은 문서뿐이다. 코드는 바꾸지 않았다.

| 커밋 | 내용 |
|---|---|
| `6bd85709c` → `c6a906f26` | 코드 훑기(`F7`·`봤음`)의 스펙을 썼다가 거뒀다. 사용자가 하지 않기로 했다. 필요하면 `git show 6bd85709c:docs/internal/DIFF_REVIEW_FLOW_SRS.md` 로 본다 |
| `9d9d95811` | 알림 "나중에 보기"와 최근 알림의 스펙 `ATTENTION_LATER_RECENT_SRS.md`(승인대기). 사용자에게 아직 보이지 않았다 |

## 2. 할 일

사용자의 글 둘이 범위를 정한다(2026-12-29, 원문). 번호는 채팅에서 제안한 다섯 안의 번호다: 1 코드 훑기, 2 알림 "나중에 보기"와 최근 알림, 3 휴대폰용 답하기 키, 4 작업 카드에서 바로 답하기, 5 codex·omp·pi 의 여러 계정.

첫째 글:

> 3번은 askquestion 말고도 다른 선택지가 있는 질문도 포함되서 하도록 하며 브라우저나 핸드폰 상이 아닌 텔레그램에서만 되도록 하자.
> 4번은 브라우저 및 핸드폰, 텔레그램에서도 되도록 하면 좋겠네
> 다음으로 5번까지 확인해서 진행하자

마지막 글(다섯 가지를 다시 보여 드린 뒤의 답이고, 그 사이의 글을 대신한다):

> 1번빼고 전부, 2 3번은 내 설명대로

**개정(2026-12-29, 세 번째 세션의 채팅): 5번만 한다.** 3번을 빼고 2번과 4번의 스펙 요약을 본 사용자의 답이다. 원문: "다 별로다 다중 계정만 하자". 아래는 그 전의 내용이다.

그래서 1번은 하지 않고 2·3·4·5번을 한다. 사용자가 직접 설명한 것은 3번과 4번뿐이다. "2 3번은 내 설명대로" 는 그 둘을 첫째 글의 설명대로 하라는 뜻으로 읽었고, 채팅으로 그렇게 이해했다고 알렸다.

1. ~~에이전트가 고친 코드 빨리 훑기~~ 하지 않는다.
2. ~~알림 "나중에 보기" 와 최근 알림~~ (AG-1) 하지 않는다. 스펙은 거뒀다(`git show 6f345dba0:docs/internal/ATTENTION_LATER_RECENT_SRS.md`). 아래는 결정 전의 내용이다. 스펙은 `ATTENTION_LATER_RECENT_SRS.md` 다(승인대기). 사용자에게 요약을 보이고 5절의 결정 다섯(D-ALR-1~5)을 함께 확인받는 것부터 한다.
3. ~~텔레그램에서 선택지 고르기~~ 하지 않는다. 사용자 결정(2026-12-29, 채팅): "굳이 하지말자. 그럼 이것도 빼". 텔레그램 대화 중에는 에이전트가 질문 창 대신 채팅으로 묻는다고 설명한 뒤의 답이다. 아래는 결정 전의 내용이다. 에이전트가 선택지를 주고 물으면 텔레그램에 단추로 보이고, 눌러서 답한다. claude 의 AskUserQuestion 뿐 아니라 선택지가 있는 다른 질문도 넣는다(codex 의 `request_user_input`, omp 의 `ask`, pi 의 질문 창 등. 무엇이 있는지 먼저 조사한다). **텔레그램에서만 한다.** 조사의 MB-1(휴대폰 브라우저의 키 줄)은 만들지 않는다. 조사는 아직 시작하지 않았다.
4. ~~마지막 답을 읽고 바로 답하기~~ (AG-2) 하지 않는다. 스펙은 거뒀다(`git show 6f345dba0:docs/internal/AGENT_CARD_REPLY_SRS.md`). 아래는 결정 전의 내용이다. 카드를 펼쳐 마지막 답을 읽고 글을 보낸다. **브라우저, 휴대폰, 텔레그램에서 모두 된다.** 텔레그램에는 `이어서 대화` 가 이미 있다(`ALARM_CONTINUE_TOGGLE_SRS`). 무엇이 더 필요한지 먼저 견준다. 스펙은 `AGENT_CARD_REPLY_SRS.md` 다(승인대기, FR-CRP). 여기의 카드는 할 일 카드가 아니라 에이전트 카드다. 할 일 카드에도 둘지는 D-CRP-3 으로 함께 확인받는다.
5. **codex·pi 의 여러 계정.** 스펙은 `AGENT_ACCOUNTS_SRS.md` 다(승인대기, FR-MAC). 범위는 2026-12-29 채팅에서 정했다: codex 는 claude 와 같은 수준, pi 는 등록과 탭·폴더별 지정까지, omp 는 만들지 않는다("일단 이대로 가자"). 아래는 그 전의 내용이다. `AGENT_ACCOUNTS_SRS.md` 를 쓴다. 방법은 `AGENT_PARITY_HANDOFF.md` 착수 블록 4 에 있다. 본보기는 `CLAUDE_ACCOUNTS_SRS`, 승인 범위는 D-AGP-4 다. 진짜 계정이 필요한 확인은 하기 전에 묻는다. 이 PC 에는 codex 가 설치되어 있지 않다.

## 3. 답을 기다리는 물음

- (3번을 하지 않으므로 답이 필요 없다) **3번에 권한 요청도 넣을까.** 권한 요청은 명령 실행이나 파일 수정을 허용할지 묻는 창이다. 두 번 물었고 답이 없다. 권장은 넣지 않는 것이고, 답이 없으면 넣지 않는 것으로 본다고 사용자에게 적었다. 까닭은 텔레그램 계정이나 봇 token 을 빼앗기면 남이 위험한 명령을 허용할 수 있기 때문이다. 다시 묻지 말고 3번의 스펙 요약에 "넣지 않는다" 로 적어 함께 확인받는다.
- `codex queue` 가 메시지 본문을 명령 인자로 넘기는 것을 바꿀지. 전부터 답을 기다린다(`AGENT_PARITY_HANDOFF.md` 2.1절).

## 4. 스펙을 쓸 때 부딪히는 결정

- **D-URT-2·D-TGB-16**: "Telegram 에서 질문·권한 요청에 답하지 않는다". 3번이 질문 부분을 바꾼다. 사용자가 고른 것이므로 개정으로 적는다. 권한 요청 부분은 3절의 답을 따른다. D-TCN-3·D-TAH-8 도 함께 본다.
- **D-PSM-8**: 화면의 입력창에 글을 넣는 방법은 쓰지 않는다. 사용자의 말이 "절대 사용하지마" 다. 에이전트의 질문 창에 답을 넣는 길이 화면에 키를 보내는 것뿐이면 이 결정과 부딪힌다. 훅·MCP·확장으로 답할 수 있는지 에이전트마다 먼저 조사하고, 없으면 사용자에게 묻는다.
- 사용자가 하지 않기로 한 것: 코드 훑기와 `F7`(GT-1·GT-2, 2026-12-29), 텔레그램에서 선택지 고르기(2026-12-29), 알림 "나중에 보기" 와 최근 알림(AG-1, 2026-12-29), 카드에서 바로 답하기(AG-2, 2026-12-29), 닫은 탭 되돌리기(SF-1), 지운 파일 보관(RC-1), 편집 되살리기(RC-2), 글로 보기(KB-1). 다시 제안하지 않는다.
- 부팅 JS 상한은 1,151,500 B 다(D-UQF-5). 새 화면은 지연 묶음에 둔다.

## 5. 유효한 사용자 결정과 규약

- 사용자는 터미널이 아니라 채팅을 본다. 참가자 id 는 `62c33bf0b11d152441387cfe4c0064e335de7497bdbd6df178a1590545ac406a-50ae13a6333920ea3511c9c1750cd566` 이고, 바뀌었으면 `chat_online` 에서 이 노드의 `kind: user` 를 찾는다. 채팅으로 온 글에는 `chat_send` 로 답한다. 물음은 하나씩 권장 답과 함께 한다.
- 구독 계정에 봇과 에이전트 입력을 잇는 일은 사용자가 승인을 받았다고 밝혔다(`AGENT_PROMPT_SUBMIT_SRS` 7절, `TELEGRAM_AGENT_HOME_SRS` 1.6절). 승인은 이 사용자에 대한 것이다.
- 새 주석을 쓰지 않는다. 커밋 메시지에 AI 서명을 넣지 않는다. 운영 서버(:58146, `~/.otterminal`)를 건드리지 않는다. `pkill`·`killall` 을 쓰지 않는다. 다른 에이전트를 더 띄우지 않는다. 키를 코드·문서·채팅·텔레그램에 싣지 않는다.
- 순서는 스펙 → 실패하는 시험 → 구현이다. 바뀐 부분은 그때 돌리고, 전체 검증은 마지막에 한 번 한다.

## 6. 이 세션이 배운 것

- **격리 실행**: `/private/tmp/otter-agent-parity/holt/rig.sh` 는 샌드박스와 가짜 모델, `/private/tmp/otter-holt/rig2.sh` 는 진짜 에이전트다. 가짜 Telegram 은 `v14/tg2.mjs` 이고 `/push` 에 `message` 나 `callback_query` 를 준다. `holt/page.mjs` 는 POST 로 받은 코드를 브라우저 페이지에서 돌린다. 서버의 상태는 `/api/tools/background`, `/api/chat` 으로 본다.
- 시험용 바이너리는 `httpapi/src/telegram_api.rs` 의 `cfg.telegram_api` 세 곳을 환경 변수 `OTTER_TG_BASE` 로 바꿔 빌드하고, 곧바로 `git checkout` 으로 되돌린다.
- 샌드박스 안에서는 `~/.bun/bin/omp` 를 실행하지 못한다. `m4/v/omp19` 를 쓴다. 시험용 홈의 PATH 는 `.zshrc` 에 적는다.
- 시험 코드에서도 `ps` 를 부르면 `check-seams.sh` 가 막는다. `otter_shared_platform` 의 `process.alive` 를 쓴다.
- e2e 에서 오류 응답을 흉내 낼 때는 `X-Error-Code` 헤더를 준다. 없으면 화면이 카탈로그의 문구 대신 본문을 보인다.
- **전체 검증**은 `/private/tmp/otter-holt/full.sh` 를 새 탭에서 돌린다. 약 40분 걸리고 결과는 `full/sum.txt` 와 `e2efull/log` 다. 게이트만은 `bash /private/tmp/otter-tcn/gates.sh` 이고 `FAIL` 줄이 없어야 한다.
- 지난 전량에서 `todo-tab:115` 와 `unslop2:223` 이 재시도로 통과했다. 따로 10번씩 돌리면 모두 통과한다.
- **릴리즈**: main 체크아웃에서 `--no-ff` 병합 → `release:` 커밋(CHANGELOG 의 절, `rust/Cargo.toml`, `cargo update --workspace --offline`) → push → main 의 verify·e2e 통과(약 30분) → 가벼운 태그 `vX.Y.Z` push → release 작업(약 27분). 이 PC 에는 `otterminal backup` 뒤에 `otterminal update --install` 과 `otterminal start` 로 설치한다. 안내에 나오는 `stop --all` 은 탭을 잃으므로 쓰지 않는다.

### 두 번째 세션이 코드에서 확인한 것

- **알림의 길**: 데몬이 판정하고(`toolhub/src/tool.rs`), 서버의 `hub/src/attn.rs` 가 거울로 받아 `on_attention` 에서 `tool_attention` 을 방송하고 `observe_attention` 으로 텔레그램에 넘긴다. 텔레그램 글은 `telegram/src/bridge.rs` 의 `alarm` 이 만든다. 단추는 `read_keyboard`, 이어서 대화는 `bridge/talk` 에 있다.
- **질문인지 권한인지**: `hub/src/alarmkind.rs` 의 `waiting_kind` 가 기다리는 도구의 이름으로 가른다(`agentadapter::is_ask_tool`). 활동 상태에는 도구 이름과 글(`detail`)만 있다. 선택지가 어디까지 오는지는 보지 않았다.
- **에이전트에 글을 건네는 길**: `httpapi/src/inbox.rs`. 연결된 에이전트에게 프롬프트로 건넨다. 열려 있는 질문 창에 답을 넣는 길이 아니다.
- `done`·`waiting` 이 아닌 이름의 신호는 데몬이 언제나 알림으로 세운다(`agentturn.rs` `allow_signal`).
- **아직 고치지 않은 한계**: 서버는 바뀐 파일을 앞에서 256개까지만 살핀다(`git/store/src/mark.rs` `WORKTREE_STAMP_MAX`). 257번째부터는 내용만 또 바뀌면 열어 둔 Diff 와 목록에 알리지 않는다. 코드를 읽고 안 것이고 재현하지는 않았다. 사용자에게 채팅으로 알리지 않았다. 고칠지 묻는다.
- 결정 색인은 `cargo run -q --locked --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions` 로 만들고 `scripts/check-decisions.sh` 로 본다. `RUSTUP_TOOLCHAIN` 은 `rust/rust-toolchain.toml` 의 판으로 준다.
- 부팅 JS 는 ko 1,145,033 B 다. 상한까지 6,467 B 남았다.
- 앞 세션과 사용자가 나눈 채팅은 `~/.claude/projects/-Users-dykim-personal-otterminal-uxqa-term/` 의 세션 기록에서 찾을 수 있다.

## 7. 이 일 밖에 남은 것

- 진짜 봇으로 에이전트 홈을 열고 닫는 시험(V-TAH-15)은 아무도 하지 않았다. 사용자가 스위치를 켜고 눌러 보기로 했다. 이상하다는 말이 오면 먼저 본다.
- 문서와 코드의 어긋남: `docs/external/getting-started.md` 와 `features.md` 는 bash 훅을 `BASH_ENV` 로 건다고 적었지만 코드는 `--rcfile` 을 쓴다(FR-HPR-7). 사용자에게 터미널로만 알렸다. 고칠지 채팅으로 묻는다.
- 되돌리기용 백업: `/private/tmp/otter-holt/rollback`(v2.1.4)과 `/private/tmp/otter-midchat/rollback`(v2.1.3). 비밀 값이 있을 수 있다. 지우기 전에 사용자에게 확인한다.
- `/Applications/Otterminal.app` 은 바꾸지 않았다. 사용자에게 알렸다.
