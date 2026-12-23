# Run · Telegram · 채팅 사용성 개선 — 인계 문서

> 스펙(정본): [UX_RUN_TELEGRAM_SRS.md](./UX_RUN_TELEGRAM_SRS.md) — 발견 59, 요구 FR-URT-1~93, 결정 D-URT-1~5
> 직전 세션: 2026-12-23. 6단계를 끝냈다. 요구는 모두 구현했다. FR-URT-44(반응)는 실제 Telegram 에서 보지 못했고, 사용자가 쓰면서 확인한다

## 착수 블록 — 다음 세션의 지시

6단계까지 끝났다. 사용자의 답 없이 시작할 일은 없다. 답에 따라 아래를 한다.

| 사용자의 답 | 할 일 |
|---|---|
| 👀 가 붙지 않는다 | 서버 기록의 이유를 보고, Telegram 이 막는 것이면 FR-URT-44 를 되돌리고 요구를 고친다 |
| 실기기를 함께 보자 | V-URT-90 을 의미 없는 대화로만 한다 |
| main 에 합치라 | 병합 전에 `make gates` 와 e2e 를 확인한다. linux · win32 의 화면 배치 기준선은 CI 산출물로 다시 뜬다. push 는 따로 지시받았을 때만 한다 |

## 사용자 답을 기다리는 것

- **A-1**: 1:1 대화방의 토픽에서 봇이 👀 반응을 달 수 있는지는 모른다. 따로 시험하지 않고 쓰면서 보기로 했다(2026-12-23 사용자 결정). FR-URT-44 는 구현했다(`bridge/inbox.rs` 의 `react`). 실패하면 서버 기록에 `telegram: 반응을 달지 못했다: <이유>` 가 남고 글은 그대로 간다. Telegram 이 막는 것이면 구현을 되돌리고 요구를 고친다
- **V-URT-90**(실기기)은 A-1 과 함께 하자고 했다. 5단계의 등록 링크, `[알림: <단계>]` 단추, 연결 상태와 6단계의 답장 · 복사 단추, 입력칸(iOS 의 확대), `새 글 n개` 도 그때 본다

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
| 4 | `a46b81e2` | 끝난 트리 Run 의 트리 (FR-URT-32) |
| 4 | `2691dbd4` | 읽을 수 있는 처음 배율 (FR-URT-30) |
| 4 | `77b9522f` | 그림 · 목록 (FR-URT-31) |
| 4 | `b235fd28` · `885345b8` | 모바일의 두 손가락 (FR-URT-34), SRS 상태 |
| 5 | `b66e374f` | 봇 열기 · /start 등록 · 틀린 코드의 답 (FR-URT-60 · 61) |
| 5 | `0a59ce1b` | 봇 글의 두 언어 (FR-URT-75) |
| 5 | `272da27e` | 방 이름 검사 · 토픽의 알림 단계 (FR-URT-62 · 63) |
| 5 | `a53b04be` | 연결 상태 · 알림 종류 · 시험 알림의 서버 쪽, token 교체 때 offset 결함 (FR-URT-64 · 70 · 71) |
| 5 | `ae2ffe34` | 설정 네 단계 · 확인 · 안내, `features.md` (FR-URT-64~66 · 70~74) |
| 6 | `a1099635` | 답장 단추 · 모바일 입력칸 (FR-URT-82 · 83) |
| 6 | `288c120d` | 방 만들기의 막기와 이유, 서버의 코드 셋 (FR-URT-84) |
| 6 | `60bbb6ed` | 방 목록의 순서 · 둘째 줄 · 이름, `새 글 n개` (FR-URT-85 ~ 87) |
| 6 | `79a64ed0` | 복사 · 키보드 · 표 · `role="log"` (FR-URT-88) |
| 6 | `dbf5f82d` · `ae05c1b6` | 레일 배지 · 팔레트 · 알림 설명 · 자동 전환 (FR-URT-90 ~ 93) |
| 6 | `a4e564df` | darwin 화면 배치 기준선 |

