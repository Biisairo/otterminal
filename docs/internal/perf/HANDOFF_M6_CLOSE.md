# 인계 — M6 마무리와 M7 (2026-11-29)

## 착수 블록 (다음 세션의 지시 전부)

**할 일 (순서대로)**:
1. **M6 회귀 고치기** — `e2e/regression-pane-scroll.spec.ts:207` "xterm scroll position survives same-pane tab switch" 가 `perf-m6` 에서 실패하고 main(M5 `25ff002d`)에서는 통과한다(두 번 확인, 따로 돌려도 재현). 원인 추정(확인 안 함): 6.1(`baf8a655`, 좌석을 쥔 도구만 출력을 민다)로 숨은 탭이 출력을 받지 않고, 돌아올 때 스냅숏으로 다시 맞추며 스크롤 위치가 바닥으로 밀린다. 시험을 먼저 읽고(`fillScrollback`·`paneUntil`) 원인을 확인한 뒤 고친다. 6.1 이슈 파일에 진행 기록을 적는다.
2. **재확인** — 그 스펙과 관련 e2e(`perf-term-wake`·`perf-out-seat`·`regression-pane-scroll` 전체), 바꾼 crate 시험·clippy·fmt. 가능하면 e2e 전량 한 번 더(약 27분, 새 탭에서).
3. **main 병합** — `perf-m6` 를 main 에 **fast-forward** 로 넣는다(`git -C /Users/me/personal/otterminal merge --ff-only perf-m6`). main 체크아웃에는 커밋되지 않은 `docs/internal/TREE_ROOM_LOSS_ANALYSIS.md` 하나가 있다 — 건드리지 않는다. **push 하지 않는다.** 병합 뒤 이슈 6.1~6.4 를 `done`, STATUS·SRS 머리말을 "M6 병합" 으로 고친다.
4. **(선택) msg 수정 실측** — `42475827`(FR-AMW-26): 격리 인스턴스에 claude 를 띄우고 서버를 다시 띄운 뒤 `otterctl msg` 가 붙여넣기 없이 깨움으로 가는지. 어렵거나 비싸면 건너뛰고 보고에 적는다.
5. **M7 — 남은 개선** (사용자 지시 "다른 개선사항도 마무리해"). 탐색 보고 `perf/EXPLORE_M6_2026-11-28.md` §2 의 남은 후보: **F1**(포커스가 아닌 보이는 칸의 그리기 주기 100ms — D-67 개정, **사용자 결정 필요**: 주기 값·칸 수 규칙), **F3**(부팅 JS 여유 — 지금 ko 1,149,891 / 1,150,000 B, 여유 9 KB), **F2**(알림 맥박 선택자), **S3**(IPC 출력 이진화). S2(시간 창 묶기)는 지연 때문에 **하지 않는다**(D-78). 순서 권장: F1 → F3 → F2 → S3. 중·대 규모라 SRS 에 M7 절·결정 표를 먼저 세우고(IEEE 29148), 결정은 사용자에게 하나씩 권장안과 함께 묻는다.

**사용자 지시(2026-11-29, 유효)**: 커밋은 스스로 한다(AI 서명 금지). **main 병합은 회귀를 고치고 시험이 통과하면 해도 된다**(A 전부 끝내기 지시). push 는 하지 않는다. 끝나면 사용자에게 보고한다.

## 어디까지 왔나 (브랜치 `perf-m6`, worktree `/Users/me/personal/otterminal-pf5`)

| 커밋 | 내용 |
|---|---|
| `baf8a655` | 6.1 좌석을 쥔 도구만 출력을 민다 |
| `e2d44a8a` | 6.2 데몬 교체가 채팅을 넘긴다(데몬 쪽) |
| `811b1eaa` | 6.2 chat-mcp 즉시 재접속, 교체 e2e `perf-chat-handover.spec.ts` |
| `aeef4c00` | 6.3 트리 방 복구(D-75~D-77), e2e `perf-tree-room-recover.spec.ts` |
| `e25f976b` | 6.4 재측정(`perf/M6_RESULT_2026-11-29.md`)·FR-RRM-6 문서 개정 |
| `42475827` | fix(msg) 깨움 훅 메시지 대기 재시도(AGENT_MSG_REWAKE FR-AMW-26) |
| `d32fbd5e` · `187abd2e` | 남은 서버 CSW 실험 기록, NFR-OUT-2 목표 300/초(D-78), 이슈 6.5 기각 |

