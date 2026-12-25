# SRS: 설정에서 판을 확인하고, 업데이트를 설치하고, 서버를 다시 시작한다 — IEEE 29148

> **문서 상태**: 승인·구현완료
> **남은 것**: TC-SSO-8(다음 릴리스 때 OS 마다 사람이 한 번 확인한다)
> **승인**: 2026-12-25 사용자 승인("전부 확인"). Q-1 은 (가)다
>
> **접수**: 2026-12-25. 사용자 요청: "설정에 업데이트 확인 및 설치관련 버튼 기능과 서버 재시작 버튼도 넣자. 그리고 현재 버전 확인도 할 수 있도록 하자. gui 의 업데이트, 서버재시작 기능을 설정에도 넣는거야."
> **개정 대상**: `GUI_SELF_UPDATE_SRS`, `DEV_UPDATE_SRS`, `UPDATE_NOTICE_SRS`. §8 에 적는다

- 요구사항 ID 접두어: `FR-SSO-` · `NFR-SSO-` · `D-SSO-` · `TC-SSO-`

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)

데스크톱 GUI 런처에만 있는 업데이트와 서버 다시 시작을 웹 화면의 설정에서도 할 수 있게 한다. 지금 도는 판도 설정에서 볼 수 있게 한다.

### 1.2 범위 (Scope)

- 포함: 설정의 `Server` 갈래에 현재 판 · 업데이트 확인 · 설치 · 다시 받기 · 서버 다시 시작을 넣는다. 서버에 그 일을 하는 API 를 더한다. GUI 와 CLI 의 설치 코드를 한 벌로 모은다
- 비포함: §6 비목표

### 1.3 정의 (Definitions)

| 용어 | 뜻 |
|---|---|
| 판 | 빌드에 새긴 릴리스 태그. 새기지 않은 빌드는 `dev` 다 |
| 설치본 | 바꿀 파일. macOS 앱은 `.app` 묶음, Linux 의 AppImage 는 `$APPIMAGE` 파일, 그 밖에는 실행 중인 실행 파일이다 |
| 감독자 | `otterminal service install` 이 만든 정의로 서버를 되살리는 launchd · systemd |
| 다시 시작 | 웹 서버만 새 프로세스로 바꾸는 일. 데몬과 열린 터미널은 그대로 둔다 |

### 1.4 참조 (References)

`GUI_SELF_UPDATE_SRS`, `DEV_UPDATE_SRS`, `UPDATE_NOTICE_SRS`, `HOT_REBIND_SRS` FR-HRB-21, `RELOAD_CONTINUITY_SRS`, `SETTINGS_TAB_SRS`

## 2. 현재 상태 (확인한 사실)

- `GET /api/update` 는 `current`(지금 판) · `latest` · `newer` · `link` · `checkedAt` 을 이미 준다. 화면은 배지와 알림 갈래의 토글에만 쓴다
- 확인을 거는 API 가 없다. `Checker::trigger` 는 토글이 꺼져 있으면 나가지 않는다
- 설치는 두 벌이다. GUI 의 `updater.rs`(앱 묶음 · AppImage · Windows exe, 권한 상승 있음)와 CLI 의 `update.rs`(단독 실행 파일, 권한 상승 없음)다. 검증과 교체 함수는 `otter_shared_release::artifact` 를 함께 쓴다
- GUI 의 다시 시작은 `otterminal start` 를 다시 부르는 것이다. `start` 는 포트를 쓰던 서버를 내리고 새 서버를 띄운다. 데몬은 건드리지 않는다
- 포트와 노출은 `server.json` 에 있다. 새 서버는 같은 홈만 알면 같은 자리에 뜬다
- 서버가 다시 뜨면 화면은 스스로 다시 잇고, 판이 다르면 새로 연다(`RELOAD_CONTINUITY_SRS`)
- 포트와 노출을 바꾸는 API 는 루프백에서 온 요청만 받는다(FR-HRB-21)

## 3. 요구사항 (Requirements)

