# SRS: OTP 도우미 — Linux·Windows 이식 — IEEE 29148

> **문서 상태**: 초안
> **작성**: 2026-11-29
> **짝 문서**: [`GUI_APP_SRS`](./GUI_APP_SRS.md) — GUI 의 설치·제거 단추(FR-GUI-60~66)가 이 문서의 설치 인터페이스를 쓴다.
> **개정하는 요구**: [`PEER_CHAT_SRS`](./PEER_CHAT_SRS.md) FR-PCH-72·73·79 (§3.1)

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)

`otterminal otp` 도우미는 채팅의 강제 삭제·강퇴를 사람만 하게 만드는 관리자 권한 프로세스다. 지금은 macOS 에서만 동작한다(FR-PCH-79). `privhelper` 가 macOS 가 아니면 `"도우미는 아직 macOS 만 된다"` 를 내고 끝난다.

GUI 인터뷰(`GUI_APP_SRS` I-6·I-7)에서 사용자는 GUI 의 설치 단추가 OS 를 가리지 않고 관리자 암호 창을 띄우게 하고, 그 뒤에서 도우미가 Linux·Windows 에서도 동작하게 하기로 했다. 이 문서는 그 이식을 정의한다.

### 1.2 범위 (Scope)

**포함**

| 묶음 | 내용 |
|---|---|
| **I** 설치자 | 설치한 사용자를 `SUDO_UID` 없이도 알아내는 인자와 규칙 (세 OS) |
| **L** Linux | systemd system unit, `SO_PEERCRED`, 파일 자리 |
| **W** Windows | Windows 서비스(SCM), AF_UNIX 접속자의 SID 확인, ACL, 자기 콘솔 창 표시 |
| **S** 비밀 파일 | 설치자 식별자를 OS 별로 담는다. macOS 의 기존 파일과 호환된다 |
| **D** 데몬 쪽 | 데몬이 OS 별 도우미 소켓 자리로 붙는다 |

**미포함**: §6 비목표.

### 1.3 정의 (Definitions)

| 용어 | 정의 |
|---|---|
| **도우미** | `otterminal otp run` 으로 도는 관리자 권한 프로세스. TOTP 를 확인하고 사람 명령에 서명한다 |
| **설치자** | 도우미를 설치한 보통 사용자. 도우미 소켓에는 이 사용자만 붙는다 |
| **설치자 식별자** | unix 는 uid(정수), Windows 는 사용자 SID 문자열(`S-1-5-21-…`) |
| **감독자** | 도우미를 띄우고 죽으면 다시 띄우는 OS 기능. macOS launchd, Linux systemd, Windows SCM |
| **도우미 소켓** | 데몬이 도우미에 붙는 AF_UNIX 소켓 |

### 1.4 참조 (References)

- `rust/crates/ctl/privhelper/src/{lib,sys,secret,server}.rs`
- `rust/crates/shared/humancmd/src/lib.rs` — `SOCKET_PATH`
- `rust/crates/daemon/boot/src/edge.rs` — `watch_helper`
- `rust/crates/shared/platform/src/ipc/sys_windows.rs` — Windows AF_UNIX
- `docs/internal/PEER_CHAT_SRS.md` §3.12·§3.12a

### 1.5 확정된 결정

| # | 물음 | 답 |
|---|---|---|
| **I-1** | Linux·Windows 도우미를 이번에 이식하는가 | **이식한다** (`GUI_APP_SRS` I-7) |
| **I-2** | Windows 설치 때 TOTP 비밀·복구 코드를 어디에 보이는가 | **권한을 올린 설치 프로세스의 자기 콘솔 창** (`GUI_APP_SRS` I-8) |

---

## 2. 전반 기술 (Overall Description)

### 2.1 지금 구조 (macOS)

| 단계 | macOS 구현 |
|---|---|
| 권한 확인 | `geteuid()==0`, 설치자는 `SUDO_UID`·`SUDO_USER` |
| 비밀 파일 | `/Library/Application Support/com.otterminal.helper/secret.json` (0700/0600) |
| 프로그램 | `/Library/PrivilegedHelperTools/com.otterminal.helper` 로 복사 |
| 감독자 | LaunchDaemon plist + `launchctl bootstrap system` |
| 소켓 | `/var/run/com.otterminal.helper.sock`, 주인을 설치자로 바꾼다 |
| 접속자 확인 | `LOCAL_PEERCRED` 의 uid 가 비밀 파일의 uid 와 같은가 |
| 경고 | 설치자의 sudo 에 `NOPASSWD` 가 있으면 경고 |

