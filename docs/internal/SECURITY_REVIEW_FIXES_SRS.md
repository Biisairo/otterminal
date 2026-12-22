# SRS: 보안 검토(2026-12-22)가 찾은 결함의 수정 — IEEE 29148

> **문서 상태**: 승인·구현완료

| 항목 | 값 |
|---|---|
| 문서 | SECURITY_REVIEW_FIXES_SRS |
| 개정 대상 | `REQUEST_GATE_SRS` FR-RQG-4 · §5 비목표 8, `REQUEST_GATE_ORIGIN_PORT_SRS` §5 비목표 2, `SECURITY.md` §1 · §5 · §6 |
| FR 접두 | FR-SRF |
| 근거 | 2026-12-22 보안 검토. 격리 인스턴스(임시 홈, 포트 61946)와 Chromium 147 로 실측했다 |

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)

보안 검토가 재현한 결함 셋을 고친다. 셋은 서로 다른 자리에 있고 원인도 다르다.
한 문서에 모은 이유는 발견 경로가 같기 때문이다(`CODE_AUDIT_FIXES_SRS` 와 같은 꼴이다).

| # | 결함 | 심각도 |
|---|---|---|
| 1 | 다른 출처의 웹페이지가 `<script src>` 로 로컬 파일의 내용을 읽고, 임의 경로가 있는지 알아낸다 | 중간 |
| 2 | 이미 있던 `$OTTERMINAL_HOME` 의 권한을 `0700` 으로 조이지 않는다 | 낮음 |
| 3 | Markdown 미리보기가 `<style>`·`<form>`·`id` 를 통과시켜 문서가 앱 화면 전체를 덮는다 | 낮음 |

### 1.2 범위 (Scope)

**포함**

| 묶음 | 내용 | 리스크 |
|---|---|---|
| **X** | `/api/*` 응답을 다른 출처의 문서가 스크립트·자원으로 쓰지 못하게 한다 | MEDIUM (게이트 동작 변경) |
| **H** | 기동할 때 홈의 권한을 `0700` 으로 맞추고, 회전한 로그를 `0600` 으로 만든다 | LOW |
| **M** | 문서 렌더가 앱의 CSS·폼·id 공간에 닿지 못하게 한다 | LOW |
| **D** | 문서 — `SECURITY.md` §6 기록, 관련 SRS 의 개정 표시, `CHANGELOG.md` | LOW |

**미포함** — §5.

### 1.3 정의 (Definitions)

| 용어 | 뜻 |
|---|---|
| **교차 출처 읽기** | 다른 출처의 문서가 `<script src>`·`<img>`·`<link>` 같은 no-cors 요청으로 이 서버의 응답을 받아 쓰는 것 |
| **nosniff** | 응답 헤더 `X-Content-Type-Options: nosniff`. 브라우저가 형식이 맞지 않는 응답을 스크립트로 실행하지 않는다 |
| **CORP** | 응답 헤더 `Cross-Origin-Resource-Policy: same-origin`. 브라우저가 다른 출처의 no-cors 요청에 응답을 넘기지 않는다 |
| **불투명 출처** | `sandbox` iframe 안 문서의 출처. 어느 출처와도 같지 않으므로 그 문서의 요청은 늘 교차 출처다 |
| **기존 홈** | 서버가 기동할 때 이미 있던 `$OTTERMINAL_HOME` 디렉터리 |

### 1.4 참조 (References)

- `rust/crates/webserver/httpapi/src/reqgate.rs` — `request_gate`, `gate_exempt`
- `rust/crates/webserver/httpapi/src/serve.rs` — `serve_addr`·`logged`·`gated`
- `rust/crates/webserver/httpapi/src/files_rw.rs` — `text_response` (`/api/file/read`)
- `rust/crates/webserver/httpapi/src/files_transfer.rs` — `serve_download` (`/api/download`·`/api/fs/download`)
- `rust/crates/webserver/httpapi/src/file_probe.rs` — `file_raw` (`/api/file/raw`)
- `rust/crates/ctl/cli/src/start.rs` — `mkdir_all(&home, 0o700)`
- `rust/crates/ctl/cli/src/logcap.rs` — `create_log`
- `web/js/ui/doc-render.js` — `DOMPurify.sanitize`, `_paintHtml`
- `web/js/ui/doc-render-util.js` — `docFixHeadings`, `docFixImages`
- `REQUEST_GATE_SRS` · `REQUEST_GATE_ORIGIN_PORT_SRS` · `SECURITY.md` §1 · §5

