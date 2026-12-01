# SRS: Windows 폴더 감시 — 루트 하나의 재귀 감시 — IEEE 29148

> **문서 상태**: 승인·구현중
> **남은 것**: Windows 러너에서의 확인 — V-WFW-5~9(실제 백엔드 단위·e2e·골든)가 CI 의 Windows 판에서 초록인지 본다
>
> 요구 번호 접두어는 **`FR-WFW`** (Windows Folder Watch)다. `EDITOR_LIVE_RELOAD_SRS`(archive)의
> **D-8 을 다시 연다.** 사용자 결정(2026-11-30): 감시 기준점은 Editor 루트이고, git 트리 감시도
> 범위에 넣는다.

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)

Windows 에서 밖에서 바꾼 파일과 폴더가 탐색기·편집기·diff·이슈 트리에 반영되지 않는다.
탭을 숨겼다 다시 보이게 하거나 채널이 다시 붙을 때만 반영된다.

원인은 두 결정이 겹친 것이다.

1. **D-8 (2026-11-04)**: Windows 에서는 감시하지 않고 폴링이 맡는다. 디렉터리마다 감시 핸들을
   열면 그 디렉터리의 이름 변경이 막히기 때문이다 (Windows CI `editor-ops` O8, 403).
2. **PERF 1.14 (2026-11-24)**: 주기 폴링을 지웠다. 감시가 본줄이고, 놓친 구간만 `_edTick` 이 맞춘다.

그래서 Windows 에는 감시도 폴링도 없다. CI e2e 의 Windows 실패 12건이 이 결함을 잡았다
(`CI_GREEN_HANDOFF` §3 묶음 1).

이 SRS 는 Windows 에서 **Editor 루트 하나에 재귀 감시를 하나** 걸어 폴링 없이 반영한다.
재귀 감시 핸들은 루트에만 있으므로, 루트 아래 폴더의 이름 변경은 막히지 않는다. VS Code 와 같은 방식이다.

### 1.2 범위 (Scope)

| | 대상 |
|---|---|
| 감시 계층 | `rust/crates/webserver/fswatch` — `os.rs` · `backend.rs` · `manager.rs` · `tree.rs` |
| 서버 | `rust/crates/webserver/httpapi/src/fs_watch.rs` — 기준점 계산 |
| 검사 | fswatch 단위 · httpapi 골든 · e2e `editor-fs-watch.spec.ts` |

**비포함** (§5): macOS·Linux 의 감시 방식, 주기 폴링 되살리기, 큰 하위 트리 제외 목록.

### 1.3 정의 (Definitions)

| 용어 | 정의 |
|---|---|
| **등록 디렉터리** | 클라이언트가 `PUT /api/fs/watch` 로 보낸 디렉터리의 실제 경로(`real`) |
| **기준점(anchor)** | 등록 디렉터리의 사건을 받으려고 실제로 감시를 거는 디렉터리 |
| **재귀 감시** | 디렉터리 하나에 핸들 하나를 열고 그 아래 모든 깊이의 사건을 받는 감시 (`ReadDirectoryChangesW`, `bWatchSubtree=TRUE`) |
| **Editor 루트** | 서버의 `entries.roots()` 가 돌려주는 루트 목록의 항목 |

### 1.4 참고 (References)

- `docs/internal/archive/EDITOR_LIVE_RELOAD_SRS.md` — 묶음 W·C, FR-ELR-50~70, D-5·D-8
- `docs/internal/perf/M4_DESIGN.md` §1 S1, D-61 — git 트리 감시
- `docs/internal/CI_GREEN_HANDOFF.md` §3 묶음 1, §4-5
- notify 9.0.0 `src/windows.rs` — 재귀 감시, `FILE_SHARE_DELETE`, overflow 를 `Flag::Rescan` 으로 알림

## 2. 현황 (Identified Issue)

| 자리 | 지금 동작 |
|---|---|
| `fswatch::os::watchable` | Windows 에서 언제나 `false` — 화면 감시를 걸지 않는다 |
| `fswatch::tree::imp` | macOS·Linux 밖에서는 `Err` — git 트리 감시를 세우지 않고 주기로 물러선다 |
| `fswatch::backend::NotifyBackend::add` | 등록 디렉터리마다 비재귀 감시를 건다 |
| 클라이언트 `editor-watch.js` | 응답의 `watching` 이 비어도 물러설 길이 없다 (주기 폴링 없음) |