설치 순서는 §3.12a R-1·R-8 이 정했다: 비밀 확인 → (처음이면) 비밀 생성·저장·표시 → 프로그램 복사 → 감독자 등록 → 경고. 이 순서는 세 OS 에서 같다.

### 2.2 제약

- **C-1** macOS 의 동작·파일 자리·비밀 파일 형식은 바꾸지 않는다. 이미 설치한 macOS 도우미는 재설치 없이 그대로 돈다.
- **C-2** 서명 와이어(`humancmd` 프레임·본문·서명)는 바꾸지 않는다. 다른 노드와의 호환이 깨지지 않는다.
- **C-3** `unsafe` 는 RUST_PORT_SRS C-RSP-4 범위(OS 호출 래퍼)에서만 쓴다. Windows 호출은 `windows-sys` 로 한다. 새 외부 crate 를 들이지 않는다.
- **C-4** 설치 단계의 바깥 동작(복사·감독자 등록·소유권)은 지금처럼 주입 가능한 함수로 두어 시험한다.

---

## 3. 요구사항 (Specific Requirements)

### 3.1 기존 요구 개정

| ID | 개정 |
|---|---|
| FR-PCH-72 (개정) | 도우미는 관리자 권한으로 돈다. 감독자는 macOS LaunchDaemon, Linux systemd system unit, Windows 서비스다. 설치·제거는 관리자 권한의 `otterminal otp install`·`uninstall` 이다. |
| FR-PCH-73 (개정) | 접속자 확인은 macOS `LOCAL_PEERCRED`, Linux `SO_PEERCRED`, Windows `SIO_AF_UNIX_GETPEERPID` → 프로세스 토큰 SID 로 한다. |
| FR-PCH-79 (개정) | OS 연동은 macOS·Linux·Windows 에서 된다. Linux 는 systemd 가 있어야 한다. |

### 3.2 설치자 (묶음 I)

| ID | 요구 | 등급 |
|---|---|---|
| FR-OHP-1 | `otp install`·`uninstall` 에 `--for-uid <n>`(unix)·`--for-sid <SID>`(Windows) 인자를 더한다. 관리자 권한 프로세스만 이 인자를 쓸 수 있다 — 권한 확인을 먼저 한다. | 필수 |
| FR-OHP-2 | unix 의 설치자 uid 는 다음 순서로 정한다: `--for-uid` → `SUDO_UID` → `PKEXEC_UID`. 셋 다 없거나 0 이면 "보통 사용자로 sudo·pkexec 를 거쳐 실행하거나 --for-uid 를 준다" 오류다. 설치자 이름은 uid 로 OS 사용자 DB 에서 찾는다(`getpwuid`). 찾지 못하면 uid 숫자를 이름으로 쓴다. | 필수 |
| FR-OHP-3 | Windows 의 설치자 SID 는 `--for-sid` → 지금 프로세스 토큰의 사용자 SID 순서다. `--for-sid` 는 `S-1-` 로 시작하는 올바른 SID 여야 한다(`ConvertStringSidToSidW` 로 확인). 설치자 이름은 `LookupAccountSidW` 로 `DOMAIN\\user` 를 얻는다. | 필수 |
| FR-OHP-4 | 비밀 파일에 이미 다른 설치자가 있으면 지금처럼 "다른 사용자로 등록되어 있다 — uninstall 뒤 다시 설치한다" 로 멈춘다. 비교는 OS 별 설치자 식별자로 한다. | 필수 |
| FR-OHP-5 | `install`·`uninstall` 에 `--hold` 인자를 더한다. 주면 결과(성공·실패)를 다 낸 뒤 "Enter 를 누르면 창을 닫습니다" 를 내고 표준 입력의 한 줄을 기다린다. GUI 가 Windows 에서 넘긴다(FR-OHP-33). | 필수 |
| FR-OHP-6 | `otp` 의 사용법(`USAGE`)을 세 OS 기준으로 고친다. "지금은 macOS 만 된다" 를 지우고 OS 별 실행 방법(sudo·pkexec·관리자 터미널)과 새 인자를 적는다. | 필수 |

### 3.3 비밀 파일 (묶음 S)

