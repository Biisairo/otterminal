# SRS: 에이전트 탭의 세션 복원 — IEEE 29148

> **문서 상태**: 초안
> **남은 것**: 구현 전체

- 근거: 사용자 결정 "일반 에이전트 탭의 세션 복원을 한다"(`TODO_CORE_SRS` §5, 2026-12-23). `RUN_RECOVERY_SRS` D-RRC-1 이 뒤로 미룬 일이다
- 인터뷰: 하지 않았다. 사용자가 "물어보지말고 알아서" 하라고 했다(2026-12-23). 갈리는 것은 이미 있는 사용자 결정과 코드로 정하고 §5 에 이유를 적었다
- 요구사항 ID 접두어: `FR-ASR-` · `D-ASR-`

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)

데몬이나 PC 가 꺼졌다 켜지면 탭은 같은 도구 id 의 빈 셸로 돌아오고, 거기서 돌던 에이전트는 사라진다. 이 문서는 Run 에 들지 않은 에이전트 탭도 앞 세션을 이어서 열 수 있게 한다.

### 1.2 범위 (Scope)

도구마다 마지막 세션을 기록하는 일, 그 세션을 이어 여는 종단 · 명령 · 화면을 정한다. 재개줄을 만드는 법과 셸 판정은 `RUN_RECOVERY_SRS` 의 것을 그대로 쓴다.

### 1.3 정의 (Definitions)

| 용어 | 뜻 |
|---|---|
| **마지막 세션** | 한 도구에서 마지막으로 시작한 에이전트 세션. 에이전트 id 와 세션 id 다 |
| **끊긴 세션** | 사용자가 끝내지 않았는데 사라진 마지막 세션 |
| **이어 열기** | 빈 셸에 재개줄(`RUN_RECOVERY_SRS` FR-RRC-3)을 넣어 마지막 세션을 다시 여는 일 |

### 1.4 참조 (References)

- `RUN_RECOVERY_SRS` — FR-RRC-1~5(재개 선언 · 세션 id 검사 · 등록부), FR-RRC-10~18(판정), D-RRC-2(자동 복구를 하지 않는다)
- `TODO_CORE_SRS` — FR-TDO-7(복원해도 같은 Todo), FR-TDO-60(도구 id 가 키다)
- `AGENT_GUI_REMOVAL_SRS` — FR-AGR-9(세션 신원 저장소를 없앴다)

## 2. 현재 상태 (조사로 확정한 사실, 2026-12-23)

- 데몬은 `tools.json` 의 도구를 같은 id 의 빈 셸로 되살린다(`toolhub/src/manager.rs` `load_all_with`). 셸의 작업 폴더는 마지막 저장 때의 것이다.
- SessionStart 훅은 세션 id 와 에이전트 id 를 모든 탭에서 이미 보낸다(`otterctl/hooks.rs` `note_session_identity` → `POST /api/runs/context`). 서버는 열린 Run 이 없거나 부른 도구가 Run 에 들지 않았으면 버린다(`httpapi/src/runs_context.rs` `api_run_context`). 그래서 훅과 주입은 바꾸지 않아도 된다.
- 재개 선언은 claude 와 omp 에만 있다. codex 는 확인하지 못했다(D-RRC-4).
- 복구의 판정과 넣기는 `httpapi/src/runs_recover.rs` 의 `recover_one` 하나다. 대상은 도구 id · 에이전트 · 세션 id 만 있으면 되고, 조정자는 `MemberArgs` 없이 연다. Run 밖의 탭도 같은 꼴이다.
- 세션의 끝은 SessionEnd 훅이 활동 상태 `ended` 로 보고한다. 까닭은 보내지 않는다. `/clear` 에서도 온다.
- 데몬이 죽을 때 claude 가 SessionEnd 를 보내는지는 재지 않았다.

## 3. 요구사항 (Requirements)

### 3.1 기록

