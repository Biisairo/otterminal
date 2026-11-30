# CI 초록 인계 — 다음 세션 착수 문서 (3판)

- 작성: 2026-11-30. 2판(a04c957b)을 이은 세션이 맥락 기준으로 넘긴다.
- 작업 위치: 저장소 루트(`main`). 이 문서와 코드가 다르면 코드가 기준이다.
- 커밋은 사용자가 승인했다. 커밋 메시지에 AI 서명을 넣지 않는다.

## 착수 블록 — 이번 세션의 지시 전부

**사용자 지시(2026-11-30)**
1. **e2e 실패를 한 번에 고친다.** 하나 고치고 한 번 돌리지 않는다. 아래 §3 의 실패를 모두 고친 뒤 커밋하고, 푸시해서 `verify` 와 `e2e` 를 한 번에 돌린다.
2. 그 뒤 **할 수 있는 OS 차이는 최대한 없앤다**(§4). **Windows 세션 유지 교체는 맨 마지막**이다.
3. e2e 덮개를 넓힌다: 기능 × OS 덮개 표를 만들고, 찾은 결함은 e2e 로 먼저 재현한 뒤 고친다.

**절차**
- `git status` 로 확인한다. `docs/internal/TREE_ROOM_LOSS_ANALYSIS.md` 는 다른 작업의 미추적 파일이다. 건드리지 않는다.
- §3 의 묶음마다 원인을 판정한다. 시험 결함, 러너 환경, 제품 결함 가운데 하나다. 제품 결함이면 고치고, 이전 동작·새 동작·이유를 기록하고, 해당 SRS 를 함께 고친다.
- e2e 로그 받기: `gh run view 46356558326 --json jobs` 로 job id 를 얻고 `gh api repos/{owner}/{repo}/actions/jobs/<id>/logs` 로 받는다. 실패 목록은 `  N failed` 줄 아래의 `[chromium] ›` 줄이다(ANSI·`[1A[2K` 를 지우고 본다).
- 로컬 e2e: `make e2e`(macOS). Windows·Ubuntu 는 러너에서만 본다.
- §4 의 각 항목은 중·대 규모다. 인터뷰 → SRS(IEEE 29148) → 시험 → 구현 순서로 한다.

## 1. 이번 세션에서 끝낸 것 (모두 main 에 푸시함, 마지막 c886b54f fix(test): daemon-chat 1:1 방 시험이 보임이 아니라 참가를 기다림(자동 참가 전 leave 의 경합); ci(e2e): Ubuntu·Windows e2e 를 다시 켬 — verify 가 모든 OS 에서 초록(2026-11-30 사용자 결정, 2026-11-04 결정을 뒤집음))

