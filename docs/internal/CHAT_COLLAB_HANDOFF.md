# 인계: 채팅 협업 1단계 구현 (③단계부터)

이 문서는 다음 세션의 착수 문서다. 아래 「착수 블록」 이 이번 세션의 지시 전부다.

## 착수 블록

1. `docs/internal/CHAT_COLLAB_SRS.md` 를 읽는다. 특히 §3.1~3.5(1단계 요구), **§3.9a(1단계 설계, 구현 순서)**, §4(결정 D-CLS-1~20), §8(다른 SRS 개정), §10(가정 A-2~A-6).
2. `docs/internal/CHAT_LOG_SPIKE_SRS.md` §8.3(발견 F-1~F-5)을 읽는다. F-1 은 구현에서 반드시 지킨다.
3. `git status` 로 작업 트리가 깨끗한지 확인한다.
4. §3.9a 구현 순서 **③부터** 진행한다. 단계마다 시험을 먼저 쓰고(RED) 구현해 통과시킨다(GREEN). 단계가 끝나면 시험·clippy·게이트를 통과시킨 뒤 사용자에게 보고한다. 커밋은 사용자가 요청할 때만 한다.

## 어디까지 왔나

| 단계 | 상태 | 근거 |
|---|---|---|
| 요구·결정 | 끝남. `CHAT_COLLAB_SRS` 승인(문서 상태 `승인·구현중`) | 이 문서와 같은 커밋 |
| ① 툴체인·의존성 | 끝남. Rust 1.96.0, `p2panda-core =0.8.2`(기본 기능 끔), `rust/DEPENDENCIES.md` | 같은 커밋 |
| ② `chatlog` crate | 끝남. `rust/crates/daemon/chatlog`, 시험 17건 통과, clippy 경고 0, `check-pkg-axis` 통과 | 같은 커밋 |
| ③~⑧ | 남음 | — |

## 남은 일과 순서 (§3.9a 구현 순서)

③ 상태 알림과 보증서
- `frame.rs` `StatePart` 에 `key`(작성자 공개키 hex)·`card`(512 B 이하), `StateBody` 에 `chat`(채팅 판, 이 판 2)을 더한다. `upper.rs` `valid_state` 에서 검사한다.
- `service.rs` `Part` 에 `writer: otter_daemon_chatlog::Writer`·`card` 를 더한다. `register` 가 `Writer::generate(&self.id, &pid)` 로 만든다. `own_state_locked` 가 `key`·`card`·`chat` 을 싣는다.
- `chat` 이 2 가 아닌 노드는 온라인 목록에 "채팅 판 낮음"(`NodeInfo`·`chatwire::Node` 에 `chatLow`).

