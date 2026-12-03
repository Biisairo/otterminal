# 인계: 개발 빌드에서도 릴리스로 새로받기

> 작성: 2026-12-03. 넘기는 세션: `mobile-reconnect` 탭(맥락 47%에서 넘김)

## 1. 할 일

**사용자 요청(원문 요지)**: 새 바이너리(개발 빌드)를 설치하면 업데이트 기능이 먹히지 않는다. 개발 버전이어도 릴리스 버전으로 새로받기를 할 수 있게 해 달라.

**사용자 결정(2026-12-03, 확정)**: **수동만 허용.** 자동 "새 판 있음" 알림은 개발 빌드에서 계속 끈다. GUI 의 새로받기와 CLI `update` 를 사용자가 직접 실행하면 최신 릴리스로 바꿔 설치한다.
(고르지 않은 대안: 알림까지 허용 / 개발 빌드에 `v2.0.1-dev+커밋` 버전을 박기)

## 2. 조사 결과 (이 세션이 확인한 것)

- 개발 빌드의 버전은 `dev` 다 (`rust/crates/ctl/cli/src/version.rs:11`, 빌드 때 버전이 없으면 `dev`). 설치본 `~/.otterminal/bin/otterminal --version` = `v2.0.1`, `rust/target/debug/otterminal --version` = `dev`
- `otter_shared_release::comparable(v)` 는 `v` 가 비었거나 `dev` 면 false 다 (`rust/crates/shared/release/src/lib.rs:187`)
- 이 판정이 세 곳에서 업데이트를 막는다

| 자리 | 지금 | 바꿀 것 |
|---|---|---|
| `rust/crates/shared/updatecheck/src/lib.rs:241` | `newer = comparable(current) && newer(tag, current)` — dev 면 알림이 뜨지 않는다 | **그대로 둔다**(결정: 자동 알림은 끔). 기존 시험 `dev_build_never_newer`(TC-UPD-6) 유지 |
| `rust/crates/ctl/cli/src/update.rs:63` | `!release::comparable(cur)` 면 거부 | dev 면 최신 릴리스를 설치하게 한다 |
| `rust/crates/ctl/gui/src/selfupdate.rs:38`·`:217` | `!comparable(...)` 면 거부 | dev 면 사용자가 누른 새로받기는 최신 릴리스를 설치하게 한다. GUI 에서 새로받기 단추가 dev 일 때 보이는지(나오는 조건)도 확인한다 — `ctl/gui/src/updater.rs`·`form.rs`·`app.rs` |

- 아직 읽지 않은 것: `update.rs`·`selfupdate.rs` 의 전체 흐름(거부 이유 문구, 같은 판이면 건너뛰는 판정, 다운로드·교체 절차), GUI 단추의 표시 조건, 관련 시험(`rust/crates/ctl/gui/src/tests/selfupdate.rs`, CLI update 시험)
- 주의: `selfupdate.rs:38` 의 조건에는 `TARGET_DIRS`(빌드 산출물 폴더 안에서 도는 바이너리인가)도 함께 있다. 이것은 `rust/target/...` 에서 직접 돌리는 바이너리를 덮어쓰지 않으려는 보호일 수 있다 — 의도를 확인하고 지킨다

## 3. 순서

1. 위 파일들을 읽고 흐름을 확정한다(LSP → grep)
2. **스펙**: `docs/internal/` 에 기존 업데이트 SRS 가 있으면(`rg -l "FR-UPD" docs/internal`) 그 문서를 개정한다. 없으면 새로 쓴다. 이전 동작 / 새 동작 / 이유를 적는다
3. **시험 먼저**(수정 전 실패 확인): CLI update 가 dev 에서 최신 릴리스를 설치 대상으로 잡는다 · GUI 새로받기가 dev 에서 거부하지 않는다 · 자동 알림은 dev 에서 여전히 뜨지 않는다(TC-UPD-6 유지) · TARGET_DIRS 보호는 그대로
4. 구현 → `cd rust && cargo fmt --all && cargo clippy -p <crate> --all-targets -- -D warnings && cargo test -p <crate>`
5. 커밋하고 사용자에게 보고한다. 그 뒤 사용자는 개발 빌드를 설치(`~/.otterminal/bin`)할 계획이다 — 설치는 사용자가 정한다

## 4. 이 세션에서 끝낸 일 (참고, 푸시 안 함)

| 커밋 | 내용 | 문서 |
|---|---|---|
| `534821ef` | 재연결 때 runs 토픽 재생이 채널 상한 8MiB 를 넘겨 서버가 채널을 닫던 고리. 밀린 델타 바이트 합 1MiB 초과 시 full 로 접음 + 넘침 닫힘 기록 | `MOBILE_RECONNECT_SRS.md` 묶음 A |
| `0f0c9469` | runs 토픽 멤버를 목록 필드 8개로 줄임 · kick 이 연결 중 소켓(5초 안)을 버리지 않음 | 같은 문서 묶음 B·C |
| `977c2b1f` | 모바일 채팅 탭이 다음 그리기에 repo/windows 로 되돌아가던 문제 | `MOBILE_CHAT_TAB_SRS.md` |
| `d15ba7fe` | 모바일 서랍에서 알람 걸린 창 행을 누르면 그 알람 탭으로 jumpToTool | `MOBILE_ALARM_ROW_SRS.md` |

사용자 수동 확인 대기: 설치 뒤 휴대폰에서 ① 앱 전환 1분 뒤 새로고침 없이 재연결 ② 채팅 탭 유지 ③ 서랍의 알람 창 행 → 알람 탭.

## 5. 이 세션이 배운 것

- **격리 인스턴스**: `rust/target/debug/otterminal start --isolated`. 출력의 `otterminal stop --all --port … --home …` 로 내리고 홈을 지운다
- **모바일 재현**: Playwright 를 `/tmp` 스크립트에서 쓸 때는 `import ... from '/Users/dykim/personal/otterminal/node_modules/@playwright/test/index.mjs'` 로 절대 경로를 쓴다. `devices['Pixel 7']` 이면 모바일 모드가 선다. e2e 의 `page` 는 hasTouch 가 없어 `tap()` 대신 `click()`
- **e2e 는 web/js 를 디스크에서 읽는다**(JS 수정이 빌드 없이 반영됨). `npx playwright test e2e/<파일> --reporter=line` 출력은 색 코드가 있어 `rg` 로 거르면 비어 보일 수 있다 — `tail` 로 본다
- **Serena 는 이 저장소가 프로젝트로 등록돼 있지 않다** — 등록하면 `.serena/` 가 생기므로 Edit 로 폴백했다
- **서버 로그**: `~/.otterminal/server.log`. 실서버를 시험할 때는 `hello` 에 `client`·`slots` 없이 여는 읽기 전용 WebSocket 을 쓴다(명령 실행자를 가로채지 않는다)

## 6. 규약 (변하지 않는다)

- 대답은 한국어. 중·대 규모는 스펙(IEEE 29148, `docs/internal/*_SRS.md`) → 시험(수정 전 실패 확인) → 구현
- 코드에 주석을 쓰지 않는다(기존 규약 주석은 건드리지 않는다)
- 커밋 메시지에 AI 서명 금지. 형식 `fix(영역): 한국어 요약 — 이유`
- 심볼 탐색은 LSP → Serena → grep
- 문서와 코드가 다르면 코드를 따르고, 다른 점은 작업 끝에 사용자에게 보고한다
- 사용자에게 파일을 보일 때는 `otterctl open-editor --at <자기 탭 uuid> <경로>`
