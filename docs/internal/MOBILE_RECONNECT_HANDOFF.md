# 인계: 모바일 복귀 뒤 재연결이 되지 않는 문제

> 작성: 2026-12-03. 넘기는 세션: `font-release-2.0.1` 탭(맥락 47%에서 넘김)

## 1. 할 일

**사용자 보고(원문 요지)**: 모바일 브라우저로 otterminal 을 쓰다가 다른 앱으로 갔다가 돌아오면 연결이 끊겨 있다. 그 뒤 바로 다시 연결되지 않고, 화면이 깜빡이기만 한다. 새로고침해야 연결된다.

목표: 복귀 뒤 새로고침 없이 자동으로 다시 연결되게 한다.

## 2. 순서

1. **조사**: 웹 클라이언트의 연결·재연결 경로를 찾는다. 출발점 후보(이 세션은 아직 읽지 않았다):
   - `/channel` WebSocket 을 여는 코드(서버 로그의 `http GET /channel 200` · `channel connected`)
   - `visibilitychange`·`pageshow`·`online` 처리, 재연결 지연(backoff)·재시도 상한
   - "깜빡임"의 정체 — 연결 상태 표시가 붙었다 떨어지기를 되풀이하는지, 재연결이 열렸다 곧 닫히는지
   - 관련 SRS: `docs/internal` 에서 `RECONNECT_STORM_SRS`(묶음 L·G2) 등 재연결 문서를 먼저 찾아 읽는다
2. **원인 확정**: 서버 로그(`~/.otterminal/server.log`)에서 모바일 주소(`100.x` Tailscale 대역)의 `channel connected` 와 그 뒤 끊김 기록을 본다. 사용자는 지금 밖에 있어 재현 시험을 직접 하기 어렵다 — 로그와 코드로 원인을 좁힌다
3. **스펙** → **시험** → **구현** 순서(아래 규약)
4. 커밋 후 사용자에게 보고한다

## 3. 이 세션에서 끝낸 일 (참고)

| 커밋 | 내용 | 문서 |
|---|---|---|
| `9c2cce07` | 테마색(HSV) 변환에서 터미널 색이 하얗게·검게 무너지지 않게 했다. 밝기는 여유 비율, 글자색·white·black 은 원래 값 유지(대비가 모자랄 때만 밝기 이동), 채도 있는 ANSI 12색은 제약 최적화 | `docs/internal/THEME_COLOR_HSV_SRS.md` §1.4 개정 결정·§9 |
| `d24fae84` | GUI 로 띄운 서버가 화면 잠금 뒤 얼던 문제. 서버·데몬·재시작 대리를 `Process::spawn_detached` 하나로 모으고, macOS 는 `posix_spawn` 에 새 세션 + 책임 포기(`responsibility_spawnattrs_setdisclaim`)를 준다. GUI·CLI 가 같은 경로다 | `docs/internal/DETACHED_SPAWN_SRS.md` |

작업 트리는 깨끗하다. 푸시는 하지 않았다.

## 4. 이 세션이 배운 것

- **서버 로그**: `~/.otterminal/server.log`(64MiB 를 넘으면 끝 8MiB 를 `.1` 로 옮긴다). 1분마다 `msg="diag reqAge=… ws=… tools=…"` 줄이 찍힌다 — 이 줄이 끊기면 프로세스가 멈춘 것이다. 데몬 로그는 `~/.otterminal/daemon.log`
- **격리 인스턴스**: `rust/target/debug/otterminal start --isolated` 는 지금 쓰는 서버를 건드리지 않고 임시 홈·새 포트로 뜬다. 출력 마지막 줄의 `otterminal stop --all --port … --home …` 로 내리고 홈을 지운다
- **웹 단위 시험**: `npm run -s unit`(약 2,190건). 한 파일은 `node --test web/js/test/<파일>.test.mjs`
- **e2e**: `npx playwright test e2e/<파일>.spec.ts --reporter=line`
- **게이트**: `node scripts/check-contrast.mjs`, `npx eslint <파일>`, `npm run -s typecheck`
- **Rust**: `cd rust && cargo clippy -p <crate> --all-targets -- -D warnings`, `cargo fmt --all`, `cargo test -p <crate>`. 웹 변환 로직을 바꾸면 Rust GUI 사본의 고정 벡터를 다시 만든다(`node rust/crates/ctl/gui/tools/gen_theme_color_vectors.mjs > rust/crates/ctl/gui/testdata/theme_color_vectors.json`)
- 사용자에게 파일을 보일 때는 브라우저로 바로 열지 않고 `otterctl open-editor --at <자기 탭 uuid> <경로>` 로 연다(사용자 요청)

## 5. 규약 (변하지 않는다)

- 대답은 한국어로 한다
- 중·대 규모는 **스펙(IEEE 29148, `docs/internal/*_SRS.md`) → 시험 → 구현** 순서다. 동작이 바뀌면 스펙에 **이전 동작 / 새 동작 / 이유** 를 적는다
- 코드에 **주석을 쓰지 않는다**(사용자 규칙). 단, 기존 파일의 규약 주석은 건드리지 않는다
- 커밋 메시지에 AI 서명(`Co-Authored-By` 등)을 넣지 않는다. 형식은 `fix(영역): 한국어 요약 — 이유`
- 심볼 탐색은 LSP → Serena → grep 순서다
- 툴팁·`aria-label` 은 영어, 보이는 글자는 i18n 카탈로그(`web/js/i18n/ko.js`·`en.js`)
- 문서와 코드가 다르면 코드를 따른다. 다른 점은 작업이 끝난 뒤 사용자에게 보고한다

## 6. 아직 유효한 사용자 결정

- 재현 시험을 사용자가 직접 할 수 없을 때는 로그와 코드로 원인을 좁히고 진행한다(2026-12-03, 서버 얼음 문제에서 "그냥 진행하자")
- 사용자가 확인할 수동 검증 항목: `DETACHED_SPAWN_SRS` TC-NAP-2(GUI 로 띄운 서버가 화면 잠금 15분 뒤에도 원격 접속 유지). 설치된 바이너리(`~/.otterminal/bin`)는 아직 예전 판이다 — 빌드·설치 뒤 확인한다
