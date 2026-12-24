# Run 과 이슈 트리 삭제 — 인계 문서

## 착수 블록 — 이번 세션이 할 일

`RUN_REMOVAL_SRS.md` 가 요구와 결정의 원본이다. 먼저 읽는다. 그 §6 의 순서에서 **1(화면) · 2(명령과 안내) · 3(서버)은 끝났다. 4(채팅 데몬)부터 이어 간다.** 사용자가 2026-12-24 에 편의성 조사(`ADE_CONVENIENCE_HANDOFF.md`)를 다음 세션의 일로 정했으므로, 그 일 다음에 한다.

사용자가 2026-12-24 에 AskUserQuestion 으로 직접 고른 것:

- Run 도 이슈 트리와 함께 지운다(권장안은 Run 을 남기는 것이었다).
- `otterctl issue` 와 `issuefile` 을 지운다.
- 옛 기록은 서버가 시작할 때 지운다. 범위는 `runs.json` 과 백업 세대(`runs.json.bak.<번호>`) 모두다. 되돌릴 수 없음을 알리고 확인받았다.

허락되지 않은 것: push, 운영 인스턴스(:58146) 반영, 사용자의 탭과 데이터(`~/.otterminal`)를 건드리는 일, GitHub 이슈를 고치거나 닫는 일. 지우는 코드는 임시 홈에서만 시험한다.

진행 여부는 묻지 않고 이어 간다. 묶음마다 시험을 먼저 고쳐 실패를 확인하고, 끝나면 `make gates` 뒤 커밋한다.

## 어디까지 왔나

- `e1ce9fee` SRS 와 결정 색인.
- 그다음 커밋: 묶음 1(화면). Run 화면 · 탭 · 작업 패널 구역 · 팔레트 구역 · 단축키 · issue-tree 설정 · 그룹의 트리 표지를 지웠다. `style-runs.css` 는 `style-bg.css` 가 됐다. 세션 이어가기의 결과 알림은 `core/session-resume.js` 로 옮겼다(`resume.*` 문구). 저장된 Run 탭은 `layout-tree.js` 의 `clean()` 이 거른다. 시험은 `web/js/test/run-removal.test.mjs` 다.
- 화면 묶음의 남은 e2e 를 고쳤고 모두 통과했다. `screens-run-chat` 은 `screens-chat` 이 됐다.
- 별도 수정: 활성 탭이 대화 탭인 채로 새로고침하면 첫 `render()` 가 예외로 끝나 단축키와 채널 구독이 서지 않던 결함(`79a4f00c` 부터 있었다)을 고쳤다. 시험은 `screens-chat` 의 TC-LZ9-3 이다.
- 묶음 2(명령과 안내). 훅은 `POST /api/tools/session` 으로 `{toolId, agent, sessionId}` 만 보낸다. 그래서 Run 멤버의 맥락 관측(`/api/runs/context`)은 이제 아무도 보내지 않는다.
- 묶음 3(서버). 무엇을 어디로 옮겼는지는 SRS §8 에 있다. 끝난 도구의 기록 정리가 Run 수거 루프 안에 있어 `tool_prune.rs` 로 살렸다(FR-RIR-46).

## 남은 일

### 라. 묶음 4 — 채팅 데몬

`daemon/chatsock` 의 `tree` · `join_tree_rooms` · `trees`, `chatwire` 의 `OP_TREE` · `TreeArgs`. `OP_RECORD` 와 `OP_ADOPT` 는 서버에서 `runs_tree_room.rs` 만 부르는 것을 봤다. 데몬 안에 다른 쓰는 곳이 없으면 지운다. 앞 판의 인계 상태(`SockCarry`)를 읽을 수 있어야 한다.

### 마. 묶음 5 — 데몬과 옛 데이터

`daemon/boot`(109, 235)의 `headless_tool_ids` 와 `shared/runfile` 을 지운다. `set_owned_tools` 가 다른 데 쓰이는지 본다. 돌던 헤드리스 도구가 백그라운드로 남는지 확인한다(FR-RIR-54). `runs.json` 삭제는 서버 시작에 둔다(FR-RIR-50~52). `ctl` 의 `homelayout.rs` · `help.rs` · 롤백 목록(`gui/src/form.rs`) · 골든, `getting-started.md` 의 홈 표를 맞춘다.

### 바. 묶음 6 — 문서와 마무리

