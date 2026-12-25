# v2.1.2 패치 릴리즈 — 인계 문서

## 착수 블록 — 이번 세션이 할 일

할 일 목록에도 같은 항목이 있다. 이 순서로 한다.

1. **AppImage 의 서비스가 업데이트 뒤에도 옛 판을 띄우는 문제를 고친다.** §1
2. **Windows e2e 의 `V-TRS-7b` 실패 원인을 찾아 고친다.** §2
3. **v2.1.2 를 릴리즈한다.** §3

사용자의 허락(2026-12-25): "최종적으로 패치버전 릴리즈만 하면돼. 그 사이 필요한건 전부 알아소 해"

- 바로 앞에서 물은 세 가지에 대한 답이다: main 의 push, `V-TRS-7b` 진단 코드의 push 와 CI 실행, AppImage 의 수정. 여기에 v2.1.2 의 릴리즈(판 번호 커밋, 태그 push)가 더해졌다.
- 릴리즈에 필요하지 않은 것은 이 허락에 들지 않는다. 앞 세션부터 허락이 없던 것: 운영 인스턴스(:58146) · 사용자의 탭과 데이터(`~/.otterminal`) · GitHub 이슈 · GitHub Actions 캐시의 삭제.
- 격리 인스턴스에 `~/.claude` · `~/.claude.json` · `~/Library` 를 연결하는 허락은 지난 측정에만 해당했고 끝났다.

## 어디까지 왔나

`da8ef0c2` 까지 main 에 push 했다. CI: `verify` 51775927176 · `e2e` 51775927189. 결과는 아직 보지 않았다. 이 문서의 커밋은 push 하지 않았다.

- `93da4e53` · `da8ef0c2` 일하는 claude 가 다른 에이전트의 메시지를 턴 도중에 받는다(`AGENT_PROMPT_SUBMIT_SRS` FR-PSM-19·26·27, 결과는 V-PSM-11)
- `d0147350` 앱 다시 불러오기가 낡은 화면 구성을 쓰던 결함(`SR1`)을 고쳤다
- `f27316e0` 배치 기준선에 10자리를 더했다(`V-LAY-1`)
- `61e9dc7a` CI 캐시의 실측
- 로컬 검증: Rust 전체 시험 4,976건 통과 · 1건 실패. 실패한 `argparse_golden` 은 고친 뒤 관련 crate 만 다시 돌려 통과했다. 프론트 단위 2,295건, 관련 e2e 19건, `make gates` 통과

## 1. AppImage 의 서비스

- AppImage 로 돌면서 `service install` 을 하면 정의가 옛 판의 복사본(`~/.local/share/otterminal/app/<판>`)을 가리킨다. 업데이트해도 감독자가 옛 판을 되살린다. `SETTINGS_SERVER_OPS_SRS` R-4 이고, 관련 요구는 FR-SSO-35(`$APPIMAGE` 를 실행한다)다.
- 고치는 방향은 정하지 않았다. 코드를 아직 보지 않았다. 스펙 → 시험 → 구현 순서로 한다.
- 이미 만든 정의는 `service install` 을 다시 해야 바뀔 수 있다. 그러면 변경 이력에 적는다.

## 2. V-TRS-7b

- `e2e/term-nudge-altscreen.spec.ts:110`. main 의 두 회차에서 이어 실패했고(51714873355 · 51728808590), 재시도도 실패했다. v2.1.1(`064f65fc`)에서는 통과했다. 2026-12-24 의 51506383669 에서는 Linux 에서 실패했다. macOS 에서 12번 반복하면 모두 통과한다.
- 확인한 것: 새로고침 뒤 화면 높이를 900 에서 500 으로 줄여도 터미널의 높이가 10초 동안 800 그대로다. 실패 화면에 "다른 화면 크기 · 내 크기로" 가 떠 있다. 실패한 페이지의 요청에 `POST /api/focus/claim` 이 없다. 시험 도구의 `ready` 가 reload 직후 `goto('/')` 를 한 번 더 하므로 페이지가 짧은 사이에 세 번 열린다.
- 추정(확인하지 않았다): 옛 페이지의 창 소유가 서버에 남았다(`hub/src/focus.rs` `detach`). 또는 앱이 뜰 때 `document.hasFocus()` 가 거짓이었고 그 뒤 `focus` 사건이 오지 않아 `windowFocused` 가 거짓으로 굳었다(`web/js/core/app.js:41` · `focus-owner.js` `resizeCheck`). 뒤의 것이면 화면에서 사용자도 겪을 수 있다.
- 다음에 할 일: 새 e2e 결과를 먼저 본다. 또 실패하면 그 시점의 `_windowFocusOwner` · `_ownersKnown` · `windowFocused` · `clientId` 를 실패 메시지에 싣고 CI 에서 돌려 둘을 가른다. 시험만 느슨하게 고쳐 넘기지 않는다.

