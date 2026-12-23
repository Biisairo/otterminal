# Run · Telegram · 채팅 사용성 개선 — 인계 문서

> 스펙(정본): [UX_RUN_TELEGRAM_SRS.md](./UX_RUN_TELEGRAM_SRS.md) — 발견 59, 요구 FR-URT-1~93, 결정 D-URT-1~5
> 직전 세션: 2026-12-23. 3단계를 끝냈다. FR-URT-44(반응)만 남았다. 4단계의 코드는 읽지 않았다

## 착수 블록 — 이번 세션의 지시 전부

사용자는 3단계 보고를 받고 **4단계(이슈 트리)로 넘어가라**고 했다(2026-12-23, "다음으로."). 리스크는 MEDIUM 이다.

1. SRS 의 §2 RUN-03 · 11 · 17, §3.1 의 FR-URT-30~35, §3.5(NFR-URT-1 · 2 · 5), §4(D-URT-5)와 §4.1, §6 의 V-URT-8 · 9 를 읽는다. 고칠 문서는 §9 다(`ISSUE_TREE_OPS_SRS` FR-ITC-11 · 17, `features.md`).
2. 브랜치가 `ux/run-telegram` 이고 `git status` 가 깨끗한지 본다. main 병합과 push 는 사용자가 분명히 지시할 때만 한다.
3. 아래 순서로 구현한다. 항목마다 실패하는 시험 → 구현 → 바뀐 부분의 시험 → 커밋이다.
4. 끝나면 `make gates` · `make unit` · 관련 e2e 를 돌리고, SRS 머리의 「남은 것」 을 고치고, 사용자에게 보고한 뒤 5단계를 시작할지 묻는다.

| 순서 | 요구 | 할 일 | 자리 |
|---|---|---|---|
| 1 | FR-URT-32 | 끝난 트리 Run 은 그 Run 의 기록에 남은 멤버로 트리를 그린다. 열린 트리의 응답은 그대로다 | `rust/crates/webserver/httpapi/src/runs_tree.rs` |
| 2 | FR-URT-30 | 처음 배율에서 글자가 11px 이상이다. 다 들어가지 않으면 사람 차례 → 작업 중 → 루트 순으로 가운데에 둔다. `맞춤` 은 그대로 | `web/js/ui/run-tree-cam.js` · `run-tree.js` |
| 3 | FR-URT-31 | `그림` · `목록` 단추. 목록은 들여쓴 한 줄 행이고 접고 편다. 모바일은 목록이 기본, 고른 값은 기기에 기억한다 | 새 파일. `run-tree.js` 는 404줄이다(상한 500) |
| 4 | FR-URT-34 | 모바일 그림 보기: 미니맵 감춤, 배율 단추는 영역 밖, 두 손가락 확대·이동, 한 손가락은 화면 스크롤 | `run-tree.js` `_runTreeWire`(포인터 하나만 다룬다), 계산은 `run-tree-cam.js` `runCamZoomAt`, CSS 의 `touch-action` |

FR-URT-33 · 35 는 1단계에서 끝났다.

## 사용자 답을 기다리는 것

- **A-1**: 1:1 대화방의 토픽에서 봇이 👀 반응을 달 수 있는지 휴대폰으로 본다. 어느 봇과 서버로 볼지 사용자에게 물었고 답이 아직 없다. 시험용 봇과 임시 서버를 권했다. 답이 오면 확인하고 FR-URT-44 를 구현한다(`bridge/inbox.rs` `send_room` 의 성공 자리, 실패해도 전송은 성공). 안 되면 요구를 고친다. 4단계는 이것을 기다리지 않는다

## 끝난 것

| 단계 | 커밋 | 내용 |
|---|---|---|
| 1 | `45d2f81f` ~ `e665c099` | 종료·삭제 확인, 노드의 세 줄, Telegram 첨부와 `[들어가서 보내기]`, 채팅의 `보내기` |
| 2 | `8d7d65c9` | 그래프 응답의 `summary` (FR-URT-21) |
| 2 | `19464584` | 상태·사건 이름 (FR-URT-14) |
| 2 | `bfec0d48` | 목록 · 끝난 Run · `⋯` 메뉴 (FR-URT-3~5 · 10~13 · 15) |
| 2 | `c5cc302d` | 멤버 줄 꺾기 (FR-URT-23) |
| 2 | `0adc5bdf` | 확인이 필요한 멤버 · 보고 · 타임라인 · 불러오는 중 · 멤버별 실패 (FR-URT-15 · 20 · 21 · 24 · 25 · 27 · 28) |
| 2 | `97c435be` | 덮개 패널 닫기 · 팔레트의 Run (FR-URT-16 · 26) |
| 2 | `5d55fd55` · `439cec1e` | 문서, 에이전트 상태의 말, 줌 설명 |
| 3 | `92f7f430` · `d4b05bee` | 알림·채팅 큐 나누기, 버린 글의 수 (FR-URT-40 · 41) |
| 3 | `c7c0063d` | 답장과 글의 짝 파일 (FR-URT-50 · 51) |
| 3 | `c235fbe5` · `864e6563` | 서식, 알림의 첫 문장 (FR-URT-52 · 53) |
| 3 | `63f69544` · `97ad0feb` | 토픽 실패 · 끊긴 글 · 고친 글, 문서 (FR-URT-45 · 46) |