- 묶음 3에서 남긴 것: `architecture.md` 는 폴더 표만 고쳤다. 본문의 Run 절(563행부터)과 `apierr` 의 `Runs` 설명이 남았다. `api.md` 는 고쳤다. `domain/worktree` 의 `main_root` · `current_branch` · `git_runner` · `with_lock_wait` 는 crate 밖에서 부르지 않는다. crate 안에서 쓰는지 보고 정한다. `window_for_model` · `widen_window` 는 요구(FR-RIR-40)대로 옮겼지만 부르는 곳이 없다. 지울지 사용자에게 묻는다. 앞 판이 깐 `agent-hooks/omp-member.yml` 은 지우는 코드를 두지 않아 디스크에 남을 수 있다.
- 외부 문서: `agent-orchestration.md` · `commands.md` · `api.md` · `getting-started.md`, 설명서 `02-screen.md` · `06-agents.md`(화면 사진 `06-runs` 포함), `README.md`, `CHANGELOG`. `features.md` 와 `shortcuts.md` 는 묶음 1에서 고쳤다.
- SRS: 문서를 통째로 폐기하지 않는다(D-RIR-6). Run 만 다룬 것(`RUN_*` · `ACTIVITY_RUNS_REFRESH` · `SLOT_RUN_VIEW` · `ORCHESTRATION_V2`)은 살아 있는 요구(식별자 · 맥락 정책 · 헤드리스 도구)가 있는지 보고 상태를 정한다. `TODO_CORE_SRS` 의 제목 · FR-TDO-51 · FR-TDO-61 을 고친다. `ISSUE_TREE_CHAT_PROGRESS.md` 의 「격리 실측 방법」 은 남긴다.
- `shared/runwait` 은 `ACTIVITY_WAIT_*` 만 남는다. 이름을 바꿀지 정한다.
- 전체 Rust 시험, 프론트 시험, `make gates`, `make lint`. SRS 상태를 고치고 이 문서를 archive 로 옮긴다.

## 이 세션이 값을 치르고 안 것

- `make -k gates` 는 레시피 하나라 첫 실패에서 멈춘다. 뒤의 게이트를 한 번에 보려면 `Makefile` 의 `gates` 에서 `scripts/` · `node` 줄만 뽑아 따로 돌린다(약 45초).
- 프론트 단위 시험은 `npm run unit --silent` 다. `node --test <폴더>` 는 폴더를 시험 파일로 읽어 실패한다.
- Serena 의 `replace_content`(regex)는 DOTALL · MULTILINE 이다. 여러 줄을 지울 때 시작과 끝만 적으면 되고, 여러 곳에 걸리면 거절한다. 프로젝트 `otterminal` 을 먼저 활성화한다.
- 등록부가 지운 파일을 가리키면 게이트가 막는다: `check-spacing.mjs` 예외 표, `PERFORMANCE_BUDGET.md`, `E2E_QUARANTINE.md`, `check-code-refs.mjs`.
- 이 PC 의 `runs.json` 은 비어 있고, 백업 셋에 이슈 트리 Run 이 1건씩 있다. `~/.otterminal/worktrees` 의 폴더 13개는 모두 비어 있다. 읽기만 했다.
- 앞 인계 문서 `AGENT_INTERRUPT_HANDOFF.md` 의 「값을 치르고 안 것」 과 「변하지 않는 규약」 이 그대로 유효하다. 먼저 읽는다.
- 폴링은 쓰지 않는다(사용자 지적, 2026-12-24).
- 도구 셸의 PATH 앞에 `~/.rustup/toolchains/1.96.0-aarch64-apple-darwin/bin` 을 넣는다. 전체 Rust 시험은 약 7분, `make gates` 는 1~6분이다. 공용 crate 를 지운 뒤에는 OS 별로 다시 컴파일해 20분을 넘었다.
- 지금 도는 운영 인스턴스는 옛 판이라 `otterctl todo` 가 없다. migration 의 8b 는 실패해도 된다.

- `testdata/*.golden` 은 이름을 바꾸기 전의 이름으로 적혀 있고, 시험이 읽을 때 지금 이름으로 바꾼다. 시험 출력으로 통째로 덮어쓰지 말고 바뀐 블록만 고친다.
- 활동 패널의 구역은 이제 둘(에이전트 · 백그라운드)이다.
- e2e 는 고친 29개 파일에 약 6분이다. 도는 동안 Rust 를 읽고 고쳐도 된다(바이너리는 처음에 한 번 빌드한다).

## 변하지 않는 규약

- Spec → Test → Code. 새 주석을 쓰지 않는다. 커밋에 AI 서명을 넣지 않는다. 커밋 전에 `make gates`. 결정을 고치면 색인을 다시 만든다. e2e 전량은 사용자가 말하지 않으면 돌리지 않는다.
- 맥락이 기준(50%)쯤 되면 `/otterminal:migration` 으로 넘긴다.

이 일과 별개로 남은 것: 텔레그램 실측, V-CMK-9(세 OS 의 Chrome), push 와 운영 반영.
