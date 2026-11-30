# CI 초록 인계 — 다음 세션 착수 문서 (4판)

- 작성: 2026-11-30. 3판(232e418b)을 이은 세션(CI-초록-3)이 맥락 기준으로 넘긴다.
- 작업 위치: 저장소 루트(`main`). 이 문서와 코드가 다르면 코드가 기준이다.
- 커밋·푸시는 사용자가 승인했다(2026-11-30 "커밋하고 다음 세션으로 넘겨서 계속"). 커밋 메시지에 AI 서명을 넣지 않는다.

## 착수 블록 — 이번 세션의 지시 전부

1. `git status` 로 확인한다. `docs/internal/TREE_ROOM_LOSS_ANALYSIS.md` 는 다른 작업의 미추적 파일이다. 건드리지 않는다.
2. **직전 커밋 9f711e0b 의 CI 를 본다** (verify · e2e · win-diag). 실행 번호는 `gh run list --commit 9f711e0b`.
   - e2e 로그: `gh api repos/{owner}/{repo}/actions/jobs/<id>/logs`. 실패 목록은 `  N failed` 아래의 `[chromium] ›` 줄(ANSI 를 지우고 본다).
   - win-diag 는 이제 **fswatch·hub 단위 시험을 Windows 에서** 돈다(--nocapture). Windows 감시 단위 시험(V-WFW-5·6·7)의 결과가 여기 있다. verify 의 `test (windows)` 는 다른 job 이 지면 취소된다.
3. §3 의 남은 일을 순서대로 한다. 고친 뒤에는 **모아서** 커밋·푸시한다(사용자 지시: 하나 고치고 한 번 돌리지 않는다).
4. e2e 가 모든 OS 에서 초록이면 §4(OS 차이 없애기)로 간다. **Windows 세션 유지 교체는 맨 마지막**이다. §4 의 각 항목은 중·대 규모 — 인터뷰 → SRS(IEEE 29148) → 시험 → 구현.
5. e2e 덮개를 넓힌다: 기능 × OS 덮개 표를 만들고, 찾은 결함은 e2e 로 먼저 재현한 뒤 고친다.

## 1. 이 세션이 끝낸 것

### a01102cf — 1차 (11묶음)
- **Windows 폴더 감시 구현** (`docs/internal/WINDOWS_FS_WATCH_SRS.md`, FR-WFW-1~10, 사용자 결정): Windows 는 등록 디렉터리마다가 아니라 **기준점**(그 디렉터리를 품는 가장 긴 Editor 루트, 없으면 자신)에 **재귀 감시 하나**를 건다. `fswatch::Dir` 에 `anchor`, `Manager` 가 기준점 참조 수를 센다. `os::ANCHORED`(=cfg!(windows))·`anchor_of`. git 트리 감시(`tree.rs`)도 Windows 에서 notify 재귀. D-8 을 다시 열었다(archive EDITOR_LIVE_RELOAD_SRS 에 개정 기록).
- 레일 두 줄 이름 줄 높이 1.3 → 1.4 (RAIL_CHAT_USAGE_SRS D-RCU-5 개정, 사용자 결정 — Windows 한글 글꼴이 1.3 에서도 셋째 줄 1px 비침).
- e2e: `osenv` 에 `nodeScriptCmd`(bash·pwsh 공용 — node 스크립트 파일을 부른다)·`ptyPassesQueries`·`daemonHandover`. bash 문법 시험(perf-term-query·wake·out-seat)을 node 스크립트로. `keepToolBusy` 는 node 프로세스를 띄운다(pwsh 의 sleep 은 자식이 없다). reconnect-storm 하네스에 TERM_LOST_ART. focus-highlight 경로를 appJoin·cssPath 로. fd-leak 의 감시 증거를 OS 마다(kqueue DIR fd / inotify wd). H1 은 `daemonHandover` 로 건너뜀(D-DSK-7). darwin 레이아웃 기준선 재생성. `ui-layout-defaults` 는 대조할 때 **늘** 지금 스냅숏을 `test-results/ui-layout.<판>.json` 에 남긴다.

