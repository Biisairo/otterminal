# SRS: 웹 UI 수달 그림 — 빈 자리·연결 끊김·프로필 — IEEE 29148

> **문서 상태**: 승인·구현완료

- 준수 표준: IEEE/ISO/IEC 29148:2018
- 작성일: 2026-11-30
- 근거: `GUI_APP_HANDOFF.md` §2.0 (사용자 결정 2026-11-30), 시안 `/tmp/otter-webmock/web-art-mock-v3.png`

---

## 1. 개요

### 1.1 목적

웹 UI 의 빈 화면·연결 끊김·프로필에 브랜드 수달 그림(`web/assets/brand/*.svg`)을 넣는다.
GUI 판(GUI_APP_SRS §3.11)과 같은 그림 묶음을 쓰고, 자리마다 어떤 그림을 쓸지를 이 문서가 정한다.

### 1.2 범위

포함:

- 메인 화면의 빈 자리 세 곳: 빈 분할 칸(`.slot-empty-hint`), 편집기 빈 화면(`.ed-empty`), 채팅 창 빈 화면(`.chat-window-empty`).
- 패널의 빈 자리: Activity 의 빈 구역(`.ag-sec-empty` — 에이전트 없음·백그라운드 도구 없음 등).
- 터미널 연결 끊김 오버레이(`.tp-overlay`).
- 설정 ▸ 프로필 맨 위의 아바타 카드.

제외 (비목표):

- 일하는 화면(터미널·편집기 본문·Git 목록)과 목록 안의 작은 "결과 없음" 줄. Git 빈 화면(`.git-empty`)도 여기에 든다.
- 아바타 색을 기기 `#번호` 에서 고르는 일(미결 아이디어). 이번에는 `otter-14` 하나다.
- 새 그림 파일. 이미 있는 13개만 쓴다.
- 그림의 다크·라이트 테마별 변형.

### 1.3 용어

| 용어 | 정의 |
|---|---|
| 그림 자리 | 빈 화면 안내 글 위에 그림을 하나 두는 자리. `.ui-empty-art` 표지 클래스가 연다 |
| 장식 그림 | 뜻을 전하지 않는 그림. 접근성 트리에 잡히지 않는다(의사 요소 또는 `alt=""`·`aria-hidden`) |
| 연결 끊김 | 터미널 소켓이 닫혔거나(`close`) 오류로 끊긴(`error`) 상태. 도구 종료(`exit`)·부드러운 다시 읽기는 아니다 |

### 1.4 참조

- `docs/internal/GUI_APP_SRS.md` §3.11 — 그림 규칙(배너·상태 그림)
- `docs/internal/OTTERMINAL_RENAME_SRS.md` FR-AST — 브랜드 자산 저장
- `docs/internal/KIT_COMPONENTS_SRS.md` — `.ui-empty`·`.ui-empty-center`
- `web/js/core/attn-favicon.js` — 상태색(빨강·초록·노랑)의 뜻

### 1.5 사용자 결정 (2026-11-30, 확정)

| ID | 결정 |
|---|---|
| D-WBA-1 | 메인 화면의 빈 자리는 `otter-04`(터미널 든 수달)로 통일한다 |
| D-WBA-2 | 패널의 빈 자리는 `otter-face` 다 |
| D-WBA-3 | 터미널 연결 끊김은 `otter-14-red` 48px 을 제목 위에 둔다 |
| D-WBA-4 | 설정 ▸ 프로필 맨 위에 `otter-14` 아바타와 기기 이름·`#번호` 카드를 둔다 |
| D-WBA-5 | `otter-02`(글자 로고 배너)는 배너 자리에만 쓴다. 빈 화면·아이콘·확인 창에 쓰지 않는다 |
| D-WBA-6 | 일하는 화면과 목록 안의 "결과 없음" 줄에는 그림을 넣지 않는다 |

---

## 2. 전체 설명

### 2.1 제품 관점

정적 자산은 이미 `otter-web-assets` 가 임베드해 `/assets/brand/` 로 서빙한다. 서버 변경은 없다. 바뀌는 것은 웹 CSS·JS·`index.html` 이다.

### 2.2 제약