### 3.1 현재 판

- **FR-SSO-1** 설정의 `Server` 갈래는 맨 위에 지금 도는 서버의 판을 보여야 한다(shall). `dev` 면 개발 빌드라고 적는다
- **FR-SSO-2** 판 확인이 없는 서버(503)에서는 업데이트 행을 숨겨야 한다(shall)

### 3.2 업데이트 확인

- **FR-SSO-10** `업데이트 확인` 단추는 자동 확인 토글과 상관없이 최신 릴리스를 한 번 확인해야 한다(shall). 환경변수 `OTTERMINAL_NO_UPDATE_CHECK=1` 이면 나가지 않고, 막혀 있다고 알린다
- **FR-SSO-11** 결과는 다섯 가지로 보여야 한다(shall): 최신이다 · 새 판이 있다 · 개발 빌드라 최신 릴리스로 바꿀 수 있다 · 확인하지 못했다(이유) · 확인하고 있다
- **FR-SSO-12** 확인은 한 번에 하나여야 한다(shall). 진행 중이면 그 결과에 합류한다

### 3.3 설치

- **FR-SSO-20** 새 판이 있거나 판이 `dev` 면 `업데이트 vX` 단추를 켜야 한다(shall). `다시 받기` 는 설치본을 바꿀 수 있으면 늘 켠다
- **FR-SSO-21** 두 단추는 누르면 확인을 한 번 물어야 한다(shall)
- **FR-SSO-22** 주소 · SHA256SUMS 검증 · 교체 · 되돌리기는 GUI 와 같은 함수를 써야 한다(shall). 요청은 판 · 주소 · 경로를 받지 않는다
- **FR-SSO-23** 바꿀 수 없으면 단추를 끄고 이유를 보여야 한다(shall): 빌드 폴더 안의 실행 파일 · 릴리스에 없는 OS 와 아키텍처 · 쓰기 권한이 없는 폴더. 쓰기 권한이 없으면 데스크톱 앱에서 하라고 적는다. 서버는 권한을 올리지 않는다
- **FR-SSO-24** 받는 동안의 상태와 결과는 `update` 토픽으로 모든 화면에 보여야 한다(shall). 설치는 한 번에 하나다. 겹친 요청은 409 다. 설치하는 동안의 다시 시작과 다시 시작하는 동안의 설치도 409 다
- **FR-SSO-25** 설치가 끝나면 "vX 를 설치했다. 다시 시작하면 새 판으로 돈다" 와 `다시 시작` 단추를 보여야 한다(shall). 스스로 다시 시작하지 않는다(D-GUP-6)

### 3.4 다시 시작

- **FR-SSO-30** `서버 다시 시작` 단추는 확인을 물어야 한다(shall). 문구에 열린 터미널은 유지되고 화면이 잠시 끊긴다는 것을 적는다
- **FR-SSO-31** 감독자가 없으면 서버는 새 세션의 대리 프로세스로 설치본의 `start --home <지금 홈>` 을 띄워야 한다(shall). 출력은 `restart.log` 에 남긴다. 실행 파일이 없거나 실행할 수 없으면 500 으로 답하고 지금 서버를 그대로 둔다. 대리는 응답을 보낸 뒤에 띄우므로, 띄우기에 실패하거나 30초가 지나도 이 서버가 살아 있으면 `update` 토픽으로 오류를 알린다
- **FR-SSO-32** 감독자 아래에서는 대리를 띄우지 않고 정상 종료해 감독자가 되살리게 해야 한다(shall). 감독자의 주 프로세스 번호가 자기 번호와 같고 늘 되살리는 설정일 때만 감독자 아래로 본다. 환경변수만으로 정하지 않는다(셸이 물려받는다)
- **FR-SSO-33** 새 서버는 같은 홈 · 포트 · 노출 설정으로 떠야 한다(shall). 데몬과 터미널을 건드리지 않는다
- **FR-SSO-34** 화면은 새 서버에 이어질 때까지 "다시 시작하는 중" 을 보이고, 30초 안에 이어지지 않으면 로그의 자리를 알려야 한다(shall)
- **FR-SSO-35** AppImage 를 바꾼 뒤에는 옛 판의 복사본이 아니라 `$APPIMAGE` 를 실행해야 한다(shall)

