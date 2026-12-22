# Run · Telegram · 채팅 사용성 개선 — 인계 문서

> 스펙(정본): [UX_RUN_TELEGRAM_SRS.md](./UX_RUN_TELEGRAM_SRS.md) — 발견 59, 요구 FR-URT-1~93, 결정 D-URT-1~5
> 직전 세션: 2026-12-23. 조사와 스펙까지 했고 제품 코드는 한 줄도 고치지 않았다

## 착수 블록 — 이번 세션의 지시 전부

사용자는 스펙을 승인하고 **1단계 구현을 시작하라**고 했다(2026-12-23).

1. SRS 를 끝까지 읽는다. 특히 §3 의 1단계 요구, §4 결정, §6 검증이다.
2. `git status` 가 깨끗한지 보고, main 에서 브랜치 `ux/run-telegram` 을 만든다. main 병합과 push 는 사용자가 분명히 지시할 때만 한다.
3. **1단계만** 아래 순서로 구현한다. 항목마다 실패하는 시험 → 구현 → 바뀐 부분의 시험 → 커밋이다.
4. 1단계가 끝나면 게이트와 관련 시험을 돌리고 사용자에게 보고한 뒤, 2단계를 시작할지 묻는다.

| 순서 | 요구 | 할 일 | 자리 |
|---|---|---|---|
| 1 | FR-URT-1 · 2 | 종료·삭제 확인을 행 아래 전체 폭 구역으로, 단추 이름은 `종료`/`삭제` · `취소`, 포커스는 `취소`, Esc 는 취소 | `web/js/ui/runs-panel.js` `_runsConfirmEl` · `web/style-runs.css` `.runs-confirm` `.runs-q` |
| 2 | FR-URT-22 | 그래프 노드의 역할·상태·맥락을 서로 다른 줄에 | `web/js/ui/run-dashboard.js` `_runNodeEl` · 치수는 `run-graph-fit.js` |
| 3 | FR-URT-33 · 35 | 잎 표시 `현재 단계` 는 `working` 에만, 배율 툴팁 문구 | `web/js/ui/run-tree.js` `_runTreeNodeEl` · `web/js/i18n/run.{ko,en}.js` |
| 4 | FR-URT-42 | 토픽의 음성·동영상·스티커에 답하고, 설명 글은 방에 보낸다 | `rust/crates/webserver/domain/telegram/src/bridge/inbox.rs` `topic_message` · `client.rs` `Message` |
| 5 | FR-URT-43 | `[들어가서 보내기]` 단추, 글은 메모리에 10분, "고정 글" 문구 삭제 | 같은 파일 `NOT_JOINED_REPLY` · `bridge.rs` `on_callback` |
| 6 | FR-URT-80 · 81 | `보내기` 단추, 모바일 Enter 는 줄바꿈, `들어가기` 단추 | `web/js/core/chat-views.js` `_chatViewKey` `_chatViewPaint` · `web/style-chat.css` |

## 끝난 것

- 조사(격리된 e2e 화면과 코드 읽기), 스펙 작성, 사용자 결정 다섯, 결정 색인 갱신: 커밋 `17383730`
- 스펙 추적성 확인: 발견 59개는 모두 요구에, 요구 64개는 모두 단계와 검증에 이어진다

## 남은 일

1단계 → 2단계(Run 목록·대시보드) → 3단계(Telegram 전달·읽기, HIGH) → 4단계(이슈 트리) → 5단계(Telegram 조작·설정) → 6단계(채팅·그 밖). 내용은 SRS §5 다. 2단계부터는 앞 단계 보고 뒤에 사용자 확인을 받는다. e2e 전체는 모든 단계의 끝에 한 번 돌린다.

## 유효한 사용자 결정

- D-URT-1 알림의 첫 문장을 접지 않고 보인다 · D-URT-2 Telegram 에서 질문·권한 요청에 답하지 않는다 · **D-URT-3 방이 사라지면 토픽을 지운다**(권장안과 달리 지금 동작 유지) · D-URT-4 `새 글 n개` 단추 · D-URT-5 큰 트리는 읽을 수 있는 크기로
- 트리 위의 수식키 없는 휠 줌은 사용자 결정이다(UX_BATCH12 R8). 고치지 않는다
- 그대로 두는 것: SRS §4.1

## 값을 치르고 배운 것

- 화면 확인은 임시 스펙 `e2e/zz-*.spec.ts` 로 한다. 이번 조사에 쓴 것이 `/private/tmp/otter-uxaudit/zz-uxaudit-1.spec.ts`(Run·채팅·Telegram 설정)와 `-2`(그 밖)에 있고, 그림은 그 옆 `shots/` 다. 재부팅하면 사라질 수 있다. `e2e/` 로 복사해 쓰고 커밋하지 않고 지운다
- 실행 예: `OTTER_E2E_RUN=/private/tmp/<새 폴더> OTTER_E2E_KEEP_PEERS=1 E2E_PORT_BASE=61247 PW_WORKERS=2 npx playwright test <파일> --reporter=line --retries=0`. 매번 빈 폴더를 쓴다. 바이너리 빌드가 들어 있어 첫 실행은 몇 분 걸린다
- Run 화면을 흉내 낼 때는 `/api/runs` 와 `/graph` 만으로 모자란다. 채널 토픽 `runs` 와 `run:<id>` 도 `stubTopic` 으로 바꾼다
- 오류를 흉내 낼 때 `X-Error-Code` 헤더가 없으면 화면이 본문의 영어 문구를 보인다. 제품 결함이 아니다. 다만 `bad_request` 류는 헤더가 있어도 본문 문구가 보인다(`api.js` `API_ERR_DERIVED`)
- Rust 도구는 고정된 판으로 돌린다: `RUSTUP_TOOLCHAIN` 을 `rust/rust-toolchain.toml` 의 `channel` 로 준다. 그냥 돌리면 1.95 가 잡혀 실패한다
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