- C-1: 연결 끊김 화면은 서버가 멈춘 뒤에 서므로 그때 그림을 받을 수 없다. 그 그림은 서버가 살아 있을 때 미리 읽어 둔 것이어야 한다.
- C-2: CSP 는 `img-src 'self' data: blob:` 다. 같은 출처의 SVG 는 그대로 쓸 수 있다.
- C-3: 간격은 토큰(`--sp-*`)으로만 준다(`check-spacing.mjs`). CSS 가 읽는 커스텀 프로퍼티는 어딘가에서 정의돼야 한다(`check-css-vars.mjs`). 색 리터럴을 새로 쓰지 않는다(`check-hardcoded-color.mjs`).
- C-4: CSS 는 `web/` 바로 아래에서 읽히므로 그림 주소는 `assets/brand/<이름>.svg` 다.

---

## 3. 요구사항

### 3.1 공용 그림 자리 (묶음 A)

| ID | 요구 | 등급 |
|---|---|---|
| FR-WBA-1 | `style-kit.css` 는 `.ui-empty-center.ui-empty-art::before` 를 정의한다. 그 자리는 `--art`(그림 주소)·`--art-w`(폭)·`--art-ar`(가로세로 비)를 읽어 안내 글 위에 그림을 그린다. 그림은 의사 요소라서 접근성 트리에 잡히지 않는다. | 필수 |
| FR-WBA-2 | 그림을 쓰는 클래스는 `--art`·`--art-w`·`--art-ar` 만 정한다. 그리는 규칙을 다시 적지 않는다. | 필수 |
| FR-WBA-3 | `.ui-empty-art` 가 없는 `.ui-empty-center`(Git 빈 화면, 화면 묶음을 읽는 중 자리표시 등)는 지금과 같다 — 그림도, 그림 몫의 간격도 없다. | 필수 |

### 3.2 메인 화면의 빈 자리 (묶음 M)

| ID | 요구 | 등급 |
|---|---|---|
| FR-WBA-10 | 빈 분할 칸(`.slot-empty-hint`), 편집기 빈 화면(`.ed-empty`), 채팅 창 빈 화면(`.chat-window-empty`)은 `ui-empty-art` 클래스를 갖고, 그림은 `otter-04` 다(D-WBA-1). | 필수 |
| FR-WBA-11 | 세 자리의 그림 폭은 같다. 폭은 이름 있는 토큰 하나(`--art-main-w`)로 정한다. | 필수 |

### 3.3 패널의 빈 자리 (묶음 P)

| ID | 요구 | 등급 |
|---|---|---|
| FR-WBA-20 | Activity 의 빈 구역(`.ag-sec-empty`)은 안내 글 위에 `otter-face` 를 장식 그림으로 보이고, 글을 가운데로 맞춘다(D-WBA-2). | 필수 |
| FR-WBA-21 | 레일(`[data-rail]`)에서는 지금처럼 빈 구역 전체가 숨는다 — 그림도 보이지 않는다. | 필수 |

### 3.4 터미널 연결 끊김 (묶음 T)

| ID | 요구 | 등급 |
|---|---|---|
| FR-WBA-30 | 연결 끊김(`close`·`error`) 오버레이는 제목(`.tp-ov-title`) 위에 `otter-14-red` 를 48px 로 보인다. 그림은 `alt=""`·`aria-hidden="true"` 인 `<img class="tp-ov-art">` 다(D-WBA-3). | 필수 |
| FR-WBA-31 | 도구 종료(`exit`)·다시 읽기(`reconnect`) 오버레이에는 그림이 없다. | 필수 |
| FR-WBA-32 | 그림은 서버가 살아 있을 때 미리 읽는다: `term-pane.js` 를 처음 쓸 때 그 주소의 이미지를 하나 만들어 문서가 끝날 때까지 붙잡아 둔다. 오버레이의 `<img>` 는 같은 주소를 쓰므로 브라우저의 "사용 가능한 이미지 목록"(HTML 표준)에서 바로 그려진다(C-1). | 필수 |
| FR-WBA-33 | 그림 주소는 이름 있는 상수(`TERM_LOST_ART`) 하나다. | 필수 |

