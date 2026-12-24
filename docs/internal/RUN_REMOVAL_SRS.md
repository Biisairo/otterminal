# SRS: Run 과 이슈 트리 제거 — 여러 에이전트 작업은 Todo 하나로 — IEEE 29148

> **문서 상태**: 승인·구현완료
> **입력**: 2026-12-24 사용자 결정과 `ISSUE_TREE_REMOVAL_HANDOFF.md`

- 요구사항 ID 접두어: `FR-RIR-` · `NFR-RIR-` · `D-RIR-` · `TC-RIR-`

## 1. 개요

### 1.1 목적

사용자 결정(2026-12-24): *"이슈트리는 삭제하고 todo만으로 통일. 세션 이전시는 이동으로 가자."* 이어서 범위를 물었고, 사용자는 Run 도 함께 지우기로 했다.

여러 에이전트에게 일을 나누는 방법을 Todo 의 맡기기(`otterctl todo delegate`) 하나로 남긴다. Run 과 이슈 트리의 명령 · 서버 종단 · 화면 · 기록을 지운다.

### 1.2 범위

- 지운다: `otterctl run` · `otterctl issue` · `/otterminal:issue-tree` · `/api/runs*` · Run 화면 · 트리 채팅방 규칙 · issue-tree 설정 · `runs.json`.
- 옮겨서 살린다: Run 코드 안에 있지만 다른 기능이 쓰는 것(§3.5).
- 범위 밖: Todo 의 동작 변경, 채팅과 텔레그램의 나머지 기능, 사용자 worktree 기능, GitHub 이슈, 운영 인스턴스 반영.

### 1.3 용어

| 용어 | 뜻 |
|---|---|
| Run | 여러 에이전트의 실행 기록. 멤버 · 격리 worktree · 보고 · 승계를 갖는다. 이 문서로 없어진다 |
| 이슈 트리 | 이슈마다 에이전트를 세우던 절차와 그 Run. 이 문서로 없어진다 |
| 맡기기 | Todo 항목 하나를 새 탭의 에이전트에게 시키고 결과를 그 항목으로 받는 일(`TODO_CORE_SRS` §3.4) |
| 백그라운드 도구 | 탭 없이 도는 도구. `otterctl detach --run` 이 만든다 |

## 2. 현재 상태 (조사로 확정한 사실)

- Todo 의 맡기기는 Run 을 쓰지 않는다. 닿는 곳은 하나다. Run 멤버의 Todo 와 세션 기록은 탭이 사라져도 남긴다(`httpapi/src/todos_api.rs` `run_member_tools`).
- Run 을 시작하는 제품 안의 절차는 `/otterminal:issue-tree` 하나다. 나머지는 `otterctl run start` 를 직접 부를 때뿐이다.
- `otterctl issue` 와 `issuefile` crate 는 이슈 트리만 쓴다.
- 보통 세션의 migration 은 Run 없이 된다. `run coordinate` 는 조율하는 Run 이 없으면 아무 일도 하지 않는다.
- Run 코드 안에 다른 기능이 쓰는 것이 있다.
  - 맥락 등급과 정책(`domain/run/src/context.rs`): 에이전트 카드 · 서브에이전트 · 계정 사용량.
  - 되살리기 판정(`runs_recover.rs`): 세션 이어가기(`/api/tools/session/resume`).
  - 세션 식별 보고: 훅이 `/api/runs/context` 로 보내고 `note_session` 이 적는다. Run 멤버가 아닌 탭도 이 길을 쓴다.
  - `run_sync` · `Rt` · 오류 응답 도우미(`runs.rs`), Todo 탭의 대상 바꾸기(`runs_marks.rs`), 백그라운드 도구 만들기(`runs_headless.rs`).
  - `otterctl wait` 의 상한(`shared/runwait`).
