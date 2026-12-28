# 착수 문서 — 알림 종류별 토글을 마치고 v2.1.4 를 릴리즈한다

- 씀: 2026-12-28, 묶음 C·D 를 마친 뒤
- 읽는 사람: 이 일을 잇는 다음 세션

## 착수 블록

1. 읽는다: 이 문서 → [`ALARM_CONTINUE_TOGGLE_SRS.md`](./ALARM_CONTINUE_TOGGLE_SRS.md) 전부 → [`AGENT_PARITY_HANDOFF.md`](./AGENT_PARITY_HANDOFF.md) 2절(시험 재료)·5절(CI)·6절(배운 것)·8절(규약) → [`FEATURE_DEV_RULES.md`](./FEATURE_DEV_RULES.md) 2·4·5절.
2. 상태를 확인한다: worktree `~/personal/otterminal-uxqa/term`, 브랜치 `feat/telegram-alarm`, `git status`, `otterctl todo list`.
3. 묶음 K(SRS 3.2절, 텔레그램 안의 토글)를 만든다. 시험 → 구현 순서다.
4. 묶음 P(SRS 3.3절, PC 알림의 토글)를 만든다.
5. SRS 8절의 기존 스펙에 개정 표시를 달고, `features.md` 와 `CHANGELOG.md` 의 `[Unreleased]` 를 고친다. C·D 의 것도 아직 달지 않았다. `features.md` 의 C·D 내용은 고쳤다.
6. V-TCN-13(격리 서버와 가짜 Telegram)과 전체 검증을 한다. 아래 3절이다.
7. 남은 구현·수정 목록을 확인한다. 아래 2절이다.
8. main 병합 → push → 패치 버전 → 릴리즈. 아래 1절과 4절이다.

## 1. 사용자의 말 (2026-12-28, 원문)

- SRS 확인(제안 D-TCN-4~8 포함): "응"
- 개인채팅: "1. 1대1 개인채팅은 방을 만드는게 아닌 그냥 연결된 기본 방에 들어가는것. 즉 굳이 채팅에서 내 대화에 생성되지 않아도 됨. 접속자 목록이 접속자 목록이자 채팅방 목록임. 2. 채팅방 열기를 하면 개인 방이 계속 내 대화에 추가됨. 말했듯 1대1 채팅은 방을 새로 여는게 아님"
- 마무리: "전부 완료되면 남은 구현목록이나 수정목록이 있는지 확인 후 모든 수정과 구현이 끝나면 스스로 메인에 머지 후 푸시한 뒤 패치버전 업데이트하여 릴리즈 진행."

마지막 말이 main 병합, push, 판 번호 올리기, 릴리즈의 허락이다. 앞 문서의 "push·main 병합은 확인 뒤에만" 은 이 일에는 이것으로 풀렸다.

## 2. 남은 목록 (2026-12-28 에 확인한 것)

| 항목 | 상태 |
|---|---|
| 묶음 K, P | 스펙 승인됨. 구현 전 |
| `scripts/test/uiact-bundle.test.mjs` 의 `[cmdmark]` 기대값에 `cmd-pin.js` 넣기 | 하지 않았다. 권장안(넣는다)을 보고했고 그 항목에 대한 답은 따로 없었다. 넣지 않으면 CI 의 frontend 잡이 실패한다 |
| push 된 main(`562db4cef`)의 CI 실패 | 원인을 가르지 않았다. 목록은 `AGENT_PARITY_HANDOFF.md` 5절, 로그는 `~/personal/otterminal-uxqa/reports/ci-562db4cef/` |
| `AGENT_ACCOUNTS_SRS`(다중 계정) | 쓰지 않았다. 앞서 정한 절차는 스펙을 쓰고 사용자가 확인한 뒤 구현하는 것이다. 이번 릴리즈에 넣을지는 사용자가 말하지 않았다 |
| `codex queue` 가 본문을 인자로 넘기는 것 | 바꿀지 물었고 답이 없다 |
| 운영 앱 다시 빌드 | 사용자가 나중에 하기로 했다 |

## 3. 지금 상태

커밋: SRS `3fc4a0de5`, 묶음 C·D `d7445ff14`. 로컬 main(`7f95744c0`)은 origin/main 보다 34 커밋 앞서 있고 push 하지 않았다.

### 구현한 것

| 자리 | 하는 일 |
|---|---|
| `rust/crates/webserver/domain/telegram/src/bridge/talk.rs` | `[이어서 대화]`(데이터 `t:<도구 id>`). `open_direct` 가 방을 열고 `State.greetings` 에 안내 글을 넣는다. `greet` 는 토픽 맞추기(`mirror.rs` `sync_topics`)가 끝난 뒤 소리와 함께 올린다. 토픽이 지워졌으면 다시 만든 뒤 한 번 더 올린다 |
| `bridge.rs` | `buttons` 는 `talk::Posted`(글 id, 단추 유무)를 든다. `drop_button` 은 `[읽음]` 만 걷고, `set_buttons` 는 단추 줄을 바꾼다 |
| `bridge/menu.rs` | `who_order`(내 에이전트 먼저, 겹친 이름에 창 이름), `with_state`. `ChatOnline` 에 `tool`·`window`·`state`·`failed` 가 있다 |
| `httpapi/src/telegram_api.rs` | `chat_online` 은 데몬의 `state` 를 읽는다. `chat_direct` 는 방 id 를 돌려준다 |
| `daemon/chatsock/src/lib.rs` | `state` 의 접속자에도 도구 id 를 싣는다 |
| `daemon/chat/src/service.rs` | `direct` 는 `direct_room_locked` 로 있는 방을 먼저 찾는다 |
| `web/js/core/chat-store.js`·`chat-controller.js` | `chatDirectOf`, `_chatRowFill`, `_chatPersonEl`. 접속자 행이 개인채팅이다 |

