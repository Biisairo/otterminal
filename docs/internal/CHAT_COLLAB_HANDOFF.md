# 인계: 채팅 협업 — 실제 시험에서 찾은 문제 고치기, 다시 설치, 다시 시험

> **끝남 (2026-12-04)**: 「고칠 것」 넷을 모두 고치고 설치·실제 시험까지 마쳤다(커밋 `14d6e274`·`b67d3362`·`6e22b391`). 결과는 아래 「실제 시험 결과 (2~4차)」. 다음 일은 `CHAT_COLLAB_SRS` 2단계(`chat_wait`·`chat_ask`·텔레그램 단추)다.

이 문서는 다음 세션의 착수 문서였다. 아래 「착수 블록」 은 그 세션의 지시로 남긴다.

## 착수 블록

1. `docs/internal/CHAT_COLLAB_SRS.md` 를 읽는다. 특히 §3.4(묶음 E: FR-CCB-40~43), §3.5(묶음 U), §3.9a, §4(D-CLS-21·22), §5, §8.
2. `git status` 로 작업 트리가 깨끗한지 본다. 직전 커밋은 `18257241`(그 앞 `764ca120` 이 1단계 전체).
3. 아래 「고칠 것」 넷을 **모두** 고친다(사용자 결정: "기대와 다른 것도 버그도 전부 해결"). 순서는 Spec → Test(RED) → Code(GREEN) → 게이트.
4. 커밋한 뒤 빌드·설치하고(아래 「설치 절차」), **실제 에이전트로 다시 시험**한다(아래 「실제 시험 방법」). 결과를 사용자에게 보고한다.
5. 커밋은 이번에 사용자가 요청했다(고친 뒤 커밋 → 설치 → 시험). 커밋 메시지에 AI 서명을 넣지 않는다.

## 어디까지 왔나

| 항목 | 상태 | 근거 |
|---|---|---|
| 채팅 협업 1단계 ①~⑧ | 끝남 | 커밋 `764ca120` |
| FR-CCB-42 에이전트는 채팅방을 채팅방처럼 쓴다(D-CLS-21) | 끝남 | 같은 커밋. MCP 안내문 `runtimebin/src/otterctl/chatmcp.rs` `CHAT_INSTRUCTIONS`, 깨움 문구 `otterctl/hooks.rs`, `shared/runtime/assets/agentplugin/commands/issue-tree.md`, `webserver/domain/run/src/preamble.rs` |
| FR-CCB-43 알림 called = 나를 부른 글 + 아무도 부르지 않은 글(D-CLS-22) | 끝남 | 같은 커밋. 판정 `chatwire::notify_wakes`, 화면 `chat-controller.js` `_chatWakes` |
| `log.want` 거꾸로 된 범위로 데몬 panic | 고침 | 커밋 `18257241` (`chatlog` `Replica::range`) |
| 빌드·설치 | 끝남 | `/Applications/Otterminal.app` 이 새 판(dev). 옛 v2.0.3 앱은 `~/.Trash/Otterminal-v2.0.3.app` |
| 실제 시험 1차 | 끝남 | 아래 「실제 시험 결과」 |
| 고칠 것 1 — 다른 창구에서 보낸 내 글 (FR-CCB-54) | 끝남 | 커밋 `14d6e274`. 데몬 send 가 글을 돌려주고(`chatwire::SendResult`) 서버가 모든 화면에 방송한다. `local-`·`tg-` 가짜 id 를 지웠다 |
| 고칠 것 2~4 — 카드·중복 답·되묻기 (FR-CCB-42) | 끝남 | 커밋 `14d6e274`·`b67d3362`·`6e22b391`. 실제 시험 결과를 보고 문구를 두 번 더 고쳤다 |

## 실제 시험 결과 (1차, 2026-12-04)

새 에이전트 둘(alpha·beta)을 저장소 폴더에서 띄우고 **방에 들어가라는 지시만** 준 뒤, 사람 자리(웹 API)에서 채팅으로만 일을 줬다.

잘 된 것:
- alpha 만 부르고 조사를 맡기자 6초 만에 "받았습니다…" 로 먼저 답하고 16초 뒤 결과를 원글에 단 답장으로 보냈다. beta 는 조용했다.
- beta 만 부른 글에 alpha 는 조용했다.
- 둘 다 터미널에 옮겨 적거나 터미널로 묻지 않았다.