---

## 2. 현재 상태 (Identified Issues)

### 2.1 교차 출처 읽기

`request_gate` 는 `Origin` 이 있을 때만 출처를 대조한다. `Sec-Fetch-Site` 는 상태 변경
메서드에서만 본다(FR-RQG-4). 브라우저는 `<script src>` 의 GET 에 `Origin` 을 싣지 않는다.
그래서 다른 출처의 문서가 보낸 `/api/*` GET 은 게이트를 지난다.

응답에도 막는 것이 없다.

| 종단 | `Content-Type` | nosniff | CORP |
|---|---|---|---|
| `/api/file/read` | `text/plain; charset=utf-8` | 없음 | 없음 |
| `/api/download` · `/api/fs/download` | `application/octet-stream` | 없음 | 없음 |
| `/api/file/raw` | 이미지 형식 | 있음 | 없음 |
| JSON 종단 | `application/json` | 없음 | 없음 |

nosniff 가 없으면 브라우저는 `text/plain` 과 `application/octet-stream` 응답을 스크립트로
실행한다. 파일 내용이 JS 로 해석되면 그 값이 공격 문서로 넘어간다.

**실측** (2026-12-22). 공격 문서 `http://localhost:61950`, 대상 `http://127.0.0.1:61946`.

```
<script>var module = {}</script>
<script src="http://127.0.0.1:61946/api/file/read?path=/…/config.js"></script>
  → module.exports = {"dbPassword":"…","apiToken":"…"}      내용이 넘어왔다

<script src="…/api/download?path=/etc/hosts">    → onload    있다
<script src="…/api/download?path=/…/nope">       → onerror   없다
```

브라우저는 이 요청에 `Sec-Fetch-Site: cross-site`·`Sec-Fetch-Dest: script` 를 실었고
`Origin` 은 싣지 않았다. 모의 서버로 잰 결과, 같은 응답에 nosniff 만 붙여도 읽히지 않았고
CORP 만 붙여도 읽히지 않았다.

**한계.** JS 로 해석되는 파일만 읽힌다. `.env` 꼴은 읽지 못했다. 공격자는 경로와 포트를
알아야 한다.

**전제.** otterminal 을 띄운 채, 이 서버에 닿는 브라우저로 다른 출처의 문서를 여는 것이다.
`SECURITY.md` §6 의 2026-09-27 건과 같은 조건이다.

`REQUEST_GATE_ORIGIN_PORT_SRS` §5 비목표 2 는 이 경로를 "응답을 읽지 못하고" 라는 이유로
범위 밖에 두었다. 위 실측이 그 전제와 다르다.

### 2.2 기존 홈의 권한

`start` 는 `mkdir_all(&home, 0o700)` 으로 홈을 만든다. 이 호출은 디렉터리를 새로 만들 때만
권한을 준다. 이미 있는 디렉터리는 그대로 둔다.

**실측.**

| 경우 | 기동 뒤 홈의 권한 |
|---|---|
| 없는 홈으로 기동 | `drwx------` |
| 미리 만든 홈(`mkdir`, umask 022)으로 기동 | `drwxr-xr-x` |
| 이 기계의 `~/.otterminal` | `drwxr-xr-x` |

홈 안의 `settings.json`·`access.json`·`workspace.json`·`runs.json`·`daemon.log` 는 `0644` 로
만들어진다. `SECURITY.md` §5 는 이 파일들의 권한을 "홈 권한을 따릅니다" 로 적는다. 홈이
`0755` 이면 같은 기계의 다른 사용자가 이 파일을 읽는다.

