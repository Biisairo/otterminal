# 착수 문서 — 채팅·텔레그램 글을 턴 도중에 넣고 v2.1.4 를 릴리즈한다

- 씀: 2026-12-28, V-TCN-13 과 전체 검증을 마친 뒤
- 읽는 사람: 이 일을 잇는 다음 세션

## 착수 블록

1. 읽는다: 이 문서 → [`AGENT_PROMPT_SUBMIT_SRS.md`](./AGENT_PROMPT_SUBMIT_SRS.md) 2절의 실측 표(P-4·5·8·11·20~26), FR-PSM-13~39, D-PSM-4·14~17, 7절 → [`AGENT_PARITY_HANDOFF.md`](./AGENT_PARITY_HANDOFF.md) 6절(배운 것)·8절(규약).
2. 상태를 확인한다: worktree `~/personal/otterminal-uxqa/term`, 브랜치 `feat/telegram-alarm`, `git status`, `otterctl todo list`.
3. 2절의 수정을 한다. 스펙 개정 → 실패하는 시험 → 구현 → 진짜 에이전트로 확인. 스펙의 방향은 사용자가 정했다(1절). 다시 묻지 않는다.
4. 바뀐 곳의 시험과 게이트를 돌린다. 4절이다.
5. 사용자에게 한 번 확인하고 병합 → push → CI 확인 → 버전 → 태그. 5절이다.

## 1. 사용자의 말

모두 2026-12-28 이다. 아래 셋은 이 세션이 채팅으로 직접 받았다.

- "수정할게 하나 더 있네. 채팅이나 텔레그램도 현재 턴 끝난 뒤 답하게 하는게 아니라 말하거나 테스트 중간에 프롬프트 넣는것처럼 되게할 수 있나?"
- 이 세션이 답한 것: 된다. claude·omp·pi 는 도는 명령 하나가 끝나는 대로 들어간다. 글만 쓰는 중이면 턴 끝에, codex 는 지금처럼 턴 끝에 받는다. claude 에서는 도중에 넣은 글이 사용자가 친 말이 아니라 플러그인이 보낸 글로 들어간다. 승인으로 인정되는지는 재지 않았다. v2.1.4 에 넣을지 물었다.
- "사용자입력과 넣어지는 글을 구분하지말고 그냥 넣는걸로 수정하자. 필요가없는거같아"
- 이 세션이 채팅에 적은 이해: 채팅·텔레그램 글도 에이전트 메시지와 같은 길로 턴 도중에 넣는다. 승인으로 인정되는지에 따라 길을 나누지 않는다. `[otterminal 채팅]` 머리 줄은 남긴다. 쉬고 있을 때의 방식과 codex 는 그대로다. v2.1.4 에 넣고, 릴리즈는 병합·push 직전에 한 번 확인받는다. 사용자는 이 글에 아직 답하지 않았다.

앞 세션이 문서로 넘긴 말(이 세션이 직접 들은 것이 아니다): "전부 완료되면 남은 구현목록이나 수정목록이 있는지 확인 후 모든 수정과 구현이 끝나면 스스로 메인에 머지 후 푸시한 뒤 패치버전 업데이트하여 릴리즈 진행."

병합·push·태그를 해도 되는지는 이 세션이 터미널과 채팅에서 물었고, 답을 받지 못한 채 위의 수정 요청을 받았다. 진짜 봇 시험(V-TCN-14)을 릴리즈 뒤 운영 앱을 다시 빌드할 때로 미루자는 제안에도 답이 없다.

사용자의 개인채팅 방은 이 세션의 탭과 맺은 것이다. 탭이 닫히면 그 참가자도 사라진다. 사용자에게는 새 탭의 에이전트에게 말을 걸라고 알렸다.

## 2. 할 일 — 사용자 큐의 글도 턴 도중에 건넨다

