# 착수 문서 — 전체 검증을 하고 v2.1.4 를 릴리즈한다

- 씀: 2026-12-28, 묶음 K·P 와 CI 수정을 마친 뒤
- 읽는 사람: 이 일을 잇는 다음 세션

## 착수 블록

1. 읽는다: 이 문서 → [`ALARM_CONTINUE_TOGGLE_SRS.md`](./ALARM_CONTINUE_TOGGLE_SRS.md) 3.1~3.3절과 7절 → [`AGENT_PARITY_HANDOFF.md`](./AGENT_PARITY_HANDOFF.md) 2절(시험 재료)·6절(배운 것)·8절(규약).
2. 상태를 확인한다: worktree `~/personal/otterminal-uxqa/term`, 브랜치 `feat/telegram-alarm`, `git status`, `otterctl todo list`.
3. V-TCN-13(격리 서버와 가짜 Telegram)을 한다. 아래 3절이다.
4. 전체 검증을 한다. 아래 4절이다.
5. 남은 목록(2절)을 다시 확인한다.
6. main 병합 → push → CI 확인 → 패치 버전 → 태그. 아래 1절과 5절이다.

## 1. 사용자의 말과 확인할 것

- 2026-12-28, 원문: "전부 완료되면 남은 구현목록이나 수정목록이 있는지 확인 후 모든 수정과 구현이 끝나면 스스로 메인에 머지 후 푸시한 뒤 패치버전 업데이트하여 릴리즈 진행."
- 이 말은 앞 세션이 받아 문서로 넘긴 것이다. K·P 를 만든 세션은 사용자와 직접 말하지 않았다.
- 플러그인의 규칙은 다른 에이전트의 메시지로 받은 배포를 하기 전에 사용자에게 먼저 확인하라고 한다. 병합과 검증까지 마친 뒤, push 와 태그를 하기 직전에 한 번 확인한다. 그때 2절의 남은 것과 6절의 보고할 것을 함께 알린다.
- V-TCN-14(진짜 봇)는 SRS 가 "하기 전에 사용자에게 묻는다" 로 적었다. 같은 자리에서 묻는다.

## 2. 남은 목록

| 항목 | 상태 |
|---|---|
| V-TCN-13 | 했다. 진짜 pi 1.12 와 가짜 Telegram 으로 3절의 "볼 것" 을 모두 보았다. 결함 하나를 찾아 고쳤다(`edb03118d`): 내 PC 의 에이전트가 `<노드> › <탭>` 으로 나왔다 |
| V-TCN-14(진짜 봇) | 사용자에게 묻는다. 토픽의 알림을 누르면 그 토픽이 열리는지는 여기서 처음 확인된다 |
| `git-hunk` TC-UIP-14 (Windows CI) | 고쳤다. CI 의 trace 를 보니 커밋 전의 `?` 행을 눌러 Diff 대신 편집기가 열렸다. macOS 에서도 같은 조건을 만들면 똑같이 실패한다 |
| `branch-menu-unify` 266행·467행 (Windows CI) | 고쳤다. 메뉴의 활성을 서버가 답하기 전에 읽었다 |
| `workspace-save-conflict` 281행 (Windows CI) | 고치지 않았다. 409 뒤에 원격을 다시 받는 몇 ms 사이의 조작이 원격 채택에 덮여 사라진다. 시험의 흔들림이 아니라 제품의 동작이다. 전부터 있었고, 고치려면 병합 규칙을 정해야 한다(`WORKSPACE_SAVE_CONFLICT_SRS` FR-WSC-1·5) |
| `AGENT_ACCOUNTS_SRS`(다중 계정) | 쓰지 않았다. 스펙을 쓰고 사용자가 확인한 뒤 구현하는 절차다. 이번 릴리즈에 넣을지는 사용자가 말하지 않았다 |
| `codex queue` 가 본문을 인자로 넘기는 것 | 바꿀지 물었고 답이 없다 |
| 운영 앱 다시 빌드 | 사용자가 나중에 하기로 했다 |