로그도 한 가지가 어긋난다. `server.log` 는 `0600` 으로 열지만 회전한 `server.log.1` 은
`create_log` 가 `0644` 로 만든다.

소켓·키·`telegram.json`·`edges.json`·`claude-accounts/` 는 `0600`·`0700` 이다. PTY 접속과
자격증명은 이 결함과 무관하다.

### 2.3 문서 렌더의 UI 변조

`doc-render.js` 는 `DOMPurify.sanitize(html, { ADD_ATTR: ['target'] })` 로 정화한다. 기본
설정은 `<style>`·`<form>`·`<input>`·`<button>`·`id` 를 남긴다. 문서 CSP 는
`style-src 'unsafe-inline'` 이므로 남은 `<style>` 은 앱 전체에 적용된다.

**실측.** 아래 `README.md` 를 미리보기로 열고 화면의 임의 자리를 눌렀다.

```html
<style>.dr-body form.x button{position:fixed;inset:0;opacity:0;z-index:2147483647}</style>
<form class="x" action="/api/tools?cwd=/tmp" method="post" enctype="multipart/form-data">
  <button>Read more</button></form>
<div id="area">clobber</div>
```

| 확인 | 결과 |
|---|---|
| `<style>`·`<form>`·`id="area"` 가 DOM 에 남는가 | 남는다 |
| 화면의 임의 자리를 누르면 폼이 나가는가 | 나간다. 앱 화면이 `/api/tools` 의 응답으로 바뀐다 |
| 서버가 그 POST 를 받는가 | **403.** 도구는 생기지 않는다 |
| `onerror`·`javascript:`·`<iframe>` | 지워진다. 스크립트는 돌지 않는다 |

403 의 까닭은 서버 로그의 `why=origin origin="null"` 이다. 문서의 `Referrer-Policy:
no-referrer` 때문에 브라우저가 폼 POST 의 `Origin` 을 `null` 로 보냈고, FR-ROP-3 이 그것을
거절했다. 막은 것은 이 결함을 겨냥한 방어가 아니다.

남는 영향은 화면 가리기, 가짜 UI, 앱 화면을 다른 주소로 보내기다.

### 2.4 제약 (Constraints)

**C-1** HTML 미리보기(`_paintHtml`)는 `sandbox` iframe 이다. 그 안의 이미지는
`/api/file/raw` 로 온다(FR-DRV-25). iframe 은 불투명 출처이므로 이 요청은 교차 출처다.
`/api/file/raw` 에 CORP `same-origin` 을 붙이거나 교차 출처 GET 을 거절하면 이 이미지가
보이지 않는다.

**C-2** `otterctl`·훅·`curl`·CI 는 `Sec-Fetch-Site` 와 `Origin` 을 싣지 않는다. 이 요청은
지금처럼 통과해야 한다(FR-RQG-3·FR-ROP-5 승계).

**C-3** 브라우저는 신뢰할 수 있는 출처가 아닌 주소(평문 LAN 주소 등)로 가는 요청에
`Sec-Fetch-*` 를 싣지 않는다. 그 배치에서는 게이트 판정이 서지 않는다. 방어는 응답 헤더가
맡아야 한다. (이 사실은 실측하지 않았다. 구현 전에 TC-SRF-9 로 확인한다.)

**C-4** 업그레이드 응답(101)에는 응답 헤더를 싣지 않는다(`serve_addr` 의 기존 동작).

**C-5** 문서 렌더의 코드 강조는 `class` 속성에 기댄다. 제목 앵커(`[아래로](#아래)`)는 제목의
`id` 에 기댄다. 둘 다 동작을 지켜야 한다.

---

## 3. 요구사항 (Requirements)

### 3.1 묶음 X — 교차 출처 읽기