> **했다 (2026-12-28).** 채팅 글(`1f4dd4451`)에 이어, 사용자가 채팅으로 다시 정한 대로 모든 글을 한 큐로 같은 때에 같은 모양으로 넣고 보낸 이만 표시한다(`73b8598c9` · `851835ce5` · `e70ab955b`, D-PSM-19). 이 절의 "사용자의 말로 올리는 것은 요청에 없다" 와 "할 일·개수 알림은 턴 끝" 은 그 결정으로 바뀌었다. 결과는 `AGENT_PROMPT_SUBMIT_SRS` 5.1절의 V-PSM-12·13 이다. clippy, workspace 시험 5,285건, 화면·스크립트 단위 시험, 게이트, `check-cross` 다섯 대상을 통과했다. e2e 전량은 3,023 통과, 재시도로 통과 1(`todo-tab` 115행), 실패 1(`repo-tab-diff-preview` 218행)이다. 실패는 원래 있던 시험의 경합이라 시험을 고쳤고, 고친 파일을 되풀이해 통과했다. 전량은 다시 돌리지 않았다. 닮은 글자나 제로 폭 문자로 머리 줄을 흉내 내는 것은 막지 않는다(받아들인 위험). 남은 것은 5절이고 사용자의 확인을 기다린다. 아래는 착수할 때의 기록이다.

### 지금의 동작 (코드로 확인했다)

- 큐는 `rust/crates/webserver/httpapi/src/inbox.rs` 의 `Slot` 에 둘이다. `user` 는 채팅·텔레그램에서 온 사용자의 글, `queue` 는 다른 에이전트의 메시지다.
- 턴이 열려 있을 때는 `hand` → `may_enter_turn`(`queue` 가 비지 않아야 참) → `hand_mid`(`queue` 만 싣고 `as_user: false`, `mid: true`)로 간다. `user` 는 `may_deliver`(턴이 닫힘)일 때만 나간다.
- `put_back` 은 `mid` 여도 `user` 를 앞에 되돌린다. `entered` 는 `user` 가 있으면 `told_rooms` 를 비운다.
- claude 쪽은 `rust/crates/shared/runtime/assets/agentmod/hooks/register.ts` 다. `submit` 이 `asUser` 를 먼저 보고 `{text, asUser: true}`, 아니면 `mid` 일 때 `{text, wait: false}` 로 제출한다. `message.mid` 인 글은 `own.offered` 가 들고 있다가 본 대화의 도구가 모두 끝나고 실패가 없을 때 넣는다(FR-PSM-26). 시험은 `shared/runtime/tests/agentmod/register.test.ts` 다.
- omp·pi 쪽은 `rust/crates/shared/agentadapter/assets/agent-ext.mjs` 의 `door` 다(200~215행, 485행). 시험은 `scripts/test/agent-ext.test.mjs` 다.
- 서버의 시험은 `httpapi/src/tests/inbox.rs`·`promptlink.rs`·`codexqueue.rs` 다.

### 주의할 것

- **되알림이 끊길 수 있다.** 채팅에 답하지 않고 턴이 끝나면 한 번 되알리는 기능(FR-PSM-35~39)은, mod 가 `asUser` 로 받은 글의 방 id 와 글 id 만 기억한다. 도중에 넣는 글을 `as_user: false` 로 보내면 기억하지 않는다. 턴의 글에 있는 머리 줄을 그냥 믿게 고치면 안 된다. 다른 에이전트의 글에 든 가짜 머리 줄을 막으려고 넣은 규칙이다(FR-PSM-39 의 보안 개정). omp·pi 의 확장(`watchChats`)과 서버의 `Owed`(codex)도 같은 눈으로 본다.
- 사용자가 구분하지 말라고 한 것은 사용자의 글을 넣는 길이다. 에이전트의 메시지를 사용자의 말로 올리는 것은 요청에 없다.
- 두 큐에 함께 글이 있을 때의 차례(FR-PSM-14), 사용자 중단 뒤에는 넣지 않는 것(FR-PSM-22), 놓친 뒤에는 턴 끝까지 기다리는 것(FR-PSM-27)을 지킨다.
- 할 일 목록이 바뀌었다는 글, 읽지 않은 글의 개수 알림, 이어서 진행하라는 글은 요청에 없다. 지금처럼 턴 끝에 간다.
- codex 는 `codex queue` 가 턴 끝에 넣는다. `turn/steer` 는 사용자가 고르지 않았다(D-AGP-6).
- 고칠 문서: `AGENT_PROMPT_SUBMIT_SRS` FR-PSM-13·14·19·26·35·38·39 와 D-PSM-4·16(새 결정을 더하고 이전/새/이유를 적는다), 결정 색인, `CHANGELOG.md`, 채팅을 설명하는 바깥 문서와 설명서. 에이전트에게 주입하는 메모리는 8 KiB 를 넘지 못한다(전에 8,078 B 였다).

