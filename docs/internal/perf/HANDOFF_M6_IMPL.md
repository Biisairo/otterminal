# 인계 — M6 구현 중간 (2026-11-29)

## 착수 블록 (다음 세션의 지시 전부)

**할 일**: M6(PERF_OPTIMIZATION_SRS §3.6, D-70~D-75)을 이어 구현한다. 순서: ① 6.2 남은 것(chat-mcp 즉시 재접속, 교체 e2e) ② 6.3 트리 Run 의 방 복구 ③ 6.4 재측정·문서 정합. 이슈 파일(`perf/issues/6.*`)의 「진행 기록」이 지금 상태다.

**사용자 지시(2026-11-29)**: "전부 알아서 커밋하고 진행해. 머지와 푸시만 하지 말고 알려줘." — perf-m6 커밋은 스스로 한다(AI 서명 금지). main 병합·push 는 하지 않고, 끝나면 사용자에게 알린다.

**끝나면**: 6.1~6.4 를 마친 뒤 사용자에게 결과를 보고하고 main 병합 여부를 묻는다(6.1~6.3 은 함께 병합해야 한다 — 6.1 만 배포하면 그 배포의 데몬 교체가 방을 지운다).

## 어디까지 왔나

- main `25ff002d` = M5 병합(push 안 함). 브랜치 `perf-m6`(이 worktree), 스펙 커밋 `c27a6d1f`.
- 6.1 review, 커밋 `baf8a655`: 좌석(D-23)을 구독 표지로 써서 새 메서드 없이 숨은 출력을 끊었다. `lastoutput` 로 status·wait 가 데몬 시각을 쓴다. 단위·clippy·e2e 9/9 통과(새 `e2e/perf-out-seat.spec.ts`).
- 6.2 in-progress, 데몬 쪽 커밋 `e2d44a8a`:(채팅 서비스·chatsock·교체기·기동) 끝, 시험 통과. 남은 것은 chat-mcp 와 e2e(6.2 이슈).
- 6.3·6.4 ready/todo.

## 6.3 설계 메모 (확인된 사실)

- `httpapi/src/runs_tree_room.rs` `apply_tree_room` 이 `no_such_room` 을 `infof!` 로만 남긴다. 방 만들기는 사람 참가자로 `chat_daemon.chat(ChatParams{op: OP_CREATE,…})`(chatsock `user_call`).
- 멤버 알림은 `toolio.rs:112` `deliver_envelope`. 프리앰블은 `runs.rs:767` 이 Run 의 `chat_room` 을 읽는다.
- `chat_room` 을 정하는 곳은 `runs.rs:597`(run start) 뿐이다 — Run 기록을 고치는 길을 새로 둔다. otterctl `run` 하위 명령은 `runtimebin/src/otterctl/run.rs:214`.
- 재접속 계기: `chat_api.rs:213` `chat_resync`.
- 명령·API 문서 게이트: `scripts/check-commands-docs.sh`·`check-api-docs.sh`.

## 변하지 않는 규약

- AGENT_RULES(운영 인스턴스 보호, hermetic, 포트 60147+, pkill 금지). e2e: `OTTER_E2E_RUN=/private/tmp/<새 폴더> OTTER_E2E_KEEP_PEERS=1 PLAYWRIGHT_BROWSERS_PATH=$HOME/Library/Caches/ms-playwright rust/scripts/hermetic.sh npx playwright test <스펙>`.
- 커밋은 사용자 확인 뒤, AI 서명 금지. 시험 먼저(RED 확인) → 구현.
- 측정 사본 스크립트: `/private/tmp/pf6probe/`(CPU 프로파일을 더한 scenario 사본, `run.sh <태그> <인자>`).