- 데몬은 `runs.json` 에서 헤드리스 멤버의 도구 id 를 읽어 재시작 때 백그라운드로 되살린다(`daemon/boot`, `shared/runfile`).
- Git 화면의 worktree 지우기는 소유 표시와 무관하게 main 이 아닌 행에 모두 있다. Run 이 만든 worktree 도 사용자가 거기서 지울 수 있다.

## 3. 요구

### 3.1 명령과 안내 (FR-RIR-1~6)

- **FR-RIR-1** `otterctl run` 과 `otterctl issue` 는 없어야 한다(shall). 부르면 다른 모르는 하위 명령과 같은 오류와 종료 코드를 낸다.
- **FR-RIR-2** `otterctl status` 와 `otterctl wait` 에 `--member` 가 없어야 한다(shall). `--at` 의 동작은 바뀌지 않는다.
- **FR-RIR-3** `otterctl who-am-i` 는 `member` 를 내지 않아야 한다(shall). `otterctl new-group` 에 `--tree` 가 없어야 한다(shall).
- **FR-RIR-4** `/otterminal:issue-tree` 는 설치되지 않아야 하고, 앞 판이 설치한 `issue-tree.md` 는 업데이트 뒤 남지 않아야 한다(shall).
- **FR-RIR-5** `/otterminal:migration` 에는 멤버 갈래, 조율 자리 넘기기, 이슈 트리 언급이 없어야 한다(shall). 보통 절차와 Todo 넘기기(8b)는 그대로다.
- **FR-RIR-6** 에이전트에 넣는 안내(SessionStart 글과 `agentmemory/CLAUDE.md`)는 여러 에이전트로 일을 나누는 방법으로 `otterctl todo delegate` 만 알려야 한다(shall).

### 3.2 서버 (FR-RIR-10~14)

- **FR-RIR-10** `/api/runs` 와 그 아래 경로는 없어야 한다(shall). 다른 모르는 API 경로와 같은 404 를 낸다.
- **FR-RIR-11** 상태 채널에 `runs` · `run:<id>` 토픽과 `run_changed` 방송이 없어야 한다(shall).
- **FR-RIR-12** 도구 상태의 `member`, 백그라운드 목록의 `runId` · `runShort` · `memberId` · `role` 은 없어야 한다(shall).
- **FR-RIR-13** 맥락 migration 안내는 일반 훅 설정만 따라야 한다(shall). 설정 `issueTreeMigration` · `issueTreeCtxPct` 는 없다. 저장된 `settings.json` 에 이 키가 있어도 오류 없이 무시한다.
- **FR-RIR-14** Git 의 worktree 목록에 소유 `run` 이 없어야 한다(shall). 앞서 Run 이 만든 worktree 는 `outside` 로 보이고, 지금처럼 화면에서 지울 수 있다.

### 3.3 화면 (FR-RIR-20~23)

- **FR-RIR-20** Run 탭 종류, Run 대시보드, 작업 패널의 Run 구역, 명령 팔레트의 Run 구역, issue-tree 설정 항목, 이들의 문구와 스타일은 없어야 한다(shall).
- **FR-RIR-21** 저장된 작업 영역에 Run 탭이 있으면 읽을 때 그 탭만 빼야 한다(shall). 같은 칸의 다른 탭과 창은 그대로다. 뺀 탭이 활성이면 남은 탭 하나를 활성으로 한다.
- **FR-RIR-22** 저장된 작업 영역의 `tab.runId` · `window.ownerRunId` · window 그룹의 `tree` 는 오류 없이 무시해야 한다(shall).
- **FR-RIR-23** 상태줄의 백그라운드 도구 목록과 종료 단추, 세션 이어가기 단추는 지금처럼 동작해야 한다(shall). 이들이 쓰던 `runs.*` 문구는 자기 이름으로 옮긴다.

### 3.4 채팅 데몬 (FR-RIR-30)

