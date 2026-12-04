# 인계: 채팅 협업 1단계 구현 (⑦단계부터)

이 문서는 다음 세션의 착수 문서다. 아래 「착수 블록」 이 이번 세션의 지시 전부다.

## 착수 블록

1. `docs/internal/CHAT_COLLAB_SRS.md` 를 읽는다. 특히 §3.5(묶음 U), §3.7 FR-CCB-71, §3.8 NFR-CCB-7, §3.9a(설계·구현 순서), §4(결정), §8(다른 SRS 개정).
2. `git status` 로 작업 트리를 본다. **③~⑥의 변경은 커밋하지 않은 채 작업 트리에 있다.** 사용자가 커밋을 요청하지 않았다. 되돌리지 않는다.
3. §3.9a 구현 순서 **⑦부터** 진행한다. 단계마다 시험을 먼저 쓰고(RED) 구현해 통과시킨다(GREEN). 단계가 끝나면 시험·clippy·게이트를 통과시킨다.
4. 사용자 지시: **묻지 말고 끝까지 진행하고, 다 끝나면 알린다.** 커밋은 사용자가 요청할 때만 한다.

## 어디까지 왔나

| 단계 | 상태 | 근거 |
|---|---|---|
| ①·② | 끝남 | 커밋 e093f2a9 |
| ③ 상태 알림(`chat`·`key`·`card`)과 Writer | 끝남 | `daemon/chat` `tests_state.rs` |
| ④ `op` 보내기·받기, 사본, Carry | 끝남 | `tests_op.rs`·`tests_history.rs`·`tests_carry.rs` |
| ⑤ 따라잡기(`log.*`) | 끝남 | `catchup.rs`·`tests_catchup.rs` |
| ⑥ chatwire·chatsock·chat-mcp | 끝남 | `tests_dialog.rs`, chatsock `tests_collab.rs`, runtimebin `tests/chatmcp.rs` |
| ⑦ 화면·텔레그램 | 끝남 | `web/js/test/chat-collab.test.mjs`, `e2e/chat-collab.spec.ts`, telegram `inbox/tests.rs` `reply_calls_original_sender`, httpapi `tests/telegram.rs` |
| ⑧ 안내 문서·개정 문서·SRS 상태 | 끝남 | `docs/manual/07-chat-edges.md`, `docs/external/features.md`, 세 SRS 머리의 개정 문단, `CHAT_COLLAB_SRS` §3.9a 프레임 표·`남은 것` |

마지막 확인(커밋 전 작업 트리): chat 116, chatlog 18, chatsock 45, chatwire 8, runtimebin 189, httpapi 819, ipc 67 통과. `cargo clippy --workspace --all-targets` 경고 0. `check-pkg-axis`·`check-srs-status`·`check-srs-progress`·`check-decisions` 통과.

## ⑦에서 할 일

화면(`web/js/core/chat-controller.js`·`chat-views.js`):
- FR-CCB-50: 방에 들어갈 때 `history` 로 최근 쪽을 받는다. 위로 스크롤하면 `{room, before: <가장 오래된 글 id>}` 로 이어 받는다. 사람 화면의 `history` 는 이제 `chatwire::HistoryArgs` `{room, before?, from?, ids?, limit?}` 를 받고 `{messages, gone?}` 를 돌려준다(한 번에 최대 50).
- FR-CCB-51: 참가자 목록에 `Member.card` 를 보이고, `Member.forked` 가 참이면 경고를 붙인다. 방 참가자는 `state` 의 `rooms[].people` 에 있다.
- FR-CCB-52: 글에 `reply`(원글 id)가 있으면 원글의 보낸 이와 앞부분을 사본에서 찾아 위에 작게 보인다. 화면에 없으면 `history` 의 `ids` 로 가져오고, `gone` 이면 "원글 없음" 이다.
- FR-CCB-53: `online.nodes[].chatLow` 가 참인 노드를 표시한다.
- 입력칸의 답장은 `send` 인자 `reply` 를 채운다.
- NFR-CCB-7: 부팅 JS 1,150,000 B 이하.

텔레그램(FR-CCB-71):
- `rust/crates/webserver/httpapi/src/telegram_api.rs` 562줄 근처의 `SendArgs` 에 지금 `reply: String::new()` 를 넣어 두었다. 토픽 답장이면 원글의 채팅 글 id 를 `reply` 에 채운다. 원글 id 를 어떻게 얻는지는 `webserver/domain/telegram/src/bridge` 의 답장 처리(지금 `call` 을 채우는 자리)를 따라가서 정한다.

## 와이어 요약 (⑥에서 바뀐 것)

| 자리 | 바뀜 |
|---|---|
| `chatwire::Message` | `reply`(빈 값이면 싣지 않음) |
| `chatwire::Member` | `card`, `forked` |
| `chatwire::Node` | `chatLow` |
| `chatwire::SendArgs` | `reply` |
| `OP_HISTORY` | 에이전트·사람 모두. `HistoryArgs` → `History {messages, gone}` |
| `OP_JOIN` 결과 | `RoomResult {room(people 포함), count, recent(20)}` |
| `OP_STATUS` | `StatusArgs {text}` → 카드. 512 B, 분당 6번 |
| chat-mcp | 도구 12개(`chat_history`·`chat_status` 추가). `chat_send.reply_to`, `chat_read` 의 `from`·`called_only`·`peek`. 결과 글마다 `id`·`call`·`reply_to`. 안내문에 협업 예절 |

## ⑧에서 할 일

- `docs/manual` 의 채팅 안내에 답장·지난 글·상태 카드·판 낮음을 적는다.
- §8 의 개정 대상 문서 문구를 고친다. 사용자에게 먼저 물을 것은 아래 「보고할 것」 1번이다.
- 모든 단계가 끝나면 `CHAT_COLLAB_SRS` 의 `> **남은 것**:` 줄을 "2단계 전체" 로 고친다. 1단계만 끝났으므로 상태는 `승인·구현중` 을 유지한다.