④ `op` 보내기·받기, 사본
- **먼저 `chatlog` 의 `ChatExt` 에 `at: i64`(유닉스 ms)를 더하고 `Writer::write` 가 받게 한다.** 헤더에 시각 칸이 없고, `Message.at` 을 화면·MCP 가 보인다(SRS §3.9a 글 형식에 반영함). chatlog 시험을 함께 고친다.
- `send_images` 가 `MsgBody`/`FRAME_MSG` 대신 `Part.writer.write(...)` 로 `Raw` 를 만들고, 프레임 `op` `{h, p}`(base64, 서명하지 않는 `plain_frame`)로 `broadcast_locked` 한다. 자기 사본에도 넣는다. 글 id = `Entry.id`(헤더 해시 hex).
- `upper.rs` `handle` 에 `FRAME_OP` 를 더하고 `FRAME_MSG` 처리는 지운다(새 노드는 `msg` 를 보내지도 받지도 않는다, D-CLS-14). 이전 판 노드는 모르는 프레임을 `_ => None` 으로 버리므로 `op` 를 모든 연결로 보내도 된다.
- 받기 순서: base64 → `chatlog::open`(F-1·서명·보증서) → 본문 검사(`MAX_TEXT`·`valid_body`·빈 글은 이미지가 있어야, `ci::valid_refs(images, cert.node)`) → 최근 해시 기억(4096)으로 중복 거름 → 살아 있는 글은 `st.nodes[cert.node]` 최신 상태에서 `from` 이 그 방에 있고 `key` 가 같아야 함 → `record_locked`·`party_ok` → `recv_rate` → 사본이 있으면 `insert`(Added 면 이 노드 참가자에게 전달, Duplicate·Fork 면 다시 퍼뜨리지 않음) → 다시 퍼뜨림(`broadcast_locked(fr, from)`).
- **사본 수명은 `changed_locked` 한 곳에서 `st.rooms` 와 맞춘다.** 방 기록은 `create`·`adopt`·`direct`·`join`·`react_locked`(개인채팅 자동 들어가기)에서 생기고 `drop_unclaimed` 에서 지워지는데, 모두 `changed_locked` 를 거친다. `State` 에 `replicas: HashMap<String, Replica>` 를 두고, 없는 방은 만들고(⑤의 따라잡기 대상으로 표시) `st.rooms` 에 없는 사본은 지운다. 넣은 뒤 `Replica::trim(ROOM_MAX_OPS, ROOM_MAX_BYTES)` 와 `trim_node(NODE_MAX_BYTES)`.
- `user_log`(UNSLOP2_SRS X4)를 없애고 `history` 는 사본을 읽는다. `leave_locked` 의 `user_log.remove`, `enqueue_locked`·`send_images` 의 `push_user_log`, `USER_LOG_MAX`·`push_user_log` 재수출(`lib.rs`), `tests_history.rs` 를 함께 정리한다.
- `Message` 에 `reply: Option<String>` 을 더한다. `epoch`·`seq` 의 쓰임을 `chatsock`·화면에서 찾아 정리한다.
- `carry.rs`: `CarryPart` 에 `writer: WriterCarry`·`card`, `Carry` 에 방 사본(글 원문 base64 목록)을 더한다. `restore_locked` 는 `Writer::restore` 와 `open`→`insert` 로 다시 검증하며 넣는다. `msg_seq` 는 쓰지 않게 되면 지운다.
- **`Writer` 의 사슬 머리는 참가자가 살아 있는 동안 지우지 않는다.** 나갔다 다시 들어와 0 부터 다시 쓰면 다른 노드가 포크로 본다(그래서 `forget` 을 지웠다).

⑤ 따라잡기(`log.have`·`log.want`·`log.ops`·`log.none`)
- 요청·응답·여러 칸 건너기는 이미지 경로를 본뜬다: `image.rs` `on_img_get_locked`(`mesh.send(from, …)`, `self.next_hop(origin)`, `st.img.route(rid, from)`), `node_may_read`.
- 때: 사본이 새로 생김(전달 안 함), `Upper::linked(fp)`(전달함), 빠진 글 발견(전달함). 따라잡기로 새로 들어간 글은 `op` 로 다시 퍼뜨린다.

⑥ chatwire·chatsock·chat-mcp — `SendArgs.reply`, `Message.id/reply`, `OP_HISTORY` 확장, `OP_JOIN` 요약, 새 `OP_STATUS`(분당 6번), `Member.card/forked`, `chat_read` 필터(`from`·`called_only`·`peek`, MCP 글함에서), 새 도구 `chat_history`·`chat_status`, 안내문 협업 예절(FR-CCB-40). 도구 목록 시험(`runtimebin/src/tests/chatmcp.rs`)과 `chatmcp.rs` 의 "도구 열 개" 문구를 고친다.

⑦ 화면(`web/js/core/chat-controller.js`·`chat-views.js`)·텔레그램(`telegram/src/bridge`) — FR-CCB-50~53, FR-CCB-71.

⑧ 안내 문서(`docs/manual`), `PEER_CHAT_SRS` 등 개정 대상 문서의 문구, SRS 상태.

## 먼저 읽을 코드

- `rust/crates/daemon/chatlog/src/lib.rs` — 이번에 만든 경계. API: `open`, `Writer`(`generate`·`write`·`export`·`restore`·`public`), `Replica`(`insert`·`trim`·`missing`·`heights`·`needs`·`range`·`get`·`recent`·`page`·`raws`·`forked`), `trim_node`, 상수.
- `rust/crates/daemon/chat/src/` — `frame.rs`(프레임·상태), `service.rs`(참가자·방·보내기·전달·`changed_locked`·`announce_locked`), `upper.rs`(받기 `handle`·`accept_msg_locked`), `image.rs`(요청·응답 경로), `carry.rs`, `view.rs`(온라인·방 보기).
- `rust/crates/daemon/chatsock/src/lib.rs`(`dispatch`·`wire_msg`), `rust/crates/shared/chatwire/src/lib.rs`, `rust/crates/helper/runtimebin/src/otterctl/chatmcp.rs`(도구·글함 `Inbox`·안내문).