- **FR-RIR-30** 채팅 데몬에 트리 방 규칙(`tree` 연산과 도구별 자동 참가)이 없어야 한다(shall). 이미 있는 방은 보통 방으로 남는다. `record` · `adopt` 는 다른 쓰는 곳이 없을 때만 지운다.

### 3.5 옮겨서 살리는 것 (FR-RIR-40~46)

- **FR-RIR-40** 맥락 등급 · 정책은 Run 과 무관한 자리로 옮기고 결과가 같아야 한다(shall). 창 크기 계산은 부르는 곳이 없어 지운다(D-RIR-7). `settings.json` 의 `orchestration` 정책 값도 그대로 읽는다.
- **FR-RIR-41** 훅의 세션 식별 보고는 `POST /api/tools/session` 으로 받아야 한다(shall). 바디는 `{toolId, agent, sessionId}` 다. Run 에만 쓰던 전사본 크기와 토큰은 보내지 않는다.
- **FR-RIR-42** 세션 이어가기의 판정 · 이유 코드 · 재개줄은 Run 멤버가 아닌 탭의 지금 동작과 같아야 한다(shall).
- **FR-RIR-43** `POST /api/tools/headless` 와 `otterctl detach --run` 은 그대로 동작해야 한다(shall).
- **FR-RIR-44** 탭이 사라진 도구의 Todo 와 세션 기록은 예외 없이 지워야 한다(shall). Run 멤버라서 남기던 예외가 없다(`TODO_CORE_SRS` FR-TDO-51·61 개정).
- **FR-RIR-45** `otterctl wait` 의 기본 상한 5분과 최대 30분은 그대로여야 한다(shall).
- **FR-RIR-46** 도구가 끝나거나 데몬에 다시 붙으면, 서버는 끝난 도구가 남긴 사용량 · 서브에이전트 · Todo · 세션 기록을 치워야 한다(shall). 전에는 Run 수거 루프가 함께 하던 일이다. 주기로 돌지 않는다.

### 3.6 옛 데이터 (FR-RIR-50~54)

- **FR-RIR-50** 서버는 시작할 때 홈의 `runs.json` 과 그 백업 세대(`runs.json.bak.<번호>`)를 지워야 한다(shall). 되돌릴 수 없다.
- **FR-RIR-51** 이름이 정확히 맞는 보통 파일만 지워야 한다(shall). 링크를 따라가지 않고, 폴더와 다른 이름은 건드리지 않는다.
- **FR-RIR-52** 지우지 못하면 경고를 로그에 남기고 시작을 계속해야 한다(shall). 파일이 없으면 아무것도 적지 않는다.
- **FR-RIR-53** Run 이 만든 worktree 폴더와 브랜치, 로컬 이슈 폴더의 파일은 지우지 않아야 한다(shall).
- **FR-RIR-54** 업데이트할 때 돌고 있던 멤버의 에이전트를 끄지 않아야 한다(shall). 탭에 있던 것은 보통 탭으로, 헤드리스였던 것은 백그라운드 도구로 남는다. 헤드리스였던 도구는 그 뒤 데몬을 새로 띄우면 되살리지 않는다.

### 3.7 비기능 (NFR-RIR-1~3)

- **NFR-RIR-1** 제품 코드에 Run 과 이슈 트리만을 위한 함수 · 상수 · 문구 · 스타일 · crate 가 남지 않아야 한다(shall).
- **NFR-RIR-2** 부팅 JS 크기는 늘지 않아야 한다(shall). 상한 값은 바꾸지 않는다.
- **NFR-RIR-3** 새 주기 작업(폴링)을 두지 않아야 한다(shall).

## 4. 동작 변경