6단계 검증: `make gates`, 단위 2344개 가운데 2343 통과 · 실패 0, Rust telegram 208 · httpapi 859 · chat 117 통과, 화면 배치 기준선 8 통과. e2e 전체(8샤드)는 2583 통과 · 실패 1 · 흔들림 2 였다. 실패는 TC-A11Y-2(흐림의 대비)이고 `ae05c1b6` 에서 고친 뒤 그 시험과 관련 e2e 를 다시 돌려 통과했다. e2e 전체는 다시 돌리지 않았다. 흔들린 둘(TC-TLU-11, `git-write-order` D1)은 단독 3회 되풀이에서 모두 통과했다. 유휴 60초는 요청 0건 · 외부 프로세스 0개 · 서버와 데몬 CPU 0.1% 이하다. 부팅 JS 는 한국어 1,147,672 B 다. Telegram 코드는 바꾸지 않아 나가는 데이터와 끔 상태는 5단계와 같다.

5단계 검증: `make gates`, 단위 2337개 가운데 2336 통과 · 실패 0, Rust telegram 208 · httpapi 858 통과, 관련 e2e 117 통과. 모두 가짜 Bot API 다. 실제 Telegram, e2e 전체, 화면 배치 기준선은 하지 않았다.

4단계 검증: `make gates`, 단위 2330개 가운데 2329 통과 · 실패 0, Rust httpapi 854, 관련 e2e 110 통과. 노드 200개 그리기는 그림 15ms · 목록 8ms. 두 손가락은 Chromium 의 가상 터치로만 봤고 실기기(iOS Safari 포함)는 보지 않았다. 화면 배치 기준선(`ui-layout-defaults`)은 돌리지 않았다.

3단계 검증: `make gates`, Rust telegram 181 · httpapi 852 · cli 241 통과. 실제 Telegram 으로는 확인하지 않았다. JS 는 바꾸지 않아 `make unit` 과 e2e 는 돌리지 않았다.

2단계 검증: `make gates`, 단위 2315, Rust httpapi 850, 관련 e2e 134 통과. `439cec1e` 뒤에는 단위 전체와 관련 e2e 만 돌렸다(게이트 전체는 그 앞 커밋에서 통과). 실기기 확인(V-URT-90)과 e2e 전체는 하지 않았다.

## 남은 일

실기기 확인(V-URT-90, A-1)과 main 병합이다. 둘 다 사용자가 정한다. linux · win32 의 화면 배치 기준선은 CI 산출물로 다시 떠야 한다(레일 배지 10자리와 5단계의 Telegram 설정 요소).

## 사용자에게 알렸고 결정하지 않은 것

- `e2e/uiux-sweep-fix.spec.ts` V-UXS-15 는 폭 768px 이라 적혀 있지만 1280px 에서 돈다(아래 `waitForInit` 함정)

## 유효한 사용자 결정

- D-URT-1 알림의 첫 문장을 접지 않고 보인다 · D-URT-2 Telegram 에서 질문·권한 요청에 답하지 않는다 · **D-URT-3 방이 사라지면 토픽을 지운다**(권장안과 달리 지금 동작 유지) · D-URT-4 `새 글 n개` 단추 · D-URT-5 큰 트리는 읽을 수 있는 크기로
- 상태의 말은 어디서나 `작업 중` · `기다림` · `완료` · `멈춤` 이다(2026-12-23)
- 트리 위의 수식키 없는 휠 줌은 사용자 결정이다(UX_BATCH12 R8). 고치지 않는다
- 그대로 두는 것: SRS §4.1

## 6단계에서 배운 것

