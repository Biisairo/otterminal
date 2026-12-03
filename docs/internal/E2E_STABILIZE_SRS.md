# SRS: e2e 흔들림을 원인부터 고치고, 고치지 못한 것은 격리한다 (IEEE 29148)

> **문서 상태**: 승인·구현완료
> **검증**: 2026-12-04 `make e2e` 2회 연속 8샤드 전부 통과, flaky 0 · failed 0(TC-EST-6). 격리 2건은 `docs/internal/E2E_QUARANTINE.md`
>
> **승인**: 2026-12-03 사용자 승인
> **접수**: 2026-12-03. 사용자 요청: "흔들리는 테스트들을 없애거나 안 흔들리게 만들 수 있어? 매번 너무 흔들려서 테스트가 안 된다"
> **사용자 결정(2026-12-03)**: 원인을 찾아 고친다. 고치지 못한 시험은 지우지 않고 **격리**해 게이트에서 뺀다
> **개정 대상**: `QUALITY_FLAKY_SRS` §1.3(시험을 빼지 않는다) — 격리를 허용하도록 고친다(§8)

## 1. 개요

### 1.1 목적
로컬 `make e2e` 와 CI e2e 가 같은 커밋에서 같은 답을 내게 한다. 흔들림마다 원인을 찾아 시험 또는 앱을 고친다. 고치지 못한 시험은 격리 목록에 사유와 함께 올리고 게이트에서 뺀다.

### 1.2 정의
- **흔들림**: 같은 커밋·같은 조건에서 통과와 실패가 갈리는 시험(`QUALITY_FLAKY_SRS` §1.2 와 같다)
- **고아 서버**: 띄운 Playwright 워커가 사라진 뒤에도 남은 e2e 서버(`otterminal-e2e start --foreground`)
- **격리**: 시험에 `@quarantine` 꼬리표를 달아 게이트 실행(`make e2e`·CI e2e)에서 빼는 것. 지우지 않는다. `make e2e-quarantine` 으로 따로 돌린다

## 2. 실측 (2026-12-03, HEAD `be2737c1`)

### 2.1 CI — 최근 e2e 12회
- 287건이 한 회차(46999175627)에 몰렸다 — 그 커밋의 실제 결함이고 흔들림이 아니다. 나머지 회차는 회당 1~5건이다
- 회차를 건너 되풀이되는 것(전부 linux 또는 windows 한쪽):

| 시험 | 회차 |
|---|---|
| `uiux-sweep-fix.spec.ts:232` V-UXS-13 | 12회 중 8 |
| `ux-audit-fix.spec.ts:149` TC-UXF-11 | 5 |
| `ux-audit-fix-7.spec.ts:103` TC-UXF-94 | 3 |
| `pane-dom-reconcile.spec.ts:210` · `perf-term-history.spec.ts:45` · `perf-tree-room-recover.spec.ts:20` · `regression-pane-scroll.spec.ts:249` · `ui-layout-defaults.spec.ts:197·207` | 2 |
| `git-live-triggers.spec.ts:63·74` TC-GLW-1·2 (windows, v2.0.2 태그 회차) | 1 — 폴링을 멈춘 직후 다른 계기가 다시 켠다 |

### 2.2 로컬
- **고아 서버**: 중단된 실행 셋이 남긴 서버 셋이 e2e 포트(60147·60148)를 쥐고 있었다. SIGTERM 2초 뒤에도 살아 있었고 SIGKILL 로만 내려갔다. 새 실행의 워커 0 이 같은 포트를 쓴다
- **`git-sidebar.spec.ts`**: release 바이너리로 파일 전체를 돌리면 통과·실패가 번갈아 난다(8건). 따로 돌리면 통과한다. debug 바이너리로는 통과한다. 재현: 앞 시험이 저장소 탭을 열면(`openGitTab`) 다음 시험의 첫 셸이 아무것도 출력하지 않는다(탭 이름이 "셸" 에 머물고 xterm 입력란이 0×0). 서버의 설정·워크스페이스는 두 경우가 같다. 앞 시험의 페이지가 다음 시험의 정리 단계 직전까지 요청을 보낸다(`focus/claim`·편집기 묶음) — 원인 후보
- `d24fae84`(분리 기동)·`977c2b1f`(사이드바 탭)를 되돌려도 같다 — 원인이 아니다
- **원인 확정(2026-12-03, 앱 결함)**: 앞 시험이 저장소 탭을 열면 편집기가 `PUT /api/fs/watch` 로 편집기 루트(e2e 서버의 HOME = 개발 기계의 실제 홈 `/Users/<사람>`)를 감시하게 한다. `fswatch::Manager::set`(`rust/crates/webserver/fswatch/src/manager.rs:163`)은 상태 잠금(`st: Mutex<State>`)을 쥔 채 `start`·`acquire` 를 하고, 대상이 홈 전체라 오래 걸린다. 그 사이 다음 시험의 채널이 붙으면 `channel_session` → `channel_hello` → `attach_channel_leases`(`rust/crates/webserver/httpapi/src/commands.rs:259`) → `w.attach(cid)` 가 같은 잠금을 기다리며 멈춘다. 브라우저는 `hello` 만 보내고 답을 받지 못해(받은 프레임 0) 구독·`term.open` 을 보내지 않는다. 셸 도구는 데몬에서 정상으로 떠 있다(`daemon.log`). CI 러너는 홈이 작아 금방 끝나므로 로컬에서만 난다. debug 빌드에서는 통과했다(시점 차이)
- 실사용 영향: 편집기 루트가 홈인 사용자가 저장소 탭을 연 직후에 새로 붙는 화면(재연결·새 탭·휴대폰)이 같은 이유로 멈출 수 있다

