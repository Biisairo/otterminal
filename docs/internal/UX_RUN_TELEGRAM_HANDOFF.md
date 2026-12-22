# Run · Telegram · 채팅 사용성 개선 — 인계 문서

> 스펙(정본): [UX_RUN_TELEGRAM_SRS.md](./UX_RUN_TELEGRAM_SRS.md) — 발견 59, 요구 FR-URT-1~93, 결정 D-URT-1~5
> 직전 세션: 2026-12-23. 1단계를 끝냈고, 2단계는 코드를 읽기만 했다(제품 코드는 고치지 않았다)

## 착수 블록 — 이번 세션의 지시 전부

사용자는 1단계 보고를 받고 **2단계(Run 목록과 대시보드)를 같은 브랜치에서 시작하라**고 했다(2026-12-23, "진행").

1. SRS 의 §3.1(FR-URT-3~5 · 10~16 · 20 · 21 · 23~28), §3.5, §6 의 V-URT-2~7 을 읽는다.
2. 브랜치가 `ux/run-telegram` 이고 `git status` 가 깨끗한지 본다. main 병합과 push 는 사용자가 분명히 지시할 때만 한다.
3. **2단계만** 아래 순서로 구현한다. 항목마다 실패하는 시험 → 구현 → 바뀐 부분의 시험 → 커밋이다.
4. 끝나면 `make gates` 와 관련 시험을 돌리고, SRS 머리의 「남은 것」 을 고치고, 사용자에게 보고한 뒤 3단계를 시작할지 묻는다. 3단계는 리스크가 HIGH 다.

| 순서 | 요구 | 할 일 | 자리 |
|---|---|---|---|
| 1 | FR-URT-21 (서버) | 그래프 응답의 멤버에 `summary`. 보고하기 전에는 키가 없다 | `rust/crates/webserver/httpapi/src/runs_graph.rs` `GraphMember` · `graph_members`. 값은 이미 `Member.summary` 에 있다. `docs/external/api.md` 도 고친다 |
| 2 | FR-URT-14 | 상태·사건 이름을 화면 언어로. 모르는 값은 원문 | 부팅(목록)과 `run` 묶음(대시보드)이 함께 쓴다. `AGENT_STATE_LABEL`(`web/js/core/constants.js:145`)에 working · done · waiting · idle 이 있다 |
| 3 | FR-URT-10~13 · 15 · 5 | 정렬, 끝난 Run 접기와 모두 삭제, 배지, 행의 글, 키보드, 행마다 진행 중 표시 | `web/js/ui/runs-panel.js` `_runsRow` · `web/js/core/activity-list.js` `_actRunsRows` 와 `ACTIVITY_SECTIONS` 의 `runs` |
| 4 | FR-URT-3 · 4 | 행과 대시보드 요약 줄의 `⋯` 메뉴 | `UIKit.menu(items,{at,cls:'row-menu'})`. 본보기는 `web/js/ui/sidebar-list.js:161~192`, `web/js/ui/sidebar-tabs.js` |
| 5 | FR-URT-23 | 멤버 줄을 여러 줄로 꺾는다 | `run-dashboard.js` `_runLayout` · `_runPaintGraph` · `_runEdgeEl`, 치수와 맞춤은 `run-graph-fit.js` |
| 6 | FR-URT-20 · 21 · 24 · 25 · 27 · 28 | 확인이 필요한 멤버, 보고, 타임라인, 불러오는 중과 다시 시도, 카드 정렬, 멤버별 실패 문구 | `run-view.js` `_runBuildRoot` · `_runFetch`, `run-dashboard.js` `_runPaint` · `_runPaintTimeline` · `_runCardFail` |
| 7 | FR-URT-26 · 16 | 덮개로 뜬 작업 패널 닫기, 팔레트의 `Run` 구역 | `runs-panel.js` 행 클릭, `web/js/core/command-palette.js` `PALETTE_SECTIONS` · `_items` |

## 끝난 것 — 1단계

