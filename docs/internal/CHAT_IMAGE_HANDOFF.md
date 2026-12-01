# 채팅 이미지 + UI/UX 전수 조사 — 착수 문서 (UIUX-전수조사-3)

- 작성: 2026-12-01. 앞 세션(UIUX-전수조사-2)이 맥락 한도로 넘긴다.
- 작업 위치: 저장소 루트(`main`). 문서와 코드가 다르면 코드가 기준이다.
- 커밋은 사용자가 위임했다. **푸시는 사용자가 "나중에" 라고 했다 — 따로 지시가 있을 때만 한다.** 커밋 메시지에 AI 서명을 넣지 않는다.
- **사용자 CLAUDE.md 가 바뀌었다(2026-12-01): 주석은 절대 금지.** 새 코드에 주석을 쓰지 않는다(기존 주석은 건드리지 않는다).

## 착수 블록 — 이번 세션의 지시 전부

1. `git status` 로 확인한다. 미추적 `docs/internal/TREE_ROOM_LOSS_ANALYSIS.md` 는 다른 작업의 것이다 — 건드리지 않는다. 미추적 `e2e/uiux-sweep.spec.ts` 는 조사용 일회성 스펙이다(커밋하지 않는다, 전수 조사가 끝나면 지운다).
2. 먼저 읽는다: `docs/internal/CHAT_IMAGE_SRS.md` 전부(요구·결정 D-CIM-1~7·검증·단계 §9), 그다음 `docs/internal/UIUX_SWEEP_HANDOFF.md` 2판(§2~§6).
3. 이 순서로 한다. 단계마다 SDD/TDD: 시험을 쓰고 → 고치기 전 RED 확인 → 구현 → 통과 → 커밋.
   1. **채팅 이미지 P2 웹 화면** (FR-CIM-30~37, V-CIM-8~10). 아래 §2.
   2. **채팅 이미지 P3 MCP** (FR-CIM-40~43, V-CIM-12). 아래 §3.
   3. **채팅 이미지 P4 텔레그램** (FR-CIM-50~57, V-CIM-13·14). 아래 §4.
   4. **UI/UX 전수 조사의 남은 일** — `UIUX_SWEEP_HANDOFF.md` 착수 블록 3-2(U1 모바일 편집기 선택) → 3-3(묶음 D 런처) → 3-4(레이아웃 기준선) → 게이트. **3-1(U5)은 끝났다**(아래 §1). 3-5 의 푸시는 사용자가 지시할 때만.
   5. 끝나면 사용자에게 보고한다(§6).

## 1. 끝난 것

| 커밋 | 내용 |
|---|---|
| a1f3871c | U5 편집기 한글 조합. 원인: `Renderer._refocus`(`web/js/ui/renderer-layout.js:262`)가 렌더 다음 프레임마다 편집기 껍데기에 `focus()` → 입력 표면(`.cm-content`) 포커스가 빠지는 순간 브라우저가 조합을 끝냈다(렌더는 SSE 마다 — 에이전트가 일할 때 잦다). 포커스가 이미 편집기 안이면 되잡지 않게 고쳤다. V-UXS-45(`e2e/uiux-sweep-fix.spec.ts` 의 `U5` describe) |
| 6827e5fb | 채팅 이미지 P1: 공유 크레이트 `rust/crates/shared/chatimage`(형식 판정·`ImageRef`·한도), 데몬 `daemon/chat/src/image.rs`(메모리 보관소 256 MiB/24h·참조 목록·노드 망 조각 전달 `img.get/img.part/img.none`, 최단 경로로 이어 보내고 답은 온 길로 되돌림), `MsgBody.images`·`Message.images`, `Service::put_image / send_images / image`, 채팅 소켓 `image_put`·`image_get`(512 KiB 조각), `chat_slow` 에 `image_get` |
| 90b14a65 | P2 서버: `POST /api/chat/image`(multipart room·file·thumb → ImageRef), `GET /api/chat/image?node=&id=`(nosniff·Cache-Control), `chat_image_*` 오류 5개. **보안 수정**: 보관소·참조 열쇠를 (원 노드, id) 로(같은 id 가로채기 방지), 원 노드 응답에 개인채팅 규칙(`party_ok`). `Service::image(pid, node, id)` |
| ab6f5c4f | 오류 카탈로그(`docs/external/errors.md`·errdoc 기준 파일) 갱신 |