### 2.3 FR-EST-4 조사 결과 (2026-12-04)
CI 로그(최근 실패 회차 8개)에서 시험마다 실패 메시지를 모아 원인을 가렸다. 고친 것은 로컬 release 로 바뀐 파일 전체를 `--repeat-each=10 --retries=0` 돌려 통과했다.

| 시험 | 원인 | 조치 |
|---|---|---|
| `uiux-sweep-fix` V-UXS-13 | 설정 PUT 뒤 앱이 locale 변경을 받아 스스로 `location.reload()` 한다(FR-B-4). 시험도 `page.reload()` 를 불러 두 탐색이 부딪혔다(`net::ERR_ABORTED`, 8회 모두 같은 메시지) | 앱의 새로고침(`load`)을 기다린다. PUT 은 페이지 밖(`page.request`)에서 보낸다 — 페이지 안에서 보내면 새로고침이 실행 맥락을 지운다 |
| `ux-audit-fix` TC-UXF-11 | 화면에만 넣은 활동(`app.testing.onToolActivity`)은 서버가 모른다. `activity` 채널 토픽의 delta 가 오면 서버 맵으로 다시 복원해 카드가 지워진다. 시험이 둔 `/api/tools/activity` route 는 채널 경로에 닿지 않았다 | 활동을 서버에 넣는다(`POST /api/tools/activity/set`, 전경은 `keepToolBusy`) |
| `ux-audit-fix-7` TC-UXF-94 | 새로고침 직후 키바를 되돌리면, 늦게 온 첫 설정 복원(새로고침 전 값)이 그 값을 덮었다. 또 `^D` 가 빠졌는지를 기다리지 않고 단정했다 | 새로고침 뒤 채널과 첫 설정 복원(`restoreLive('settings', null)`)을 기다리고, 단정은 상태 변화를 기다린다 |
| `pane-dom-reconcile` :210 | 창 추가 흐름은 `/api/tools` POST 응답 뒤에도 이어져 새 창을 활성으로 만든다. 그 전에 시험이 `switchWindow(home)` 을 불러 나중에 덮였다 | 새 창이 활성이 되고 화면이 멎은 뒤에 돌아간다 |
| `perf-term-history` H1 | 기록 보기가 다시 채워지는 순간 줄 목록이 비어 `[0].slice` 가 예외를 냈다. `expect.poll` 은 예외를 다시 시도하지 않는다 | 빈 목록을 「아직」(`Infinity`)으로 읽는다 |
| `git-live-triggers` TC-GLW-1·2 | `_stop()` 과 상태 읽기가 서로 다른 `evaluate` 라, 그 사이 실제 창 포커스·가시성 계기가 폴링을 다시 켰다(windows) | 멈추기와 확인을 한 `evaluate` 에서 한다 |
| `ui-layout-defaults` V-LAY-1·1b | **흔들림이 아니다.** `46985499120` 한 회차에서만 두 OS 모두 같은 수(지금에만 100)로 졌다. 그 시점 기준선의 어긋남이고 `0010e808` 이 기준선을 갱신한 뒤로는 나지 않는다 | 없음 |
| `branch-menu-unify` TC-BMU-14 (v2.0.3 CI) | History 배지는 decoration 만으로 그려지고 `upstream` 은 refs 관측이 따로 가져온다. refs 가 오기 전에 배지를 누르면 `delete-both` 가 죽어 있다(이웃 TC-BMU-15 는 이미 refs 를 기다린다) | 그 브랜치의 refs 항목에 `upstream` 이 들어올 때까지 기다린다 |
| `term-hidden-reclaim` TC-OTR-10 (v2.0.3 CI) | 준비 단계에서 셸 넷에 20000줄씩 내보내고 30초 안에 끝나기를 기다렸는데, windows 러너에서 14558줄에서 시한이 찼다. 단정은 탭마다 붙은 횟수만 세고 양에 기대지 않는다 | 상한은 두고 채우는 양을 5000줄로 줄인다 |
| `focus-highlight` TC-FHL-3 (v2.0.3 CI) | **앱 경합.** `FileTreeSelect.revealPath` 는 조상 폴더를 받은(`await`) 뒤에 선택한다. 먼저 시작했지만 늦게 끝난 드러내기(한글 폴더 안 파일)가 나중 드러내기(루트 파일)의 선택을 덮었다 — 탭을 빨리 바꾸면 실사용에서도 하이라이트가 엉뚱한 파일에 남는다 | 가장 나중에 시작한 드러내기만 선택을 바꾼다(`web/js/test/file-tree-reveal.test.mjs`) |
| `regression-pane-scroll` V-M10-16 · `perf-tree-room-recover` R1 · `git-remote` R12 (v2.0.3 CI) | 로컬에서 재현되지 않아 원인을 확정하지 못했다. R1 은 서버 출력을 `server.log` 에 남기고, 정리를 `stopChild` 로 바꾸고, 시도마다 새 홈을 쓰게 했다(같은 홈을 다시 쓰면 `tree_open` 으로 진다) | 격리(`docs/internal/E2E_QUARANTINE.md`) |