### 확인한 것과 하지 않은 것

- 통과: 고친 crate 다섯의 단위 시험, clippy, 화면 단위 2,311건, 타입 검사, eslint, 게이트(`check-cross` 제외), 채팅 e2e 일곱 스펙 33건.
- 하지 않음: V-TCN-13, V-TCN-14, workspace 전체 시험, `check-cross`, 스크립트 시험, e2e 전량. V-TCN-14(진짜 봇)는 SRS 가 "하기 전에 사용자에게 묻는다" 로 적었다. 텔레그램 앱에서 토픽의 알림을 누르면 그 토픽이 열리는지는 여기서 처음 확인된다.
- 접속자의 도구 id 와 개인채팅 하나 규칙은 데몬의 코드다. 옛 데몬이 도는 동안에는 `[이어서 대화]` 가 "접속한 에이전트가 없습니다" 로 답한다(NFR-TCN-6).

### 묶음 K 를 만들 때 쓸 사실

- 메뉴의 단추는 `menu.rs` `menu_keyboard`, 짝맞춤 글은 `bridge.rs` `on_message`, 토픽이 꺼진 때의 답은 `on_message` 끝의 `alarm_only` 다. `menu_message` 와 `menu_button` 은 토픽이 꺼지면 곧바로 `false` 를 돌려준다.
- 값은 `config.rs` 의 `set_alarms_off`·`set_alarm_kinds_off` 다. 뒤의 것은 목록 전체를 받으므로 FR-TCN-24 에는 종류 하나만 고치는 함수가 필요하다. 종류의 목록은 `render.rs` `Kind::keys` 다.
- PC 설정 화면은 `telegram` 토픽을 다시 밀면 바뀐다. `Host::link_changed` 와 `paired` 가 그렇게 한다.
- 시험 틀은 `bridge/chatrig.rs`(토픽 켬·끔은 `rig_with`)다. 기존 시험 둘이 바뀐다: `topics_off_keeps_alarm_only_reply`, `general_message_gets_menu_keyboard`.

### 묶음 P 를 만들 때 쓸 사실

- 알람 방송은 `webserver/hub/src/payloads.rs` `tool_attention_payload` 한 자리이고, 부르는 곳은 `hub/src/attn.rs` `on_attention` 이다. 직접 모드와 데몬 모드가 모두 지난다. 그때 `ps.activity()` 에 기다리는 도구의 이름이 있다.
- 에이전트의 질문 도구는 어댑터의 `ask_tool` 이다(`AskUserQuestion`·`request_user_input`·`ask`, pi 는 비었다). 이름을 등록부 밖에 적으면 `check-agent-names` 가 막는다.
- 화면은 `attn-controller.js` `_onToolAttention` → `attn-claim.js` `_attnAnnounce` 다. 종류를 거르는 자리는 청구 전이다(FR-TCN-43). 저장은 `pref-store.js` `STORE_KEYS`, 내보내기는 `settings-backup.js` `BACKUP_KEYS`, 설정 화면은 `settings-notify.js` 다. 텔레그램의 종류 이름은 `settings-telegram.js` `TG_ALARM_KINDS` 에 있다.
- 부팅 JS 의 남은 자리는 작업 전에 ko 약 7,600 B 였다.

### 재료

`/private/tmp/otter-tcn/otterminal-tcn` 은 묶음 C·D 의 시험 바이너리다. 같은 폴더에 e2e 기록이 있다. 웹이나 Rust 를 고치면 `BINARY=otterminal-tcn rust/scripts/hermetic.sh scripts/build.sh --cli` 로 다시 만들어 옮긴다. e2e 의 환경 변수는 `AGENT_PARITY_HANDOFF.md` 6절과 같다. 가짜 Telegram 서버(`m7/tg.mjs`)와 격리 서버는 같은 문서 2절에 있다.

## 4. 릴리즈에 대해 찾은 것

- 지금 판은 v2.1.3 이다(`rust/Cargo.toml`). 패치 버전은 v2.1.4 다.
- 직전 패치의 모양은 `8c6e66571`(v2.1.3), `532a8f243`(v2.1.2)다. 바꾸는 파일은 `CHANGELOG.md`, `rust/Cargo.toml`, `rust/Cargo.lock` 이고 메시지는 `release: v2.1.x — 판 번호와 변경 이력(…)` 이다.
- 태그 `v*` 를 push 하면 `.github/workflows/release.yml` 이 돈다. 절차와 조건은 `RELEASE_SRS.md`, 지난 기록은 `RELEASE_2_1_2_HANDOFF.md` 3절과 `RELEASE_2_0_8_HANDOFF.md` 에 있다. 이번에 읽지는 않았다.

## 5. 이 세션이 배운 것

- 새 주석을 쓰지 않는다(사용자 규칙). 동작이 바뀌어 틀리게 된 주석만 고친다.
- `decisions.md` 는 `RUSTUP_TOOLCHAIN=1.96.0 cargo run -q --locked --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions` 로 다시 만든다. SRS 의 결정 표를 고칠 때마다 필요하다.
- 가짜 채팅 데몬(`tests/peer.rs` `FakeChat`)은 모든 연산에 같은 답을 준다. `state` 와 `direct` 를 함께 부르는 코드는 두 답을 합친 JSON 하나로 시험한다.
- 목록의 지금 보는 방 표시는 `chat-window-open.js` `_chatRowsNow` 가 따로 단다. 행의 종류를 늘리면 함께 본다.