## 실제 시험 결과 (2~4차, 2026-12-04)

방에 들어가라는 지시만 주고 1차와 같은 시나리오를 했다. 차수마다 새 방·새 에이전트다.

| 차수 | 카드 | 아무도 부르지 않은 질문 | 애매한 일 |
|---|---|---|---|
| 2차(`14d6e274`) | 비었음 — 10~20초 일이라 받았다는 답을 보내지 않아, 그 답에 묶인 카드 규칙이 걸리지 않았다 | 겹치지 않음(beta 가 보내기 직전에 보고 그만둠) | 스스로 고르고 밝힘 |
| 3차(`b67d3362`) | 맡을 때 적고 끝나면 비움 | 겹침 — alpha 가 맡겠다고 한 뒤에도 beta 가 시작할 때만 보고 보냈고, 겹쳤다는 글이 셋 더 오갔다 | 후보 셋을 들어 되물음. 답하자 카드를 적고 결과를 보냄 |
| 4차(`6e22b391`) | 맡을 때 적고 끝나면 비움 | 두 번 모두 한쪽이 "제가 맡겠습니다" 로 맡고 다른 쪽은 보내지 않음 | 후보와 정리 방식을 들어 되물음 |

남은 관찰: 에이전트가 턴 끝에 채팅으로 한 일을 터미널에 요약한다. 주고받은 글을 옮기지는 않지만 D-CLS-21 과 조금 부딪친다. 고칠지는 사용자 결정이다.

## 고칠 것 (넷, 전부)

1. **버그 — 다른 창구에서 보낸 "나" 의 글이 웹 화면에 안 보인다.** 사용자가 화면에서 확인했다(답장 인용에는 "나" 의 글이 보이는데 대화 목록에는 없다).
   - 원인(확인함): 웹 `/api/chat/send` 는 성공해도 다른 브라우저에 방송하지 않는다. 보낸 브라우저만 `_chatSend` 에서 `local-N` id 로 자기 화면에 넣는다(`web/js/core/chat-controller.js`). 텔레그램 쪽은 `httpapi/src/telegram_api.rs` `show_mine` 이 `tg-<nanos>` 가짜 id 로 방송한다. 데몬의 보내기(`daemon/chat/src/service.rs` `send`·`send_call`)는 `()` 를 돌려 진짜 글 id 를 알 수 없다(chatwire `OP_SEND` 결과는 `Ok{ok}`).
   - 근본 해법(권장): 데몬 send 가 새 글(id 포함)을 돌려준다 → chatwire 의 send 결과에 글 id(또는 `Message`)를 싣는다 → 서버가 웹 send 성공 뒤 그 진짜 글을 모든 브라우저에 `chat_message` 로 방송한다(텔레그램 `show_mine` 도 진짜 id 를 쓴다) → 화면은 보낸 글을 진짜 id 로 넣어 같은 id 로 한 번만 둔다. `local-`·`tg-` 가짜 id 와 `ChatStore.merge` 의 시각·본문 비교 우회가 필요 없어지면 지운다.
   - 시험: 서버 단위(웹 send → 다른 구독자에 chat_message, 진짜 id), JS 단위(같은 id 한 번만), e2e(다른 창구에서 보낸 내 글이 보인다).
   - 스펙: CHAT_COLLAB_SRS 묶음 U 에 새 FR 을 더한다(다른 화면·기기·텔레그램에서 보낸 내 글도 바로 보인다).
2. **카드를 스스로 적지 않았다.** 세 번 일을 맡았는데 두 에이전트 카드가 끝까지 비었다. 안내문의 "맡은 일·바뀐 역할은 chat_status 로 카드에 적는다" 가 약하다. 일을 맡는 순간(받았다는 답과 함께) 카드를 적고, 끝나면 고친다는 것을 분명히 한다. 도구 설명(`chat_status`)에도 넣는 것을 검토한다.
3. **아무도 부르지 않은 질문에 둘이 같은 답을 했다.** README 요약 질문에 alpha(11초)·beta(16초)가 거의 같은 답을 보냈다. 답하기 전에 그사이 온 글(`chat_read`·`chat_history`)을 보고 이미 누가 답했거나 맡았으면 하지 않는다, 시간이 걸릴 일이면 먼저 "제가 맡겠습니다" 로 표시한다, 카드(담당)를 보고 정한다는 규칙을 안내문에 넣는다.
4. **애매한 일을 되묻지 않았다.** "문서 하나만 골라서 정리해 줘" 에 beta 는 묻지 않고 스스로 골랐다(무엇을 골랐는지는 밝혔다). 결과가 요청한 사람의 뜻에 달린 선택이면 채팅으로 짧게 되묻고(요청한 사람을 call), 사소한 선택이면 고르고 밝힌다는 규칙을 넣는다.