### 3.5 누가 할 수 있는가

- **FR-SSO-40** 확인 · 설치 · 다시 시작 요청은 지금의 Host · Origin · 접속 허용 게이트를 지나야 한다(shall). 출발지를 루프백으로 더 좁히지 않는다(D-SSO-5)

### 3.6 비기능 (Non-functional)

- **NFR-SSO-1** 어느 단계에서 실패해도 설치본은 옛 상태이거나 새 상태 둘 중 하나여야 한다(shall, NFR-GUP-2)
- **NFR-SSO-2** 받기와 교체는 다른 요청을 막지 않아야 한다(shall)
- **NFR-SSO-3** 새 주기 작업과 폴링을 만들지 않아야 한다(shall)

### 3.7 systemd 정의

- **FR-SSO-50** `otterminal service install` 이 만드는 systemd 정의는 `KillMode=process` 를 실어야 한다(shall). 서버가 끝나거나 다시 시작해도 데몬과 열린 터미널이 남는다
- **FR-SSO-51** 다시 시작의 한도(`StartLimitIntervalSec` · `StartLimitBurst`)는 `[Unit]` 에 두어야 한다(shall). `[Service]` 의 `StartLimitIntervalSec` 는 systemd 가 무시한다
- **FR-SSO-52** 서버의 단위가 `KillMode=process` 가 아니면 `서버 다시 시작` 단추를 끄고, 터미널이 사라진다는 이유와 `otterminal service install` 로 정의를 다시 만들라는 안내를 보여야 한다(shall). 요청이 와도 서버는 끝나지 않고 거절한다. 단위 안에 있는데 설정을 읽지 못해도 같다
- **FR-SSO-53** 설치 뒤 다시 시작하기 전에 데몬이 죽으면, 서버는 홈에 놓인 데몬 실행 파일로 되살려야 한다(shall). Linux 에서는 바뀐 실행 파일의 자리를 더 읽을 수 없다

### 3.8 AppImage 의 서비스 정의