### 진짜 에이전트로 볼 것

- 도구가 도는 중에 채팅을 보내면 그 도구가 끝난 뒤 같은 턴에서 읽고 `chat_send` 로 답하는가.
- 글만 쓰는 턴에 온 글이 `missed` 를 거쳐 턴 끝에 들어가는가.
- 도중에 넣은 글에 답하지 않고 턴이 끝나면 되알림이 한 번 오는가.
- 텔레그램 토픽에 쓴 글도 같은가.
- claude 의 재는 법은 `AGENT_PROMPT_SUBMIT_SRS` 의 V-PSM-8·11 기록에 있다. 사용자의 구독으로 진짜 claude 를 돌리는 시험이다. omp·pi 는 아래 3절의 재료로 가짜 모델을 쓴다.

## 3. 시험 재료

- `/private/tmp/otter-agent-parity/v13/` 이 가장 새것이다. `tg2.mjs <포트> <기록>` 은 토픽과 단추를 아는 가짜 Telegram 이고, `/push` 에 update 를 통째로(`{"message":…}`, `{"callback_query":…}`) 준다. `page2.mjs` 는 터미널 화면과, `opensettings` 파일을 만들면 설정 ▸ Telegram 화면을 열어 스위치 값을 `settings.json` 에 쓴다. `fake7.mjs` 는 가짜 모델이다(`SHELL <명령>` 으로 도구를 돌리게 한다).
- 서버는 `cd /private/tmp/otter-agent-parity/work` 뒤에 `BOX_ENV="OTTERMINAL_HOME=… OTTERMINAL_TOOL_HOME=… OTTERMINAL_NO_UPDATE_CHECK=1 OTTER_TG_BASE=http://127.0.0.1:60931 SHELL=/bin/zsh" scripts/box.sh <홈> <바이너리> start --foreground --port 60920` 으로 띄운다. 홈은 `/private/tmp/otter-agent-parity` 아래여야 한다. 샌드박스가 그 밖의 유닉스 소켓을 막는다. 빈 홈으로 시작한다.
- 가짜 Telegram 을 보려면 시험 빌드가 필요하다. `httpapi/src/telegram_api.rs` 의 `cfg.telegram_api` 세 곳을 환경 변수 `OTTER_TG_BASE` 로 바꿔 빌드하고 곧바로 `git checkout` 으로 되돌린다. 약 1분 30초 걸린다.
- pi 는 `HOME=/private/tmp/otter-agent-parity/h-pi FAKE_KEY=x PATH=<홈>/bin/agent-shims:/private/tmp/otter-agent-parity/m4/v/pi1:$PATH pi --model fake/fake-model` 로 띄운다. 먼저 `otterctl todo auto off` 를 부른다.
- 짝맞춤은 `PUT /api/telegram/token` → `PUT …/enabled` → `POST …/pair` 의 코드를 `/pair <코드>` 로 `/push` → `PUT …/topics` 다.

## 4. 이 세션이 확인한 것

| 무엇 | 결과 |
|---|---|
| V-TCN-13 | 통과. 진짜 pi 1.12, 가짜 모델, 가짜 Telegram |
| clippy, workspace 시험 5,282건, 화면·스크립트 단위 2,516건, 게이트, `check-cross` 다섯 대상 | 통과. `edb03118d` 의 제품 코드 |
| e2e 전량(8묶음) | 3,022건 통과, 4 건너뜀, 재시도로 통과 1(`tab-reopen` 140행), 실패 2 |
| 실패 `TC-CMP-19` | 설정 ▸ 알림이 길어져 전제가 깨졌다. 고쳤고(`5c6c10b44`) 그 파일만 다시 돌렸다 |
| 실패 `uxqa-terminal` FR-UQF-19(136행) | 전량에서는 재시도까지 실패, 단독 반복은 모두 통과. 원인은 보지 않았다. 앞서도 부하에서 한 번 실패한 적이 있다 |

- 스크립트: `/private/tmp/otter-tcn/full.sh`(결과는 `full/sum.txt`), `e2e-full.sh`(결과는 `e2efull/`, `full/exit` 가 생기기를 기다렸다가 돈다. 전량은 약 22분), `gates.sh`. 바이너리는 `/private/tmp/otter-tcn/otterminal-tcn2`(`edb03118d`)다. 제품 코드를 고치면 다시 만든다.
- 이번 수정은 서버, mod, 확장을 건드린다. 바뀐 부분의 시험을 돌리고, 전체는 마지막에 한 번 돌린다(사용자 규칙).