3단계 검증: `make gates`, Rust telegram 181 · httpapi 852 · cli 241 통과. 실제 Telegram 으로는 확인하지 않았다. JS 는 바꾸지 않아 `make unit` 과 e2e 는 돌리지 않았다.

2단계 검증: `make gates`, 단위 2315, Rust httpapi 850, 관련 e2e 134 통과. `439cec1e` 뒤에는 단위 전체와 관련 e2e 만 돌렸다(게이트 전체는 그 앞 커밋에서 통과). 실기기 확인(V-URT-90)과 e2e 전체는 하지 않았다.

## 남은 일

4단계(이슈 트리) → 5단계(Telegram 조작·설정) → 6단계(채팅·그 밖). 내용은 SRS §5 다. 단계마다 보고하고 사용자 확인을 받는다. e2e 전체는 모든 단계의 끝에 한 번 돌린다.

- **4단계에서 할 것을 사용자가 다시 말했다**: 모바일에서 Run 트리의 핀치 줌(FR-URT-34). "이미 있는 거면 계획대로 진행해"(2026-12-23). 자리는 `run-tree.js` `_runTreeWire` 이고 계산은 `run-tree-cam.js` `runCamZoomAt` 이다. 지금은 포인터 하나만 다룬다

## 사용자에게 알렸고 결정하지 않은 것

- `e2e/uiux-sweep-fix.spec.ts` V-UXS-15 는 폭 768px 이라 적혀 있지만 1280px 에서 돈다(아래 `waitForInit` 함정)

## 유효한 사용자 결정

- D-URT-1 알림의 첫 문장을 접지 않고 보인다 · D-URT-2 Telegram 에서 질문·권한 요청에 답하지 않는다 · **D-URT-3 방이 사라지면 토픽을 지운다**(권장안과 달리 지금 동작 유지) · D-URT-4 `새 글 n개` 단추 · D-URT-5 큰 트리는 읽을 수 있는 크기로
- 상태의 말은 어디서나 `작업 중` · `기다림` · `완료` · `멈춤` 이다(2026-12-23)
- 트리 위의 수식키 없는 휠 줌은 사용자 결정이다(UX_BATCH12 R8). 고치지 않는다
- 그대로 두는 것: SRS §4.1

## 3단계에서 배운 것

- 한도 문은 `bridge/gate.rs` 다. 작업자가 보내는 요청은 `enter` 를 지나고, 받는 쪽의 답은 지나지 않는다. 채팅은 밀린 알림이 0 일 때만 지난다
- 내 글에 단 답장은 답장으로 잇지 않는다. 이으면 알림 단계 `called` 에서 아무도 깨지 않는다
- 홈 표(`homelayout.rs`)를 고치면 `go_cli_golden.json` 의 도움말 목록도 고친다
- 시험 결과를 `error` 로 거르면 이름에 error 가 든 시험이 걸린다. `^error` 로 거른다
- rust-analyzer 의 `proc-macro not yet built` 와 낡은 E0107 · E0407 진단은 무시한다. cargo 를 믿는다

## 2단계에서 배운 것

- 부팅 JS 는 한국어 1,146,368 B 다. NFR-URT-2 의 1,150,000 B 까지 약 3.6KB 남았다. 새 화면 코드는 지연 묶음에 둔다
- `waitForInit` 은 모바일일 때만 `viewport` 를 쓴다. 데스크톱 폭은 `page.setViewportSize` 로 먼저 정한다
- `e2e/ui-layout-defaults.spec.ts` V-LAY-1 은 `ux-audit-fix` · `chat-ux` 등과 한 묶음으로 돌리면 실패하고, 단독이면 통과한다. `5d55fd55` 에서도 같았다. 이번 변경 탓으로 읽지 않는다. 드리프트가 기준선보다 낫다(40/50)는 알림도 있다
- `TC-UXF-41` 은 한 번 실패했고 원인은 보지 않았다. 그 뒤 4번 되풀이는 모두 통과했다
- REPL 에서 글을 바꿀 때 `replaceAll(a, b)` 의 b 에 달러 기호가 있으면 특수 문자로 풀린다. `() => b` 로 준다
- 커밋은 그 커밋에 든 시험이 모두 통과한 뒤에 한다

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
