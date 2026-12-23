# Run 과 이슈 트리 삭제 — 인계 문서

## 착수 블록 — 이번 세션이 할 일

`RUN_REMOVAL_SRS.md` 가 요구와 결정의 원본이다. 먼저 읽는다. 그 §6 의 순서에서 **1(화면)은 끝났다. 2(명령과 안내)부터 이어 간다.**

사용자가 2026-12-24 에 AskUserQuestion 으로 직접 고른 것:

- Run 도 이슈 트리와 함께 지운다(권장안은 Run 을 남기는 것이었다).
- `otterctl issue` 와 `issuefile` 을 지운다.
- 옛 기록은 서버가 시작할 때 지운다. 범위는 `runs.json` 과 백업 세대(`runs.json.bak.<번호>`) 모두다. 되돌릴 수 없음을 알리고 확인받았다.

허락되지 않은 것: push, 운영 인스턴스(:58146) 반영, 사용자의 탭과 데이터(`~/.otterminal`)를 건드리는 일, GitHub 이슈를 고치거나 닫는 일. 지우는 코드는 임시 홈에서만 시험한다.

진행 여부는 묻지 않고 이어 간다. 묶음마다 시험을 먼저 고쳐 실패를 확인하고, 끝나면 `make gates` 뒤 커밋한다.

## 어디까지 왔나

- `e1ce9fee` SRS 와 결정 색인.
- 그다음 커밋: 묶음 1(화면). Run 화면 · 탭 · 작업 패널 구역 · 팔레트 구역 · 단축키 · issue-tree 설정 · 그룹의 트리 표지를 지웠다. `style-runs.css` 는 `style-bg.css` 가 됐다. 세션 이어가기의 결과 알림은 `core/session-resume.js` 로 옮겼다(`resume.*` 문구). 저장된 Run 탭은 `layout-tree.js` 의 `clean()` 이 거른다. 시험은 `web/js/test/run-removal.test.mjs` 다.
- 프론트 단위 시험은 통과했다. **e2e 는 돌리지 않았다.**

## 남은 일

### 가. 화면 묶음의 남은 e2e (지금 깨져 있다)

Run 만 재던 아홉 파일은 지웠다. 아래는 다른 것을 함께 재는 파일이라 Run 부분만 걷어야 한다. 고친 파일만 골라 돌린다. 전량은 돌리지 않는다.

`bg-kill`(328~372 멤버 행) · `editor-tab`(585) · `git-worktrees`(117~206, 소유 `run` → `outside`) · `kit-components`(217) · `migration-settings`(issue-tree 두 설정) · `panel-shortcuts`(26) · `panel-template`(148~210) · `perf-chat-handover`(76) · `perf-screen-life-apply`(88) · `screens-run-chat`(Run 부분) · `skill-contract`(16, 355~840) · `small-traffic`(SMT4) · `steady-traffic`(36~48) · `tab-names`(227) · `ui-layout-defaults`(210) · `ui-polish`(74) · `uiux-sweep-fix`(268~) · `unslop2`(158~226) · `ux-audit-fix`(634~) · `window-groups`(161 `si-group-tree`) · `session-resume`(14 `/api/runs/context` → `/api/tools/session`) · `fixtures`(969 주석) · `remote-close-focus`(7 주석). `scripts/shots/manual.spec.ts`(139, 310)와 `e2e/shard-timings.json` 도 본다.

### 나. 묶음 2 — 명령과 안내 (`helper/runtimebin`, `shared/runtime`)

- 지운다: `otterctl/run.rs` · `issue.rs` · `runhttp.rs`(`status.rs` 의 `member_tool_id` 가 `run_get_within` 을 쓴다. `--member` 와 함께 없어진다), `helptext.rs` 의 해당 부분, `budgets.rs` 의 `PREAMBLE_WAIT` · `EXIT_SETTLE` 쪽, `order.rs` 의 `new-group --tree`, `http.rs` 의 `run_id`.
- 훅의 보고: `otterctl/hooks.rs` 의 두 곳(약 165~190, 300~340)이 `RUNS_CONTEXT` 로 보낸다. `POST /api/tools/session` 으로 바꾸고 `{toolId, agent, sessionId}` 만 보낸다. 전사본 크기 · 토큰을 읽는 코드는 Run 에만 쓰였다. **서버 종단을 같은 묶음에서 더한다**(GET `/api/tools/session` 은 이미 있다. 처리기는 `note_session` 을 부른다).
- 안내문: `hooks.rs` 의 `AGENT_CONTEXT_TEXT`(266), `assets/agentmemory/CLAUDE.md`(83~84), `assets/agentplugin/commands/migration.md`(조율 8a · 멤버 갈래 · 이슈 트리 언급), `assets.rs`(22)의 `issue-tree.md`. 앞 판이 깐 `issue-tree.md` 가 설치 뒤 지워지는지 시험한다.
- 골든: `runtimebin/testdata` 의 `argparse.golden` · `helper_scenarios.jsonl` · `httpexit.golden` · `httpresult.golden`.

