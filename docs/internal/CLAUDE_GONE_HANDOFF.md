# claude 가 없어진 탭의 정리 — 인계 문서

## 착수 블록 — 이번 세션이 할 일

순서대로 한다. 할 일 목록에도 같은 항목이 있다.

1. (끝남, 2026-12-24. `TODO_CORE_SRS` §3.14. 재시작도 예외 없이 지우기로 사용자가 정했다. 진짜 claude 로는 재지 않았다) **claude 가 확실히 없으면 그 탭의 큐와 할 일을 지운다.** 사용자 결정이다(아래). 스펙(`TODO_CORE_SRS` · `AGENT_PROMPT_SUBMIT_SRS`)을 먼저 고치고, 시험을 쓰고, 구현한다.
   - 있음 → 유지, 없음 확정 → 삭제, 모름 → 확정될 때까지 다시 확인한다.
   - 판정은 프로세스가 사라졌는지로 한다. 연결 끊김만으로 지우지 않는다. 서버를 다시 띄울 때도 끊긴다. `/clear` 는 claude 가 살아 있으므로 지우지 않는다.
   - **스펙에서 먼저 정할 것**: 데몬이나 PC 를 다시 시작하면 claude 도 없어진다. 그런데 `TODO_CORE_SRS` FR-TDO-7 · 52 와 `AGENT_SESSION_RESTORE_SRS` 는 그때 할 일을 남겨 세션을 이어 열게 한다. 새 규칙과 부딪친다. 권장: 데몬이 다시 뜬 경우만 예외로 남긴다. 사용자에게 묻고 정한다.
   - 맡은 쪽의 claude 가 없어지면 지금처럼 맡긴 쪽 항목을 막힘으로 알린 뒤에 지운다(FR-TDO-82).
2. **편의성 안 고르기.** `ADE_CONVENIENCE_RESEARCH_2026-12-24.md`. 사용자가 고른다. 후보를 짧게 정리해 묻는다.

허락되지 않은 것: push · 릴리즈 · 운영 인스턴스(:58146) · 사용자의 탭과 데이터(`~/.otterminal`) · GitHub 이슈 · e2e 전량. 격리 인스턴스에 claude 로그인 정보를 잇는 허락은 2026-12-24 의 실측으로 끝났다. 다시 하려면 묻는다.

## 어디까지 왔나

모두 커밋했고 push 하지 않았다.

- 시스템 프롬프트를 8KB 아래로 줄이고 크기를 시험이 잰다: `ae6bafa2`. 지금 8,160 바이트라 32 바이트 남았다.
- 에이전트가 Todo 를 먼저 쓰도록 이끈다: `31e12545`, 알림을 8% 확률로 바꿈: `e9875e7f`. 진짜 claude 로 도구 40번에 7번 울렸다.
- 채팅에 답하지 않고 끝난 턴을 한 번 되알리고, 그래도 없으면 방에 안내를 올린다: `6b6e93d9`. 실측에서 찾은 갇힘 결함은 이 문서 바로 앞의 커밋에서 고쳤다.
- 탭이 사라지면 전달 큐도 지운다: `84319d9b`.

## 1번에 쓸 코드

- 탭이 사라졌을 때의 정리: `httpapi/src/tool_prune.rs` 의 `prune_dead_tools`. 큐는 `Inbox::prune`, 할 일은 `prune_todos`.
- claude 가 없어졌는지: `todos_api.rs` 의 `agent_left` · `check_exit`(2초 간격 5번 뒤 그만둔다). 부르는 자리는 `attention.rs` 의 `ended` 보고뿐이라, 강제로 죽은 claude 는 확인조차 시작하지 않는다.
- 강제로 죽은 것을 아는 신호: mod 연결이 끊기면 `Inbox::detach_link` 가 불린다.
- `foreground_of` 는 셸이면 폴더 이름을 준다. 폴더 이름이 `claude` 면 잘못 읽는다(`AGENT_SESSION_RESTORE_SRS` D-ASR-7).
- 정상 종료하면 지금도 큐는 버리지만 할 일은 남는다. 새 규칙에서는 할 일도 지운다.

## 사용자 결정 중 유효한 것

- "확실하게 클로드가 죽거나 없는 상황이면 큐든 할일이둔 없애는게 맞아." "확인 불가능한 경우만 계속 찾는거고 있어나 없는게 확정된 경우는 지우는게 맞아." "당연히 탭이 사라지면 할일도 사라져야한다."
- 서버가 세션의 상태를 너무 물고 있으면 안 된다. 숫자를 세지 않는다. 있고 없음을 확실히 판정할 수 있으면 매여 있어도 된다.
- 터미널은 얼굴을 보고 하는 대화, 채팅은 문자다. 터미널의 글을 채팅에 옮기지 않는다.
- 마감일 · 태그 · 우선순위를 두지 않는다(D-TDO-12).

## 값을 치르고 안 것

- mod 의 `$.mcp.call` 은 `PostToolUse` 훅을 부른다. 턴이 끝난 뒤에 부르면 탭이 `working` 에 갇히고 다음 글이 전달되지 않는다(D-PSM-15). 가짜 환경의 시험은 이것을 잡지 못했다.
- 격리 실측은 브라우저 없이 된다. `POST /api/tools/headless` 로 셸을 띄우고 `/api/tools/input` 으로 친다. 이미 신뢰한 폴더 `/private/tmp/otter-psm/work` 를 쓰면 신뢰 창이 없다. 나머지는 `ISSUE_TREE_CHAT_PROGRESS.md` 의 「격리 실측 방법」 이다.
- 가끔 실패하는 시험 둘: `edgerelay` 의 `node_listener_rejects_bad_preamble`, `humancmd` 의 `client_info`. 상대가 먼저 닫으면 macOS 가 소켓 설정을 거절하는 것으로 보인다. 고치지 않았다.
- 결정 색인은 저장소 루트에서 만들어야 한다. `rust/` 에서 돌리면 갱신되지 않는다.
- 버린 변경(채팅 되알림을 기억 없이 판단)은 `/tmp/otter-chat-memoryless.patch` 에 있다. 지워질 수 있다.

## 변하지 않는 규약

- `AFTER_2_1_0_HANDOFF.md` 의 「변하지 않는 규약」 이 그대로 유효하다. PATH 는 `~/.local/share/cargo-gc/bin` 이 맨 앞이다.
- 커밋 전에 `make gates` 와 `scripts/check-old-editor-name.sh`, mod 를 고쳤으면 `bash scripts/test-agent-mod.sh` 를 돌린다.