서버 시험: `rust/crates/webserver/httpapi/src/tests/chat_image.rs`(상태 있는 가짜 데몬). 데몬 시험: `daemon/chat/src/tests_image.rs`(11건), `chatsock/src/tests.rs` `image_put_send_get`.

## 2. P2 웹 화면 — 단서

- 화면 코드: `web/js/core/chat-views.js` — `_chatViewBuild`(입력 `v.input` textarea, `foot` 에 note·mention·input), `_chatViewKey`(Enter 로 보냄), `_chatMsgEl`(말풍선; 본문 `chatMdFragment`). 보내기: `chat-controller.js` `_chatSend(roomId,text,call)` — 지금은 빈 글이면 거짓, 보낸 뒤 `_chatS().add(...)` 로 로컬 사본(이미지 없음)을 넣는다. 이미지가 있으면 빈 글도 보내고 로컬 사본에 `images`(올린 ImageRef 전부)를 넣는다.
- 받은 글은 SSE `chat_message` 의 `msg.images`(ImageRef 배열 — `{id,node,mime,size,w,h,sha256,thumb?}`)로 온다.
- 원본 URL: `/api/chat/image?node=<ref.node>&id=<ref.id>`. **fetch 는 `core/api.js` 를 지나야 한다**(게이트 `check-fetch.sh`): `apiUrl(path, query)`·`apiPost(path, body)`(FormData 면 `apiIsForm` 이 다룬다 — 확인할 것).
- 모달은 `UIKit.modal({title,cls,boxCls,body,actions})`(`web/js/ui/kit-modal.js`). 아이콘은 이름 문자열(`'x'` 등) — 새 아이콘 이름은 아이콘 상수 객체에 두고 `ICON_CONSTS` 에 더한다(UIUX 핸드오프 §4).
- 화면 글자는 i18n(`web/js/i18n/ko.js`·`en.js`), 툴팁은 영어 상수(`TIP_*`), 색·간격은 토큰. CSS 는 `web/style-chat.css`.
- CSP `img-src 'self' data: blob:` — 원본은 우리 출처라 `<img src>` 로 된다. 칩 미리보기는 `blob:` objectURL.
- 미리보기(thumb): 긴 변 160px WebP data URL, 8 KiB 를 넘으면 싣지 않는다(FR-CIM-33).
- e2e 는 `e2e/chat-*.spec.ts` 의 방 세우는 방법을 본다(기존 채팅 e2e 15건). 붙여넣기는 `DataTransfer` 로 `paste` 이벤트를 만들어 넣는다. 모바일은 mobile-touch 프로젝트(`*-touch.spec.ts`).
- **CSS 파일 크기 게이트**(`check-file-size.mjs`)가 이미 `style-modal.css` 415→418 로 지고 있다(앞 세션 묶음의 것). 새 CSS 는 `style-chat.css` 에 두되 그 기준선도 볼 것.

## 3. P3 MCP — 단서

- `rust/crates/helper/runtimebin/src/otterctl/chatmcp.rs`: 도구 스키마(331~423행 근처), `chat_read` 의 `ReadMsg`(285~308행)에 `images:[{id,node,mime,size,w,h}]` 를 더한다(**node 도** — 받기에 필요). 새 도구 `chat_image{node,id}` 는 데몬 소켓 `image_get` 을 조각으로 불러 `<TMP>/otter-chat-images/<id>.<ext>` 에 쓰고 `{path,mime,size,w,h}` 를 돌려준다(24시간 뒤 지움). `chat_send` 에 `images:[로컬 파일 경로]`(4개) — 파일마다 `ci::probe` 후 `image_put` 조각 → 받은 id 로 `send` 의 `images`. 시험은 `helper/runtimebin/src/tests/chatmcp.rs`. SRS FR-CIM-41 의 `chat_image{id}` 를 `{node,id}` 로 고친다.

## 4. P4 텔레그램 — 단서

