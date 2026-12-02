# SRS: 에이전트 카드 제자리 갱신 — IEEE 29148

> **문서 상태**: 승인·구현완료
> **승인**: 2026-12-02 사용자 승인(대화)
> **구현**: 2026-12-02. 검증: 단위 `agent-card-inplace` 3건, e2e `agent-card-inplace` 2건(고치기 전 코드에서 둘 다 실패를 확인), `npm run unit` 전량, 프론트 게이트.
> **접수**: 2026-12-02 대화. 사용자 보고: 「agent card 에서 빠르게 도구 사용이 바뀌는 경우 카드를 계속 새로 그려서 그런지, 마우스를 올려 두면 호버가 깜빡거리고 클릭이 제대로 안 된다」
> **개정 대상**: `GIT_REVIEW4_SRS` FR-RPT-3(`reconcileList`). 자세한 것은 §8 이다.

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)

작업 패널의 에이전트 카드(`.ag-card`)는 에이전트가 쓰는 도구가 바뀔 때마다 DOM 요소를 새로 만든다. 그래서 마우스를 올려 둔 카드의 hover 와 클릭이 끊긴다. 이 문서는 카드의 값이 바뀌어도 요소를 유지하고 안의 내용만 고치게 하는 요구를 정한다.

### 1.2 범위 (Scope)

| 접두어 | 산출물 |
|---|---|
| `FR-ACI-` | `reconcileList` 의 선택 옵션 `update` · 에이전트 카드의 제자리 갱신 |

비포함은 §6 이다.

### 1.3 정의 (Definitions)

| 용어 | 뜻 |
|---|---|
| 에이전트 카드 | 작업 패널(`#agents-panel`)의 카드(`.ag-card`). 카드 하나가 도구 id 하나다 |
| 근거(sig) | `reconcileList` 가 항목이 바뀌었는지 판단하는 문자열(FR-RPT-2) |
| 제자리 갱신 | 요소를 DOM 에서 빼지 않고, 그 요소의 자식·class·속성만 바꾸는 것 |

### 1.4 참고 (References)

`GIT_REVIEW4_SRS`(FR-RPT-1~7), `UX_BATCH14_SRS`(FR-SFX-1·3), `UX_AUDIT_FIX_SRS`(FR-UXF-25), `ACTIVITY_CARD_USAGE_SRS`(FR-ACU-15), `PANEL_SURFACE_SRS`(FR-AAP-21).

## 2. 현황 (Identified Facts, 2026-12-02 코드 조사)

- `agentsRender()`(`web/js/core/agents-controller.js`)는 `reconcileList` 로 카드를 그린다. 카드의 근거에 이름·상태·도구·detail·알람·포커스·사용량·서브에이전트가 든다.
- `reconcileList`(`web/js/ui/repaint.js`)는 근거가 달라지면 요소를 빼고 `build` 로 새로 만든다.
- 에이전트가 도구를 빠르게 바꾸면(`tool_activity`) 카드가 1초에 여러 번 새 요소가 된다. 그 결과는 다음과 같다.
  - 새 요소는 `:hover` 가 아닌 채 그려지고, `.ag-card` 의 `transition: background` 때문에 바탕이 깜빡인다.
  - `agentsRender()` 끝의 hover 검사(FR-SFX-3)가 새 카드를 `:hover` 가 아니라고 보고 슬롯 흐림을 푼다. 곧 `mouseenter` 로 다시 켜진다.
  - `mousedown` 과 `mouseup` 사이에 카드가 바뀌면 `click` 이 카드가 아니라 공통 부모에서 일어나 `jumpToTool` 이 불리지 않는다.

## 3. 요구 (Requirements)

- **FR-ACI-1** — `reconcileList` 는 선택 옵션 `update(el, item)` 를 받는다. 키가 같은 요소의 근거가 달라졌고 `update` 가 있으면 그것을 부른다. `update` 가 `true` 를 돌려주면 요소를 그대로 두고 근거만 새 값으로 적는다. 그 밖(옵션 없음·`false`)이면 지금처럼 요소를 새로 만든다.
- **FR-ACI-2** — `update` 를 주지 않는 호출처의 동작은 바뀌지 않는다.
- **FR-ACI-3** — 에이전트 카드는 근거가 달라져도 같은 요소로 남는다. 카드의 내용(이름·상태 점·상태·도구·detail·사용량·서브에이전트)과 `attn`·`focused` class, `title` 은 새 값으로 바뀐다.
- **FR-ACI-4** — 제자리 갱신은 카드의 다른 class(`dragging`·`drag-above`·`drag-below`)와 이벤트 리스너를 건드리지 않는다.
- **FR-ACI-5** — 상태가 없어지면 카드의 `title` 도 없어진다(FR-RAS-2 의 반대 경우).

## 4. 결정 (Decisions)

| # | 결정 | 근거 |
|---|---|---|
| D-ACI-1 | 근거를 좁히지 않고 `reconcileList` 에 제자리 갱신 경로를 더한다 | 근거를 좁히면 갱신이 조용히 멈춘다(FR-RPT-2, FR-PRF-11) |
| D-ACI-2 | `update` 는 선택 옵션이고, 지금은 에이전트 카드만 쓴다 | 다른 목록은 보고된 문제가 없다. 국소 변경 |

## 5. 검증 (Verification)

| TC | 대상 | 방법 |
|---|---|---|
| TC-ACI-1 | FR-ACI-1·2 | 단위 `agent-card-inplace`: `update` 가 `true` 면 같은 요소·새 근거, `false` 거나 없으면 새 요소 |
| TC-ACI-2 | FR-ACI-3~5 | 단위 `agent-card-inplace`: 카드를 만든 뒤 도구·상태·알람을 바꿔 채우면 같은 요소에 새 글이 서고, `dragging` class 가 남고, 상태가 없으면 `title` 이 없다 |
| TC-ACI-3 | FR-ACI-3 (연결) | e2e `agent-card-inplace`: 활동 사건으로 도구를 여러 번 바꿔도 카드 요소가 같고, 그 사이의 `mousedown`→`mouseup` 클릭이 카드의 탭으로 간다 |

## 6. 비목표 (Non-goals)

- 다른 목록(구역 행·그룹 머리·사이드바)의 제자리 갱신.
- 카드 모양·문구의 변경.

## 7. 위험 (Risks)

| # | 위험 | 등급 | 대응 |
|---|---|---|---|
| R-1 | 제자리 갱신이 근거에 든 값 하나를 빠뜨려 화면이 옛 값으로 남는다 | MEDIUM | 채우기 함수 하나가 처음 그리기와 갱신을 모두 맡는다(같은 코드) |
| R-2 | 갱신이 끌기 표식을 지운다 | LOW | class 는 `classList.toggle` 로만 바꾼다(FR-ACI-4), 단위 시험 |

## 8. 다른 SRS 의 개정

- `GIT_REVIEW4_SRS` FR-RPT-3: 이전: 근거가 다르면 요소를 다시 만든다 / 새: `update` 옵션이 `true` 를 주면 요소를 유지한다 / 이유: 바깥 계기로 자주 바뀌는 항목의 hover·클릭을 지킨다(FR-ACI-1).

## 9. 미해결

없음.