| 이전 | 새 | 이유 |
|---|---|---|
| 여러 에이전트 작업을 이슈 트리 · Run · Todo 맡기기로 할 수 있었다 | Todo 맡기기 하나다 | 사용자 결정 |
| Run 이 가지 · 멤버마다 worktree 를 만들고 정리했다 | 자동으로 만들지 않는다. 필요하면 맡기는 쪽이 만들어 `--cwd` 로 준다(FR-TDO-86) | Run 이 없다 |
| 맡은 일을 노드가 다시 하위 에이전트에게 나눴다 | 맡은 항목을 통째로 다시 맡기지 못한다. 자기 Todo 에 새 항목을 만들어 맡긴다(FR-TDO-84) | 지금의 Todo 규칙 |
| GitHub 하위 이슈와 로컬 이슈를 Run 화면에 그렸다 | 그리지 않는다 | 이슈 트리가 없다 |
| 맥락이 차면 `run succeed` 로 멤버 자리를 넘겼다 | migration 의 보통 절차로 넘긴다. Todo 는 옮긴다(D-TDO-11) | 사용자 결정 "세션 이전시는 이동" |
| Run 멤버의 Todo 는 탭을 닫아도 남았다 | 다른 탭과 같이 지운다 | Run 이 없다 |
| `otterctl status` 의 `context` 를 Run 기록의 전사본 값으로도 채웠다(`source: transcript`) | statusLine 값만 쓴다. 값이 없으면 `context` 가 없다 | 그 값은 Run 멤버에게만 있었다 |
| `otterctl wait --for ready` 가 훅으로 말하는 에이전트의 Run 멤버에게는 조용함을 준비로 보지 않았다 | 모든 탭이 보통 탭과 같다. 조용하면 준비로 본다 | 멤버 기록이 없다 |
| 헤드리스 멤버를 데몬 재시작 때 되살렸다 | 되살리지 않는다 | 소유하던 Run 이 없다 |

## 5. 결정

| ID | 결정 | 근거 |
|---|---|---|
| D-RIR-1 | 이슈 트리와 함께 Run 도 지운다 | 사용자 결정(2026-12-24). 이슈 트리만 지우는 권장안 대신 골랐다. D-IAT-17 의 "`otterctl run` 은 남긴다" 를 대신한다 |
| D-RIR-2 | `otterctl issue` 와 `issuefile` 을 지운다. 이미 있는 이슈 파일은 두고 간다 | 사용자 결정(2026-12-24). 이슈 트리 말고 쓰는 곳이 없다 |
| D-RIR-3 | 시작할 때 `runs.json` 과 백업 세대를 모두 지운다 | 사용자 결정(2026-12-24). 이슈 트리가 아닌 Run 기록도 함께 없어지고 되돌릴 수 없음을 알리고 확인받았다 |
| D-RIR-4 | worktree 폴더와 브랜치는 자동으로 지우지 않는다 | 커밋하지 않은 작업이 있을 수 있다. 사용자가 Git 화면에서 지울 수 있다 |
| D-RIR-5 | 옛 경로와 명령에 안내용 별칭을 두지 않는다 | 요구에 없다. 훅과 `otterctl` 은 서버와 함께 갱신된다 |
| D-RIR-6 | 이름에 이슈 트리가 들어간 SRS 를 통째로 보관하지 않는다. 없어진 절만 폐기로 적는다 | statusLine(FR-SLP) · window 그룹(FR-WGR) · 순서 명령(FR-ORD) · 채팅(FR-CUX · FR-CAL · FR-TGT) · migration 안내(FR-ITM)는 살아 있다 |
| D-RIR-7 | 모델의 창 크기 계산(`window_for_model` · `widen_window` · 어댑터의 `context_window`)을 지운다 | 사용자 결정(2026-12-24): "필요없거나 사용하지 않는것 지우는거 먼저 진행". Run 의 관측만 쓰던 것이다. 창 크기는 statusLine 이 준다 |

## 6. 구현 순서

부르는 쪽을 먼저 지운다. 묶음마다 시험을 먼저 고쳐 실패를 확인하고, 끝나면 커밋한다.