## 이 세션에서 정한 것(설계와 다른 점 포함)

- `Part.writer` 는 `Option<Writer>` 다. `Writer::generate` 가 노드 서명 키가 없으면 `None` 이다. `None` 이면 상태의 `key` 가 비고, 보내기는 오류다.
- `log.have`·`log.want` 는 요청 노드가 **서명한다**. 본문에 `req`(요청 노드)·`node`(응답할 노드)를 더했다. 응답 노드가 "요청 노드에 그 방 참가자가 있는가" 를 확인하고, 중간 노드가 `next_hop` 으로 넘기려면 필요하다. SRS §3.9a 프레임 표에 아직 반영하지 않았다(⑧에서 반영).
- 빠진 글 요청은 `Replica::holes()`(가진 글 **사이**의 빈 자리)로 고른다. `missing()` 은 첫 글 앞도 빈 자리로 쳐서, 늦게 든 노드가 지난 글 전체를 요청하게 된다.
- 응답을 기다리는 요청은 60초 지나면 다음 요청 때 지운다(주기 작업 없음).
- 받는 쪽은 연결 상대(`from`)의 상태가 `chat != 2` 이면 `op`·`log.*` 를 버린다. 상태를 아직 모르는 상대는 막지 않는다.
- 사본의 순서는 "이 노드가 받은 순서" 다. `history` 도 그 순서다.
- 이전 동작 / 새 동작 / 이유:
  - `history` 는 사람만 최근 200개 → 모든 참가자가 사본의 최근 50개(쪽 단위). 사본으로 바꿨기 때문이다(§3.9a).
  - 갈라졌던 동안의 글은 다시 이어져도 건너가지 않았다(FR-PCH-31) → 다시 이어지면 따라잡아 넘긴다(D-CLS-19). `tests.rs` `partition_and_merge` 를 이에 맞게 고쳤다.
  - `msg` 프레임과 `MsgBody`, 노드 순서 창(`SeqWindow`·`wins`·`msg_seq`), `user_log` 를 지웠다. `Message` 에서 `epoch`·`seq` 를 지우고 `reply` 를 더했다.

## 시험 도우미

- `daemon/chat` `tests.rs` 의 `FakePeer` 는 참가자마다 `Writer` 를 든다: `writer(pid)`·`key(pid)`·`op(room, from, text)`·`op_full(...)`. `state()` 는 자기 참가자의 `key` 를 채우고 `chat` 을 `FakePeer.chat`(기본 2)으로 싣는다. `op_of(&mut Writer, ...)`·`tamper(frame)`·`now_ms()` 가 있다.
- chatsock `tests.rs` 에 `join_room` 이 있다.

## 변하지 않는 규약

- 사용자 전역 규칙(`~/.claude/CLAUDE.md`): 한국어로 답한다. **코드 주석은 쓰지 않는다**(문서 주석 `//!`·`///` 포함, 기존 주석 문구 수정은 된다). Spec → Test → Code. 흐름 제어에 예외를 쓰지 않는다. 상수를 하드코딩하지 않는다. 커밋 메시지에 AI 서명을 넣지 않는다.
- 게이트: `cargo test -p <crate>`, `cargo clippy --workspace --all-targets`(경고 0), `scripts/check-pkg-axis.sh`, `scripts/check-srs-status.sh`, `scripts/check-srs-progress.sh`, `RUSTUP_TOOLCHAIN=1.96.0 scripts/check-decisions.sh`, JS 는 저장소의 JS 시험·부팅 크기 게이트를 찾아 돌린다.
- 채팅 상태는 디스크에 쓰지 않는다(NFR-CCB-1). 주기 작업을 더하지 않는다(NFR-CCB-2).
- REPL 의 작업 디렉터리가 바뀔 때가 있다. 경로는 절대 경로로 쓴다. REPL 코드 안에 `\\u` 로 시작하는 escape 를 쓰면 실행이 거부된다.

## 2026-12-04 추가 처리

- 보고 1(`PEER_CHAT_SRS` 본문)·2(툴체인)를 고쳤다. 개정 대상 문서 본문에 `개정 2026-12-04` 를 달았고, 뿌리에서 `cargo` 를 부르는 스크립트 다섯이 `rust/rust-toolchain.toml` 의 판을 읽는다.
- 사용자 결정 D-CLS-21 · FR-CCB-42: 에이전트는 채팅 방을 채팅 방처럼 쓴다. MCP 안내문·깨움 알림·`issue-tree.md`·프리앰블을 고쳤고, `FR-ITR-7`(응답에 옮기기)을 없앴다.

## 작업이 끝나면 사용자에게 보고할 것

1. 문서와 코드의 충돌: `PEER_CHAT_SRS` D-PCH-29 는 "사람의 대화는 브라우저만 든다" 인데, 코드에는 `UNSLOP2_SRS` X4 의 `user_log` 가 있었다. 이번에 노드 사본으로 바꿨다(§8). `PEER_CHAT_SRS` 문구를 고칠지 묻는다.
2. `scripts/check-decisions.sh` 는 저장소 루트에서 돌리면 기본 툴체인(1.95)이 잡혀 실패한다. `RUSTUP_TOOLCHAIN=1.96.0` 이면 통과한다. 스크립트를 고칠지 묻는다.
3. SRS §3.9a 프레임 표와 구현의 차이(`log.have`·`log.want` 의 `req`·`node`·서명)를 문서에 반영했는지 알린다.
4. 위 「이전 동작 / 새 동작」 세 가지.