- **FR-ASR-1** 서버는 도구마다 마지막 세션의 에이전트 id 와 세션 id 를 저장해야 한다(shall). Run 에 든 도구인지는 가리지 않는다.
- **FR-ASR-2** 기록은 세션 신원 보고(`POST /api/runs/context` 의 `sessionId` 와 `agent`)에서 얻는다. 둘 가운데 하나라도 비었거나 세션 id 의 형식이 어긋나면(FR-RRC-4) 기록하지 않는다. 열린 Run 이 없어도, Run 저장소가 없어도 기록한다. 이 종단의 응답은 바꾸지 않는다.
- **FR-ASR-3** 새 세션이 시작하면 앞의 기록을 덮는다. 값이 같으면 파일을 쓰지 않는다.
- **FR-ASR-4** 기록은 `<데이터 폴더>/agent-sessions.json` 에 도구 id 를 키로 둔다. 권한은 600 이다. 전사본 경로는 저장하지 않는다. 파일이 깨졌으면 빈 상태로 시작하고 로그에 남긴다. 쓰지 못하면 로그에 남기고, 보고한 훅에는 실패를 돌려주지 않는다.
- **FR-ASR-5** 도구가 실제로 사라지면 기록을 지워야 한다(shall). 지우는 자리와 판정은 Todo 의 정리(`reap_tick`)와 같다. 창 닫기의 유예 동안에는 남는다.
- **FR-ASR-6** 끊긴 세션인지는 기록의 `closed` 로 가린다. 에이전트가 끝났다고 보고했고(`ended`) 그 뒤에도 셸이 살아 있는데 에이전트 프로세스가 없으면 `closed` 를 참으로 둔다. 판정은 `TODO_CORE_SRS` FR-TDO-82 의 확인(`watch_worker_exit`)과 같은 방법을 쓴다. 데몬에 닿지 못하거나 전경을 모르면 그대로 둔다. 새 세션이 시작하면 거짓으로 돌린다.

### 3.2 이어 열기

- **FR-ASR-10** `POST /api/tools/session/resume` 을 둔다. 본문은 `{id, force?}` 또는 `{all: true}` 다. `id` 는 탭 uuid 나 도구 id 다. 둘을 함께 주거나 `all` 에 `force` 를 주면 400 이다.
- **FR-ASR-11** 판정과 넣기는 `recover_one` 을 쓴다. 세션이 이미 돌거나 셸이 바쁘면 강제여도 넣지 않는다(FR-RRC-13). 모르면 `needsForce` 로 답하고, 사람이 확인한 뒤 `force` 로 다시 부른다(FR-RRC-22). 15초 안의 되풀이도 같은 자리에서 막는다(FR-RRC-18).
- **FR-ASR-12** 그 도구가 열린 Run 의 끝나지 않은 멤버이거나 조정자면 Run 의 대상으로 연다. 멤버의 인자(`MemberArgs`)가 빠지지 않게 한다. 세션 id 는 Run 의 기록을 쓰고, 비었으면 이 문서의 기록을 쓴다.
- **FR-ASR-13** `all` 은 끊긴 세션(`closed` 가 거짓)만 대상으로 하나씩 차례로 연다. 모르는 것은 건너뛴다(D-RRC-5).
- **FR-ASR-14** 응답은 `{results: [{toolId, agent, outcome, reason?, needsForce?}]}` 다. `outcome` 과 `reason` 의 값은 FR-RRC-11·17 과 같다.
- **FR-ASR-15** 서버나 데몬이 뜰 때 스스로 이어 열지 않아야 한다(shall). 사람이나 에이전트가 부를 때만 연다(D-RRC-2).
- **FR-ASR-16** 이어 연 세션은 같은 도구에서 돌므로 Todo 와 그 전달되지 않은 편집이 그대로 이어진다(FR-TDO-7). 따로 옮기지 않는다.

### 3.3 명령과 화면

- **FR-ASR-20** `otterctl session resume (--at <uuid> | --all) [--force] [--json]` 을 둔다. 종료 코드는 `run recover` 와 같다(FR-RRC-24). `--force` 는 `--at` 과 함께일 때만 받는다.
- **FR-ASR-21** 터미널 탭의 메뉴에 「이전 세션 이어 열기」 를 둔다. 이어 열 기록이 없으면 까닭과 함께 비활성이다. 끝낸 세션(`closed`)도 여기서는 열 수 있다.
- **FR-ASR-22** 명령 팔레트에 「끊긴 세션 모두 이어 열기」 를 둔다. 결과는 재개 · 건너뜀 · 실패의 수와 까닭을 토스트로 알린다(FR-RRC-33 의 문구를 쓴다).
- **FR-ASR-23** 화면이 메뉴를 그릴 근거는 `GET /api/tools/session?id=` 로 메뉴를 열 때 받는다. 응답은 `{toolId, agent, resumable, closed}` 다. 세션 id 는 싣지 않는다.
- **FR-ASR-24** 판정이 `needsForce` 면 Run 복구와 같이 「계속」 토스트로 확인을 받는다(FR-RRC-32).

### 3.4 비기능

- **NFR-ASR-1** 시험은 임시 홈에서만 돈다. 사용 중인 서버와 데몬을 멈추지 않는다.
- **NFR-ASR-2** 새 상태 파일은 `home_layout()` · `getting-started.md` 의 표 · `go_cli_golden.json` 의 backup 도움말에 함께 적는다.
- **NFR-ASR-3** 서버 로그에는 도구 id · 결과 · 까닭만 남긴다. 세션 id 와 재개줄은 남기지 않는다.

