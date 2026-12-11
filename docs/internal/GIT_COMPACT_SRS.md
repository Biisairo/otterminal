# SRS: Git 압축 묶음 — Diff 접기 기본값 — IEEE 29148

> **문서 상태**: 승인·구현완료

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)

[`UX_REDESIGN_AUDIT_2026-12-11.md`](./UX_REDESIGN_AUDIT_2026-12-11.md) 7부 로드맵 **1단계 'Git 압축'**(재설계안 6.8, UX-14·P-9)을 정한다.
인터뷰에서 6.8 의 갈래 대부분이 빠졌고(§1.4), 남은 것은 **Diff 의 '변경 없는 줄 접기'를 기본으로 켜는 것** 하나다.

### 1.2 범위 (Scope)

**포함**: 접기 선택이 저장되지 않은 기기에서 접기를 켠 채 시작한다. 이미 고른 기기의 선택은 그대로다.

**미포함**: §6 비목표.

### 1.3 정의 (Definitions)

| 용어 | 정의 |
|---|---|
| **접기** | Diff 에서 변경 없는 구간을 띠 하나로 접는 것 (`collapseUnchanged`, `GIT_DIFF_COLLAPSE`) |
| **접기 선택** | localStorage `gitDiffHideUnchanged` (`GIT_DIFF_FOLD_KEY`). `'1'` 켬 · `'0'` 끔 · 없음 |

### 1.4 인터뷰로 확정한 것 (2026-12-11~12)

| 질문 | 답 |
|---|---|
| 묶음 범위 | 처음에는 ① 커밋 분할 단추 ② 머리 한 줄 ③ Diff 이동·접기 셋 다 |
| amend 자리 | **체크박스 그대로** |
| 커밋 후 푸시 | **따로 두지 않는다** — 커밋과 푸시는 각각. → ① 은 담을 것이 없어 빠진다 |
| 머리 한 줄로 | **아이콘 줄 유지** → ② 는 빠진다 |
| 접기 기본값 | **기본 켬, 저장된 선택 존중** |
| F7 / Shift+F7 변경 이동 | **뺀다** |

## 2. 전체 설명 (Overall Description) — 지금 사실

- `GitPoll._foldPref()`(`web/js/git/git-poll.js`)는 `PrefStore.local.bool(GIT_DIFF_FOLD_KEY,false)` — 키가 없으면 **꺼짐**이다(FR-DOR-2, FR-CMR-52). 토글(`.git-diff-fold`)은 `_setFold` 가 `'1'`/`'0'` 으로 저장한다.
- `PrefStore.local.bool(k,def)` 는 값이 없으면 `def`, 있으면 그 값을 따른다.
- `GitDiffView` 는 `hideUnchanged` 를 생성 인자로 받는다. 보일 변경이 없으면 접지 않는다(FR-DNC-2).

## 3. 요구사항 (Requirements)

| ID | 요구사항 | 우선 |
|---|---|---|
| FR-GCP-1 | 접기 선택이 없는 기기에서는 Diff 가 **접기 켬**으로 시작하고, 토글도 켜져 보인다 | 필수 |
| FR-GCP-2 | 접기 선택이 있으면(`'1'`·`'0'`) 그 값을 따른다 — 이전에 끈 사람은 계속 꺼짐 | 필수 |
| FR-GCP-3 | 변경이 없으면 접지 않는다(FR-DNC-2)는 그대로다 | 필수 |

**동작 변경 기록 (FR-GCP-1)** — 이전: 처음 여는 기기에서 접기는 꺼짐(FR-DOR-2·FR-CMR-52) / 새: 켬 / 이유: 변경을 찾아 긴 파일을 내려가는 수고를 줄인다(조사 문서 6.8, 사용자 결정 2026-12-12). FR-DOR-2 의 근거였던 "개요 눈금과 실제 줄 위치의 어긋남"은 받아들인다.

## 4. 검증 (Verification)

| ID | 대상 | 방법 |
|---|---|---|
| TC-GCP-1 | FR-GCP-1 | e2e: 접기 선택이 없는 화면에서 긴 파일의 Diff 를 열면 `.cm-collapsedLines` 가 있고 토글이 켜져 있다 |
| TC-GCP-2 | FR-GCP-2 | e2e: `gitDiffHideUnchanged='0'` 을 심어 두면 접히지 않고 토글이 꺼져 있다 |
| TC-GCP-3 | 회귀 | `git-diff.spec.ts`·`diff-no-change.spec.ts`·`ux-redesign-p0-diff.spec.ts`, 그리고 e2e 전체 |

## 5. 가정 (Assumptions)

- **A-1 (중요)** 접힌 줄을 전제하지 않던 기존 e2e 는 접기 선택(`'0'`)을 심어 의도를 밝힌다 — 동작을 되돌리지 않는다. TC-UXR-5 가 그 첫째다(토글이 꺼져 있음을 단정한다).

## 6. 비목표 (Non-goals)

- 커밋 분할 단추, '커밋 후 푸시', amend 자리 변경 (사용자 결정)
- 변경 뷰 머리 한 줄화, 진입점 아이콘 줄 접기, 동기화(Sync) 단추 (사용자 결정, D-1 유지)
- Diff 의 F7 / Shift+F7 변경 이동 (사용자 결정)
- 편집기(파일) 탭의 접기

## 7. 리스크

| 리스크 | 등급 | 대응 |
|---|---|---|
| 접기 기본값이 접히지 않은 본문을 전제한 e2e 를 흔든다 | MEDIUM | e2e 전체를 돌리고 A-1 대로 고친다 |