## 3. 요구

### 3.1 묶음 H — 하네스
**FR-EST-1** 워커가 서버를 내릴 때 SIGTERM 뒤 종료를 기다리고, 상한(5초) 안에 끝나지 않으면 SIGKILL 한다.
**FR-EST-2** 실행을 시작할 때(globalSetup) 자기 포트 대역을 쥔 고아 e2e 서버를 찾아 내린다. 대상은 실행 파일 이름이 `otterminal-e2e` 인 프로세스뿐이다(운영 서버를 건드리지 않는다).
**FR-EST-3** (앱) 파일 감시 등록이 채널 `hello` 를 막지 않는다. `Manager::set` 의 무거운 일(백엔드 시작·감시 가능 판정·디렉터리 감시 붙이기)은 `attach` 가 쥐는 잠금 밖에서 한다. 이를 위해 클라이언트 등록부(신원 → epoch·감시 집합)를 감시 상태 잠금과 다른 잠금으로 떼어 낸다. `attach` 는 등록부 잠금만 쥔다. 감시 상태를 바꾸는 `set`·`detach` 는 감시 상태 잠금 → 등록부 잠금 순서로 쥐고, 등록부 잠금은 짧게만 쥔다. `api_fs_watch` 는 `set` 을 async 워커가 아닌 곳(`spawn_blocking`)에서 부른다. 시험: 감시 등록이 끝나지 않은 동안 `attach` 가 바로 돌아온다(단위), 그리고 `git-sidebar.spec.ts` 전체가 release 바이너리로 통과한다.
`detach` 도 async 워커를 막지 않는다. 등록부에서 지우는 일은 곧바로 하고, 감시 해제는 감시 상태 잠금을 곧바로 얻으면 그 자리에서, 얻지 못하면 별도 스레드에서 한다. 시험: 감시 등록이 끝나지 않은 동안 `detach` 가 바로 돌아오고, 등록이 끝난 뒤 그 클라이언트의 감시가 풀린다(단위).
- 실측(2026-12-03, 심볼 남긴 release): `set` 이 끝나지 않은 까닭은 '오래 걸림' 이 아니라 **영영 멈춤** 이었다. kqueue 백엔드는 홈의 항목마다 `open()` 하는데, `~/Desktop` 을 여는 순간 macOS 개인정보 보호(TCC) 동의를 기다리며 커널에서 돌아오지 않는다(e2e 는 매번 `/tmp` 에 새로 복사한 서명 없는 바이너리라 동의 기록이 없다). `attach` 만 고치면 채널이 닫힐 때의 `detach` 가 같은 잠금을 기다려 tokio 워커가 하나씩 막히고, 끝내 서버 전체가 멎는다(`git-sidebar` V87 직후). 그래서 `detach` 도 이 요구에 넣는다
**FR-EST-3b** (하네스) e2e 서버의 편집기 루트가 개발 기계의 실제 홈이 되지 않게 한다(워커 홈 아래로). 실제 홈을 감시하면 시험 결과가 기계의 홈 크기에 묶인다. FR-EST-3 을 먼저 고치고 그 시험을 통과시킨 **뒤에** 적용한다 — 먼저 적용하면 앱 결함이 가려진다.

