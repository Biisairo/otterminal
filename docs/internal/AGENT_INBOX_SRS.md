# SRS: 에이전트 인박스 — 알림 문구 — IEEE 29148

> **문서 상태**: 승인·구현완료

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)

[`UX_REDESIGN_AUDIT_2026-12-11.md`](./UX_REDESIGN_AUDIT_2026-12-11.md) 7부 로드맵 **2단계 '새 기능'** 의 뒤 절반, 재설계안 6.4 **에이전트 인박스**(UX-16, 흐름 F5 "입력 대기 에이전트에 답하기")를 정한다.
앞 절반인 명령 팔레트는 [`COMMAND_PALETTE_SRS.md`](./COMMAND_PALETTE_SRS.md) 가 다뤘다.

### 1.2 범위 (Scope)

**포함**
- **알림 문구** — 알림 센터 항목의 `알림 신호` 를 "무엇 때문에 부르는지" 로 바꾼다. 데스크톱 알림 제목에 기다리는 도구 이름을 붙인다

**미포함**: §6 비목표. "나를 기다림" 요약 구역, `다음 대기로` 단축키, 상태바 `⚑ 기다림 n` 은 사용자 결정으로 뺐다(§1.4).

### 1.3 정의 (Definitions)

| 용어 | 정의 |
|---|---|
| **기다림** | 에이전트의 활동 상태(`app._activity` 의 `state`)가 `waiting` 인 것. 화면 말도 **기다림**이다(FR-UXC-50). claude 어댑터는 `PermissionRequest` 훅과 `permission_prompt`·`elicitation_dialog`·`elicitation_url_dialog`·`agent_needs_input` 알림에서 이 상태를 보고한다(`agentadapter/src/claude.rs`) |
| **주의 항목** | `app._attn` 의 항목(알림 센터·배지가 세는 것). 사유(`reason`)는 `done`·`waiting`·`idle`·`signaled` 또는 `otterctl notify` 가 준 다른 글자다 |

> 이름이 겹친다: 서버의 `httpapi/src/inbox.rs` 는 **에이전트 메시지 전달 대기열**이고 이 SRS 와 무관하다. 이 SRS 는 새 코드 이름에 `inbox` 를 쓰지 않고 `waiting` 을 쓴다.

### 1.4 인터뷰로 확정한 것 (2026-12-12)

| 질문 | 답 |
|---|---|
| ⚑ "나를 기다림" 구역 (D-37 "상태로 자리를 옮기지 않는다" 와의 관계) | 1차 인터뷰: 카드는 제자리, 패널 위에 요약 줄만 → **SRS 검토에서 뺀다(2026-12-12 사용자: "나를 기다림 하지 말자")**. 카드·패널은 바뀌지 않는다 |
| `다음 대기로` | 1차 인터뷰: 기본 키 `Ctrl+Shift+G` → **SRS 검토에서 뺀다(2026-12-12 사용자: "기다리는 에이전트 관련 빼. 지금도 불편하지 않고 구현시 오히려 복잡해")** |
| 상태바 `⚑ 기다림 n`(6.2 표) | **넣지 않는다** |

## 2. 전체 설명 (Overall Description) — 지금 사실

- 활동 상태는 `app._activity`(Map: toolId → `{state, tool, detail, …}`)다. 기다림이면 `tool` 은 권한을 묻는 도구 이름(예: `Bash`), `detail` 은 그 내용(명령·알림 문)이다.
- 상태 어휘는 이미 하나다(UX_CONSISTENCY_SRS §3.5): 말 `AGENT_STATE_LABEL`(대기), 기호 `AGENT_STATE_ICON`(`hourglass`), 색 `--attn-text`. 조사 문서 6.4 의 `⚑` 기호 표는 그 SRS 가 대신했다 — 이 SRS 는 지금 어휘를 쓴다.
- 알림 센터 항목(`attn-center-view.js` `_attnCenterRender`)의 사유 글자는 `reason==='idle'` 이면 `작업 멈춤`, 그 밖은 모두 `알림 신호`(`attn.reason_signal`)다 — `done`·`waiting` 도 `알림 신호` 로 보인다(UX-16).
- 데스크톱 알림(`attn-controller.js` `_attnDesktopNotify`)의 제목은 사유별 `attn.head_*`(작업 완료·입력 대기 중·작업이 멈췄습니다·주의가 필요합니다)다. 본문은 `_attnDetail`(활동의 `detail`)과 자리다.