### 다. 묶음 3 — 서버 (`webserver/httpapi`, `domain/run`, `apierr`, `gitapi`)

먼저 옮기고 나서 지운다. `domain/run` 과 `runs*.rs` 안에 살려야 할 것이 있다.

| 살릴 것 | 지금 자리 | 쓰는 곳 |
|---|---|---|
| `ContextPolicy` · `LEVEL_*` · `window_for_model` · `widen_window` | `domain/run/src/context.rs` | `usage.rs` · `subagents.rs` · `settings.rs` · `deps.rs` · `domain/claudeacct/src/view.rs` |
| `run_sync` · `Rt` · `block` · `extra1` · `RunFail` | `runs.rs` | `todos_api.rs` · `sessions_api.rs` (`RunFail` 은 Run 밖에서 쓰는지 다시 본다) |
| `RecoverTarget` · `recover_static` · `recover_dynamic` · `recover_one` · `shell_state` · `agent_config_dirs` · `RunAux` 의 probe · dirs · holds | `runs_recover.rs` | `sessions_api.rs`. `resume_line` 의 셋째 인자는 `!t.coord` 이고 보통 탭은 `coord: true`, 곧 `false` 다. 그 값을 지킨다 |
| `tab_id_of_tool` · `retarget_todo_tabs` · `edit_workspace` | `runs_marks.rs` | `todos_api.rs` |
| `api_tools_headless` · `create_headless_tool` | `runs_headless.rs` | `otterctl detach --run` |

걷어 낼 접점: `status.rs`(`quiescence_allowed` 는 멤버가 없으면 늘 참이다 · 상태의 `member`) · `whoami.rs` · `attention.rs`(백그라운드 행, `reconcile_member_tab`) · `toolio.rs`(340 `record_run_message`) · `usage.rs`(`transcript_context` · `observe_usage_context`) · `migration_advice.rs`(트리 설정, `ADVICE_SKIP` 갈래) · `state_topics.rs`(`runs` · `run:<id>`) · `chat_api.rs`(324) · `todos_api.rs` 와 `sessions_api.rs` 의 `run_member_tools` 예외 · `cmd/otterminal/src/serve`(저장소 · 수거 · `sync_tree_rooms`) · `apipath` 의 `RUNS_*` · `apierr` 의 분류와 목록 · `web` 의 `why.run_*` 문구 · `gitapi/src/worktree.rs` 의 `OWNER_RUN` 과 Run 용 worktree 관리자 · `shared/workspace` 의 `runmarks.rs`(Todo 탭 함수는 살린다) · `run_id` · `owner_run_id` · `WsGroupTree` · `scripts/check-server-driven.sh`(44).

### 라. 묶음 4 — 채팅 데몬

`daemon/chatsock` 의 `tree` · `join_tree_rooms` · `trees`, `chatwire` 의 `OP_TREE` · `TreeArgs`. `OP_RECORD` 와 `OP_ADOPT` 는 서버에서 `runs_tree_room.rs` 만 부르는 것을 봤다. 데몬 안에 다른 쓰는 곳이 없으면 지운다. 앞 판의 인계 상태(`SockCarry`)를 읽을 수 있어야 한다.

### 마. 묶음 5 — 데몬과 옛 데이터

`daemon/boot`(109, 235)의 `headless_tool_ids` 와 `shared/runfile` 을 지운다. `set_owned_tools` 가 다른 데 쓰이는지 본다. 돌던 헤드리스 도구가 백그라운드로 남는지 확인한다(FR-RIR-54). `runs.json` 삭제는 서버 시작에 둔다(FR-RIR-50~52). `ctl` 의 `homelayout.rs` · `help.rs` · 롤백 목록(`gui/src/form.rs`) · 골든, `getting-started.md` 의 홈 표를 맞춘다.

### 바. 묶음 6 — 문서와 마무리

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
- 도구 셸의 PATH 앞에 `~/.rustup/toolchains/1.96.0-aarch64-apple-darwin/bin` 을 넣는다. 전체 Rust 시험은 약 7분, `make gates` 는 1~6분이다.
- 지금 도는 운영 인스턴스는 옛 판이라 `otterctl todo` 가 없다. migration 의 8b 는 실패해도 된다.

## 변하지 않는 규약

- Spec → Test → Code. 새 주석을 쓰지 않는다. 커밋에 AI 서명을 넣지 않는다. 커밋 전에 `make gates`. 결정을 고치면 색인을 다시 만든다. e2e 전량은 사용자가 말하지 않으면 돌리지 않는다.
- 맥락이 기준(50%)쯤 되면 `/otterminal:migration` 으로 넘긴다.

이 일과 별개로 남은 것: 텔레그램 실측, V-CMK-9(세 OS 의 Chrome), push 와 운영 반영.