| 커밋 | 내용 |
|---|---|
| `45d2f81f` | FR-URT-1·2 종료·삭제 확인 |
| `a414b914` | FR-URT-22 노드의 세 줄 |
| `d75a00e0` | FR-URT-33·35 잎 표시와 배율 툴팁 |
| `cbe13fbc` | FR-URT-42·43 Telegram 첨부와 `[들어가서 보내기]` (`bridge/pending.rs`) |
| `626b1ab6` | FR-URT-80·81 `보내기` · `들어가기` (`chat-send.js`) |
| `e665c099` | SRS 상태와 `features.md` 의 채팅 설명 |

검증: `make gates`, 타입 검사, JS 단위 2286, Rust(telegram 147 · httpapi 849), 관련 e2e 171 통과. 실기기 확인(V-URT-90)과 e2e 전체는 하지 않았다.

## 남은 일

2단계 → 3단계(Telegram 전달·읽기, HIGH) → 4단계(이슈 트리) → 5단계(Telegram 조작·설정) → 6단계(채팅·그 밖). 내용은 SRS §5 다. 단계마다 보고하고 사용자 확인을 받는다. e2e 전체는 모든 단계의 끝에 한 번 돌린다.

## 사용자에게 보고했고 답을 기다리는 것

- `docs/external/features.md:404` 는 트리를 `Cmd/Ctrl+휠` 로 줌하고 수식키 없는 휠은 스크롤한다고 적는다. 실제로는 수식키 없는 휠이 줌이다. 2단계에서 함께 고치겠다고 제안했지만, 사용자의 "진행" 은 2단계 시작에 대한 답이었다. 2단계 보고 때 다시 묻는다

## 유효한 사용자 결정

- D-URT-1 알림의 첫 문장을 접지 않고 보인다 · D-URT-2 Telegram 에서 질문·권한 요청에 답하지 않는다 · **D-URT-3 방이 사라지면 토픽을 지운다**(권장안과 달리 지금 동작 유지) · D-URT-4 `새 글 n개` 단추 · D-URT-5 큰 트리는 읽을 수 있는 크기로
- 트리 위의 수식키 없는 휠 줌은 사용자 결정이다(UX_BATCH12 R8). 고치지 않는다
- 그대로 두는 것: SRS §4.1

## 2단계 코드를 읽고 안 것

- `run-dashboard.js` 는 496줄이고 상한은 500줄이다. 새 구역과 타임라인은 새 짝 파일로 나누고 `web/bundles.txt` 의 `[run]` 에 더한다
- 목록의 행은 `outerHTML` 이 바뀌면 통째로 새로 만든다(`agents-controller.js` `agentsRender` → `repaint.js` `reconcileList`). `5분 전` 같은 글자만 바뀌어도 포커스가 사라진다. 1단계는 `_runsConfirmFocusKeep` 로 확인 단추의 포커스를 지켰다. FR-URT-15 의 행 포커스도 같은 문제를 푼다
- 진행 중 표시는 `_runsPending` 하나다. FR-URT-5 는 Run 마다 두어야 한다
- 카드 실패 문구는 `_runDetachErr` · `_runDetachMsg` 하나씩이다(FR-URT-28)
- 대시보드 데이터는 두 길로 온다: `_runFetch`(GET)와 `_runOnGraph`(채널 `run:<id>`). 받는 중·실패 표시는 두 길을 모두 본다
- 노드의 줄 자리는 `RUN_NODE_*_DY`, 역할 글자 수는 `RUN_NODE_ROLE_UNITS` 다. 지금 맞춤의 하한은 0.5 배(`RUN_FIT_MIN`)라 글자가 11px 아래로 내려간다. FR-URT-23 은 11px 을 요구한다
- 호(`_runEdgeEl`)는 모든 멤버가 한 줄(`RUN_ROW_Y`)에 있다고 본다. 줄을 꺾으면 x 뿐 아니라 y 도 노드마다 받아야 한다
- 탭 이름은 `web/js/core/layout-tab-add.js:107` 이 `Run <short>` 로 만든다. FR-URT-12 를 고치면 `e2e/runs.spec.ts` 의 V-RVZ-2(탭 이름 단정)와 `e2e/tab-names.spec.ts:227` 을 함께 본다
- `⋯` 로 옮기면 `.runs-close` · `.runs-del` 을 직접 누르는 시험(V-FUI-4*, TC-UXR-7, V-DEL, V-URT-1)을 새 길로 고친다. 확인을 취소한 뒤 포커스가 돌아갈 자리도 `⋯` 로 바뀐다(`_runsConfirmCancel`)
- 길게 누르기는 `mobile-sheets.js` 가 `contextmenu` 로 바꿔 보낸다. 행에 `contextmenu` 만 달면 된다. 대상 선택자는 `constants-term.js:19` 근처를 본다
- 작업 패널이 좁은 창에서 덮개가 되는 규칙의 자리는 아직 찾지 못했다(RUN-16, 폭 1000px)