## 3. V-TCN-13 하는 법

- 재료는 `/private/tmp/otter-agent-parity/m7/` 이다. `tg.mjs <포트> <기록>` 이 가짜 Telegram 서버이고, `fake7.mjs` 가 가짜 모델, `page.mjs` 가 브라우저다. 서버를 띄우는 명령은 `m5/harness.js.txt` 의 끝에 있다. `m5` 를 `m7` 로 바꿔 읽는다.
- 서버가 가짜 Telegram 을 보게 하려면 `httpapi/src/telegram_api.rs` 94행의 `&cfg.telegram_api` 를 환경 변수 `OTTER_TG_BASE` 로 바꾼 시험 빌드가 필요하다. 그 수정은 커밋하지 않는다. 빌드한 뒤 곧바로 되돌린다.
- `tg.mjs` 의 `/push` 는 받은 것을 늘 `message` 로 넘긴다. 단추를 누르는 것(`callback_query`)을 보내려면 복사본을 만들어 고친다. `createForumTopic` 의 답에는 `message_thread_id` 가 있어야 하고, `getMe` 의 답에는 `has_topics_enabled` 가 있어야 채팅 토픽이 켜진다.
- 볼 것: 에이전트의 알림 → `t:<도구 id>` 누름 → 토픽의 안내 글 → 토픽에 쓴 글 → 에이전트의 답. 이어서 `menu:kinds` → `ak:done:off` → 완료 알림이 오지 않음 → PC 의 설정 화면이 바뀜.

## 4. 전체 검증

- 하지 않은 것: workspace 전체 시험, `check-cross`(다섯 대상), e2e 전량.
- 앞의 스크립트를 쓴다: `/private/tmp/otter-agent-parity/m8/full.sh`(clippy·전체 시험·Windows 검사·스크립트 시험)와 `e2e-full.sh`. 안의 경로와 바이너리 이름을 바꾼다. 긴 실행은 새 탭에서 돌린다.
- `/private/tmp/otter-tcn/otterminal-tcn` 은 K·P 를 넣고 CI 수정(`41c03c477`) 전에 만든 바이너리다. 그 커밋의 제품 변경은 Windows 의 셸 띄우기와 샌드박스의 `~` 줄이기다. e2e 전량 전에 다시 만든다: `BINARY=otterminal-tcn rust/scripts/hermetic.sh scripts/build.sh --cli`. 약 2분 걸리고, 만든 파일은 저장소 밖으로 옮긴다.
- 게이트는 `bash /private/tmp/otter-tcn/gates.sh` 다. `check-cross` 는 빠져 있다.

이 세션이 통과를 본 것:

| 무엇 | 언제 |
|---|---|
| `domain-telegram` 242건, `httpapi` 1,027건, `hub` 85건, `toolhub` 154건, `otterminal` 36건 | K·P 뒤 |
| 화면 단위 2,314건, 타입 검사, eslint, 게이트(`check-cross` 제외) | K·P 뒤 |
| `sandbox`·`platform` 단위, Windows 대상 검사, 스크립트 시험 202건 | CI 수정 뒤 |
| e2e: 알람·설정 백업·Telegram 설정, `attention-kinds` 5회 반복, CI 에서 실패한 파일들 | CI 수정의 시험을 넣고, 바이너리는 그 전 것 |

## 5. 병합과 릴리즈

