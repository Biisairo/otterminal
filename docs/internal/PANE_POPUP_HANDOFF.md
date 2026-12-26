# pane 팝업 — 착수 문서

- 작성: 2026-12-26. 앞 세션이 Docker 저장 멈춤과 `막힘` 나누기를 끝내고 pane 팝업의 스펙을 승인받았다. 맥락 45%(기준 50%)에서 넘긴다. 앞 판의 내용은 git 이력의 `SCREEN_POPUP_HANDOFF.md` 에 있다.
- 작업 위치: 저장소 루트, `main`. 문서와 코드가 다르면 코드가 기준이다.
- 푸시는 하지 않았다. 사용자가 지시할 때만 한다. 커밋 메시지에 AI 서명을 넣지 않는다. 새 코드에 주석을 쓰지 않는다.

## 착수 블록 — 이번 세션의 지시 전부

[`PANE_POPUP_SRS`](./PANE_POPUP_SRS.md) 를 구현한다. 사용자가 승인했다("진행", 2026-12-26). 시험을 먼저 쓰고 실패를 확인한 뒤 구현한다. 할 일 목록에도 같은 항목이 있다.

1. **연결과 팝업 화면** — 주소, pane 만 보이기, 빈자리, 다시 넣기 (FR-PPU-1·3~6·10~14·20~24·30·32)
2. **터미널의 크기와 답장** — 소유 빌리기 (FR-PPU-40~45). 가장 위험한 곳이다. 1에서 터미널 pane 이 뜨는 대로 곧바로 한다
3. **탭 하나 빼기, 편집 보호, 알람, 원격 명령** (FR-PPU-2·31·33·50~52)
4. **전체 검증** — `make gates`, Rust 전체, `make unit`, `make typecheck`, e2e 전체. `CHANGELOG.md`, `docs/external/features.md`, 스펙의 상태

## 1. 끝난 것

| 커밋 | 내용 |
|---|---|
| `8f1876d8` | Docker 가 멈춰도 저장과 부팅이 기다리지 않는다. FR-SBX-46·47 |
| `6b9cf6b2` | 다른 일을 기다리는 막힘을 `내 답이 필요함` 에서 뺀다. FR-TDO-107·108 |
| `c8bfd6ba` | pane 팝업의 스펙 |

셋 다 `make gates` 와 Rust 전체 시험을 통과했다. e2e 는 `e2e/todo-tab.spec.ts` 9건만 돌렸다. **e2e 전체는 앞 두 커밋 뒤로 돌리지 않았다.** 실행 중인 서버는 옛 판이다.

## 2. 먼저 읽을 것

| 자리 | 하는 일 |
|---|---|
| `PANE_POPUP_SRS` §2.1~§3.5, `SCREEN_POPUP_SRS` §3.4·3.5 | 요구와 이미 있는 연결 규칙 |
| `web/js/core/popout-boot.js` | 첫 페인트 전에 주소의 대상을 읽고 `html[data-popout]` 을 세운다. `popoutTargetOf` 에 `pane` 을 더한다 |
| `web/js/core/popout-link.js` | 메시지 모양(`POPOUT_SHAPES`), `popoutKey`·`popoutUrl`, 등록부 `PopoutBook` |
| `web/js/core/popout-controller.js` | `app.popout`. `_targetOf`·`openWindow`·`_leave`·`_hand`·`_onHello`. 지금은 대상이 언제나 창이다 |
| `web/js/core/focus-owner.js` | `resizeCheck`·`resendWindowSizes`·`_focusWindow`·`applyFocusOverlay` |
| `web/js/ui/term-fit.js`, `term-pane.js` | 남의 크기를 따를지(`_followsPty`), 크기 보내기(`_sendResize`) |
| `web/js/ui/renderer-pane.js`, `renderer-pane-wire.js` | pane 의 껍데기와 `.pn-acts`(나누기 단추), 탭 메뉴 `_tabMenuItems` |
| `web/js/core/layout-tab-ops.js` | `closeTab`·`_closeTabLastInPane`·`split` |
| `e2e/popout.spec.ts`, `web/js/test/popout-link.test.mjs` | 팝업 시험의 도우미와 모양 |

## 3. 조사로 안 것