| ID | 요구 | 등급 |
|---|---|---|
| FR-OHP-10 | `Secret` 에 `sid`(문자열) 필드를 더한다. 비어 있으면 JSON 에 쓰지 않는다. unix 는 지금처럼 `uid` 를 쓰고 `sid` 를 비운다. Windows 는 `sid` 를 쓰고 `uid` 를 -1 로 둔다. | 필수 |
| FR-OHP-11 | macOS 에서 이미 만든 비밀 파일(`sid` 없음)을 읽고 쓴 바이트가 지금과 같다(기존 시험 `secret_file_bytes` 유지). | 필수 |
| FR-OHP-12 | 비밀 파일 자리는 OS 별 상수다. Linux: `/var/lib/otterminal-helper/secret.json`(폴더 0700, 파일 0600, root). Windows: `%ProgramData%\\Otterminal Helper\\secret.json`, 폴더 DACL 은 SYSTEM·Administrators 만 모든 권한이고 상속을 끊는다. | 필수 |

### 3.4 Linux (묶음 L)

| ID | 요구 | 등급 |
|---|---|---|
| FR-OHP-20 | 프로그램은 `/usr/local/libexec/otterminal-helper`(폴더 0755, 파일 0755, root)로 복사한다. | 필수 |
| FR-OHP-21 | 감독자 정의는 `/etc/systemd/system/otterminal-helper.service`(0644)다. `ExecStart=<프로그램> otp run`, `Restart=always`, `User=root`, `[Install] WantedBy=multi-user.target`. 등록은 `systemctl daemon-reload` 뒤 `systemctl enable --now otterminal-helper.service` 이다. 실패하면 systemctl 의 출력과 종료 상태를 오류로 낸다. | 필수 |
| FR-OHP-22 | `systemctl` 이 없거나 systemd 가 PID 1 이 아니면(`/run/systemd/system` 이 없음) 비밀을 만들기 **전에** "systemd 가 필요합니다 (WSL 은 /etc/wsl.conf 의 [boot] systemd=true)" 로 멈춘다. | 필수 |
| FR-OHP-23 | 도우미 소켓은 `/run/com.otterminal.helper.sock` 이다. 주인을 설치자로 바꾸고 0600 으로 둔다. | 필수 |
| FR-OHP-24 | 접속자 uid 는 `SO_PEERCRED` 로 읽는다. | 필수 |
| FR-OHP-25 | 제거는 `systemctl disable --now` 뒤 unit·프로그램·소켓·비밀 폴더를 지운다. 없는 것은 건너뛴다. 끝에 `systemctl daemon-reload` 를 부른다. | 필수 |
| FR-OHP-26 | `NOPASSWD` 경고는 macOS 와 같다(`sudo -l -U <설치자>`). | 필수 |

### 3.5 Windows (묶음 W)

| ID | 요구 | 등급 |
|---|---|---|
| FR-OHP-30 | 권한 확인은 지금 토큰이 관리자 권한으로 올라가 있는가(`TokenElevation`)다. 아니면 "관리자 권한으로 실행한다" 오류다. | 필수 |
| FR-OHP-31 | 프로그램은 `%ProgramFiles%\\Otterminal Helper\\otterminal-helper.exe` 로 복사한다. 이미 있고 서비스가 돌고 있으면 먼저 서비스를 멈춘다(정지 대기 시간은 상수). | 필수 |
| FR-OHP-32 | 감독자는 서비스 `OtterminalHelper`(표시 이름 `Otterminal Helper`)다. 자동 시작, LocalSystem, 실패하면 다시 시작(`ChangeServiceConfig2W` 의 실패 동작). 실행 줄은 `"<프로그램>" otp run` 이다. 이미 있으면 설정을 고치고 다시 시작한다. | 필수 |
| FR-OHP-33 | `otp run` 은 SCM 아래에서 서비스 진입점(`StartServiceCtrlDispatcherW`)으로 돈다. 정지 요청을 받으면 리스너를 닫고 `SERVICE_STOPPED` 를 보고한다. SCM 밖에서 직접 부르면 지금처럼 앞에서 돈다(진단용). | 필수 |
| FR-OHP-34 | 도우미 소켓은 `%ProgramData%\\Otterminal Helper\\helper.sock` 이다. 만든 뒤 소켓 파일의 DACL 을 SYSTEM 모든 권한, 설치자 SID 읽기·쓰기로 두고 상속을 끊는다. | 필수 |
| FR-OHP-35 | 접속자 확인은 `WSAIoctl(SIO_AF_UNIX_GETPEERPID)` 로 PID 를 얻고, `OpenProcess` → `OpenProcessToken` → `TokenUser` 로 SID 를 얻어 설치자 SID 와 비교한다. 어느 단계든 실패하면 끊는다. | 필수 |
| FR-OHP-36 | 실행 파일이 GUI subsystem 이어서 콘솔이 없으면, `install`·`uninstall` 은 시작할 때 `AllocConsole` 로 자기 콘솔 창을 만들고 표준 입출력을 그 창으로 연다. TOTP 비밀·복구 코드는 이 창에만 나온다(I-2). | 필수 |
| FR-OHP-37 | 제거는 서비스를 멈추고 지운 뒤 프로그램·소켓·비밀 폴더를 지운다. 없는 것은 건너뛴다. | 필수 |
| FR-OHP-38 | `NOPASSWD` 경고의 Windows 대응: UAC 가 꺼져 있거나(`EnableLUA=0`) 관리자 승인 창이 묻지 않게 되어 있으면(`ConsentPromptBehaviorAdmin=0`) "UAC 가 묻지 않게 되어 있다. 에이전트가 암호 없이 관리자 권한을 얻으면 도우미를 지킬 수 없다" 경고를 낸다. | 필수 |