## 이 세션이 값을 치르고 배운 것

- p2panda `Header` 의 공개 `extensions` 는 서명 범위(`extensions_cbor`)와 따로 든다. 받는 쪽은 언제나 `Header::decode(bytes)` 로 다시 푼 값을 쓴다. `chatlog::open` 이 그렇게 한다 — 사본에 넣는 `Entry` 는 `open` 으로만 만든다.
- 참가자 id 는 `<노드 지문 전체 64자>-<무작위 32 hex>` 다(`ID_PREFIX = 64`). `chatlog::PID_PREFIX` 도 64 다. 둘을 하나로 묶을 때 `daemon/chat` 의 `ID_PREFIX` 가 `chatlog::PID_PREFIX` 를 쓰게 할 수 있다.
- crate 배치 게이트(`scripts/check-pkg-axis.sh`): `shared/` 는 둘 이상의 프로세스가 쓰는 것만 둔다. 새 crate 는 `docs/internal/architecture.md` 의 패키지 표에도 적어야 한다.
- 결정 색인 `docs/internal/decisions.md` 는 생성물이다. SRS 결정을 고치면 `cargo run -q --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions` 로 다시 만들고 `scripts/check-decisions.sh` 로 대조한다.
- SRS 게이트: `scripts/check-srs-status.sh`, `scripts/check-srs-progress.sh`(`승인·구현중` 이면 `> **남은 것**:` 줄이 있어야 한다).
- p2panda-sync 는 SQLite 를 끌어오고, 이 Mac 에서 release 빌드의 기본 strip 이 `sqlx_macros` proc-macro 를 망가뜨렸다. 쓰지 않기로 했다(D-CLS-12).
- REPL 의 작업 디렉터리가 `.cwd()` 사용 뒤 `rust/` 로 바뀔 때가 있다. 파일 경로는 절대 경로로 쓴다.
- `rust/target` 은 이번 세션 시작 때 지웠다(140 GiB). 첫 빌드는 오래 걸린다.

## 변하지 않는 규약

- 사용자 전역 규칙(`~/.claude/CLAUDE.md`): 한국어로 답한다. **코드 주석은 쓰지 않는다**(문서 주석 `//!`·`///` 포함). Spec → Test → Code. 흐름 제어에 예외를 쓰지 않는다. 상수를 하드코딩하지 않는다. 커밋 메시지에 AI 서명을 넣지 않는다. 질문은 한 번에 하나, 권장안과 함께.
- 사내 규정: 스펙 없이 작업하지 않는다(IEEE 29148). 비밀 정보를 노출하지 않는다.
- 게이트: `cargo test -p <crate>`, `cargo clippy --all-targets`(경고 0), `scripts/check-pkg-axis.sh`, `scripts/check-srs-status.sh`, `scripts/check-srs-progress.sh`, `scripts/check-decisions.sh`, 의존성을 바꾸면 `rust/DEPENDENCIES.md` 와 `deny.toml` 의 라이선스.
- 채팅 상태는 디스크에 쓰지 않는다(NFR-CCB-1). 주기 작업을 더하지 않는다(NFR-CCB-2).

## 아직 유효한 사용자 결정

- D-CLS-1~20 전부(`CHAT_COLLAB_SRS` §4, D-CLS-11·12 는 `CHAT_LOG_SPIKE_SRS` §4).
- 가정 A-2~A-6 과 설계 가정 DA-1~DA-5 는 그대로 승인됐다.
- 커밋은 사용자가 요청할 때만 한다. 이 인계 커밋은 인계 절차가 요구해서 했다.

## 작업이 끝나면 사용자에게 보고할 것

- 문서와 코드의 충돌: `PEER_CHAT_SRS` D-PCH-29 는 "사람의 대화는 브라우저만 든다" 인데, 코드에는 `UNSLOP2_SRS` X4 의 `user_log`(데몬이 사람 몫 지난 글 200개를 든다)가 있다. 이번 설계는 코드를 기준으로 이것을 노드 사본으로 바꾼다(§8). `PEER_CHAT_SRS` 문구를 고칠지 사용자에게 묻는다.