- 서버는 크기를 막지 않는다. 자격은 브라우저의 `resizeCheck` 가 정한다. 그래서 서버를 바꾸지 않고 될 것으로 본다. **아직 돌려 보지 않은 판단이다.** 터미널 pane 으로 먼저 확인하고, 안 되면 멈추고 사용자에게 말한다(C-1 을 바꾸는 일이다).
- 팝업이 소유를 주장하면 안 된다. `focus.rs` 의 `own` 이 그 브라우저의 다른 창을 놓게 하고, `executor` 가 명령을 팝업에 맡긴다.
- 메인의 신원은 `app.clientId` 하나가 아니다. 칸마다 `app.slot._slotIdentity(칸)` 으로 다르다. 팝업에 알릴 때 그 창을 보는 칸의 신원을 보낸다.
- `resizeCheck` 는 브라우저 창에 OS 포커스가 있을 때만 참이다. 팝업에 포커스가 있으면 메인은 저절로 크기를 보내지 않는다. 메인에 포커스가 있을 때 빠진 pane 의 크기를 보내지 않게 하는 것이 할 일이다.
- 답장 자리는 먼저 붙은 연결이 갖는다. 메인이 연결을 놓아야 팝업이 답한다(FR-PPU-44). 메인의 터미널 인스턴스를 언제 어떻게 놓는지는 아직 읽지 않았다.

## 4. 값을 치르고 안 것

- `docs/internal/decisions.md` 는 생성물이다. SRS 의 결정 표를 고치면 다시 만든다. 저장소 루트에서 `rustup run 1.96.0 cargo run -q --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions` 로 돌린다. 게이트가 알려 주는 명령 그대로는 루트의 기본 Rust(1.95.0) 때문에 실패하고, `rust/` 안에서는 경로를 찾지 못한다.
- cargo 는 `rust/` 안에서 `scripts/hermetic.sh cargo test -p <이름>` 으로 부른다. 전체의 성패는 출력이 아니라 종료 코드로 본다.
- e2e 는 `npx playwright test e2e/<파일> --reporter=line` 이다. 둘을 동시에 돌리면 뒤의 것이 앞의 산출물을 지운다. Docker 가 멈춰도 이제 `waitSettled` 에서 걸리지 않을 것이다(저장은 가짜 `docker` 로 쟀고, e2e 로는 재지 않았다).
- 부팅 JS 는 한국어 기준 1,146,779바이트이고 상한은 1,151,500바이트다. 여유가 약 4.7KB 다.
- `ui-layout-defaults` 는 숨긴 요소도 센다. pane 의 단추를 더하면 걸릴 수 있다.
- `app-testing.js` 에 이름을 더하면 `app-state-owners.test.mjs` 의 개수도 고친다. 필드가 아니라 메서드여야 한다.
- 타이밍 상수는 `constants*.js` 에 두고, 줄은 198자까지, 파일은 500줄까지다.
- 에이전트 안내문 `agentmemory/CLAUDE.md` 는 8,192바이트 상한에 8바이트 남았다.

## 5. 사용자에게 보고했고 답을 받지 않은 것

- Docker 가 멈춘 상태에서 샌드박스 탭을 새로 열면 여전히 끝없이 기다린다.
- 샌드박스 창은 컨테이너를 만든 뒤에 저장된다. 그 사이 다른 저장이 끼면 새 컨테이너가 지워질 수 있다. 전부터 있던 문제이고 코드로만 확인했다.
- 문서 세 곳을 코드에 맞출지: 팝업 SRS C-4 의 툴팁 언어(코드는 화면 언어를 따른다), `WINDOW_SLOTS_SRS` §6 의 칸 수(코드는 4칸), `building.md` 의 Rust 버전(실제 1.96.0).
- `TC-SPU-22`(브라우저별 수동 확인)는 사용자 몫이다.
- `TC-UXF-41` 이 전에 가끔 실패했고 원인을 모른다.

## 6. 유효한 사용자 결정

- pane 단위로 빼고 터미널도 넣는다. 팝업 창을 닫으면 다시 넣기이고, 지우기는 팝업 안에서만 한다.
- 할 일 알림은 바뀐 내용을 늘어놓지 않는다. 할 일은 안내만 강화하고 파일 수정을 막지 않는다.
- 편집 중인 것은 저장한 뒤에만 팝업으로 연다. 편집 중인 팝업을 닫을 때는 늘 확인한다.
- 화면 팝업과 할 일 개선은 같은 버전에 넣는다.
