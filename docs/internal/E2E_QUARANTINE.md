# e2e 격리 목록

> 근거: `E2E_STABILIZE_SRS` FR-EST-6~8

원인을 찾아 고치지 못한 e2e 시험은 지우지 않고 격리한다. 격리한 시험은 이름 끝에 `@quarantine` 꼬리표를 단다. 게이트 실행(`make e2e`·CI e2e)은 이 꼬리표가 붙은 시험을 `--grep-invert @quarantine` 으로 뺀다.

- 격리한 시험만 돌리려면 `make e2e-quarantine` 을 실행한다.
- 이 표와 꼬리표가 어긋나면 `make gates` 가 실패한다(`scripts/check-quarantine.mjs`). 표에 없는 꼬리표, 꼬리표가 없는 표 항목, 빈 칸, `YYYY-MM-DD` 꼴이 아닌 날짜가 모두 실패 사유다.
- 시험을 고치면 꼬리표와 이 표의 행을 함께 지운다.

| 파일 | 시험 | 증상 | 찾은 것 | 막힌 이유 | 날짜 |
|---|---|---|---|---|---|
| `e2e/regression-pane-scroll.spec.ts` | V-M10-16 (FR-M10-11): 복원 직후 출력이 들어와도 바닥에 남는다 | CI(linux·windows)에서 12회 중 2회 `복원이 쓴 픽셀이 늦게 되읽혀 옛 줄로 끌려갔다` 로 진다. 재시도는 통과한다 | 시험은 xterm 내부 표지(다음 scroll 이벤트 무시)를 직접 비우고 요소를 뗐다 붙여 복원 순서를 만든다. 실패는 복원 뒤 바닥(`viewportY === baseY`)에 닿지 못한 것이다 | 로컬 release 로 30회 반복해도 재현되지 않는다. 앱의 경합(`_syncViewportScroll` 과 scroll 이벤트 순서)인지, 시험이 만든 순서가 러너의 프레임 시점에 따라 달라지는 것인지 가르지 못했다 | 2026-12-04 |
| `e2e/git-remote.spec.ts` | R12 (V40 / FR-GIT-101·102): 진행 중에는 같은 리포의 다른 원격 버튼이 막히고 취소가 보인다 | CI(ubuntu, `47216542627`)에서 재시도까지 실패했다. push 를 누른 뒤 index 칸의 작업 표시가 작업 id 없이 「진행 중…」 으로 15초 동안 남아, common 칸의 흉내 낸 push 와 함께 `.git-job.vis` 가 둘이 된다 | trace: `POST /api/git/push` 는 3ms 만에 200 으로 왔다(그러면 `_launch` 가 index 칸의 `_busy` 를 푼다). 그 직후의 `git/status`·`worktrees` 요청이 응답 없이 남았다. 칠하기는 지금의 Changes 요소를 칠하므로 낡은 DOM 은 아니다 | 응답이 왔는데도 index 칸이 「진행 중」 으로 남는 경로를 코드에서 찾지 못했다. 로컬에서는 재현되지 않는다 | 2026-12-04 |
| `e2e/perf-tree-room-recover.spec.ts` | R1 (FR-RRM-1·3·8): 데몬이 죽어 방을 잃은 트리 Run 은 다시 붙은 뒤 같은 id·이름·목적의 방을 되찾는다 | CI(linux)에서 12회 중 2회, 시험이 띄운 두 번째 서버(워커 포트+60)가 90초 안에 `/api/ping` 에 답하지 않는다. 재시도는 통과한다 | 서버 출력을 버리고 있어 원인을 볼 수 없었다. 이제 그 출력을 홈의 `server.log` 에 남기고, 정리는 `stopChild`(SIGTERM 뒤 SIGKILL)로 확실히 내리며, 시도마다 새 홈을 쓴다(같은 홈을 다시 쓰면 앞 시도의 트리 Run 이 남아 `tree_open` 으로 진다) | 로컬에서 10회 반복해도 기동 실패가 재현되지 않는다. 다음 CI 실패에서 `server.log` 로 원인을 본다 | 2026-12-04 |