### 3.5 프로필 카드 (묶음 F)

| ID | 요구 | 등급 |
|---|---|---|
| FR-WBA-40 | 설정 ▸ 프로필 패널 맨 위에 카드(`.pf-card`)가 있다. 왼쪽은 `otter-14` 아바타(`alt=""`·`aria-hidden="true"`), 오른쪽은 기기 이름(`#pf-card-name`)과 `#번호`(`#pf-card-tag`)다(D-WBA-4). | 필수 |
| FR-WBA-41 | 카드의 이름·번호는 서버가 준 값(`GET`·`PUT /api/profile` 의 답)이다. 이름 칸에 치는 중인 글자를 따라가지 않는다. 이름 칸을 지키는 경우(FR-FLK-6)에도 카드는 서버 값으로 칠한다. | 필수 |

### 3.6 쓰지 않는 자리 (묶음 N)

| ID | 요구 | 등급 |
|---|---|---|
| FR-WBA-50 | `web/` 의 HTML·CSS·JS 는 `otter-02` 를 가리키지 않는다(D-WBA-5). | 필수 |
| FR-WBA-51 | `ui-empty-art` 를 붙이는 자리는 FR-WBA-10 의 셋뿐이다(D-WBA-6). | 필수 |

---

## 4. 검증

### 4.1 자동 시험 (`web/js/test/brand-art.test.mjs`, `profile-panel.test.mjs`)

| TC | 대상 | 확인 |
|---|---|---|
| TC-WBA-1 | FR-WBA-1·2 | `style-kit.css` 에 `.ui-empty-center.ui-empty-art::before` 규칙이 있고 `var(--art)`·`var(--art-w)`·`var(--art-ar)` 를 읽는다 |
| TC-WBA-2 | FR-WBA-10·11 | `.slot-empty-hint`·`.ed-empty`·`.chat-window-empty` 의 `--art` 가 `otter-04.svg` 이고 `--art-w` 가 `var(--art-main-w)` 다. 세 자리를 만드는 JS 가 `ui-empty-art` 를 붙인다 |
| TC-WBA-3 | FR-WBA-20 | `.ag-sec-empty` 의 그림이 `otter-face.svg` 다 |
| TC-WBA-4 | FR-WBA-30·31 | `TermPane._showOverlay` 를 `close`·`error` 로 부르면 첫 자식이 `.tp-ov-art`(주소 `TERM_LOST_ART`, `aria-hidden`)다. `exit`·`reconnect` 는 그림이 없다 |
| TC-WBA-5 | FR-WBA-32·33 | `TERM_LOST_ART` 는 `assets/brand/otter-14-red.svg` 이고 파일이 있다. 오버레이가 서기 전(서버가 살아 있을 때) 이미 그 주소의 이미지를 하나 만들었다 |
| TC-WBA-6 | FR-WBA-40·41 | 패널을 읽으면 카드에 서버 이름·`#번호` 가 칠해진다. 이름 칸을 고치는 중에 읽기가 끝나도 카드는 서버 값이다. `index.html` 카드의 아바타는 `otter-14.svg` 이고 장식이다 |
| TC-WBA-7 | FR-WBA-50 | `web/` 아래 HTML·CSS·JS 에 `otter-02` 가 없다 |
| TC-WBA-8 | FR-WBA-51·3 | `web/js` 에서 `ui-empty-art` 를 쓰는 자리는 세 클래스와 함께만 나온다 |
| TC-WBA-9 | 전체 | 그림이 가리키는 `assets/brand/*.svg` 가 전부 실제로 있다 |

### 4.2 게이트

`node --test web/js/test/*.test.mjs scripts/test/*.test.mjs`, `scripts/check-css-vars.mjs`·`check-spacing.mjs`·`check-hardcoded-color.mjs`·`check-i18n*.mjs`·`check-html.sh` 가 통과한다.

### 4.3 화면 확인 (수동)

격리 인스턴스(`otterminal start --isolated --foreground`)에 playwright 로 붙어 빈 분할 칸 제외 다섯 자리를 찍고 시안과 견준다. 빈 분할 칸은 DOM 시험(TC-WBA-2)으로 갈음한다(핸드오프 §5).
