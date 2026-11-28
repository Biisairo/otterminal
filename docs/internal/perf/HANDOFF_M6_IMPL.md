# 인계 — M6 구현 중간 (2026-11-29)

## 착수 블록 (다음 세션의 지시 전부)

**할 일**: M6(PERF_OPTIMIZATION_SRS §3.6, D-70~D-75)을 이어 구현한다. 순서: ① 6.2 남은 것(chat-mcp 즉시 재접속, 교체 e2e) ② 6.3 트리 Run 의 방 복구 ③ 6.4 재측정·문서 정합. 이슈 파일(`perf/issues/6.*`)의 「진행 기록」이 지금 상태다.

**먼저 확인할 것**: `git status`. 6.1 은 검증을 마쳤지만 **커밋이 자동 모드 분류기에 막혀 커밋되지 않았다**(스테이지에 6.1 파일이 올라가 있고, 6.2 파일은 일부 스테이지·일부 수정 상태다). 사용자가 커밋을 허락하거나 직접 커밋할 때까지 `git restore`·`reset` 을 하지 않는다. 6.1 커밋 메시지 안: `perf(6.1): 좌석을 쥔 도구만 출력을 민다 — 숨은 출력 IPC 없애기, 마지막 출력 시각은 데몬에 묻는다 (FR-OUT, D-71)`. 6.1 파일 목록은 6.1 이슈의 「바꾼 것」.

## 어디까지 왔나

- main `25ff002d` = M5 병합(push 안 함). 브랜치 `perf-m6`(이 worktree), 스펙 커밋 `c27a6d1f`.
- 6.1 review(작업 트리): 좌석(D-23)을 구독 표지로 써서 새 메서드 없이 숨은 출력을 끊었다. `lastoutput` 로 status·wait 가 데몬 시각을 쓴다. 단위·clippy·e2e 9/9 통과(새 `e2e/perf-out-seat.spec.ts`).
- 6.2 in-progress: 데몬 쪽(채팅 서비스·chatsock·교체기·기동) 끝, 시험 통과. 남은 것은 chat-mcp 와 e2e(6.2 이슈).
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