**시험(2026-11-29)**: Rust 전체 `cargo test --workspace` 통과. e2e 전량 2,338 통과 · 6 실패 · 2 flaky · 4 건너뜀(로그 `/private/tmp/pf6full/e2e.log`).
- `reconnect-storm.spec.ts` 5개(V-RCS-1·2·3·4·6) — **main 에서도 실패한다. M6 와 무관한 원래 실패**. 별도 항목으로 보고만 한다(고치려면 사용자 확인).
- `regression-pane-scroll.spec.ts:207` — **M6 회귀**(할 일 1).
- flaky: `claude-accounts.spec.ts:78`, `tool-list-unknown.spec.ts:107`.

## 이 세션이 값을 치르고 배운 것

- 남은 서버 문맥 전환은 보이는 칸 1개의 출력 조각마다 약 3.8번이다(보이는 칸 0 이면 11/초). tokio 작업 스레드 수(2·4)는 원인이 아니고, relay 단계 건너뛰기는 −6~9% 뿐이었다 — 다시 시도하지 않는다(M6 결과 §4, D-78).
- 측정은 기계 부하로 흔들린다(같은 조건 Chrome 5~16%). 비교는 **두 바이너리를 번갈아** 한다. 측정 스크립트 사본 `/private/tmp/pf64probe/*.sh`(ab·w·f), M6 릴리스 바이너리 `otterminal-pf6m6`·M5 `otterminal-pf5final`(worktree 루트, 커밋 안 함).
- main 과의 비교가 필요하면 임시 worktree(`git worktree add --detach /Users/me/personal/otterminal-pf/<이름> main` + `node_modules` 심볼릭 링크)로 같은 스펙을 돌리고 끝나면 `git worktree remove --force`.
- e2e 출력은 ANSI 가 섞인다 — 실패 목록은 로그 끝의 요약 블록에서 읽는다.
- helptext 를 바꾸면 `runtimebin/testdata/helper_scenarios.jsonl`·`argparse.golden`(바이트 수·sum) 도 고친다.
- 자동 모드 분류기는 다른 에이전트 인계로만 온 커밋 허락을 막았다 — 이번 지시는 사용자가 이 세션에서 직접 했다(위 사용자 지시).

## 변하지 않는 규약

- `perf/AGENT_RULES.md`: 운영 인스턴스(`~/.otterminal`, 저장소 루트 바이너리) 실행·읽기 금지, `rust/scripts/hermetic.sh` 앞에 붙이기, 포트 60147+, pkill 금지, 시험 먼저(RED) → 구현.
- e2e: `OTTER_E2E_RUN=/private/tmp/<새 폴더> OTTER_E2E_KEEP_PEERS=1 PLAYWRIGHT_BROWSERS_PATH=$HOME/Library/Caches/ms-playwright rust/scripts/hermetic.sh npx playwright test <스펙>`.
- 결정은 SRS 결정 표에 적고 `cargo run --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions`. 게이트: `check-decisions`·`check-code-refs`·`check-api-docs`·`check-commands-docs`·`check-i18n`·`check-honorific`·`check-boot-bytes`·`check-e2e-waits` 등.
- 커밋 메시지 한국어, `perf(<이슈>): …` / `docs(perf): …`, AI 서명 금지.

## 유효한 사용자 결정

D-70~D-78(SRS 결정 표). 특히 D-76(방 이름·목적은 Run 기록), D-77(방 실패 경고 줄 + 버튼), D-78(NFR-OUT-2 300/초, 시간 창 묶기 안 함).