### 3.6 데몬 쪽 (묶음 D)

| ID | 요구 | 등급 |
|---|---|---|
| FR-OHP-40 | `humancmd::SOCKET_PATH` 상수를 OS 별 값을 돌려주는 함수 `socket_path()` 로 바꾼다. macOS 값은 그대로다. Windows 값은 `%ProgramData%` 를 환경에서 읽고, 없으면 `C:\\ProgramData` 다. | 필수 |
| FR-OHP-41 | `privhelper::SUPPORTED` 는 macOS·Linux·Windows 에서 true 다. GUI(FR-GUI-66)와 `main` 이 이 값을 본다. | 필수 |

### 3.7 비기능 요구

| ID | 요구 | 등급 |
|---|---|---|
| NFR-OHP-1 | 설치 단계 순서(§2.1)와 실패 시 상태는 세 OS 에서 같다. 비밀은 저장 직후, 감독자 등록 전에 보인다(R-1). | 필수 |
| NFR-OHP-2 | 비밀 파일·프로그램·감독자 정의·소켓은 관리자만 고칠 수 있는 자리에 있다. 설치자는 소켓에 읽기·쓰기만 할 수 있다. | 필수 |

---

## 4. 검증 (Verification)

### 4.1 자동 시험 (호스트에서 도는 것)

| TC | 대상 | 확인 |
|---|---|---|
| TC-OHP-1 | FR-OHP-1·2 | 인자 해석: `--for-uid`·`--hold`. uid 결정 순서와 오류(없음·0·숫자 아님). 권한 없이 `--for-uid` → 권한 오류가 먼저 |
| TC-OHP-2 | FR-OHP-3 | SID 형식 검사(문자열 규칙 부분은 OS 무관 순수 함수) |
| TC-OHP-3 | FR-OHP-4·10·11 | 비밀 파일: uid 판, sid 판 왕복. macOS 바이트 그대로. 다른 설치자 거절 |
| TC-OHP-4 | FR-OHP-5 | `--hold` 면 결과 뒤 한 줄을 읽는다(입력 주입) |
| TC-OHP-5 | FR-OHP-21 | unit 파일 내용 고정 |
| TC-OHP-6 | FR-OHP-22 | systemd 없음 → 비밀을 만들기 전에 멈춘다(단계 주입) |
| TC-OHP-7 | FR-OHP-20·21·25 | Linux 설치·제거 단계 순서(경로·바깥 동작 주입, 기존 `install_with` 방식) |
| TC-OHP-8 | FR-OHP-31·32·37 | Windows 설치·제거 단계 순서(서비스 동작 주입) |
| TC-OHP-9 | FR-OHP-40 | `socket_path()` 의 OS 별 값과 `ProgramData` 대체 |
| TC-OHP-10 | FR-OHP-24 | (Linux 에서만) 실제 소켓 쌍에서 `SO_PEERCRED` uid 가 자기 uid 다 |
| TC-OHP-11 | FR-OHP-35 | (Windows 에서만) 실제 AF_UNIX 연결에서 접속자 SID 가 자기 SID 다 |
| TC-OHP-12 | FR-OHP-6 | `USAGE` 에 "macOS 만" 이 없고 새 인자가 있다 |