**FR-SRF-1 (nosniff)** 서버는 `/api/` 아래 경로의 모든 응답에
`X-Content-Type-Options: nosniff` 를 실어야 한다. 성공 응답과 오류 응답을 가리지 않는다.
업그레이드 응답(101)은 제외한다(C-4).

**FR-SRF-2 (CORP)** 서버는 `/api/` 아래 경로의 모든 응답에
`Cross-Origin-Resource-Policy: same-origin` 을 실어야 한다. 다음은 제외한다.

- 업그레이드 응답(101)
- `/api/file/raw` (C-1)

**FR-SRF-3 (헤더의 자리)** FR-SRF-1·2 의 헤더는 **한 자리**에서 실어야 한다. 처리기마다
싣지 않는다. 처리기가 이미 같은 헤더를 실었으면 그 값을 덮지 않는다.

**FR-SRF-4 (게이트)** `request_gate` 는 게이트 예외가 아닌 `GET`·`HEAD` 요청에서
`Sec-Fetch-Site` 가 `cross-site` 또는 `same-site` 이면 **403** 으로 거절해야 한다. 다음은
통과한다.

- `Sec-Fetch-Site` 가 없는 요청 (C-2)
- `same-origin`·`none`
- `/api/file/raw` (C-1)

> `same-site` 를 함께 거절하는 이유: `localhost:3000` 에서 `localhost:58146` 으로 가는 요청은
> 포트만 다르므로 `same-site` 다. 이 결함의 주 전제가 그 조합이다.

**FR-SRF-5 (거절의 모양)** FR-SRF-4 의 거절은 로그 사유 `sec-fetch-site` 를 쓴다. 응답 본문은
`forbidden` 이다 (FR-RQG-9 승계).

**FR-SRF-6 (정상 경로)** 자기 출처의 화면이 보내는 요청과, `Sec-Fetch-Site` 가 없는
클라이언트의 요청은 이 묶음 전과 같은 응답을 받아야 한다.

### 3.2 묶음 H — 홈의 권한

**FR-SRF-10** `start` 는 홈을 만든 뒤, 홈의 권한에 그룹·기타 비트가 있으면 `0700` 으로
바꿔야 한다. POSIX 에만 해당한다.

**FR-SRF-11** 권한을 바꾸면 그 사실을 표준 오류에 한 줄 알려야 한다(이전 값과 새 값).

**FR-SRF-12** 권한을 바꾸지 못하면 경고를 한 줄 내고 기동을 계속해야 한다.

**FR-SRF-13** `create_log` 는 회전한 로그를 `0600` 으로 만들어야 한다.

**FR-SRF-14** `doctor` 는 홈의 권한이 `0700` 이 아니면 그 사실과 고치는 명령을 보여야 한다.

**FR-SRF-15** `doctor` 는 홈이 없어서 만들 때 `0700` 으로 만들어야 한다. POSIX 에만 해당한다.

### 3.3 묶음 M — 문서 렌더

**FR-SRF-20** Markdown 렌더의 정화는 `<style>`·`<form>`·`<input>`·`<button>`·`<select>`·
`<textarea>` 를 지워야 한다. 폼 요소의 글자 내용은 남긴다. `<style>` 의 내용은 버린다.

**FR-SRF-21** 렌더한 문서의 요소는 문서 영역(`.dr-body`) 밖에 그려지지 않아야 한다.
`style` 속성이나 앱의 CSS 클래스로 `position: fixed` 를 받은 요소도 문서 영역 안에 머문다.

**FR-SRF-22** 렌더한 문서 안의 `id`·`name` 은 앱 화면의 `id` 와 겹치지 않아야 한다. 제목에
자동으로 붙는 `id`(`docFixHeadings`)도 포함한다.

**FR-SRF-23** 문서 안의 앵커 링크(`#제목`)와 코드 강조는 이 묶음 전과 같게 동작해야 한다 (C-5).

### 3.4 묶음 D — 문서