- **FR-SSO-54** AppImage 로 돌면서 `otterminal service install` 을 하면 정의는 판마다 다른 복사본이 아니라 `$APPIMAGE` 파일을 실행해야 한다(shall). 그래서 AppImage 를 바꾸고 서버를 다시 시작하면 새 판이 뜬다
- **FR-SSO-55** 다음 두 경우에는 정의가 복사본을 실행하고, 업데이트한 뒤 정의를 다시 만들어야 한다는 경고를 stderr 에 내야 한다(shall): `$APPIMAGE` 가 없거나 그 파일이 없다 · AppImage 가 FUSE 없이 풀려서 돈다(`APPIMAGE_EXTRACT_AND_RUN` 이 있거나 `$APPDIR` 의 이름이 `appimage_extracted_` 로 시작한다)
- **FR-SSO-56** systemd 정의의 실행 파일 경로에 공백 · 따옴표 · `\` · `%` 가 있어도 그 파일을 실행해야 한다(shall). 이런 글자가 없으면 정의의 모양은 바뀌지 않는다

## 4. 설계 결정

| # | 결정 | 이유 |
|---|---|---|
| D-SSO-1 | 새 갈래를 만들지 않고 `Server` 갈래에 둔다. 알림 갈래의 자동 확인 토글은 그대로 둔다 | 판과 다시 시작은 서버의 일이다 |
| D-SSO-2 | API 는 `POST /api/update/check` · `POST /api/update/install` · `POST /api/server/restart` 다 | 읽기(`GET /api/update`)는 밖으로 나가지 않는다는 FR-UPD-8 을 지킨다 |
| D-SSO-3 | GUI 의 설치본 판별과 준비 함수를 `shared/release` 로 옮겨 GUI · CLI · 서버가 함께 쓴다 | 규칙을 한 벌만 둔다. 서버는 GUI crate 에 의존할 수 없다(FR-GUI-8) |
| D-SSO-4 | 서버는 권한 상승 창을 띄우지 않는다 | 누른 사람이 그 컴퓨터 앞에 없을 수 있다 |
| D-SSO-5 | 접속이 허용된 모든 기기에서 설치와 다시 시작을 할 수 있다 | 사용자 결정(2026-12-25, Q-1 의 권장안). 그 기기는 이미 터미널로 같은 일을 할 수 있고, 주소가 바뀌지 않는다 |
| D-SSO-6 | systemd 정의에 `KillMode=process` 를 넣는다. 이미 설치된 옛 정의에서는 다시 시작을 끈다 | 사용자 결정(2026-12-25). R-2 의 실측에서 옛 정의는 서버가 끝날 때마다 데몬과 셸을 모두 끝냈다 |
| D-SSO-7 | 서비스 정의는 `$APPIMAGE` 를 직접 실행한다. 풀려서 도는 AppImage 는 복사본을 그대로 쓴다 | 마운트해 도는 런타임은 자기 자리에서 `AppRun` 을 실행하므로 감독자의 주 프로세스가 곧 서버다. 풀어 도는 런타임은 서버를 자식으로 띄우고 기다린다. `KillMode=process` 아래에서는 감독자가 그 부모만 끝내 서버가 남는다 |

## 5. 검증 (Verification)

| TC | 요구 | 방법 |
|---|---|---|
| TC-SSO-1 | FR-SSO-1·2 | JS 단위 · e2e: 판 표시, `dev`, 503 |
| TC-SSO-2 | FR-SSO-10~12 | `updatecheck` 단위: 토글이 꺼져도 한 번 나간다. 환경변수로 막히면 0건. 동시 요청은 1건 |
| TC-SSO-3 | FR-SSO-20~25 | `httpapi` 단위(가짜 설치기) · e2e: 켜짐과 꺼짐, 이유, 409, 끝난 뒤 다시 시작하지 않음 |
| TC-SSO-4 | FR-SSO-22, NFR-SSO-1 | 옮긴 GUI · CLI 시험이 그대로 통과한다. 해시가 틀리면 설치본이 그대로다 |
| TC-SSO-5 | FR-SSO-31~33·35 | 단위: 대리 명령의 인자와 환경. 격리 인스턴스: 다시 시작한 뒤 포트가 같고 셸 pid 가 같다. 띄우기에 실패하면 옛 서버가 답한다 |
| TC-SSO-6 | FR-SSO-34 | e2e: 끊긴 동안의 표시, 다시 이어짐, 30초 초과 |
| TC-SSO-7 | FR-SSO-40 | `httpapi` 단위: 게이트를 지난 요청은 루프백이 아니어도 받고, 지나지 못한 요청은 거절한다 |
| TC-SSO-9 | FR-SSO-50·51 | `ctl/cli` 단위: 정의의 섹션마다 키를 확인한다. Linux 실측은 R-2 에 적었다 |
| TC-SSO-10 | FR-SSO-52 | 단위: `KillMode` 의 값마다 켜짐과 꺼짐, 거절 |
| TC-SSO-11 | FR-SSO-54~56 | `ctl/cli` 단위: AppImage · 자리를 모름 · 풀려서 돎의 `ExecStart` 와 경고, 경로의 글자. Linux 실측은 R-4 에 적는다 |
| TC-SSO-8 | 전체 | 손 확인: 다음 릴리스 때 OS 마다 한 번(사람이 한다) |

## 6. 비목표 (Non-goals)

자동 설치 · 자동 다시 시작 · 데몬 다시 시작(세션이 사라질 수 있다) · 판 고르기 · 되돌리기 · 다른 노드의 업데이트

## 7. 위험 (Risks)

| # | 위험 | 등급 | 대응 |
|---|---|---|---|
| R-1 | 다시 시작한 서버가 뜨지 않으면 원격의 사용자는 고칠 수 없다 | HIGH | 대리를 띄우지 못하면 옛 서버를 내리지 않는다. 확인 창에 적는다 |
| R-2 | systemd 의 기본값(`KillMode=control-group`)은 서버가 끝날 때 같은 단위에서 띄운 데몬도 끝낼 수 있다. 그러면 터미널이 사라진다. **사실이다**(2026-12-25 실측, 아래) | HIGH | FR-SSO-50 · 52, D-SSO-6 |
| R-4 | AppImage 로 돌면서 `service install` 을 하면 정의가 옛 판의 복사본을 가리킨다. 감독자 아래의 다시 시작은 그 복사본을 다시 띄운다. **고쳤다**(2026-12-25). 이미 만든 정의는 AppImage 로 `service install` 을 다시 해야 바뀐다 | MEDIUM | FR-SSO-54~56, D-SSO-7 |
| R-3 | 설치 코드를 옮기다 GUI 의 동작이 바뀐다 | MEDIUM | TC-SSO-4 |

**R-2 의 실측** (2026-12-25, Debian 13 · systemd 257 · user unit, 릴리스 v2.1.1 의 arm64 실행 파일, 일회용 컨테이너)

| 서버를 끝낸 방법 | 옛 정의(`control-group`) | `KillMode=process` |
|---|---|---|
| `SIGTERM` | 데몬이 바뀌고 셸이 사라짐 | 데몬과 셸이 그대로 |
| `SIGKILL` | 데몬이 바뀌고 셸이 사라짐 | 데몬과 셸이 그대로 |
| `systemctl --user restart` | 데몬이 바뀌고 셸이 사라짐 | 데몬과 셸이 그대로 |

늘 실패하는 단위를 45초 돌리면 한도를 `[Service]` 에 둔 것은 13번 다시 시작하고도 계속했다(간격이 기본값 10초였다). `[Unit]` 에 둔 것은 5번 뒤 멎었다.

**R-4 의 실측** (2026-12-25, Debian 13 · systemd user unit · FUSE, 새 코드의 arm64 실행 파일로 만든 AppImage 두 판, 일회용 컨테이너. 파일 이름은 `Otterminal (1).AppImage`)

| 한 일 | 결과 |
|---|---|
| AppImage 로 `service install` | `ExecStart="…/Otterminal (1).AppImage" start --foreground` |
| 서비스 시작 | 감독자의 주 프로세스가 서버이고, 그 판의 복사본이 돈다 |
| AppImage 를 바꾸고 `systemctl --user restart` | 새 판의 복사본이 돈다. 셸은 그대로다 |
| AppImage 를 바꾸고 설정의 다시 시작(`POST /api/server/restart`) | 같다 |
| 서버를 `kill -9` | 되살아난다. 셸은 그대로다 |
| `APPIMAGE_EXTRACT_AND_RUN=1` 로 `service install` | 복사본을 가리키고 경고를 낸다 |

## 8. 다른 문서의 개정 (적용함)

- `GUI_SELF_UPDATE_SRS` · `DEV_UPDATE_SRS`: 설치 함수의 자리와, 웹 설정에서도 설치할 수 있다는 것
- `UPDATE_NOTICE_SRS`: 사람이 거는 확인(FR-SSO-10)

## 9. 사용자 결정 (해소, 2026-12-25: 가)

| # | 물음 | 권장 |
|---|---|---|
| Q-1 | 설치와 다시 시작을 어느 화면에서 할 수 있게 하나. (가) 접속이 허용된 모든 기기 (나) 서버가 도는 컴퓨터의 화면만 | (가). 허용된 기기는 이미 터미널을 쓸 수 있어 같은 일을 명령으로 할 수 있다. 밖에서 휴대폰으로 업데이트하는 것이 GUI 에 없는 쓸모다. 포트 변경과 달리 주소가 바뀌지 않는다 |
