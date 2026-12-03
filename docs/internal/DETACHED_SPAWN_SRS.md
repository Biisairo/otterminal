# SRS: 서버·데몬을 어떤 앱에도 딸리지 않은 백그라운드 프로세스로 띄우기 (IEEE 29148 준수)

> **문서 상태**: 승인·구현완료
> **접수**: 2026-12-03. 사용자 보고: "GUI 앱으로 서버를 띄우고 화면을 잠근 뒤 일정 시간이 지나면 서버에 연결되지 않는다. CLI 로 다시 start 하면 된다"
> **승인**: 2026-12-03 사용자 승인("그냥 진행하자", 재현 시험은 하지 않는다)

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)
GUI 앱의 `시작` 과 CLI 의 `otterminal start` 가 **실제로 같은 방식**으로 서버를 띄운다. 분리 기동되는 서버·데몬·재시작 대리는 새 세션의 독립 백그라운드 프로세스이고, macOS 에서는 띄운 앱의 책임을 물려받지 않는다. 그래서 GUI 앱이 가려지거나 화면이 잠겨 앱이 억제(App Nap)되어도 서버는 영향을 받지 않는다.

### 1.2 범위 (Scope)
- 포함: 분리 기동 경로 하나(`Process::spawn_detached`)와 그것을 쓰는 세 곳 — 서버 분리 기동(`start`·`verify`), 데몬 기동, 재시작 대리
- 비포함: 시스템 잠자기 막기, GUI 의 "GUI 안에서 실행"(`--foreground`, 서버가 GUI 의 파이프에 묶인 자식인 것이 그 기능이다), Windows·Linux 의 전원 정책

### 1.3 정의 (Definitions)
- **App Nap**: macOS 가 보이지 않는 앱의 타이머를 몰아 늦추고 CPU·입출력 우선순위를 낮추는 기능
- **책임 프로세스(responsible process)**: macOS 가 어떤 프로세스를 "어느 앱이 띄웠는가" 로 기억하는 관계. `setsid` 로 끊기지 않는다
- **책임 포기**: `posix_spawn` 속성 `responsibility_spawnattrs_setdisclaim`. 이것으로 띄운 자식은 스스로가 책임 프로세스다. 2026-12-03 실측: 이 속성을 준 자식은 `responsibility_get_pid_responsible_for_pid(자식) = 자식` 이다

### 1.4 근거 (2026-12-03 조사)
- `~/.otterminal/server.log`: GUI 로 띄운 서버(16:16 기동)가 17:17:19 이후 8분 동안 아무 줄도 남기지 않았다. 1분마다 찍던 `diag` 도 멈췄다. 17:25:11 에 `toolclient read: EOF` 를 남겨, 프로세스가 죽지 않고 얼어 있었음을 보였다
- 같은 구간에 시스템 잠자기 기록이 없다(`pmset -g log`: 17:03 화면 꺼짐만 있다). 로그는 파일로 가므로 출력이 막혀 멈춘 것도 아니다
- 분리 기동은 `setsid` 만 한다(`rust/crates/shared/platform/src/process.rs` `detach`). 책임 프로세스는 `Otterminal.app` 으로 남는다. CLI 로 띄운 서버는 같은 조건에서 멈추지 않았다
- 코드와 `Info.plist` 어디에도 App Nap 처리가 없다
- 한계: 시스템 로그에 App Nap 이 걸린 직접 기록은 남지 않았다(재현 시험은 사용자가 할 수 없어 생략했다)

### 1.5 사용자 결정
| # | 결정 |
|---|---|
| D-NAP-1 | 재현 시험 없이 진행한다 |
| D-NAP-2 | GUI 로 띄우든 CLI 로 띄우든 **실제로 같은 방식**이어야 한다. 같아 보이게 하는 것(서버가 스스로 App Nap 제외를 선언)은 하지 않는다 |
| D-NAP-3 | 서버는 아예 백그라운드 프로세스로 뜬다 |