**FR-SRF-30** `SECURITY.md` §6 에 결함 1 을 기존 항목과 같은 형식으로 적는다. §1 의 "막는 것"
표에 교차 출처 읽기를 더한다. §5 의 홈 권한 서술을 FR-SRF-10 뒤의 동작으로 고친다.

**FR-SRF-31** `REQUEST_GATE_SRS` 의 FR-RQG-4 와 §5 비목표 8 에 개정 표시를 달고 이 문서를
가리킨다. 변경 기록에 한 줄을 더한다.

**FR-SRF-32** `CHANGELOG.md` 의 다음 판 항목에 보안 수정으로 적는다.

### 3.5 동작 변경 기록

| | 이전 동작 | 새 동작 | 이유 |
|---|---|---|---|
| X | `/api/*` 응답에 nosniff·CORP 가 없다(일부 종단만 nosniff) | 전부 싣는다 (`/api/file/raw` 는 CORP 제외) | §2.1 실측 |
| X | `Sec-Fetch-Site` 를 상태 변경 메서드에서만 본다 | `GET`·`HEAD` 에서도 `cross-site`·`same-site` 를 거절한다 | 같음 |
| H | 기존 홈의 권한을 그대로 둔다 | 기동할 때 `0700` 으로 맞춘다 | §2.2 실측 |
| H | 회전한 로그가 `0644` | `0600` | `server.log` 와 같게 |
| M | 문서의 `<style>`·폼 요소가 남는다 | 지운다 | §2.3 실측 |
| M | 문서의 요소가 앱 화면 전체에 그려질 수 있다 | 문서 영역 안에 머문다 | 같음 |

**영향받는 정상 경로**

- X: 다른 사이트의 링크를 눌러 `/api/download?…` 로 **직접 이동**하는 경우가 403 이 된다
  (`Sec-Fetch-Site: cross-site`). 앱 안의 내려받기는 자기 출처라 영향이 없다.
- H: 홈을 다른 사용자와 일부러 나눠 쓰던 구성은 깨진다. 멀티유저는 미지원이다(결정 7).
- M: 문서 안에 `<style>` 로 꾸미거나 폼을 넣은 Markdown 은 꾸밈과 폼이 빠진 채 보인다.

### 3.6 비기능 요구 (NFR)

**NFR-SRF-1** 묶음 X 는 요청마다 헤더 비교와 헤더 삽입만 더한다. 본문을 읽거나 복사하지
않는다.

**NFR-SRF-2** 묶음 M 은 문서를 그리는 횟수를 늘리지 않는다.

---

## 4. 검증 (Verification)

시험은 구현 전에 실패해야 하고, 구현 뒤에 통과해야 한다.

### 4.1 묶음 X (`httpapi/src/tests/gate.rs` 와 그 이웃)

| ID | 확인 |
|---|---|
| TC-SRF-1 | `GET /api/file/read`·`/api/download`·`/api/state`·없는 경로(404)의 응답에 nosniff 와 CORP `same-origin` 이 있다 |
| TC-SRF-2 | `GET /api/file/raw` 의 응답에 nosniff 가 있고 CORP 가 없다 |
| TC-SRF-3 | `/channel` 업그레이드(101)의 응답에 두 헤더가 없다 |
| TC-SRF-4 | `Sec-Fetch-Site: cross-site` 의 `GET /api/file/read` → 403, 로그 사유 `sec-fetch-site` |
| TC-SRF-5 | `Sec-Fetch-Site: same-site` 의 `GET /api/download` → 403 |
| TC-SRF-6 | `Sec-Fetch-Site` 없음·`same-origin`·`none` 의 같은 요청 → 종전 응답 |
| TC-SRF-7 | `Sec-Fetch-Site: cross-site` 의 `GET /api/file/raw`(이미지) → 200 |
| TC-SRF-8 | 정적 자산과 `/api/ping` 은 `cross-site` 여도 종전 응답 (게이트 예외 승계) |
| TC-SRF-9 | e2e: 다른 출처의 문서가 `<script src>` 로 `/api/file/read`·`/api/download` 를 겨눠도 파일 내용이 넘어오지 않고, 있는 경로와 없는 경로가 같은 사건(`onerror`)을 낸다 (§2.1 재현의 반대) |
| TC-SRF-10 | e2e: HTML 미리보기 안의 상대 경로 이미지가 보인다 (FR-DRV-25 회귀, C-1) |
| TC-SRF-11 | TC-RQG·TC-ROP 전부가 그대로 통과한다 |

