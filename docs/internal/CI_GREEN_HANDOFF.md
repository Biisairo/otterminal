# CI 초록 인계 — 다음 세션 착수 문서 (5판)

> **끝남 (2026-12-01)**: 이 뒤의 커밋(eda4eee5·887ed5da·81b37906·65e21e3d·bb543ec0)으로 상시 CI 가 세 OS 에서 초록이 됐고 v2.0.1 을 발행했다. 다음 일은 `UIUX_SWEEP_HANDOFF.md` 다. §4(OS 차이 없애기)는 남은 일로 그대로 유효하다.

- 작성: 2026-11-30. 4판(05906e97)을 이은 세션(CI-초록-4)이 넘긴다.
- 작업 위치: 저장소 루트(`main`). 이 문서와 코드가 다르면 코드가 기준이다.
- 커밋·푸시는 사용자가 승인했다(2026-11-30 "알아서 커밋 푸시해"). 커밋 메시지에 AI 서명을 넣지 않는다.

## 착수 블록 — 이번 세션의 지시 전부

1. `git status` 로 확인한다. `docs/internal/TREE_ROOM_LOSS_ANALYSIS.md` 는 다른 작업의 미추적 파일이다. 건드리지 않는다.
2. 마지막 코드 커밋 aa9491c8 의 CI 결과: **verify·win-diag 초록, e2e 는 Windows 전부 초록, Linux 2건 실패**(§2). 이 인계 문서 커밋의 CI 도 본다(`gh run list --commit <이 커밋>`).
3. §3 의 남은 일을 순서대로 한다. 고친 뒤에는 **모아서** 커밋·푸시한다.
4. e2e 가 모든 OS 에서 초록이면 4판 §4(OS 차이 없애기)로 간다 — 아래 §4 에 옮겨 두었다. **Windows 세션 유지 교체는 맨 마지막**이다. 각 항목은 중·대 규모(인터뷰 → SRS → 시험 → 구현)다.
5. e2e 덮개를 넓힌다: 기능 × OS 덮개 표를 만들고, 찾은 결함은 e2e 로 먼저 재현한 뒤 고친다.

## 1. 이 세션이 끝낸 것 (커밋 순)