### 9f711e0b — 2차
- 시험이 파일을 `root + '/' + rel` 로 열어 Windows 에서 구분자가 섞인 문서 키가 됐다 → `appJoin` (`fixtures.openDocFile`·editor-live-reload·perf-screen-life-editor). V-ELR-5·6·8, V-ELS-21, perf-screen-life-editor 가 이것이었다.
- TC-AAP-17: FR-AAP-20(전경 프로세스 없는 working 카드는 거른다) — macOS zsh 에는 자식이 있고 Linux 러너 셸에는 없다. `keepToolBusy` 로 세운다. 진단은 `toPass`.
- run-tree TC-UB14-9: 이슈 폴더를 `TMP`·`realPath` 에.
- `watch_tree`: Windows canonicalize 의 `\\?\` 를 뗀다(UNC 는 둔다).
- Rust 흔들림: daemon-swap `preflight_versions`(ETXTBSY 면 다시), daemon-chat `evicted_reachable_node_mark_is_reached`(닿음 표시를 기다린 뒤 끊음).
- win-diag 대상 → fswatch·hub.

로컬 근거: a01102cf 직전 macOS `make e2e` 8샤드 2,347건 전부 통과. 2차 뒤 관련 스펙 33건·fswatch 44건·daemon-chat 71·swap 14 통과.

## 2. a01102cf 의 CI 결과 (참고)
- e2e: 실패 샤드 12 → 9. 통과로 바뀐 것: reconnect-storm·fd-leak·focus-highlight·activity-rail·window-slots·perf-term-query·perf-out-seat·H1·notes-live-explorer·diff-no-change·editor-ops O7·git-view-refresh. Windows 의 editor-fs-watch V-ELR-27·29·30 통과(감시가 동작한다).
- verify: gates(고정 대기 — 9f711e0b 에서 고침), test(ubuntu)(Rust 흔들림 2 — 고침), test(windows) 취소.

## 3. 남은 일 (순서)

1. **9f711e0b CI 판정.** 2차가 겨눈 것(V-ELR-5·6·8, V-ELS-21, perf-screen-life-editor, TC-UB14-9, TC-AAP-17, gates, Rust 2)이 풀렸는지 본다.
2. **묶음 5 — linux·win32 레이아웃 기준선.** 실패한 e2e job 의 아티팩트 `playwright-report-<os>-<shard>` 안 `test-results/ui-layout.{linux,win32}.json` 을 받아(`gh run download <run> -n <이름>`) `e2e/baseline/` 에 넣는다. 낡은 키를 잃지 않게 darwin 때처럼 **새 값 ∪ 옛 기준선에만 있는 키** 로 합친다. 기준선은 11-04 부터 낡았다(linux·windows e2e 가 꺼져 있었다).
3. **slot-live-refresh TC-SVS-61 (Windows)** — a01102cf 에서 **새로** 졌다. Windows git 트리 감시를 켠 영향이 의심된다(전에는 주기 관측으로 물러섰다). win-diag 의 hub·fswatch tree 시험(`change_deep_in_tree_is_reported_and_drop_stops`)을 보고, `hub/src/gitwatch/tree.rs` 의 `kick`·경로 대조를 본다. 못 고치면 FR-WFW-10 을 되돌리는 것도 선택지 — 사용자에게 묻는다.
4. **editor-minimap V-ELS-13·14 (Windows)·V-ELS-27 (linux·Windows).** 진단값: Windows 줄 높이는 macOS 와 같다(dlh 20·h1 20·H 2428). 다른 것은 편집기 높이 L(638 대 603)인데 미니맵 줄 자리는 603 기준값 그대로다. macOS 에서는 창·안쪽 높이를 바꿔도 미니맵이 따라간다(재현 안 됨). 2차의 openDocFile 경로 수정 뒤 다시 본다 — 섞인 경로로 다른 편집기가 잡혔을 수 있다.
5. **perf-term-wake W3·W5 (Windows)** — node 스크립트로 옮긴 뒤 다른 지점에서 진다. 아직 보지 않았다(로그 w4 샤드). W4 는 p95 성능 상한 흔들림.
6. 남은 흔들림: branch-menu-unify(w8), tooltips C5, TC-AAP-19, git-polling P1, TC-ITC-6 — 재시도에서 통과. 반복되면 본다.
7. `win-diag.yml` 을 지운다(일이 끝나면).

## 4. OS 차이 없애기 (사용자 지시 순서, 마지막이 세션 유지)
1. 정중한 종료를 IPC 요청으로 (Windows 는 CTRL_BREAK 가 떼어 띄운 데몬에 닿지 않는다, CROSS_PLATFORM_SRS R-5).
2. `otter_gocompat::filepath::eval_symlinks` 가 Windows 에서 Go `toNorm` 을 하지 않는다(짧은 이름·대소문자). WINDOWS_FS_WATCH_SRS 리스크와도 걸린다.
3. 비밀 저장소: Windows 자격 증명 관리자, Linux Secret Service.
4. 전경 프로세스: Windows `foreground_pgid` 가 None.
5. ~~Windows 폴더 감시~~ — 이 세션에서 했다(WINDOWS_FS_WATCH_SRS). CI 로 확정되면 SRS 상태를 승인·구현완료로.
6. (마지막) Windows 세션 유지 교체 — DAEMON_SESSION_KEEP_SRS D-DSK-7 후속 "의사 콘솔 보관 프로세스".

## 5. 값을 치르고 배운 것
- **e2e 에서 경로는 `osenv` 로만 짓는다**: `appJoin`·`cssPath`·`TMP`·`realPath`. `+ '/' +` 와 `os.tmpdir()` 는 Windows 에서 진다(섞인 구분자·짧은 이름 RUNNER~1).
- **셸 명령은 `nodeScriptCmd`** 로 쓴다. Windows 도구 셸은 pwsh 다 — `$((1+1))` 은 우연히 되지만 `echo a b` 는 줄마다 찍고 `sleep` 은 자식 프로세스가 없다.
- 바쁨(busy)은 셸의 **자식 프로세스**로 판정한다. working 카드는 바쁘지 않으면 거둬진다(FR-AAP-20).
- 진단이 필요한 단정은 `expect(async () => {...}).toPass()` 로 — `waitForTimeout` 은 TEST-16 게이트(`node scripts/check-e2e-waits.mjs`)에 걸린다. e2e 는 `app.testing.<이름>` 만 쓴다(`scripts/check-e2e-private.sh`, 계약 이름은 앞 `_` 를 뗀다: `attn`·`activity`).
- REPL 스크립트의 sleep 은 10분 상한에 걸린다 — CI 대기는 `gh run watch <id> --interval 60` 셸 명령에 맡긴다.
- macOS 에서 Windows 교차 검사: `cargo clippy --target x86_64-pc-windows-msvc -p otter-webserver-fswatch --tests` 는 된다. httpapi 등 ring 을 끄는 crate 는 C 빌드라 안 된다.
- verify 가 돌리는 검사 스크립트 27종은 로컬에서 모두 돈다: `.github/workflows/verify.yml` 의 `scripts/check-*.sh`.
- 3판 §5 의 교훈(닫힌 포트 2초, 임시 포트 자기 접속, RUNNER_TEMP·D:, NTFS 100ns, win-diag 7분·verify 25분)은 그대로 유효하다.

## 6. 보고할 것
- 로컬 `make gates` 의 `scripts/check-server-target.sh` 가 `rust/crates/ctl/gui/src/launcher.rs:156`(`format!("http://{LOOPBACK}:{port}")`, 다른 작업의 커밋 729865ed)에서 진다. CI 에는 없는 검사라 이 세션은 건드리지 않았다.
- `docs/internal/archive/rust-port/issues/1.4.5-platform-IPC.md` 는 "Windows 는 블로킹 Winsock" 이라고 적었다. 코드는 overlapped 를 쓴다. 고칠지 사용자에게 묻는다.