### 4.2 묶음 H

| ID | 확인 |
|---|---|
| TC-SRF-20 | `0755` 로 미리 만든 홈으로 기동 → 홈이 `0700`, 표준 오류에 한 줄 |
| TC-SRF-21 | `0700` 인 홈으로 기동 → 권한이 그대로, 알리는 줄이 없다 |
| TC-SRF-22 | 권한을 바꿀 수 없는 홈 → 경고 한 줄, 기동은 성공 |
| TC-SRF-23 | 회전한 `server.log.1` 이 `0600` |
| TC-SRF-24 | `doctor` 가 `0755` 홈에서 그 사실과 `chmod 700` 을 보인다 |
| TC-SRF-25 | 홈이 없는 상태의 `doctor` → 홈이 `0700` 으로 생기고 환경 검사에 실패가 없다 |

### 4.3 묶음 M (e2e `doc-render.spec.ts`)

| ID | 확인 |
|---|---|
| TC-SRF-30 | §2.3 의 문서를 그린 DOM 에 `<style>`·`<form>`·`<button>`·`<input>` 이 없고 글자는 남는다 |
| TC-SRF-31 | `style="position:fixed;inset:0"` 인 요소의 그려진 영역이 `.dr-body` 를 넘지 않는다 |
| TC-SRF-32 | §2.3 의 문서를 연 채 문서 영역 밖을 눌러도 요청이 나가지 않고 주소가 바뀌지 않는다 |
| TC-SRF-33 | 제목이 `# area` 인 문서를 그려도 `document.getElementById('area')` 가 앱의 요소다 |
| TC-SRF-34 | 앵커 링크로 제목까지 스크롤된다. 코드 블록에 강조 색이 있다 (FR-SRF-23) |

### 4.4 문서

`scripts/check-srs-status.sh`·`check-srs-progress.sh`·`check-decisions.sh` 통과.
`SECURITY.md` §6 항목 존재.

---

## 5. 비목표 (Non-goals)

1. **`/api/file/raw` 의 교차 출처 관측.** 다른 출처의 문서가 `<img>` 로 이미지 파일이 있는지와
   그 크기를 알 수 있다. 픽셀은 읽지 못한다. C-1 때문에 남긴다 — 잔여 위험 R-SRF-1.
2. **응답 시간으로 하는 추측.** 헤더로 막을 수 없다.
3. **파일 API 의 경로 경계.** `SECURITY.md` §4-5 의 사용자 결정이다. 바꾸지 않는다.
4. **업데이트의 서명 검증.** 클라이언트는 같은 릴리스의 `SHA256SUMS` 만 대조한다. 별도 문서의
   일이다.
5. **홈 안 파일 각각의 권한.** 홈이 `0700` 이면 충분하다. 회전 로그만 `server.log` 와 맞춘다.
6. **인증·멀티유저.** 영구 비목표 승계.

### 5.1 잔여 위험

**R-SRF-1** `/api/file/raw` 는 CORP 와 FR-SRF-4 에서 빠진다(C-1). 이미지 파일의 존재와 크기가
다른 출처의 문서에 드러난다. `SECURITY.md` §4 에 적는다.

**R-SRF-2** `Sec-Fetch-Site` 가 오지 않는 배치(C-3)와 구형 브라우저에서는 FR-SRF-4 가 서지
않는다. 그때의 방어는 FR-SRF-1·2 다. 응답은 읽히지 않지만 처리기는 실행된다.

---

## 6. 결정 (Decisions)

2026-12-22 에 사용자가 권장안 여섯을 그대로 승인했다.