- 클라이언트 `rust/crates/webserver/domain/telegram/src/client.rs`: JSON POST 만 있다(`call_raw`) — multipart(`sendPhoto`·`sendMediaGroup`·`sendDocument`)를 더한다. reqwest 는 workspace 에 `features=["rustls-no-provider","json","stream"]` — multipart 기능을 켜거나 본문을 직접 짠다. `getFile` + `/file/bot<token>/<path>` 내려받기. `Message` 에 `photo`·`document`·`caption`·`media_group_id` 를 더하고 `allowed_updates` 는 그대로(message).
- 나가기: `post.rs` `post_chat`(`ChatPost` 에 이미지 참조를 더한다). 서버 `chat_api.rs` 의 `pushed_post`·`my_post` 가 `ChatPost` 를 만든다 — 원본은 `Server::chat_image_bytes(node,id)`(`httpapi/src/chat_image.rs`)로 받는다. 들어오기: `bridge/inbox.rs` `topic_message`(빈 글이면 지금 버린다 — 160행 근처), `Host::chat_send`(`httpapi/src/telegram_api.rs:548` 근처)에 이미지 올리기를 더한다. 가짜 서버 `testsrv.rs`(JSON 본문을 가정 — multipart 도 받게), `bridge/chatrig.rs` FakeTg.
- **반출**: 사용자 결정 D-CIM-4 로 늘 보낸다. `TELEGRAM_BRIDGE_SRS.md` §8 반출 표에 이미지를 더한다(아직 안 했다).

## 5. 값을 치르고 배운 것

- **CDP IME(`Input.imeSetComposition`)는 포커스 이동에 조합이 끊기지 않는다** — 실제 IME 결함을 못 잡는다. 실제 macOS 두벌식 재현: Playwright `--headed` + `osascript` System Events **`key code`**(`keystroke` 는 입력 소스를 ABC 로 바꿔 버린다). 재현 기록은 커밋 a1f3871c 메시지·SRS V-UXS-45 에.
- **채팅 글은 망 전체로 퍼진다**(`upper.rs` `broadcast_locked`) — 받는 노드가 원 노드의 이웃이 아닐 수 있다. 경로는 `Mesh::view().links` BFS(`image.rs` `next_hop`).
- `cargo fmt` 뒤에는 문자열 치환 기준이 바뀐다 — 고칠 때 파일을 다시 읽는다. REPL 작업 디렉터리가 바뀌므로 경로는 절대 경로로.
- 새 apierr 코드는 `codes.rs` 의 상수·`CHAT_CODES`·정렬된 `CODE_DOC`(이진 탐색) 세 곳 + `cargo run -q --manifest-path rust/Cargo.toml -p otter-scripts-gen-errors` + `rust/crates/ctl/errdoc/testdata/errors.md` 를 생성물로 덮는다.
- 새 crate 는 `docs/internal/architecture.md` 패키지 표에 넣는다(`check-pkg-axis.sh`). SRS 상태는 enum(`승인·구현중` 이면 바로 아래 `> **남은 것**:` 줄)이고 `decisions.md` 는 `otter-scripts-gen-decisions` 로 다시 만든다.
- 자동 보안 검토가 커밋마다 돈다 — 권한 판정은 메시지 수신과 같은 규칙(`party_ok`)을 쓰고, 열쇠는 (원 노드, id) 로.
- `make gates` 는 `check-server-target.sh`(로컬 전용 기존 실패, `launcher.rs:156`)에서 멈춘다 — 그 뒤 스크립트는 Makefile `gates:` 목록을 하나씩 돌린다.

## 6. 보고해 둘 것 (끝나면 사용자에게)

- 게이트에서 본 **앞 세션 묶음이 남긴 실패**(고쳐야 푸시할 수 있다): `check-scrollbar.mjs` — `web/style-chat.css` `.chat-md table` 에 킷 스크롤바 없음(묶음 E). `check-file-size.mjs` — `web/style-modal.css` 415→418. `check-srs-progress.sh` — `UIUX_SWEEP_SRS.md`·`WINDOWS_FS_WATCH_SRS.md` 에 `남은 것` 줄 없음.
- e2e `uiux-sweep-fix` 묶음 B 의 사이드바 동작 단추 시험이 연속 실행 때만 한 번 졌다(단독 통과) — 흔들림 후보.
- 데몬 교체(swap)·재시작 때 이미지 보관소는 넘어가지 않는다(메모리, D-CIM-2 그대로). 원 노드 쪽 `img.get` 거절(방 참가자·개인채팅 규칙)은 단위 시험이 없다 — 세 노드 수동 확인이나 가짜 노드 시험을 더할 것.
- 앞 세션들의 문서·코드 어긋남: `UIUX_SWEEP_HANDOFF.md` §6 그대로(FR-UXF-95 본문 개정 표시 미정).