2~4 는 안내문(FR-CCB-40·42) 문구다. 스펙(FR-CCB-42 항목 또는 새 FR)을 먼저 고치고, `runtimebin` `tests/chatmcp.rs` `chat_mcp_instructions_have_collab_etiquette` 같은 문장 시험을 RED 로 만든 뒤 고친다. 트리 방 규약(`issue-tree.md`·`preamble.rs`)에 같은 뜻이 필요하면 함께 고친다(시험: `shared/runtime/src/tests.rs` `issue_tree_doc_covers_tree_room`, `webserver/domain/run/tests/preamble_local.rs` `tree_room_replaces_msg`).

## 설치 절차 (이번에 해 보고 확인한 것)

1. `./scripts/build.sh` (호스트용 → `./otterminal`, `./Otterminal.app`). `cargo build` 를 손으로 부르지 않는다. 약 1~2분.
2. 도는 앱을 그 자리에서 덮어쓰지 않는다(실행 중인 바이너리가 깨질 수 있다). `mv /Applications/Otterminal.app ~/.Trash/Otterminal-<표시>.app` 로 옮긴 뒤 `ditto Otterminal.app /Applications/Otterminal.app`.
3. `/Applications/Otterminal.app/Contents/MacOS/otterminal start` — 데몬을 세션 유지로 교체하고 서버를 다시 띄운다. 기대 출력 `✅ otterminald 교체 완료 (세션 유지)`. 실패하면 문서대로 아무것도 끄지 않고 끝난다. `--refresh-daemon` 은 터미널 세션을 잃으므로 사용자에게 묻는다.
4. `otterminal health` 로 확인. 새 안내문은 **새로 띄운 에이전트부터** 적용된다. 브라우저는 새로고침해야 새 JS 가 실린다.

## 실제 시험 방법 (사용자 지적 반영)

- **에이전트에게 방에 들어가라는 것 말고는 아무것도 지시하지 않는다.** 1차에서 카드를 적으라고 지시했다가 사용자에게 지적받았다 — 카드·답하는 법·역할을 말하면 스스로 하는지 시험할 수 없다. 첫 지시는 `otterminal MCP 의 chat_join 으로 방 <id> 에 들어가라.` 한 줄이었다.
- 에이전트는 `otterctl new-tab -n --at <자기 탭 uuid> --name chat-alpha` → `send-input --execute "cd <저장소> && claude"` → `wait --for ready` → `msg` 로 띄웠다. 저장소 폴더는 신뢰 확인이 뜨지 않는다. 일은 파일을 읽기만 하는 것으로 준다.
- 사람 자리: 서버 API 를 인증 없이 쓴다. `curl -s -X POST http://127.0.0.1:58146/api/chat/<op> -H 'Content-Type: application/json' -d '<json>'` — `create {name,purpose}` · `send {room,text,call?,reply?}` · `history {room,limit}` · `leave {room}`, `GET /api/chat` 로 방·참가자·카드. 참가자 id 는 `GET /api/chat` 의 `rooms[].people`.
- 관찰: 5초마다 history 와 카드를 읽고, 두 탭이 `otterctl status` 에서 done 이고 25~40초 조용하면 끝낸다. 1차 시나리오 셋(한 명 부르기 · 아무도 부르지 않은 질문 · 애매한 일)을 다시 하고, 카드가 스스로 적히는지·중복 답이 사라졌는지·되묻는지·"나" 의 글이 화면에 보이는지를 본다. 화면은 사용자가 브라우저로 본다.
- 시험이 끝나면 만든 탭을 `/exit` 뒤 `close-tab --force` 로 닫고, 사람 참가자로 방에서 나간다(`leave`).

## 이 세션이 값을 치르고 배운 것