1. 화면(§3.3)
2. 명령과 안내(§3.1), 훅의 보고 경로(FR-RIR-41 — 서버 종단을 함께 더한다)
3. 서버(§3.2)와 옮기기(§3.5)
4. 채팅 데몬(§3.4)
5. 데몬의 `runs.json` 읽기와 옛 데이터(§3.6)
6. 문서 · `CHANGELOG` · 전체 시험

위험은 높음(HIGH)이다. 세션 이어가기 · 맥락 카드 · 백그라운드 도구가 Run 코드와 섞여 있고, FR-RIR-50 은 되돌릴 수 없다.

## 7. 검증

| ID | 요구 | 방법 |
|---|---|---|
| TC-RIR-1 | FR-RIR-1~3 | `runtimebin` 시험: 없는 하위 명령과 옵션의 오류 · 종료 코드, 도움말에 `run` · `issue` 없음, `status` · `wait` 의 `--at` 골든이 그대로다 |
| TC-RIR-2 | FR-RIR-4~6 | `shared/runtime` 시험: 자산 목록에 `issue-tree.md` 없음, 앞 판이 깐 파일이 설치 뒤 사라짐, 안내문에 `issue-tree` · `otterctl run` 없음 |
| TC-RIR-3 | FR-RIR-10~12 | `httpapi` 시험: `/api/runs` 와 하위 경로 404, 모르는 토픽, 상태와 백그라운드 응답의 필드 |
| TC-RIR-4 | FR-RIR-13 | 옛 키가 든 설정을 읽고 일반 훅 판정이 그대로다 |
| TC-RIR-5 | FR-RIR-14 | `gitapi` 시험: 옛 Run worktree 의 소유가 `outside` 이고 지우기 답이 허용이다 |
| TC-RIR-6 | FR-RIR-20~23 | `web/js/test` 와 고른 e2e: Run 탭이 든 작업 영역 읽기(활성 탭 · 탭 하나뿐인 칸 포함), 백그라운드 종료, 세션 이어가기 |
| TC-RIR-7 | FR-RIR-30 | `chatsock` 시험: `tree` 연산은 모르는 연산이고, 있던 방의 글과 참가자는 그대로다 |
| TC-RIR-8 | FR-RIR-40~46 | 맥락 등급 · 이어가기 · `note_session` · Todo 정리 · `detach --run` · 대기 상한의 기존 시험이 옮긴 뒤에도 통과한다. 닫힌 도구의 Todo 가 예외 없이 지워진다 |
| TC-RIR-9 | FR-RIR-50~52 | 임시 홈: 본 파일과 세대 셋이 지워짐 · 없음 · 비슷한 이름과 폴더와 링크 대상은 남음 · 지우기 실패에도 시작 계속 |
| TC-RIR-10 | FR-RIR-53·54 | 임시 홈의 `worktrees/` 가 그대로다. `runs.json` 없이 데몬이 뜨고 돌던 도구가 산다 |
| TC-RIR-11 | NFR-RIR-1~3 | 문자열 검색으로 남은 참조 0(기록 문서 제외), `node scripts/check-boot-bytes.mjs`, `make gates`, 전체 Rust · 프론트 시험 |

운영 인스턴스와 실제 `~/.otterminal` 은 시험에 쓰지 않는다. e2e 전량은 사용자가 말할 때만 돌린다.

## 8. 진행 기록