## 3. 요구사항 (Requirements)

### 3.1 화면 감시 (Manager)

**FR-WFW-1** Windows 에서 화면 감시는 등록 디렉터리마다 감시를 걸지 않는다. 등록 디렉터리마다
기준점을 정하고, **기준점에 재귀 감시를 하나** 건다.

**FR-WFW-2** 기준점은 등록 디렉터리를 품는 Editor 루트 가운데 **가장 긴 것**이다. 품는다는 것은
같거나 조상이라는 뜻이고, 경로 조각의 경계로 판정한다(`C:\ab` 는 `C:\a` 아래가 아니다).
드라이브 루트(`C:\`)도 루트가 될 수 있다. 루트의 실제 경로로 비교하고, Windows 에서는 대소문자를
가리지 않는다. 품는 루트가 없으면 기준점은 **등록 디렉터리 자신**이다.

**FR-WFW-3** 기준점은 참조 수로 센다. 같은 기준점에는 감시가 하나다. 기준점 아래 등록 디렉터리가
모두 풀리면 그 감시를 걷는다.

**FR-WFW-4** 재귀 감시가 알린 사건 가운데 **등록 디렉터리의 직속 항목과 등록 디렉터리 자신**의
사건만 내보낸다. 나머지는 버린다 (FR-ELR-53 의 범위와 같다).

**FR-WFW-5** 감시자가 멎어 다시 설 때(FR-ELR-60) 걸어 둔 기준점을 모두 다시 건다.

**FR-WFW-6** 재귀 감시의 버퍼가 넘치거나 OS 가 사건을 놓쳤다고 알리면 overflow 로 방송한다 (FR-ELR-70).

**FR-WFW-7** 감시 중에도 기준점 **아래** 디렉터리(펼친 폴더 포함)의 이름 변경·이동·삭제는 성공한다.

**FR-WFW-8** `watchable` 은 Windows 에서 참이다. (FR-ELR-55 의 Windows 예외를 지운다.)

**FR-WFW-9** macOS·Linux 의 기준점은 등록 디렉터리 자신이고 감시는 비재귀다. 동작은 바뀌지 않는다.

### 3.2 git 트리 감시 (watch_tree)

**FR-WFW-10** Windows 에서 `watch_tree` 는 저장소 루트에 재귀 감시를 하나 건다. 사건을 놓치면
`TreeMsg::Lost` 를 알린다. 세우지 못하면 지금처럼 `Err` 이고 쓰는 쪽이 주기로 물러선다.

### 3.3 제약 (Constraints)

| 번호 | 제약 |
|---|---|
| C-1 | 감시 동안 **기준점 자신과 그 조상**의 이름 변경·삭제는 막힌다. 화면에 보이는 Editor 루트 폴더, 루트 밖 감시 폴더, git 감시 중인 저장소 루트가 해당한다. VS Code 와 같고, 받아들인다 |
| C-2 | 재귀 감시는 `node_modules`·`target` 같은 큰 하위 트리의 사건도 받는다. 걸러 내기는 FR-WFW-4 가 하고, 넘침은 FR-WFW-6 이 맡는다 |
| C-3 | 새 의존성을 더하지 않는다. notify 9 의 Windows 백엔드를 쓴다 |

## 4. 검증 (Verification)

| 번호 | 방법 | 내용 | 요구 |
|---|---|---|---|
| V-WFW-1 | 단위(모든 OS, 가짜 백엔드) | 같은 기준점 아래 두 디렉터리를 등록하면 백엔드에 기준점이 한 번 걸린다. 하나를 풀어도 남고, 둘 다 풀면 걷힌다 | FR-WFW-1·3 |
| V-WFW-2 | 단위(모든 OS, 가짜 백엔드) | 감시자가 다시 서면 기준점을 다시 건다 | FR-WFW-5 |
| V-WFW-3 | 단위(모든 OS, 가짜 백엔드) | 기준점 아래 깊은 사건 가운데 등록 디렉터리 밖의 것은 버린다 | FR-WFW-4 |
| V-WFW-4 | 단위(모든 OS, 순수 함수) | 기준점 계산: 가장 긴 루트, 루트 밖은 자신, 조각 경계, 드라이브 루트, 대소문자 | FR-WFW-2 |
| V-WFW-5 | 단위(Windows, 실제 백엔드) | 루트를 기준점으로 펼친 하위 폴더를 감시하는 동안 그 폴더의 이름 변경이 성공하고, 등록 디렉터리의 추가·수정·삭제가 사건으로 온다 | FR-WFW-1·4·7 |
| V-WFW-6 | 단위(모든 OS, 실제 백엔드) | `real_backend_reports_changes` 를 Windows 에서도 돌린다 | FR-WFW-8 |
| V-WFW-7 | 단위(Windows 포함) | `tree` 의 실제 감시 시험을 Windows 에서도 돌린다 | FR-WFW-10 |
| V-WFW-8 | e2e(Windows 러너) | `editor-fs-watch.spec.ts` 의 Windows 건너뛰기를 지운다. 묶음 1 의 12건이 통과한다 | FR-WFW-1~8 |
| V-WFW-9 | 골든(httpapi) | `golden_5572` 의 Windows 감시 건너뛰기를 지운다 | FR-WFW-8 |

## 5. 비목표 (Non-Goals)

- macOS·Linux 의 감시 방식을 바꾸는 일.
- 주기 폴링을 되살리는 일.
- 큰 하위 트리를 감시에서 빼는 제외 목록.
- `otter_gocompat::filepath::eval_symlinks` 의 Windows `toNorm` (CI_GREEN_HANDOFF §4-2 에서 따로 한다).

## 6. 구현 계획 (Implementation Plan)

1. `fswatch::os`: `ANCHORED`(Windows 참), `anchor_of(real, roots, case_sensitive)` 를 더한다. `watchable` 의 Windows 예외를 지운다.
2. `fswatch::Dir` 에 `anchor` 를 더한다. `Manager` 는 기준점 참조 수를 세고 백엔드에는 기준점을 건다.
3. `NotifyBackend::add` 는 `ANCHORED` 면 재귀로 건다.
4. `httpapi::fs_watch`: `ANCHORED` 면 Editor 루트의 실제 경로로 기준점을 정한다.
5. `fswatch::tree`: Windows 를 Linux 구현(notify 재귀)에 합친다.
6. 시험: V-WFW-1~9.

## 7. 동작 변경 기록 (Behavior Changes)

| 이전 | 새 동작 | 이유 |
|---|---|---|
| Windows 에서 밖의 변경이 탭 재가시·재연결 때만 반영된다 | 감시 사건으로 곧 반영된다 | D-8 이 기대던 폴링이 PERF 1.14 에서 없어졌다 |
| Windows 의 `PUT /api/fs/watch` 응답 `watching` 이 언제나 비었다 | 감시를 건 디렉터리가 실린다 | FR-WFW-8 |
| Windows 의 git status 가 작업 트리 변화의 계기를 받지 않고 주기로 물러섰다 | 저장소 루트 재귀 감시로 계기를 받는다 | FR-WFW-10 |
| Windows 에서 Editor 루트 폴더 자신의 이름 변경을 막는 것이 없었다 | 화면에 보이는 동안 막힌다 | C-1 |
| (모든 OS) git 트리 감시가 서도 status 를 돌리지 않았다 — 기준선과 감시 사이의 변경을 놓쳤다 | 감시가 서면 다음 회차가 그 저장소를 한 번 force 관측한다(status 1회). 따로 kick 하지 않는다 — 회차와 겹친 관측이 늦게 끝나면 낡은 결과로 새 결과를 덮는다(CI Linux V-GDT-9 가 잡았다) | 2026-11-30 CI e2e D9(Windows): 기준선 관측 뒤, 감시가 서기 전에 쓴 파일이 끝내 반영되지 않았다. 감시가 선 뒤에는 회차도 돌지 않는다(PERF D-61). hub 시험 `armed_watch_catches_up_once` |

## 8. 리스크 (Risks)

| 리스크 | 등급 | 대응 |
|---|---|---|
| 큰 트리의 사건 폭주로 overflow 가 잦다 | MEDIUM | FR-WFW-6 → 클라이언트 `_edTick` 이 한 번 맞춘다 |
| 클라이언트 철자와 디스크 철자의 대소문자·짧은 이름 차이로 사건이 걸러지지 않는다 | MEDIUM | 기준점·등록 디렉터리 모두 같은 `eval_symlinks` 결과를 쓴다. `toNorm` 은 §4-2 |
| 로컬에서 Windows 를 돌릴 수 없다 | MEDIUM | CI `verify`·`e2e` 의 Windows 러너로 잰다 |
| Editor 루트 폴더의 이름 변경이 막힌다 | LOW | C-1, VS Code 와 같다 |
