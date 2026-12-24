# 이미지와 파일을 에이전트 입력에 넣기(A-3) — 인계 문서

## 착수 블록 — 이번 세션이 할 일

할 일 목록의 A-3 항목이 이 일이다. 순서는 스펙(IEEE 29148) → 시험(실패 확인) → 구현이다.

**목적**: 다른 기기의 브라우저로 otterminal 을 쓸 때도 claude 에 이미지를 보여 준다. claude 는 자기가 도는 PC 의 클립보드만 읽어 지금은 되지 않는다.

**사용자 결정(2026-12-25)** — 다시 묻지 않는다.

1. 에이전트가 도는 탭에서 사용자가 이미지를 붙여넣거나 파일을 놓은 순간에만, 올린 파일의 경로를 입력창의 커서 자리에 넣는다. Enter 는 보내지 않는다. 서버나 다른 에이전트가 claude 의 입력창을 쓰지 않는다는 결정(D-PSM-8)은 그대로다.
2. 올린 파일은 탭이 사라질 때와 7일 뒤에 지운다.
3. 위치는 `/tmp` 다. "네말이 맞아. 붙여넣기 하고. 파일은 위 기준대로 지우되, 위치도 /tmp 에 두는건 어때?"

**사용자에게 알린 조건** — 스펙에 넣는다.

- `/tmp` 는 같은 PC 의 다른 계정도 본다. 본인만 읽는 전용 폴더(0700, 파일 0600)를 만들고, 남이 먼저 만든 폴더나 심볼릭 링크면 쓰지 않는다.
- OS 가 먼저 지울 수 있으므로 7일은 최대다. Windows 는 그 OS 의 임시 폴더를 쓴다.
- 셸 탭의 동작은 바꾸지 않는다(지금처럼 도구의 폴더에 저장한다).

**스펙에서 정할 것**

- 에이전트가 도는 탭인지는 누가 판정하나. 서버가 답하는 방식(`term.upload` 의 action)이 이 저장소의 관례다.
- 샌드박스 창의 도구는 호스트의 `/tmp` 를 보지 못할 수 있다. 확인하고 정한다.
- 폴더를 놓았을 때, 여러 파일을 놓았을 때 넣을 글. 공백과 따옴표가 든 이름. 올리는 동안 탭을 옮긴 경우.
- 붙여넣기에 글과 이미지가 함께 있을 때. 권장: 글이 있으면 지금처럼 글을 붙여넣는다.
- 평문 HTTP 에서도 브라우저의 `paste` 이벤트는 파일을 준다고 보지만 확인하지 않았다. 사용자는 평문 HTTP 로도 쓴다.

허락되지 않은 것: push · 릴리즈 · 운영 인스턴스(:58146) · 사용자의 탭과 데이터(`~/.otterminal`) · GitHub 이슈 · e2e 전량 · claude 로그인 정보를 잇는 격리 실측(하려면 묻는다). 관련 e2e 만 골라 도는 것은 해 왔다.

## 이미 확인한 것

- claude 는 붙여넣은 이미지 경로를 첨부(`[Image #1]`)로 바꾼다. 공식 changelog("copy the file over and paste its path", "dropping an image whose file name has an apostrophe pasting its path instead of attaching it" 의 수정)와 `common-workflows` 문서로 확인했다. 진짜 claude 로 재지는 않았다. 따옴표가 든 이름은 한때 결함이었으므로 저장할 이름을 안전한 글자로 짓는 편이 낫다.

## 볼 코드

- 놓기: `web/js/ui/term-transfer.js` 의 `_wireDnd`. 올리기: `web/js/ui/term-transfer-io.js` 의 `_uploadFiles`(지연 묶음 `uiact`).
- 붙여넣기: `web/js/ui/term-input.js` 의 `_wireKeys`. 비-mac 의 Ctrl+V 는 브라우저의 `paste` 로 간다. `_userInput` 과 `_sendUserFrame` 이 사용자 입력의 자리다. 채팅의 이미지 붙여넣기는 `web/js/core/chat-image.js` 에 있다.
- 서버: `httpapi/src/files_transfer.rs` 의 `api_upload` · `upload_into` · `term_upload_answer`.
- 탭이 사라질 때의 정리: `httpapi/src/tool_prune.rs` 의 `prune_dead_tools`. 주기와 시간 상수는 `shared/cadence` 의 규칙을 따른다.
- 에이전트 판정: `httpapi/src/agent_gone.rs`, `toolio.rs` 의 `foreground_of`.

## 어디까지 왔나

모두 커밋했고 push 하지 않았다.

- `77936880` 에이전트가 없는 것이 확정되면 그 탭의 할 일과 큐를 지운다(`TODO_CORE_SRS` §3.14, D-TDO-17). 데몬과 PC 의 재시작도 예외가 아니다.
- `171093d0` 다음 알림으로 가기와 완료 알림의 마지막 답(`ATTENTION_NEXT_REPLY_SRS`). 기본 단축키는 두지 않았다(사용자 결정).
- 두 일 모두 전체 시험(Rust 4,903 · 프론트 2,271)과 `make gates` 를 통과했고, 진짜 claude 로는 재지 않았다. 관련 e2e 42건은 마지막 문구 이동 앞에 통과했다.

## 값을 치르고 안 것

- `make gates` 는 JS 파일 500줄, SRS 의 상태 값(초안 · 승인대기 · 승인·구현중 · 승인·구현완료 · 폐기 · 대체), 문구가 놓인 묶음까지 본다. 부팅에서도 쓰는 문구는 `i18n/ko.js` · `en.js` 에 둔다.
- 새 JS 파일은 `web/bundles.txt` 와, 부품 목록을 직접 적은 시험(`app-controllers.test.mjs`)에 함께 넣는다.
- 결정 색인은 저장소 루트에서 만든다: `cargo run -q --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions`.
- 가끔 실패하는 시험: `testpath` 의 임시 폴더 이름이 나노초로 겹친다. 이번 일과 무관하고 고치지 않았다. `edgerelay` · `humancmd` 의 둘은 `CLAUDE_GONE_HANDOFF.md` 에 있다.
- 전체 시험은 `--no-fail-fast` 로 돌린다. 4분쯤 걸린다.

## 변하지 않는 규약

- `AFTER_2_1_0_HANDOFF.md` 의 「변하지 않는 규약」 이 그대로 유효하다. PATH 는 `~/.local/share/cargo-gc/bin`, 그다음 `~/.rustup/toolchains/1.96.0-aarch64-apple-darwin/bin` 이 앞이다.
- 커밋 전에 `make gates` 와 `scripts/check-old-editor-name.sh` 를 돌린다. 커밋 메시지에 AI 서명을 넣지 않는다. 코드에 주석을 새로 쓰지 않는다.
- 터미널은 얼굴을 보고 하는 대화, 채팅은 문자다. 서버가 세션 상태를 너무 물지 않는다.
