# 화면 팝업 — 착수 문서

- 작성: 2026-12-26. 앞 세션이 맥락 기준(50%)에 가까워져 넘긴다.
- 작업 위치: 저장소 루트, `main`. 문서와 코드가 다르면 코드가 기준이다.
- 푸시는 하지 않았다. 사용자가 지시할 때만 한다. 커밋 메시지에 AI 서명을 넣지 않는다. 새 코드에 주석을 쓰지 않는다.

## 착수 블록 — 이번 세션의 지시 전부

1. 먼저 읽는다: [`SCREEN_POPUP_SRS.md`](./SCREEN_POPUP_SRS.md) 전부. 사용자가 2026-12-26 에 그대로 승인했다. 그다음 이 문서의 §2~§4.
2. 시험을 먼저 쓰고 실패를 확인한 뒤 구현한다(TC-SPU-1~21). TC-SPU-22 는 수동 확인이라 사용자에게 부탁한다.
3. 전체 검증: `make gates` · `make test` · `npm run unit` · `make e2e`. 앞 세션의 할 일 묶음도 이때 함께 본다. 그 묶음은 관련 크레이트의 단위 시험만 돌렸고 전체 검증은 하지 않았다.
4. `CHANGELOG.md` 의 `[Unreleased]` 와 사용자 문서(`docs/external/features.md` 의 창 슬롯 절 옆, `docs/manual/`)에 팝업을 적는다. SRS 의 상태와 `docs/internal/README.md` 의 행도 고친다.
5. 사용자에게 보고한다. §5 의 두 가지를 함께 알린다.

## 1. 끝난 것

할 일 묶음(`TODO_CORE_SRS` FR-TDO-66·69·138·139, D-TDO-19). 이 문서를 담은 커밋의 바로 앞 커밋이다.

- 원인: `hand_over` 의 `mark_moved` 가 끝난 항목까지 모두 「추가」 로 적었다. 실제 세션 여섯에서 17~28줄, 2,168~3,584자였다.
- 고침: 변경 종류 `HandedOver` 하나로 한 줄만 알린다. 그 밖의 변경은 8줄, 막힌 항목은 5줄까지다.
- 안내: `UserPromptSubmit` 때 목록이 비어 있으면 늘 알린다. 안내문의 기준은 「단계가 둘 이상」 이다.
- 안내문(`agentmemory/CLAUDE.md`)은 상한 8,192바이트 가운데 8,184바이트다. 더 적으려면 다른 글을 줄여야 한다.
- 실행 중인 서버는 옛 판이다. 새로 빌드해 띄우기 전에는 세션을 넘길 때 긴 글이 또 들어온다.

## 2. 팝업 — 코드에서 확인한 것

| 자리 | 사실 |
|---|---|
| `layout-controller.js` `switchWindow` | 창 전환의 큰 길이다. 목록 행, 단축키, 팔레트가 지난다 |
| `layout-window-state.js` `_activateWindow` | `ws.activeWindow` 를 바꾸는 유일한 자리다. `switchWindow` 를 지나지 않고 부르는 곳: `layout-tab-add.js` `_revealTab`, `attn-controller.js` `jumpToTool`, `editor-doc-render.js`, `tool-cmd-remote.js` 두 곳, `slot-ops.js` 두 곳, `slots-controller.js` `_slotsRestore`, `layout-controller.js` `_mkWindow`·`_delWinAfter`·`_winUndoRun`, `layout-tab-ops.js` 두 곳, `ws-sync-controller.js` `_viewRestore`, `app.js` `_initRestoreSession` |
| `_mkWindow` | `keepFocus` 면 활성 창을 바꾸지 않는다 |
| `editor-file.js` `edOpenFile` | 파일 열기의 한 자리다. 대상 창 `w` 를 고른 바로 뒤가 메인·팝업 사이의 전달을 넣을 자리다. 탭을 만들기 전에 넘겨야 두 창이 겹쳐 만들지 않는다 |
| `git-controller.js` `gitOpenTerminal`·`_gitPlainTarget` | 팝업에서 터미널을 여는 길이다 |
| `chat-controller.js` `_chatOpenRoom`, `chat-window-open.js` `_chatOpenTab` | 방 열기의 길이다 |
| `chat-controller.js` `_onChatMessage` | `shown` 이 안 읽은 수와 알람을 정한다. FR-SPU-50 은 여기에 팝업이 보이는 방을 더한다. 지우기는 `chat-store.js` 에 있다 |
| `sidebar-tab-bar.js` `syncToWindow` | 그릴 때마다 탭을 활성 창에 맞춘다. FR-SPU-23 의 예외가 필요하다 |
| `tab-bar.js` `select` | 고른 탭을 `localStorage` 에 적는다. 팝업은 적지 않아야 한다(FR-SPU-15) |
| `sidebar-tabs.js` 저장소 서술자 `onActivate` | `edActivateTarget()` 의 창으로 간다. 행 메뉴는 같은 서술자의 `menu` 다 |
| `focus-owner.js` `_focusWindow`·`_focusClaim`·`_focusReclaim`·`takeWindow`·`applyFocusOverlay` | 팝업에서 막을 자리다(FR-SPU-60). `_focusWindow` 만 막으면 되찾는 길이 남는다 |
| `event-bus.js` `route` | 지명된 명령만 거른다. `focus` 는 지명 없이 모두에게 온다(FR-SPU-61) |
| `app.js` `wantsMobile` | 팝업은 거짓이어야 한다(FR-SPU-13) |
| `main.js` `beforeunload` | `confirmLeave` 가 꺼져 있으면 바로 끝난다. 팝업의 갈래는 그 앞에 둔다. `window.__otterReloading` 은 지킨다 |
| `editor-sync.js` `_edWinDirty`·`_edWinSaveDirty`, `tool-controller.js` `_confirmClose` | 저장 확인에 쓴다. `_confirmClose` 는 늘 `닫기` 단추를 세우므로 단추 둘짜리 확인창은 `UIKit.ask` 로 만든다 |
| `settings-apply.js` `_applyPageTitle` | 제목을 쓰는 유일한 자리다(FR-SPU-16) |
| `slot-ops.js` `_slotOnWindowGone` | 창을 보이던 칸을 비우고 포커스를 옮긴다. FR-SPU-21 에 그대로 쓸 수 있다 |
| `version-watch.js` | 새 판이 있으면 스스로 새로 고친다. 주소가 그대로라 팝업도 같은 대상으로 돌아온다 |