## 3. 요구사항 (Requirements)

### 3.1 알림 문구

| ID | 요구사항 | 우선 |
|---|---|---|
| FR-AWT-1 | 알림 센터 항목의 사유 글자는 사유마다 다르다: `waiting` → 대기 말(`attn.head_waiting`) 뒤에 활동의 `tool` 이 있으면 ` · tool`, `done` → `attn.head_done`, `idle` → `attn.reason_idle`(지금 그대로), 그 밖(`signaled`·임의 글자) → `attn.head_other` | 필수 |
| FR-AWT-2 | `attn.reason_signal`(`알림 신호`·`Alert signal`)은 쓰는 곳이 없어지므로 ko·en 사전에서 지운다 | 필수 |
| FR-AWT-3 | 데스크톱 알림 제목도 `waiting` 이면 활동의 `tool` 을 ` · tool` 로 붙인다. 다른 사유의 제목과 본문은 그대로다 | 필수 |
| FR-AWT-4 | 센터 항목의 근거(`sig`)는 새 사유 글자를 포함한다 — 같은 도구의 사유가 바뀌면 그 줄이 다시 그려진다(FR-RPT-2) | 필수 |

**동작 변경 기록 (FR-AWT-1)** — 이전: 알림 센터 사유가 멈춤이 아니면 모두 `알림 신호` / 새: 끝남·대기(도구)·주의 필요로 나뉜다 / 이유: UX-16 — 끝남인지 입력 대기인지 모른다.

> **UX_QA_FIX_SRS FR-UQF-172 로 개정 (2026-12-27)**: 이전 — `attn.head_waiting` 의 한국어는 `입력 대기 중` 이었다. / 지금 — 카드와 같은 `기다림` 이다. / 이유 — 같은 상태를 화면과 설명서가 세 이름으로 불렀다.

## 4. 검증 (Verification)

| ID | 대상 | 방법 |
|---|---|---|
| TC-AWT-1 | FR-AWT-1·4 | e2e: 사유 `waiting`(도구 `Bash`)·`done`·`signaled` 주의 항목이 센터에서 `기다림 · Bash`·`작업 완료`·`주의가 필요합니다` 로 보인다. `알림 신호` 는 어디에도 없다 |
| TC-AWT-2 | FR-AWT-2 | unit: 새 키가 ko·en 사전에 있고 `attn.reason_signal` 은 없다 (TC-UXC-10 류) |
| TC-AWT-3 | FR-AWT-3 | unit: 데스크톱 알림 제목 조립(`Notification` 대역) |
| TC-AWT-9 | 회귀 | `make gates`, 단위 전체, e2e 전체 |

## 5. 가정 (Assumptions)

- **A-1** 기다림(`waiting`) 주의 항목의 도구 이름은 그 시점 활동 상태의 `tool` 에서 읽는다 — `_attnDetail` 이 `detail` 을 읽는 것과 같은 근거(서버가 활동을 먼저 갱신한 뒤 알람을 쏜다). `tool` 이 비면 붙이지 않는다

## 6. 비목표 (Non-goals)

- 작업 패널의 "나를 기다림" 요약 구역, `다음 대기로` 단축키 (사용자 결정 — 지금도 불편하지 않고 구현이 복잡해진다)
- 상태바 `⚑ 기다림 n` (사용자 결정 — 3단계 골격에서 다시 본다)
- 카드 자리 옮기기·대기 끌어올리기 (D-37 유지)
- 알림 종·배지 셋의 통합(6.2 "알림 종 없앤다") — 3단계 활동 막대에서
- 상태 기호를 `⚑` 로 바꾸기 — 상태 어휘는 UX_CONSISTENCY_SRS §3.5 그대로
- 리더 키(6.9의 `Ctrl+Shift+Space j`)

## 7. 리스크

| 리스크 | 등급 | 대응 |
|---|---|---|
| 사전에서 지운 `attn.reason_signal` 을 다른 곳이 읽는다 | LOW | 지우기 전에 참조를 찾는다(지금은 `attn-center-view.js` 한 곳) |

