# 착수 문서 — 명령 고정(TM-1)과 글로 보기(KB-1)

> 끝난 문서다. TM-1 은 만들었고(`COMMAND_PIN_SRS.md`), KB-1 은 만들지 않는다(사용자 결정 2026-12-28). 다음 일은 [`CI_WINDOWS_FIX_HANDOFF.md`](./CI_WINDOWS_FIX_HANDOFF.md) 에 있다.

- 씀: 2026-12-28, 터미널이 사라지는 오류를 고치고 main 을 push 한 세션
- 읽는 사람: 이 일을 잇는 다음 세션. 아래 착수 블록이 지시 전부다

## 착수 블록

사용자의 말(2026-12-28, 원문): "a는 필요없고 b, c 만 진행하자." — b 는 명령 고정, c 는 글로 보기다.

1. 읽는다: 이 문서 → [`UX_DIRECTION_RESEARCH_2026-12-28.md`](./UX_DIRECTION_RESEARCH_2026-12-28.md) 의 TM-1·KB-1 과 6절 → [`COMMAND_MARKS_SRS.md`](./COMMAND_MARKS_SRS.md) → [`FEATURE_DEV_RULES.md`](./FEATURE_DEV_RULES.md) 3·4절.
2. 상태를 확인한다: `git -C ~/personal/otterminal-uxqa/term status`(브랜치 `feat/term-pin-textview`), `otterctl todo list`.
3. push 한 main(`937bfaf24`)의 CI 결과를 본다(1절). 실패했으면 까닭을 찾아 사용자에게 먼저 알린다.
4. **TM-1 을 먼저 끝내고 KB-1 을 한다.** 저마다 인터뷰 → 스펙(IEEE 29148) → 실패하는 시험 → 구현 순서다. 스펙이 정해지기 전에 구현하지 않는다.
5. 사용자에게 보고한다. **main 병합·push·운영 앱 빌드는 사용자가 확인한 뒤에만 한다.** 앞의 push 허락은 그때의 main 에 대한 것이었다.

## 1. 지금 상태

- main 과 origin/main 은 `937bfaf24` 로 같다. 터미널이 사라지는 오류의 수정(`d8a4a0658`, 병합 `90d24b840`)과 zbus 예외가 들어 있다.
- 이 push 의 CI: `verify` 52189456677, `e2e` 52189456558. 이 문서를 쓸 때 둘 다 실행 중이었다. `gh run view <id>` 로 본다.
- 옛 브랜치와 워크트리는 사용자의 지시로 모두 지웠다. 지금 있는 것은 main 체크아웃과 이 작업 자리뿐이다.
- 운영 앱은 다시 빌드하지 않았다. 사용자가 "나중에" 라고 했다. 터미널 오류의 수정도 운영 화면에는 아직 없다.

## 2. 만들 것

**TM-1 명령 고정.** 명령의 시작 줄이 화면 위로 밀려나면 그 줄을 맨 위에 고정한다. 누르면 시작 줄로 간다. 편집기의 고정 줄과 같은 모양을 쓴다. 전체 화면 프로그램에서는 보이지 않는다. 크기 소~중, 위험 LOW.

**KB-1 글로 보기.** 터미널의 출력을 보통 글(선택할 수 있는 HTML)로 보이는 읽기 전용 화면을 둔다. `마지막 명령의 출력` 과 `전체 기록` 을 고른다. 서버의 기록을 읽으므로 새 출력이 와도 움직이지 않는다. 휴대폰에서 긴 글을 고르는 일(MB-2)도 이것이 푼다. 크기 중, 위험 LOW.

스펙을 쓰기 전에 사용자에게 물을 만한 것. 코드와 문서로 답이 나오면 묻지 않는다. 한 번에 하나씩, 권장안과 함께 묻는다.

- TM-1: 끄는 설정을 둘까. 여러 줄 명령은 몇 줄까지 고정할까. 휴대폰에서도 보일까
- KB-1: 어디에 열까(탭 안에 덮기, 새 탭, 대화상자). 색을 지킬까, 글자만 보일까. 어디서 여나(우클릭 메뉴, 팔레트, 단축키)

## 3. 볼 자리

자리만 찾은 것이고 구현 방법을 정한 것은 아니다.

| 자리 | 무엇 |
|---|---|
| `web/js/ui/cmdmark.js`(지연 묶음 `cmdmark`), `web/js/core/constants-cmdmark.js`, `web/style-cmdmark.css` | 명령 표식. 시작 줄의 자리와 출력의 범위를 안다. `출력 복사` 가 251줄 언저리에 있다 |
| `web/js/ui/term-pane.js` 의 `_onMark`·`marksOn` | OSC 133 을 받아 표식을 켜는 곳. **498줄이고 게이트가 500줄을 막는다.** 새 코드는 다른 파일에 둔다 |
| `web/js/ui/cm-sticky.js`, `e2e/editor-sticky.spec.ts`, `CODEMIRROR_MIGRATION_SRS.md` 3.9절 | 편집기의 고정 줄. TM-1 이 따를 모양 |
| `web/js/ui/term-history.js`, `term-history-view.js` | 위쪽 기록을 받아 읽기 전용 xterm 으로 그리는 화면. 줄 번호를 맞추고 어긋나면 다시 깨우는 규칙이 있다 |
| `rust/crates/webserver/httpapi/src/channel/term.rs` 의 `term_history`, `TERM_HISTORY_MAX` | 서버의 기록을 주는 채널. 한 번에 2,000줄까지다 |
| `e2e/cmdmark.spec.ts`, `web/js/test/cmdmark.test.mjs` | 표식의 시험 |