## 3. 권하는 구조 (아직 시험하지 않은 설계다)

1. 첫 페인트 전에 도는 작은 파일 하나가 주소의 `popout` 을 읽어 `documentElement` 에 `data-popout` 을 세운다. `index.html` 의 `panel-layout.js` 앞이다. 복사된 `activeWindow`·`slots`·`focusedPanes`·`displayMode` 도 여기서 지운다. 저장소 호출 게이트(`check-storage.mjs`)와 선주입 게이트(`check-preinject.mjs`)를 확인한다.
2. 메시지의 검사와 등록부는 DOM 을 모르는 순수 모듈로 둔다. 단위 시험(TC-SPU-13)이 쉽다.
3. `PopoutController`(`app.popout`) 하나가 메인과 팝업의 두 역할을 맡는다. 다른 파일은 「이 창이 빠졌는가」 와 「이 요청을 넘겼는가」 만 묻는다.
4. 메인의 관문은 `switchWindow` 와 `_revealTab` 에, 팝업의 고정은 `_activateWindow` 에 둔다. 앞은 팝업을 앞으로 가져오고, 뒤는 다른 창으로 바뀌는 것을 막는 마지막 벽이다.
5. 창 이름을 대상에서 만들면 `window.open` 이 같은 창을 다시 쓴다. 다만 이미 떠 있는 팝업에 주소를 다시 주면 새로 고쳐져 편집 내용이 사라질 수 있다. 등록부를 먼저 보고, 있으면 `focus()` 만 부른다. 메인을 새로 고친 직후 등록되기 전의 1초가 위험한 구간이다. `window.open('', 이름)` 으로 열어 주소가 비어 있을 때만 넣으면 피할 수 있다.
6. 저장소 창은 재조정이 새 id 로 다시 만들 수 있다. 메시지와 등록부의 열쇠는 창 id 가 아니라 루트 경로다.

## 4. 게이트와 시험에서 걸리기 쉬운 것

- 부팅 JS 는 한국어 기준 1,131,714바이트이고 상한은 1,151,500바이트다. 여유가 약 19KB 다.
- JS·CSS 파일은 500줄까지다. `timer-hub.js` 500, `attn-controller.js` 497, `agents-controller.js` 495, `chat-views.js` 492줄은 거의 찼다.
- 타이머는 `TimerHub` 만 쓴다(`check-timers.sh`). 저장소는 `PrefStore` 만 쓴다(`check-storage.mjs`).
- 문구는 `web/js/i18n/ko.js`·`en.js` 두 곳에 같은 키로 둔다. 새 JS 파일은 `web/bundles.txt` 에 순서대로 넣는다.
- `BroadcastChannel` 은 쓰지 않는다(TC-XDF-9).
- e2e 는 `app.testing` 에 있는 이름만 본다. 필요한 이름은 `app-testing.js` 에 먼저 더한다.
- 아이콘 `square-arrow-out-up-right` 가 이미 있다.
- 운영 인스턴스를 건드리지 않는다. 손으로 볼 때는 `./otterminal start --isolated` 를 쓴다.
- cargo 는 `rust/` 안에서 부른다. 루트에서 부르면 툴체인 파일을 읽지 못해 1.95 로 돌고 실패한다.

## 5. 끝나고 사용자에게 알릴 것

- 문서와 코드의 어긋남 둘. `WINDOW_SLOTS_SRS` §6 은 「슬롯 3개 이상」 을 비목표로 적지만 코드와 같은 문서의 FR-WSL-1 은 4칸이다. `building.md` 는 Rust 를 1.95.0 으로 적지만 `rust-toolchain.toml` 은 1.96.0 이다. 고칠지는 사용자가 정한다.
- 세션을 넘길 때 끝난 항목도 함께 옮겨져 목록이 계속 길어진다. 이번에는 알림만 줄였고 이 동작은 바꾸지 않았다.

## 6. 유효한 사용자 결정

- 1차는 화면 전체만 팝업으로 연다. 파일·diff·채팅방 탭을 하나씩 빼는 것은 써 본 뒤 정한다.
- 팝업과 할 일 개선은 같은 버전에 넣는다.
- 할 일은 안내만 강화한다. 파일 수정을 막지 않는다.
- 편집 중인 저장소는 저장한 뒤에만 팝업으로 연다. 편집 중인 팝업을 닫을 때는 늘 확인한다.