- 2026-12-24 조사 · 결정 · 작성.
- 2026-12-24 묶음 1(화면) 구현. Run 만 재던 e2e 아홉 파일을 지웠다. 다른 e2e 안의 Run 부분은 남았다(`ISSUE_TREE_REMOVAL_HANDOFF.md`). 부팅 JS 는 ko 1,151,287 → 1,126,778 바이트다. e2e 는 돌리지 않았다.
- 2026-12-24 화면 묶음의 남은 e2e 를 고쳤다. 고친 파일만 돌려 모두 통과했다. 이때 대화 탭을 보던 채 새로고침하면 부팅이 멈추는 옛 결함(`79a4f00c`)을 찾아 따로 고쳤다.
- 2026-12-24 묶음 2(명령과 안내) 구현. `otterctl run` · `issue` · `--member` · `new-group --tree` · `issue-tree.md` 를 지우고, 훅의 보고를 `POST /api/tools/session` 으로 옮겼다. `who-am-i --json` 의 `member` 는 서버가 싣는 값이라 묶음 3에서 없어진다. 안내문의 「새 에이전트에게 일을 맡길 때」(손으로 탭을 열어 띄우는 절차)도 FR-RIR-6 에 따라 `todo delegate` 로 바꿨다.
- 2026-12-24 묶음 3(서버) 구현. `domain/run` 과 `issuefile` crate, `/api/runs*`, `runs` · `run:` 토픽, 멤버 필드, `apierr` 의 `RUNS` 표를 지웠다. 맥락 정책은 `domain/contextpolicy`, 세션 이어가기는 `session_recover.rs`, 백그라운드 도구 만들기는 `headless.rs`, 끝난 도구의 기록 정리는 `tool_prune.rs` 로 옮겼다. 정리 루프가 Run 수거 루프 안에 있던 것을 찾아 FR-RIR-46 을 더했다. `window_for_model` · `widen_window` 는 FR-RIR-40 대로 옮겼지만 Run 말고는 부르는 곳이 없었다. 어댑터에서는 Run 만 쓰던 기동줄 · 멤버 인자 · `omp-member.yml` · 종료 명령 · 압축 신호를 지웠다.
- 2026-12-24 묶음 4(채팅 데몬) 구현. `tree` 연산과 자동 참가를 지웠다. `record` · `adopt` 도 부르는 곳이 없어 함께 지웠다. 앞 판이 넘긴 인계 값의 `trees` 는 오류 없이 무시한다. 이때 창 크기 계산도 지웠다(D-RIR-7).
- 2026-12-24 묶음 5(데몬과 옛 데이터) 구현. 데몬은 `runs.json` 을 읽지 않는다. `shared/runfile` 과, 그것만 쓰던 도구 관리자의 소유 도구 자리(`set_owned_tools`)를 지웠다. 서버는 시작할 때 `runs.json` 과 세대 셋을 지운다(`cmd/otterminal/src/serve/old_runs.rs`). 백업 · 되돌리기 · GUI 의 목록에서도 뺐다. 임시 홈에 실제 서버를 띄워, 지우지 못하는 파일이 있어도 경고를 남기고 시작함을 확인했다. 묶음 3에서 설정 둘을 지울 때 남은 CLI 정답 자료(`go_cli_golden_home.json`)의 어긋남도 고쳤다.
- 2026-12-24 묶음 6(문서와 마무리) 구현. 외부 문서 · 설명서 · README · CHANGELOG · architecture 를 고치고, Run 만 다룬 SRS 다섯(`RUN_VIEW_LIVE` · `RUN_INACTIVE_NODE` · `ACTIVITY_RUNS_REFRESH` · `SLOT_RUN_VIEW` · `ISSUE_TREE_CLOSE`)을 폐기로 두었다. 살아 있는 요구가 있는 일곱은 머리에 무엇이 남았는지 적었다. 이때 worktree 도메인에서 Run 만 쓰던 것(`resolve` · `create` · `rollback` · `remove` · `current_branch` · `main_root` · 병합 확인 조건 · 브랜치 이름 파생)도 지웠다. Git 창은 `add_spec` 과 `remove_listed` 를 쓴다. `shared/runwait` 은 활동 대기의 상한만 들고 있으며 이름은 바꾸지 않았다. 앞 판이 깐 `agent-hooks/omp-member.yml` 은 디스크에 남을 수 있고 아무도 읽지 않는다.