지킬 결정:

- **D-CMK-5**: 명령 글을 신호에 싣지 않는다. 비밀 정보가 알림이나 Telegram 으로 나가지 않게 하려는 것이다. TM-1 은 이미 화면에 있던 글을 그리는 것이라 이것을 지킨다.
- `ACCESSIBILITY_BASELINE_SRS.md` 6절의 E-1(xterm 안은 접근성 예외)은 KB-1 이 바꾼다. SRS 에 개정을 적는다.
- **부팅 JS 상한 1,151,500 B 는 올리지 않는다(D-UQF-5).** 마지막 측정은 ko 1,142,258 B 로 9 KB 남짓 남았다. 새 화면은 지연 묶음에 둔다.

## 4. 이미 정한 것 — 다시 묻지 않는다

- 지운 파일과 버린 변경은 보관하지 않는다. 편집의 임시본도 만들지 않는다. 떠날 때 묻는 동작(D-UQF-2)은 그대로다.
- 닫은 터미널 탭 되돌리기(SF-1)는 만들지 않는다.
- 조합 이모지의 폭은 고치지 않는다(D-UQF-7).
- zbus 권고(RUSTSEC-2026-0724)는 예외로 뒀다. accesskit 쪽이 고친 판을 쓰면 지운다.

## 5. 값을 치르고 배운 것

- **xterm 이 `reset` 되거나 `RIS`(`ESC c`)를 받으면 행 높이가 0 인 프레임이 생긴다.** 그때 온 `scroll` 이벤트는 `ydisp` 를 `NaN` 으로 만들어 화면을 비운다. 새 xterm 을 만들면 `TermFit.guardScroll(host, term)` 을 건다([`TERMINAL_BLANK_SRS.md`](./TERMINAL_BLANK_SRS.md)). 스냅숏은 늘 `RIS` 로 시작한다.
- 가려진 터미널은 2초 뒤, 숨은 브라우저 탭의 터미널은 30초 뒤 잠들어 버퍼를 비운다. 깨면 스냅숏으로 다시 채운다. 고정한 줄과 표식의 자리가 이때도 맞는지 시험한다.
- 화면의 문제는 코드를 읽는 것만으로 좁혀지지 않았다. 무작위 조작으로 재현하고 그 순간의 버퍼 내부를 찍은 것이 원인을 가렸다.
- 작업 자리에는 `node_modules` 와 `rust/target` 이 없다. `cp -cR ~/personal/otterminal/node_modules .` 로 복제한다(57 MB). main 의 `rust/target` 은 28 GB 이므로 복제할지는 처음 빌드 시간과 견줘 정한다.
- 격리 하네스는 `/private/tmp/otter-qa/lib/qa.mjs` 다. 비워졌으면 `~/personal/otterminal-uxqa/qa-kit/` 에서 되돌린다. `area(이름, 번호)` 의 번호가 겹치지 않게 하고, 다 쓰면 `down` 으로 내린다. `QA_BIN` 으로 시험할 바이너리를 준다.
- 하네스의 페이지에서 `fetch('data:…')` 는 CSP 가 막는다. 스크린샷은 `atob` 로 풀어 `createImageBitmap` 에 준다.
- e2e: `PATH` 앞에 `/private/tmp/otter-uxqa-fakebin` 을 두고 `OTTER_E2E_RUN=/private/tmp/<새 폴더>`, `OTTER_E2E_KEEP_PEERS=1`, `E2E_PORT_BASE=60800`, `PW_WORKERS=4` 로 `npx playwright test` 를 부른다. 바이너리는 스스로 빌드한다. 터미널 관련 261건이 3.6분 걸렸다.
- 결정 색인은 `RUSTUP_TOOLCHAIN=<rust/rust-toolchain.toml 의 channel> cargo run -q --locked --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions` 로 다시 만든다.
- 앞의 터미널 수정에서 `check-cross` 와 e2e 전량은 로컬에서 돌리지 않았다. push 한 CI 가 e2e 를 돈다.

## 6. 변하지 않는 규약

- 주석을 새로 쓰지 않는다. TODO·미사용 import·`any`·하드코딩한 상수를 남기지 않는다.
- 커밋 메시지에 AI 서명을 넣지 않는다.
- 운영 서버(:58146·:58147, `~/.otterminal`)를 건드리지 않는다. 읽기 요청도 보내지 않는다. `pkill`·`killall` 금지.
- main 체크아웃에서 운영 이름으로 빌드하지 않는다.
- 다른 에이전트를 더 띄우는 것은 허락받지 않았다.
- 자동 모드가 막은 명령은 우회하지 않는다.
- 끝나면 자기가 만든 워크트리와 브랜치를 정리할지 사용자에게 묻는다.