- macOS 호스트에서 Linux·Windows 코드는 `scripts/check-cross.sh` 로 컴파일·clippy 를 확인한다. TC-OHP-10·11 은 CI 의 해당 OS 러너에서 돈다.

### 4.2 수동 점검표

| OS | 확인 |
|---|---|
| Linux (systemd) | GUI 설치 → pkexec 창 → 출력 패널에 비밀 → `systemctl status otterminal-helper` active → `otterminal otp status` 가 공개키를 보인다 → 채팅 강제 삭제가 OTP 로 된다 → 제거 뒤 파일이 없다 |
| Linux (WSL, systemd 꺼짐) | 설치가 비밀을 만들기 전에 systemd 안내로 멈춘다 |
| Windows | GUI 설치 → UAC 창 → 새 콘솔 창에 비밀, Enter 로 닫힘 → `sc query OtterminalHelper` RUNNING → `otp status` → 다른 사용자 계정에서 소켓에 붙으면 끊긴다 → 제거 |
| macOS | GUI 설치 → 관리자 암호 창 → 출력 패널에 비밀 → 기존 sudo 설치와 같은 결과 |

---

## 5. 결정 (Decisions)

**D-OHP-1: 설치자는 인자로도 받는다.**
`osascript`·UAC 로 올린 프로세스에는 `SUDO_UID` 가 없다. 관리자 암호를 넣은 사람이 넘긴 값이므로, 관리자 권한 확인 뒤의 인자를 믿어도 경계가 낮아지지 않는다.

**D-OHP-2: Windows 도 AF_UNIX 를 쓴다.**
데몬과 서버가 이미 Windows AF_UNIX(1809+)를 쓴다. named pipe 로 바꾸면 `humancmd` 클라이언트와 `IpcListener` 를 OS 별로 둘씩 두어야 한다. 접속자 확인은 `SIO_AF_UNIX_GETPEERPID` 로 된다.

**D-OHP-3: Windows 비밀 파일은 uid 대신 SID 를 담는다.**
Windows 사용자에는 uid 가 없다. 새 필드를 더하고 비어 있으면 쓰지 않으므로, macOS 비밀 파일은 바이트 그대로다(C-1).

**D-OHP-4: Linux 감독자는 systemd 만 지원한다.**
지원 배포판 대부분이 systemd 다. OpenRC·runit 은 쓰는 사람이 적고 시험할 자리가 없다. systemd 가 없으면 비밀을 만들기 전에 멈추므로 반쯤 설치된 상태가 남지 않는다.

---

## 6. 비목표 (Non-Goals)

- systemd 가 아닌 Linux 감독자(OpenRC·runit·SysV).
- Windows 의 named pipe 전환.
- QR 코드 등록(FR-PCH-76 그대로).
- 서명 와이어·잠금 규칙의 변경.

---

## 7. 리스크 (Risks)

| # | 리스크 | 등급 | 대응 |
|---|---|---|---|
| R-1 | Windows AF_UNIX 소켓 파일의 DACL 이 connect 권한을 기대대로 막지 않을 수 있다 | **HIGH** | 접속자 SID 확인(FR-OHP-35)이 두 번째 벽이다. 수동 점검표에 다른 계정 접속 거절을 넣는다 |
| R-2 | 이 작업 환경(macOS)에서는 Linux·Windows 의 실제 설치를 돌릴 수 없다 | **HIGH** | 단계 주입 시험과 교차 컴파일로 덮고, 실제 확인은 CI 러너와 수동 점검표로 한다. 결과 보고에 "실기기 미확인" 을 분명히 적는다 |
| R-3 | Windows 서비스 진입점은 SCM 의 시간 제한(30초) 안에 `SERVICE_RUNNING` 을 보고해야 한다 | MEDIUM | 비밀 읽기·리스너 열기 전에 `START_PENDING`, 연 뒤 `RUNNING` 을 보고한다 |
| R-4 | `pkexec` 는 환경을 지운다 | LOW | 설치자는 `PKEXEC_UID`·`--for-uid` 로 받고, 다른 환경 변수에 기대지 않는다 |

---

## 8. 변경 기록

| 날짜 | 내용 |
|---|---|
| 2026-11-29 | 초안 |