## 3. 릴리즈

- 직전 판의 모양: `bce288a0`. 바꾼 파일은 `CHANGELOG.md` · `rust/Cargo.toml`(`version`) · `rust/Cargo.lock` 이다. 메시지는 `release: v2.1.1 — 판 번호와 변경 이력(…)` 이다.
- `CHANGELOG.md` 의 `[Unreleased]` 를 `[2.1.2] — <날짜>` 로 바꾼다. 내용은 이미 있다. 1에서 고친 것을 더한다.
- 태그 `v2.1.2` 를 push 하면 `.github/workflows/release.yml` 이 돈다. 직전 태그는 주석 없는 태그다. 절차와 조건은 `RELEASE_SRS` 를 먼저 읽는다. `RELEASE_2_0_8_HANDOFF.md` §3~§5 에 지난 패치 릴리즈의 순서와 배운 것이 있다.
- main 의 `verify` 와 `e2e` 가 통과한 커밋에 태그를 단다. `[skip tests]` 로 게이트를 건너뛰지 않는다.
- 끝난 뒤 확인: `gh release view v2.1.2` 가 초안이 아니고 애셋이 v2.1.1 과 같이 10개인가.

## 값을 치르고 안 것

- 도움말 문구(`helptext.rs`)를 바꾸면 `runtimebin/testdata/argparse.golden` 의 바이트 수와 합도 바뀐다. 전체 시험에서만 걸린다.
- 설정 화면에 숨은 요소를 더하면 `V-LAY-1` 의 기준선(`e2e/baseline/ui-layout.*.json`)이 낡는다. 실패한 CI 회차의 아티팩트에 새 값이 있다.
- 승인이 필요한 명령은 답이 없으면 2시간을 기다린다. 그런 명령은 다른 일과 섞지 말고 따로 보낸다.
- mod 시험은 `bash scripts/test-agent-mod.sh` 다. `make gates` 와 CI 는 부르지 않는다.
- 로컬 e2e 는 `E2E_PORT_BASE=62500 npx playwright test <파일> --reporter=line --retries=0` 로 돌렸다.
- 실패한 e2e 의 trace.zip 안의 `*.network` 와 `*.trace` 를 시각순으로 늘어놓으면 원인이 빨리 보인다. SR1 을 이렇게 찾았다.

## 변하지 않는 규약

- `AFTER_2_1_0_HANDOFF.md` 와 `MIDTURN_DELIVERY_HANDOFF.md` 의 「변하지 않는 규약」 이 그대로 유효하다(PATH 순서, `hermetic.sh`, `gen-decisions`, 커밋 전 `make gates` 와 `check-old-editor-name.sh`, 코드에 주석을 새로 쓰지 않음, 커밋에 AI 서명 없음).
- 동작을 바꾸면 스펙 → 시험(실패 확인) → 구현 순서로 한다.

## 끝나면 사용자에게 알릴 것

- 릴리즈의 주소와 바뀐 것, `V-TRS-7b` 의 원인.
- 새 동작을 쓰려면 이미 떠 있는 claude 를 다시 띄워야 한다.
- 지난 측정이 `~/.claude/projects` 에 폴더 16개, `~/.claude.json` 에 항목 16개(이름에 `otter-midturn`)를 남겼다. 사용자의 파일이라 지우지 않았다.