## 값을 치르고 배운 것

- e2e 실행: `OTTER_E2E_RUN=/private/tmp/<새 폴더> OTTER_E2E_KEEP_PEERS=1 E2E_PORT_BASE=61247 PW_WORKERS=2 npx playwright test <파일> --reporter=line --retries=0`. 매번 빈 폴더를 쓴다. 바이너리 빌드가 들어 있다
- 화면 확인은 임시 스펙 `e2e/zz-*.spec.ts` 로 찍고 커밋하지 않고 지운다. 조사 때의 본보기는 `/private/tmp/otter-uxaudit/zz-uxaudit-1.spec.ts` 다(재부팅하면 사라질 수 있다). 멤버 8·16명과 노드 30개 트리의 가짜 데이터가 들어 있다
- Run 화면을 흉내 낼 때는 `/api/runs` 와 `/graph` 말고 채널 토픽 `runs` 와 `run:<id>` 도 `stubTopic` 으로 바꾼다
- 오류를 흉내 낼 때 `X-Error-Code` 헤더가 없으면 화면이 본문의 영어 문구를 보인다. 제품 결함이 아니다
- CSS 에서 `:not([hidden])` 로 `display` 를 적으면 게이트가 막는다. `web/style.css` 의 전역 규칙이 `[hidden]` 을 맡는다
- 묶음에 JS 파일을 더하면 `scripts/test/uiact-bundle.test.mjs` 같은 목록 시험도 본다
- Telegram 시험에서 한 시험이 `rig()` 를 여러 번 만들고 버리면 다른 시험까지 흔들린다. 가짜 서버가 같은 포트를 다시 쓰고 공유 HTTP 클라이언트가 죽은 연결을 쓰기 때문이다. 시험 하나에 서버 하나를 쓴다. 시각은 `Rig::advance` 로 옮긴다
- Rust 도구는 고정된 판으로 돌린다: `RUSTUP_TOOLCHAIN=1.96.0`(`rust/rust-toolchain.toml` 의 `channel`). `make gates` 도 같다
- 결정 표를 고치면 `cargo run … -p otter-scripts-gen-decisions` 로 `decisions.md` 를 다시 만들고 `scripts/check-decisions.sh` 를 돌린다
- auto 모드의 REPL 은 유니코드 이스케이프(백슬래시 u 네 자리)가 든 스크립트를 실행하지 않는다
- 더 많은 함정: `UX_REDESIGN_HANDOFF.md` 의 「값을 치르고 배운 것」, `FEATURE_DEV_RULES.md` §3~5

## 변하지 않는 규약

- 운영 서버와 홈(`~/.otterminal`), 운영 바이너리를 열거나 덮어쓰지 않는다. 교체는 사용자에게 먼저 묻는다
- 새 주석을 쓰지 않는다. 커밋에 AI 서명을 넣지 않는다. 동작이 바뀌면 커밋에 이전 / 새 / 이유를 적는다
- 새 문구는 한국어·영어 사전에 함께 넣는다. 치수·시간은 이름 있는 상수로 둔다
- 게이트: `make gates`, 단위: `make unit`. JS 파일 500줄, CSS 파일 크기, 부팅 JS 1,150,000 B 상한이 있다(`chat-views.js` 는 474줄, `run-dashboard.js` 는 496줄이라 새 코드는 짝 파일로 나눈다)
- 화면 배치가 바뀌면 darwin 레이아웃 기준선을 다시 뜬다. linux · win32 는 CI 산출물로 한다
- Telegram 실기기 확인(V-URT-90)은 사용자와 함께 하고, 의미 없는 대화로만 한다