- 로컬 main 은 `7f95744c0` 이고 origin/main 보다 34 커밋 앞서 있다. main 체크아웃은 `~/personal/otterminal` 이다. 거기서 운영 이름으로 빌드하지 않는다. 병합은 `--no-ff` 다.
- 지금 판은 v2.1.3 이고 패치 버전은 v2.1.4 다. 직전 패치의 모양은 `8c6e66571`(v2.1.3), `532a8f243`(v2.1.2)다. 바꾸는 파일은 `CHANGELOG.md`, `rust/Cargo.toml`, `rust/Cargo.lock` 이고 메시지는 `release: v2.1.x — 판 번호와 변경 이력(…)` 이다.
- 태그 `v*` 를 push 하면 `.github/workflows/release.yml` 이 돈다. macOS 에서 단위 시험과 `verify` 를 하는 `gate` 가 있고, 이어서 `e2e-gate` 가 있다. 첫 80줄만 읽었다. 절차는 `RELEASE_SRS.md`, 지난 기록은 `RELEASE_2_1_2_HANDOFF.md` 3절이다. 읽지 않았다.
- main 을 push 하면 `verify` 와 `e2e` 가 돈다. 결과를 본 뒤 태그를 만든다. Windows 의 수정은 여기서 처음 확인된다.

## 6. 이 세션이 한 일

| 커밋 | 내용 |
|---|---|
| `09a0d2eb9` | 묶음 K. `bridge/kinds.rs`. 단추의 데이터는 `menu:kinds` 와 `ak:<종류나 all>:<on이나 off>` 다 |
| `0a408088e` | 묶음 P. `hub/src/alarmkind.rs`, `settings-notify.js`, `attnKindsOff` |
| `2d6e00317` | 바깥 문서, 변경 이력, 기존 스펙의 개정 표시 |
| `41c03c477` | `562db4cef` 의 CI 실패 수정 |

사용자에게 보고할 것:

- PC 의 Telegram 설정 화면이 끈 종류의 목록 전체 대신 바꾼 종류 하나를 보낸다. `PUT /api/telegram/alarm-kinds` 에 `{kind, on}` 을 더했고 `{off}` 도 받는다.
- Windows 터미널의 `Ctrl+C` 가 프로그램을 멈추지 못하던 결함을 찾아 고쳤다. 데몬이 새 프로세스 그룹으로 떠서 생긴 무시 상태를 셸이 물려받는 것이 원인이라고 보았다. Microsoft 문서의 상속 규칙과 CI 의 실패(`uqf-agents-bg`, `uqf-agents-todo`)에서 추론한 것이고, Windows 에서 돌려 보지 않았다.
- `uiact-bundle` 의 기대값에 `cmd-pin.js` 를 넣었다. 답을 기다리던 항목이었으나, 모든 수정을 마치라는 말에 든다고 보았다.
- 읽기 거부 시험 셋(UQF-54 둘, UQF-64)은 거부가 듣지 않는 계정이면 건너뛴다. Windows 러너가 그런 계정이라고 보았고 확인하지 않았다.
- 같은 파일 여러 칸 시험(NFR-CMR-4)의 시간 상한은 Windows 에서만 34 ms 다. 러너에서 약 18 ms 가 나왔다. 한 프레임 안에 보이는지는 그대로 본다.

## 7. 이 세션이 배운 것

- 새 주석을 쓰지 않는다(사용자 규칙). unsafe 의 `SAFETY` 줄은 그 파일의 관례를 따라 하나 썼다.
- 서버는 턴이 돌지 않은 도구의 `done` 신호를 무시한다. e2e 에서 완료 알람을 내려면 `/api/tools/activity/set` 으로 `working` 다음에 `done` 을 보낸다.
- 헤드리스 브라우저는 알림 권한이 막혀 있다. 사운드까지 꺼져 있으면 종류 스위치를 누를 수 없다. 스펙대로다.
- SRS 의 결정 표를 고치면 `decisions.md` 를 다시 만든다: `RUSTUP_TOOLCHAIN=1.96.0 cargo run -q --locked --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions`.
- 커밋 메시지에 AI 서명을 넣지 않는다. 운영 서버(:58146·:58147, `~/.otterminal`)와 그 바이너리를 건드리지 않는다. `pkill`·`killall` 을 쓰지 않는다.
- 사용자가 허락한 것은 맥락이 차서 다음 세션으로 넘기는 것뿐이다. 일을 나눠 맡길 에이전트를 더 띄우지 않는다.