### 1.6 가정 (Assumptions)
- A-1: `responsibility_spawnattrs_setdisclaim` 은 macOS 10.14 부터 libSystem 에 있다(최소 지원 11.0). 비공개 선언이라 헤더가 없어 직접 선언한다
- A-2: 앱에 딸리지 않은 일반 프로세스는 App Nap 대상이 아니다(CLI 로 띄운 서버가 같은 조건에서 멈추지 않았다)

## 2. 요구 (Requirements)

**FR-NAP-1** — `otter_shared_platform::Process::spawn_detached(cmd, out)` 는 `cmd` 를 새 세션의 백그라운드 프로세스로 띄우고 pid 를 돌려준다. 표준 입력은 `/dev/null`, 표준 출력·오류는 `out`(없으면 `/dev/null`)이다. 인자·환경 변경·작업 폴더는 `cmd` 의 것이다.

**FR-NAP-2** — macOS 는 `posix_spawn` 에 새 세션(`POSIX_SPAWN_SETSID`)과 책임 포기를 준다. 신호 마스크는 비우고 SIGPIPE 는 기본 처리로 되돌린다(Rust `Command` 와 같다). 다른 unix 는 지금처럼 `setsid` 뒤 exec 하고, Windows 는 지금의 `detach` 다.

**FR-NAP-3** — 부모가 열린 파일 수 soft 를 올렸으면(`raise_nofile_limit`) 자식은 시작 때의 soft 로 돌아간다. macOS 경로는 자식 안에서 코드를 돌릴 수 없으므로 `/bin/sh -c 'ulimit -S -n "$0" && exec "$@"'` 를 거친다 — `exec` 하므로 pid 가 같다.

**FR-NAP-4** — 서버 분리 기동(`start`, `verify` 의 격리 인스턴스), 데몬 기동(`start_daemon`), 재시작 대리(`hand_off_restart`)는 FR-NAP-1 을 쓴다. GUI 의 `시작`(기본, "GUI 안에서 실행" 꺼짐)은 `otterminal start` 를 실행하므로 CLI 와 같은 경로다.

**NFR-NAP-1** — 호출부에 OS 이름이 나타나지 않는다(CROSS_PLATFORM_SRS FR-XPL-5).

## 3. 검증 (Verification)
| TC | 요구 | 방법 |
|---|---|---|
| TC-NAP-1 | FR-NAP-1·2 | unit: 띄운 자식은 새 세션의 리더다. macOS 에서는 책임 프로세스가 자기 자신이다. 환경 변경이 자식에 닿고 출력이 `out` 파일로 간다 |
| TC-NAP-1a | FR-NAP-4 | 기존 시험(`server_cmd_carries_no_bind_env`·데몬 명령 시험)이 그대로 통과한다 |
| TC-NAP-2 | FR-NAP-2 | 수동: GUI 앱으로 서버를 띄우고 화면을 잠근 뒤 15분 동안 원격에서 접속이 유지된다. 사용자가 다음에 GUI 로 쓸 때 확인한다 |

## 4. 리스크
| 리스크 | 등급 | 대응 |
|---|---|---|
| 원인이 App Nap 이 아닐 수 있다(직접 기록 없음) | MEDIUM | TC-NAP-2 로 확인. 다시 멈추면 감시 스크립트(30초마다 `/api/ping`·프로세스 상태)로 재조사 |
| 비공개 선언이 앞으로의 macOS 에서 사라질 수 있다 | LOW | Chromium·LLDB 가 같은 방식을 쓴다. 사라지면 링크 단계에서 드러난다 |

## 5. 이전 동작 / 새 동작 / 이유
| 이전 | 새 | 이유 |
|---|---|---|
| GUI 앱이 띄운 서버·데몬은 `setsid` 만 해 `Otterminal.app` 의 책임 아래에 남았다 | 서버·데몬·재시작 대리는 책임을 포기한 독립 백그라운드 프로세스로 뜬다. GUI·CLI 가 같다 | 화면 잠금 뒤 GUI 로 띄운 서버가 얼었다(§1.4) |