### 3.2 묶음 F — 개별 흔들림
**FR-EST-4** §2.1·§2.2 의 시험마다 원인을 찾아 `QUALITY_FLAKY_SRS` 의 방식으로 고친다: 시험 경합이면 상태가 바뀐 것을 기다리게, 앱 경합이면 앱을 고친다. 재시도 횟수·대기 상한을 늘려 덮지 않는다.
**FR-EST-5** 고친 시험은 `--repeat-each=10 --retries=0` 을 통과해야 한다(로컬, 바뀐 파일 단위).

### 3.3 묶음 Q — 격리
**FR-EST-6** FR-EST-4 로 고치지 못한 시험은 이름에 `@quarantine` 을 달고, `docs/internal/E2E_QUARANTINE.md` 표에 자리·증상·찾은 것·막힌 이유·날짜를 적는다.
**FR-EST-7** 게이트 실행(`make e2e`·CI e2e)은 `@quarantine` 을 뺀다(`--grep-invert @quarantine`). `make e2e-quarantine` 이 그것만 돈다.
**FR-EST-8** 표에 없는 `@quarantine` 이나 `@quarantine` 이 없는 표 항목이 있으면 `make gates` 가 실패한다.

### 3.4 비기능
**NFR-EST-1** 재시도(`retries: 1`)·대기 상한은 바꾸지 않는다.
**NFR-EST-2** 시험을 지우지 않는다. 단정을 약하게 하지 않는다.

## 4. 검증
| TC | 요구 | 방법 |
|---|---|---|
| TC-EST-1 | FR-EST-1 | SIGTERM 을 무시하는 가짜 서버로 워커 정리가 5초 뒤 SIGKILL 하는 것을 본다(단위) |
| TC-EST-2 | FR-EST-2 | 포트를 쥔 `otterminal-e2e` 를 하나 띄워 두고 실행을 시작하면 그것이 내려간다 |
| TC-EST-3 | FR-EST-3 | `git-sidebar.spec.ts` 전체가 release 바이너리로 `--repeat-each=3` 통과 |
| TC-EST-3b | FR-EST-3b | e2e 서버의 `GET /api/editors` 의 `home` 이 실제 홈이 아니고 워커 홈(`E2E_HOME`) 아래다(`e2e/e2e-hermetic-home.spec.ts`) |
| TC-EST-4 | FR-EST-4·5 | §2.1 의 시험마다 `--repeat-each=10 --retries=0` 통과 |
| TC-EST-5 | FR-EST-6~8 | 꼬리표·표 불일치를 만들면 검사(`scripts/check-quarantine.mjs`, `make gates`)가 실패, 맞추면 통과(`scripts/test/check-quarantine.test.mjs` TC-EST-5a~d) |
| TC-EST-7a | FR-EST-7 | 게이트 샤드 실행이 `--grep-invert @quarantine` 을 넘긴다(`scripts/test/e2e-shard-run.test.mjs`) |
| TC-EST-6 | 전체 | `make e2e` 를 2회 연속 돌려 flaky 0 · failed 0 |

## 5. 리스크
| # | 위험 | 등급 | 대응 |
|---|---|---|---|
| R-1 | 격리가 늘어 지키는 기능이 빈다 | MEDIUM | 표에 사유·날짜를 남기고 `make e2e-quarantine` 으로 계속 돌린다 |
| R-2 | 고아 정리가 다른 사람의 e2e 실행을 내린다 | LOW | 자기 포트 대역만 본다 |
| R-3 | 원인 조사가 길어진다 | MEDIUM | 시험마다 시간 상자를 두고, 넘으면 격리로 넘긴다 |

## 6. 비목표
재시도·상한 조정, 시험 삭제, CI 러너 변경, 샤드 수 변경.

## 7. 순서
H(하네스) → git-sidebar → §2.1 표의 위에서부터 → 격리 장치 → TC-EST-6.

## 8. 다른 문서의 개정
- `QUALITY_FLAKY_SRS` §1.3: "시험을 지우거나 단정을 약하게 해서 통과시키는 것" 은 그대로 범위 밖이다. 고치지 못한 시험의 **격리**는 `E2E_STABILIZE_SRS` FR-EST-6~8 을 따른다고 덧붙인다