## 5. 병합과 릴리즈

- 로컬 main 은 `7f95744c0` 이고 origin/main 보다 34 커밋 앞서 있다. 원격이 앞선 커밋은 없다. main 체크아웃은 `~/personal/otterminal` 이다. 거기서 운영 이름으로 빌드하지 않는다. 병합은 `--no-ff` 다. `git merge-tree` 로 충돌이 없음을 보았다(`5c6c10b44` 까지).
- main 을 push 하면 `verify` 와 `e2e` 가 돈다. 통과한 뒤 버전 커밋을 만든다. 바꾸는 파일은 `CHANGELOG.md`(`[Unreleased]` 아래에 `## [2.1.4] — <날짜>` 를 넣는다), `rust/Cargo.toml`, `rust/Cargo.lock` 이고, 모양은 `8c6e66571` 이다.
- 태그 `v*` 를 push 하면 `release.yml` 이 돈다. `verify-gate` 와 `e2e-gate` 가 같은 커밋의 두 워크플로가 **성공**하기를 기다린다. 그러므로 버전 커밋도 먼저 main 에 push 해 통과를 본다. `[skip tests]` 로 건너뛰지 않는다. 태그는 주석 없는 태그다.
- 끝난 뒤 `gh release view v2.1.4` 가 초안이 아니고 애셋이 v2.1.3 과 같은 수인지 본다.

## 6. 사용자에게 보고한 것과 남은 것

보고했다: 이름 결함, CI 시험 수정, 저장 충돌, Windows `Ctrl+C` 미확인, claude 의 Telegram 알림에 내용이 실리는 것, 탭 이름의 차이.

보고하지 않은 것(릴리즈 확인을 받을 때 함께 적는다):

- `PUT /api/telegram/alarm-kinds` 가 `{kind, on}` 도 받는다.
- 읽기 거부 시험 셋(UQF-54 둘, UQF-64)은 거부가 듣지 않는 계정이면 건너뛴다. NFR-CMR-4 의 상한은 Windows 에서만 34 ms 다.

남은 것:

| 항목 | 상태 |
|---|---|
| `workspace-save-conflict` 281행 (Windows CI 에서 가끔) | 고치지 않았다. 409 뒤 원격을 다시 받는 몇 ms 사이의 조작이 원격 채택에 덮인다. 제품의 동작이고, 고치려면 병합 규칙을 정해야 한다(`WORKSPACE_SAVE_CONFLICT_SRS` FR-WSC-1·5) |
| V-TCN-14(진짜 봇) | 운영 앱을 다시 빌드할 때 함께 하자고 제안했다 |
| 다중 계정(`AGENT_ACCOUNTS_SRS`) | 릴리즈 뒤에 스펙부터 쓰자고 제안했다. 답이 없다 |
| `codex queue` 가 본문을 인자로 넘기는 것, 운영 앱 다시 빌드 | 사용자의 답을 기다린다 |

## 7. 이 세션이 배운 것

- CI 의 실패는 artifact 부터 받는다: `gh run download <run> -n playwright-report-windows-latest-<샤드>`. trace 의 네트워크 기록과 마지막 화면이 원인을 바로 보였다. 로그만으로는 가를 수 없다던 실패였다.
- 시험의 가짜 상태가 실제 모양과 다르면 결함이 숨는다. 데몬은 `nodes[].fp` 를 12자로 줄여 보내는데 시험은 줄이지 않은 값을 썼다.
- Git 메뉴의 활성은 서버가 답한 뒤에 읽는다. e2e 에서는 `openRowMenu` 를 쓴다.
- 채팅으로 온 말에는 `chat_send` 로 답한다. 스크립트에서는 `tools['mcp__otterminal__chat_send']` 다.
- 새 주석을 쓰지 않는다. 커밋 메시지에 AI 서명을 넣지 않는다. 운영 서버(:58146·:58147, `~/.otterminal`)를 건드리지 않는다. `pkill`·`killall` 을 쓰지 않는다. 다른 에이전트를 더 띄우지 않는다. 맥락이 차서 다음 세션으로 넘기는 것만 허락받았다.