## 4. 구현 때 확인할 것 (Open Issues)

1. 데몬이 죽거나 PC 를 끌 때 claude 가 SessionEnd 를 보내고, 서버가 그것을 받는가. 받으면 FR-ASR-6 의 확인이 끊긴 세션을 `closed` 로 적지 않는지 시험으로 굳힌다.
2. 샌드박스 창의 도구는 `tools.json` 에 남지 않는다. 기록도 도구와 함께 사라지는지 본다.
3. 서버가 전경 이름으로 에이전트를 알아보는 것(`foreground_of`)은 셸이면 폴더 이름을 준다. 폴더 이름이 `claude` 인 셸을 에이전트로 읽지 않는지 본다.

## 5. 설계 결정 (Design Decisions)

| ID | 결정 | 이유 |
|---|---|---|
| D-ASR-1 | 자동으로 이어 열지 않는다 | 사용자 결정 D-RRC-2 를 그대로 따른다. 사용자가 모르는 사이에 에이전트가 여럿 뜨지 않는다 |
| D-ASR-2 | 기록은 서버의 새 파일에 둔다. `tools.json` 에 넣지 않는다 | `tools.json` 은 데몬의 것이고, 세션 신원은 서버로 온다. 데몬을 바꾸지 않으므로 데몬 교체가 필요 없다 |
| D-ASR-3 | 끝낸 세션의 기록도 지우지 않고 `closed` 로 표시한다 | 한 탭을 골라 여는 것은 사용자의 뜻이 분명하다. 모두 열기에서만 끝낸 것을 빼면 된다 |
| D-ASR-4 | `closed` 는 훅의 까닭이 아니라 프로세스가 사라졌는지로 정한다 | `ended` 는 `/clear` 에서도 온다. 같은 판정이 맡기기에 이미 있다(FR-TDO-82) |
| D-ASR-5 | `AGENT_GUI_REMOVAL_SRS` FR-AGR-9 의 "세션 신원 저장소가 없다" 를 바꾼다. 이전: 받기만 하고 저장하지 않음 / 새: 도구마다 마지막 하나를 저장 | 없앤 것은 그것을 읽던 화면이 사라졌기 때문이다. 이제 읽는 기능이 생긴다 |

## 6. 검증 (Verification)

| ID | 대상 | 방법 |
|---|---|---|
| V-ASR-1 | FR-ASR-1~5 | 기록 · 덮기 · 같은 값 · 틀린 id · 빈 에이전트 · 깨진 파일 · 쓰기 실패 · 정리 (unit·failure) |
| V-ASR-2 | FR-ASR-2 | 열린 Run 이 없을 때와 Run 밖 도구의 보고도 기록하고 응답은 그대로다 (integration) |
| V-ASR-3 | FR-ASR-6 | `/clear`, 끝내기, 데몬에 닿지 못함 (integration·edge) |
| V-ASR-4 | FR-ASR-10~14 | 까닭마다 하나, Run 멤버의 인자, `all` 이 끝낸 것을 뺀다, 겹친 요청 (integration·failure) |
| V-ASR-5 | FR-ASR-20 | 출력 · 종료 코드 · 틀린 인자 (unit) |
| V-ASR-6 | FR-ASR-21~24 | 메뉴의 비활성 까닭, 확인 토스트, 팔레트 (e2e) |
| V-ASR-7 | FR-ASR-16 | 격리 인스턴스에서 데몬을 끄고 켠 뒤 진짜 claude 를 이어 열고 Todo 가 이어지는지 (실측. 사용자의 로그인 연결 허락이 필요하다) |

## 7. 비목표 (Non-goals)

- 화면 내용(스크롤백)의 복원. codex 의 재개. 지난 세션의 목록에서 고르기. 닫은 탭의 세션 되살리기.

## 8. 위험 (Risks)

| 위험 | 등급 | 대응 |
|---|---|---|
| 에이전트가 도는 셸에 재개줄이 프롬프트로 들어간다 | MEDIUM | FR-ASR-11. 확인된 점유에는 강제여도 넣지 않는다 |
| 세션 id 로 명령이 끼어든다 | MEDIUM | 기록할 때와 재개줄을 만들 때 두 번 검사한다(FR-ASR-2, FR-RRC-4) |
| 같은 세션을 두 곳에서 연다 | MEDIUM | 등록부의 `elsewhere` 판정(FR-RRC-10) |