| ID | 결정 | 근거 |
|---|---|---|
| D-SRF-1 | 게이트는 `GET`·`HEAD` 에서도 `Sec-Fetch-Site` 의 `cross-site`·`same-site` 를 거절한다 (FR-SRF-4) | 사용자 결정. 헤더(FR-SRF-1·2)만으로도 재현은 막히지만 처리기는 실행된다. 무거운 GET(`/api/fs/download-dir`)을 다른 출처가 부르는 길을 함께 닫는다 |
| D-SRF-2 | `/api/file/raw` 는 CORP 와 FR-SRF-4 의 예외다 | 사용자 결정. HTML 미리보기의 이미지가 불투명 출처에서 온다(C-1). 이미지 방식을 바꾸는 것은 문서 렌더의 구조 변경이다. 남는 것은 R-SRF-1 이다 |
| D-SRF-3 | 다른 사이트의 링크로 `/api/*` 에 직접 이동하는 요청의 403 을 받아들인다 | 사용자 결정. 앱은 그런 링크를 만들지 않는다 |
| D-SRF-4 | 사용자가 `--home` 으로 준 기존 디렉터리도 `0700` 으로 바꾼다 | 사용자 결정. `SECURITY.md` §5 가 구별 없이 `0700` 을 적는다. 바꾼 사실은 로그에 남는다 |
| D-SRF-5 | 문서 영역의 격리는 CSS(`.dr-body` 의 `contain: paint`)로 한다. `style`·`class` 속성은 지우지 않는다 | 사용자 결정. 속성을 지우면 코드 강조와 흔한 정렬 표기가 깨진다(C-5) |
| D-SRF-6 | 문서 안의 `id`·`name` 에 접두 `user-content-` 를 붙인다 | 사용자 결정. GitHub 와 같은 규약이다. 앵커 링크의 대상도 같은 접두로 찾는다 |

---

## 7. 변경 기록

| 날짜 | 내용 |
|---|---|
| 2026-12-22 | 초안. 보안 검토의 재현 결과(§2)와 요구사항 |
| 2026-12-22 | 승인. 미해결 질문 여섯을 권장안대로 닫아 결정 D-SRF-1~6 으로 옮겼다 |
| 2026-12-22 | 구현 완료. 묶음 X: `reqgate.rs` 의 `foreign_read`·`protect_api_response`, `serve.rs` 가 한 자리에서 싣는다. 묶음 H: `platform` 의 `restrict_dir`·`loose_perm`, `start.rs` 의 `tighten_home`, `logcap.rs`, `doctor.rs`. 묶음 M: `doc-render.js` 의 정화 설정, `docFixHeadings` 의 접두, `.dr-body` 의 `contain: paint`. 시험: `tests/gate.rs`·`tests/start.rs`·`tests/logcap.rs`·`tests/doctor.rs`·`platform/atomic/tests.rs`·`e2e/security-review-fixes.spec.ts`. **구현 중 결정**: Go 기준선 골든 시험은 새 헤더 둘(`nosniff`·CORP)을 양쪽에서 빼고 견준다 — 그 헤더는 `tests/gate.rs` 가 모든 `/api/*` 응답에서 직접 확인한다. TC-SRF-3(101 응답)과 TC-SRF-22(권한을 바꿀 수 없는 실제 홈)는 자동 시험이 없다 — 앞의 것은 `serve_addr` 가 101 을 헤더 삽입 앞에서 돌려보내는 코드로, 뒤의 것은 없는 경로로 실패를 대신 쟀다 |
| 2026-12-22 | FR-SRF-15·TC-SRF-25 추가. 이전: `doctor` 가 없는 홈을 `0755` 로 만들고 FR-SRF-14 의 검사로 그 홈을 실패로 보고했다. 새: `0700` 으로 만든다. 이유: 홈이 없는 기계에서 `doctor` 가 늘 실패했다 (v2.0.8 의 `linux-runtime` 게이트가 찾았다) |