- 채팅 e2e 의 받침은 `e2e/chat-room-fx.ts` 다. 방 · 지난 글 · 서버의 거절을 흉내 내고 `arrive` 로 새 글을 넣는다
- 마우스가 없는 기기의 시험은 파일 이름이 `-touch.spec.ts` 로 끝나야 `hover:none` 으로 돈다
- 살아 있는 칸을 투명도로 흐리게 하면 `a11y-axe` 가 막는다. 잠근 칸은 괜찮다. 살려 둘 칸은 `--text-hint` 를 쓴다. 설정 화면을 고치면 `e2e/a11y-axe.spec.ts` 를 함께 돌린다
- `UIKit.button` 에 빈 라벨을 주면 라벨 요소가 생기지 않는다
- `err.*` 문구는 부팅 사전에 두어야 한다(`check-i18n`)

## 5단계에서 배운 것

- 화면 언어의 원본은 서버 설정의 `locale` 이다. 브라우저 저장소는 거울이다. 서버는 `Server::telegram_lang` 으로 읽는다
- 봇의 새 글은 `telegram/src/texts.rs` 의 KO · EN 표에 함께 넣는다. 영어 표에 한글이 있으면 시험이 막는다
- 오류 코드를 고치면 `gen-errors` 를 저장소 뿌리에서 돌리고(`cargo run --manifest-path rust/Cargo.toml -p otter-scripts-gen-errors`), 결과를 `rust/crates/ctl/errdoc/testdata/errors.md` 에도 복사한다
- 지연 묶음(설정)의 새 문구는 `settings.ko.js` · `settings.en.js` 에 두고 JS 의 `t()` 로 채운다. `index.html` 의 `data-i18n` 은 부팅 사전만 읽어 부팅 바이트를 늘린다
- 확인창은 `UIKit.ask({msg, actions, escValue})` 다
- REPL 에서 `cd rust && …` 를 하면 작업 폴더가 거기에 남는다. 괄호로 감싸거나 절대 경로를 쓴다. cargo 출력은 30KB 에서 잘리므로 파일로 받는다

## 4단계에서 배운 것

- 트리 e2e 는 `e2e/run-tree-view.spec.ts` 다. 노드 n개의 가짜 트리를 여는 `openTree` 가 있다
- 화면이 관성으로 움직이는 동안 브라우저는 `touchstart` 를 취소할 수 없는 이벤트로 보낸다. `cancelable` 이 아니라고 동작을 버리면 안 된다
- CDP 로 쓸어 올린 뒤에는 `scrollTop` 이 멈출 때까지 기다린 다음에 잰다
- 새로 고치면 Run 탭은 저절로 복원된다. 시험이 목록의 행을 다시 누르면 실패한다
- Serena 는 `activate_project` 를 먼저 불러야 편집이 된다
- REPL 의 결과는 합쳐서 약 100KB 를 넘으면 앞 2KB 만 보인다. Telegram 파일은 두세 개씩 나눠 읽는다

## 3단계에서 배운 것

- 한도 문은 `bridge/gate.rs` 다. 작업자가 보내는 요청은 `enter` 를 지나고, 받는 쪽의 답은 지나지 않는다. 채팅은 밀린 알림이 0 일 때만 지난다
- 내 글에 단 답장은 답장으로 잇지 않는다. 이으면 알림 단계 `called` 에서 아무도 깨지 않는다
- 홈 표(`homelayout.rs`)를 고치면 `go_cli_golden.json` 의 도움말 목록도 고친다
- 시험 결과를 `error` 로 거르면 이름에 error 가 든 시험이 걸린다. `^error` 로 거른다
- rust-analyzer 의 `proc-macro not yet built` 와 낡은 E0107 · E0407 진단은 무시한다. cargo 를 믿는다

## 2단계에서 배운 것

- 부팅 JS 의 상한은 게이트가 1,151,500 B 로 잰다(`node scripts/check-boot-bytes.mjs`). 5단계 중간에 한국어가 1,146,616 B 였다. 시작할 때 다시 잰다. 새 화면 코드는 지연 묶음에 둔다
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