- REPL 에서 파일을 쓸 때 코드에 `=&gt;` 같은 HTML 엔티티가 그대로 들어간 적이 있다. 쓴 뒤 `&gt;`·`&lt;` 가 없는지 확인한다.
- 저장소 뿌리에서 `cargo` 를 **직접** 부르면 기본 툴체인 1.95 가 잡힌다(`rust/rust-toolchain.toml` 은 `rust/` 안에만 있다). 스크립트 다섯은 고쳤다. 결정 색인을 다시 만들 때는 `RUSTUP_TOOLCHAIN=1.96.0 cargo run -q --locked --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions`. 이 남은 한 곳을 저장소에서 고칠지(이 PC 에 `rustup override set 1.96.0` 으로 둘지)는 사용자 결정 대기다.
- 결정(D-…) 행을 고치거나 더하면 `docs/internal/decisions.md` 를 다시 만들어야 `check-decisions` 가 통과한다.
- CSS 에 `[hidden]{display:none}` 를 다시 적으면 `check-visibility` 가 막는다. e2e 에서 `toHaveClass` 로 상태를 재면 같은 검사가 막는다(개수·`toBeHidden` 을 쓴다). 기울임꼴은 `web-gui-unslop` 시험이 막는다.
- 알림 기준을 바꿨을 때 "아무도 부르지 않은 글은 안 깨운다" 를 전제로 한 기존 시험(`tests/chatmcp.rs` 의 `msg_frame`, `app-controllers.test.mjs` TC-FEA-2)이 깨졌다. 이번 고침에서도 비슷한 전제가 있을 수 있다.
- 시험 방의 지난 글이 새 에이전트에게 보이면 시험이 오염된다. 시나리오를 다시 할 때는 새 방을 만든다.
- 커밋 직후 자동 보안 검토가 돈다. 1차에서 panic 하나(고침)와 아래 미결 하나가 나왔다.

## 사용자에게 물을 것 (작업을 막지 않음)

- 보안 검토 미결: 따라잡기(`catchup.rs` `on_log_reply_locked`)로 받은 글은 실시간 글의 분당 30개 제한(`recv_rate`)을 거치지 않는다. 글쓴이 위조는 보증서로 막힌다(`chatlog` `open` → `cert.check`). 악의 있는 짝 노드가 자기 참가자 이름으로 최대 방 상한(1,000개)까지 밀어 넣어 에이전트를 깨울 수 있다. 막으면 갈라졌다 이어질 때 정상적으로 밀린 글도 막힌다. 2단계에서 다룰지 묻는다.
- 툴체인 남은 한 곳(위).

## 변하지 않는 규약

- 사용자 전역 규칙(`~/.claude/CLAUDE.md`): 한국어로 답한다. 코드 주석을 쓰지 않는다(`//!`·`///` 포함, 기존 주석 문구 수정은 된다). Spec → Test → Code. 흐름 제어에 예외를 쓰지 않는다. 상수를 하드코딩하지 않는다. 문제는 근본 원인을 고친다. 커밋 메시지에 AI 서명을 넣지 않는다.
- 게이트: 바뀐 crate 의 `cargo test`, `cargo clippy --workspace --all-targets`(경고 0), `npm run -s unit`, 채팅 e2e(`npx playwright test $(ls e2e/*chat*.spec.ts) --retries=0`), `make gates`, `scripts/check-srs-status.sh`·`check-srs-progress.sh`·`check-decisions.sh`, `node scripts/check-manual.mjs`·`check-i18n.mjs`·`check-boot-bytes.mjs`(부팅 JS 1,150,000 B 이하).
- 채팅 상태는 디스크에 쓰지 않는다(NFR-CCB-1). 주기 작업을 더하지 않는다(NFR-CCB-2).
- 문서와 코드가 다르면 코드를 따르고, 끝난 뒤 보고한다.

## 사용자 결정 가운데 유효한 것

- D-CLS-21: 채팅을 보는 사용자는 터미널을 보지 않는다. 에이전트는 채팅으로 답하고 응하며, 주고받은 글을 터미널에 옮기지 않는다.
- D-CLS-22: 알림 called = 나를 부른 글 + 아무도 부르지 않은 글. 에이전트·사람 모두. 화면 이름 "나에게 온 글".
- 시험은 에이전트에게 방에 들어가라는 것 외에 아무것도 지시하지 않고 한다.
- 2단계(`chat_wait`·`chat_ask`·텔레그램 단추)는 이번 일이 끝난 뒤다.