| 커밋 | 내용 |
|---|---|
| 863439e9 | **탐색기 경합(제품)**: 새 겹의 감시 등록이 끝나면 스탬프로 한 번 맞춘다 — 목록을 읽은 뒤 감시가 서기 전의 변경을 놓쳤다(FR-ELR-66 개정, V-ELR-38. V-19 는 등록을 붙잡아 두고 그 사이에 써서 결정적으로 재현). **로컬 트리(제품)**: 이슈 폴더 사건 대조가 `\` 구분자를 몰랐다(TC-UB14-9, 단위 시험). **edgemesh(제품)**: notify 가 기록보다 신호를 먼저 닫았다(notify_dials_now). TC-AAP-19 는 working 전에 `keepToolBusy`. perf-term-wake W5 는 끝 공백을 비교하지 않고(alacritty 는 기본 속성 공백을 빈 칸으로 다룬다), W3 은 마우스 모드를 숨기지 않은 칸과 견주고 `vt200` 은 `ptyRecordsRawOutput` 에서만. TC-ITC-6 은 맞춤이 가라앉은 뒤에 잰다. linux·win32 레이아웃 기준선을 새 값 ∪ 옛 키(285)로 합쳤다 |
| 0adb7371 | **gitwatch(제품)**: 트리 감시가 서면 한 번 맞춘다 — 기준선 관측 뒤 감시가 서기 전에 쓴 파일이 끝내 반영되지 않았다(Windows D9. trace 로 확인: 쓰기가 `observe=1` 등록 한가운데였다). 미니맵 진단값 추가 |
| b024291c | 미니맵 V-ELS-13·14 는 지금 높이로 잰다. cargo fmt |
| d7ef1d38 | **미니맵의 진짜 원인**: markdown 서버가 없는 CI 에서 **설치 제안 띠(`.fe-offer`)** 가 재는 도중에 서서 `.cm-editor` 가 35px 내려가고 줄었다(638→603). 미니맵 스펙도 `/api/lsp/status` 를 비운다(editor-scrollbar·editor-link-marks 와 같다). V-ELS-13·14·27 모두 풀렸다 |
| aa9491c8 | 감시 직후의 맞추기를 별도 kick 대신 `Entry.catch_up` → 다음 회차의 force 관측으로 바꿨다(겹친 관측이 늦게 끝나 낡은 mark 로 덮는 경합을 피한다). 기록: `WINDOWS_FS_WATCH_SRS` §7 |

로컬 근거: 바뀐 e2e·관련 편집기·git 스펙(72·49·38건)·미니맵 19건 통과, 단위 2102 통과/실패 0, hub 73·edgemesh 42, clippy·lint·typecheck·fmt.

## 2. aa9491c8 의 CI 결과
- verify ✅ · win-diag ✅ · e2e: **Windows 8샤드 전부 ✅**, Linux 실패 2.
- `git-detect-tier` **V-GDT-9 (linux s7)**: cherry-pick --quit 뒤 진행 바가 남는다. 이력: a01102cf·05906e97·863439e9·0adb7371·b024291c 통과 → d7ef1d38(미니맵 시험만 바꿈)·aa9491c8 실패. 실행 안에서는 재시도도 다 진다. 실행마다 갈리는 흔들림으로 본다. 원인 미확정.
- `regression-pane-scroll` V-M10-16 (linux s1): 처음 본 실패. 픽셀 되읽기 타이밍.

## 3. 남은 일 (순서)

1. **V-GDT-9 (linux)**. 후보: gitwatch `observe` 의 **순서가 뒤바뀐 완료** — 회차 관측과 kick 관측이 겹쳐 돌 때 먼저 시작한 쪽이 늦게 끝나면 `last_mark` 와 Store 를 낡은 관측으로 덮고, 그 뒤 signature 가 그대로라 다시 보지 않는다(`round.rs` observe: 성공 경로에는 `observed_at >= pending_at` 검사가 없다, 오류 경로에만 있다). hub 단위 시험으로 재현을 먼저 시도한다(가짜 status 를 느리게).
2. V-M10-16 — 반복되면 본다.
3. 흔들림: W4 p95(러너에서 105~177ms, 로컬 50ms. 상한 100), branch-menu-unify(win), TC-OTR-10, git-commit-slots C4(win), fd-leak(linux IPv4 +1), boot-reuse V-BTR-1(win), tooltips C8 — 재시도·다음 회차에서 통과했다. 반복되면 본다.
4. `win-diag.yml` 을 지운다(일이 끝나면).
5. ~~FR-ELR-66 의 폴링 문장~~ — 고쳤다(`EDITOR_LIVE_RELOAD_SRS` FR-ELR-55·60·61·66, V-ELR-34 개정).

## 4. OS 차이 없애기 (사용자 지시 순서, 마지막이 세션 유지)
1. 정중한 종료를 IPC 요청으로 (Windows 는 CTRL_BREAK 가 떼어 띄운 데몬에 닿지 않는다, CROSS_PLATFORM_SRS R-5).
2. `otter_gocompat::filepath::eval_symlinks` 가 Windows 에서 Go `toNorm` 을 하지 않는다(짧은 이름·대소문자).
3. 비밀 저장소: Windows 자격 증명 관리자, Linux Secret Service.
4. 전경 프로세스: Windows `foreground_pgid` 가 None.
5. Windows 폴더 감시 — CI 로 확정됐다(Windows e2e 전부 초록). `WINDOWS_FS_WATCH_SRS` 상태를 승인·구현완료로 올린다.
6. (마지막) Windows 세션 유지 교체 — DAEMON_SESSION_KEEP_SRS D-DSK-7 후속 "의사 콘솔 보관 프로세스".

## 5. 값을 치르고 배운 것
- **감시는 등록 순간부터의 변경만 알린다.** "읽기 → 감시 등록" 순서의 자리(탐색기 겹, git 저장소)는 등록이 끝난 뒤 한 번 맞춰야 한다. e2e 로 재현하려면 등록 요청을 `page.route` 로 붙잡아 두고 그 사이에 쓴다.
- **편집기 높이를 재는 e2e 는 설치 제안 띠를 뺀다**(`/api/lsp/status` → `{servers: []}`). 개발 기계에는 서버가 있어 재현되지 않는다.
- 실패 메시지에 진단값(그 순간의 높이·캔버스 높이)을 실으면 한 회차로 원인이 갈린다 — 미니맵이 그랬다.
- 경로 대조는 구분자를 맞춘 뒤에 한다(`/` 와 `\`). 서버는 사건 경로를 OS 구분자로 싣는다.
- vm 경계를 넘은 배열은 `assert.deepEqual` 이 프로토타입 차이로 진다 — 원소로 견준다.
- 4판 §5 의 교훈(경로는 `osenv`, 셸은 `nodeScriptCmd`, 바쁨은 자식 프로세스, `toPass`, CI 대기는 `gh run watch`, 교차 clippy)은 그대로 유효하다.
- 자동 권한 판정이 커밋을 거부할 수 있다 — 그때는 사용자에게 묻는다.

## 6. 보고할 것 (4판에서 이어짐)
- 로컬 `make gates` 의 `scripts/check-server-target.sh` 가 `rust/crates/ctl/gui/src/launcher.rs:156` 에서 진다(다른 작업의 커밋 729865ed). CI 에는 없는 검사다.
- ~~1.4.5-platform-IPC.md 의 "블로킹 Winsock"~~ — overlapped 로 개정 기록을 더했다.