- `verify` 가 처음으로 **모든 OS 에서 초록**이다(실행 46353928388). Windows 단위 시험 133건 실패를 0건으로 줄였다.
- 바꾼 것은 시험 코드와 `.gitattributes` 뿐이다. 제품 `.rs` 는 바꾸지 않았다.
- 새 시험 도우미(`otter_shared_testpath`):
  - `real`: canonicalize 뒤 `\\?\` 를 뗀다. 8.3 짧은 이름도 긴 이름으로 푼다.
  - `errtext::{not_found, refused, addr_in_use, unix_dial_missing}`: 이 OS 의 errno 문구다.
  - `closed_port`: 묶은 채 listen 하지 않고 쥔다. macOS 는 놓는다(묶기만 한 포트로 온 접속에 macOS 는 RST 를 보내지 않는다).
  - `set_mtime`: Windows 는 FILE_WRITE_ATTRIBUTES 와 백업 의미론으로 연다.
  - 능력 질의 `colon_names`, `graceful_terminate`
- httpapi 의 Go 골든 재생: `fsenv::{golden_os, golden_abs, golden_unabs, golden_body_os, slash_path}` 로 Windows 경로·100ns 시각·볼륨 루트를 맞춘다.
- `.gitattributes`: `rust/** text=auto eol=lf`. 그 뒤에 `*.golden -text`, `*.bin -text` 를 둔다.
- daemon-chat `left_direct_forgotten_when_gone`: 보임이 아니라 참가(`room_joined`)를 기다린다.
- e2e 를 다시 켰다(`e2e.yml` 의 `if: false` 제거, 2026-11-04 결정을 뒤집음).
- `win-diag.yml` 은 아직 있다. 대상 crate 는 httpapi 다. 끝나면 지운다.

## 2. CI 의 지금 상태

- `verify` 46356558372 (마지막 푸시): in_progress. 끝나지 않았으면 확인한다.
- `e2e` 46356558326: 16개 샤드 중 12개 실패. 실패 항목은 약 55건이다(샤드마다 통과는 수백 건).

## 3. e2e 실패의 묶음 (shard: u=ubuntu, w=windows)

1. **Windows 폴더 감시 꺼짐(D-8)에 기대는 시험**: notes-live-explorer V-19·V-20·V-19(하위)·V-23 (w4), editor-live-reload V-ELR-5·6·8 (w2), diff-no-change TC-DNC-3 (w2), editor-ops O7 (w2), git-view-refresh V-GLV-1 (w2), perf-screen-life-editor (w6), run-tree TC-UB14-9 (w6). 감시 대체(§4-5)를 할지, 능력으로 건너뛸지 정한다.
2. **터미널 잠듦·깨움(Windows)**: perf-term-query Q1·Q2·R1 (w3), perf-term-wake W1·W2·W3·W5 (w4).
3. **교체가 없는 OS**: perf-chat-handover H1 (w8)은 능력(`handover`)으로 건너뛰어야 한다. perf-out-seat TC-OUT-1 (w8).
4. **reconnect-storm** V-RCS-1·2·3·4·6 (u2, w2): 두 OS 모두 실패한다.
5. **ui-layout-defaults** V-LAY-1·1b (u8, w8): "계산값이 달라진 자리 143개". 러너의 글꼴·DPI 같은 환경 차이가 의심된다.
6. **editor-minimap** V-ELS-13·14·21 (w1), V-ELS-27 (w1, u1). "끝 줄이 슬라이더 bottom 위다".
7. **activity-rail** TC-ACF-1·TC-UB14-1, rail-chat-usage TC-RCU-5 (w1).
8. **focus-highlight-reveal** FR-FHL-10 4건 (w5).
9. **fd-leak** PERF 1.20 (u2).
10. **activity TC-AAP-17** (u6): 격리 단독 3회를 모두 졌다. **진짜 결함**이다.
11. **window-slots** TC-UB14-4 (w6).

## 4. OS 차이 없애기 (사용자 지시 순서, 마지막이 세션 유지)

1. **정중한 종료를 IPC 요청으로 바꾼다.** 지금 Windows 는 CTRL_BREAK 가 떼어 띄운 데몬에 닿지 않는다. `terminate` 는 성공을 돌려주고 1초 뒤 강제 종료되므로, 종료 때 하는 도구 저장이 빠진다(CROSS_PLATFORM_SRS R-5). daemon-boot 시험은 `graceful_terminate()` 로 건너뛴다.
2. **`otter_gocompat::filepath::eval_symlinks` 가 Windows 에서 Go `toNorm` 을 하지 않는다.** 그래서 짧은 이름이 풀리지 않고, gitapi init 이 짧은 이름 경로로는 "이미 저장소"를 알아보지 못한다.
3. **비밀 저장소**: Windows 자격 증명 관리자, Linux Secret Service. 지금은 macOS 키체인만 있다.
4. **전경 프로세스**: Windows 는 `foreground_pgid` 가 None 이다. e2e "전경 프로세스가 서지 않았다(FR-M11-12)" 오류가 w1 로그에 있다.
5. **Windows 폴더 감시**: D-8 을 다시 여는 결정이다. 사용자에게 묻는다.
6. **(마지막) Windows 세션 유지 교체**: DAEMON_SESSION_KEEP_SRS D-DSK-7 의 후속 과제인 "의사 콘솔 보관 프로세스"다.

## 5. 값을 치르고 배운 것

- Windows 는 닫힌 localhost 포트의 거절까지 약 2초 걸린다. 시한이 2초인 명령(훅 예산)은 시한 초과로 끝난다.
- 쓰던 포트를 놓으면, 접속의 임시 포트가 같은 번호를 받아 TCP 가 자기 자신에게 붙을 수 있다(`malformed HTTP response`).
- Windows 러너의 `TEMP` 는 `C:\Users\RUNNER~1\…`(짧은 이름)이고, 작업 폴더는 `D:` 다. 현재 볼륨이 `D:` 이므로 `testpath::abs` 는 `D:\…` 를 만든다.
- NTFS 시각은 100ns 단위다. 디렉터리 시각을 바꾸려면 백업 의미론으로 열어야 한다.
- win-diag 로 한 crate 만 Windows 에서 돌리면 약 7분, verify 전체는 약 25분이다.
- GUI `watch::settings_change_fires_once_per_burst` 는 부하에서 흔들린다(로컬에서 clippy 와 함께 돌 때 1회 실패).

## 6. 보고할 것 (문서와 코드의 불일치)

- `docs/internal/archive/rust-port/issues/1.4.5-platform-IPC.md` 는 "Windows 는 블로킹 Winsock" 이라고 적었다. 지금 코드는 overlapped 를 쓴다. 고칠지 사용자에게 묻는다.
