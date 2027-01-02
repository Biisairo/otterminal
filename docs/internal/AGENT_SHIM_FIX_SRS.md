# SRS: 에이전트와 gh 의 shim 고침 — 자기 업데이트·없는 명령·로컬 명령·관리 명령 — IEEE 29148

> **문서 상태**: 승인·구현중
> **남은 것**: PowerShell 훅의 확인(V-ASH-3, push 뒤의 Windows CI)
>
> 승인: 사용자(2027-01-02). 물음 "새 세션으로 넘겨서 네 가지를 모두 고치고, 이미 커밋한 연결 끊김 수정과 함께 v2.3.3으로 릴리즈하게 할까요?" 에 "응"

- 접수: 2027-01-02. `omp update` 가 `Refusing to replace …/otterminal` 로 실패한다는 보고에서 시작해 shim 전부를 점검했다
- 고치는 조항: `CLAUDE_ACCOUNTS_SRS` FR-CAC-83, `AGENT_PARITY_SRS` FR-AGP-1~7, `GIT_ACCOUNTS_SRS` FR-GAC-82·83
- 요구사항 ID 접두어: `FR-ASH-` · `NFR-ASH-` · `D-ASH-` · `V-ASH-`

## 1. 개요

### 1.1 목적

탭에서 `claude`·`codex`·`omp`·`pi`·`gh` 를 부르면 shim 이 먼저 돈다. shim 이 끼어들 까닭이 없는 실행을 방해하지 않게 한다.

### 1.2 용어

| 용어 | 뜻 |
|---|---|
| shim | `<home>/bin/agent-shims` 아래에 명령과 같은 이름으로 둔 otterminal 실행 파일 |
| 진짜 명령 | PATH 에서 shim 폴더를 뺀 나머지에서 처음 찾은 같은 이름의 실행 파일 |
| 명령별 폴더 | `<home>/bin/agent-shims/by-command/<명령>/`. 그 명령의 shim 하나만 든다 |
| 주입 | shim 이 붙이는 훅, 플러그인, 메모리, 채팅 도구의 인자 |

## 2. 지금 상태 (소스와 실행으로 확인한 사실)

1. omp 의 updater(`pi-coding-agent/src/cli/update-cli.ts:1019`)는 바꿀 파일을 `$which("omp")` 로 찾는다. 탭의 PATH 맨 앞에 shim 폴더가 있어 shim 을 집는다.
2. codex 와 pi 가 없는 PC 에서도 `command -v codex` 는 shim 의 경로를 낸다. 실행하면 127 이다. omp 는 `$which("gh")` 로 gh 가 있는지 판단한다.
3. 탭마다 PATH 가 다를 수 있다(nvm, direnv). shim 폴더는 모든 탭이 함께 쓴다.
4. otterminal 을 업데이트해도 열린 탭은 그대로 산다. 그 셸은 옛 훅 함수를 들고 있어 `<home>/bin/agent-shims` 를 PATH 맨 앞에 둔다.
5. 계정은 있고 토큰이 없으면 `gh completion`·`config`·`alias`·`extension list` 도 거절된다. 이 명령들은 GitHub 에 로그인하지 않는다(gh 2.108.0).
6. `claude update`·`doctor`·`install`·`--version` 에도 주입 인자를 붙이고 계정을 서버에 묻는다. 서버가 오류로 답하면 실행하지 않는다.

## 3. 기능 요구사항

### 3.1 자기 업데이트

- **FR-ASH-1** 첫 인자가 `update`·`upgrade`·`install` 이면 shim 은 진짜 명령에 넘기는 PATH 에서 shim 폴더와 그 아래의 폴더를 모두 빼야 한다(shall). 나머지 폴더의 차례는 그대로다. claude, codex, omp, pi 에 함께 적용한다.
- **FR-ASH-2** 그 밖의 실행에는 PATH 를 받은 그대로 넘겨야 한다(shall). 에이전트가 띄운 에이전트에도 주입이 필요하다.

### 3.2 없는 명령

- **FR-ASH-10** 설치는 shim 마다 명령별 폴더를 만들어야 한다(shall). `agent-shims/` 바로 아래의 shim 도 그대로 둔다. 업데이트 전에 열린 탭이 쓴다(2절 4번).
- **FR-ASH-11** 셸 훅(zsh, bash, PowerShell)은 프롬프트마다, 그 셸의 PATH 에 진짜 명령이 있는 명령별 폴더만 PATH 맨 앞에 두어야 한다(shall). `agent-shims/` 자체는 PATH 에서 뺀다.
- **FR-ASH-12** 명령을 새로 설치하면 다음 프롬프트부터 shim 이 돌고, 지우면 다음 프롬프트부터 shim 도 보이지 않아야 한다(shall).
- **FR-ASH-13** 진짜 명령을 찾거나 에이전트가 설치됐는지 볼 때 `agent-shims/` 와 그 아래의 폴더를 모두 빼야 한다(shall).
- **NFR-ASH-1** 훅은 프롬프트마다 다른 프로그램을 띄우지 않아야 하고(shall not), 사용자 PATH 의 차례를 바꾸지 않아야 한다(shall not). zsh 와 bash 는 빈 칸도 그대로 둔다. PowerShell 은 전처럼 빈 칸을 뺀다.

### 3.3 gh 의 로컬 명령

- **FR-ASH-20** `gh alias`·`completion`·`config`·`licenses` 와 `gh extension`(`extensions`·`ext`)의 `list`·`ls`·`remove`·`uninstall` 은 토큰을 넣지 않고 그대로 실행해야 한다(shall). FR-GAC-83 의 목록에 더한다.
- **FR-ASH-21** 토큰이 없어 거절할 때 토큰을 넣는 자리(설정 ▸ Git ▸ 편집 ▸ 더 보기)를 함께 알려야 한다(shall).

### 3.4 claude 의 관리 명령

- **FR-ASH-30** 첫 인자가 `update`·`upgrade`·`install`·`doctor`·`--version`·`-v`·`--help`·`-h` 이면 주입하지 않고 계정도 묻지 않아야 한다(shall).
- **FR-ASH-31** 첫 인자가 `mcp`·`auth`·`plugin`·`plugins`·`setup-token` 이면 주입하지 않되 계정은 지금처럼 적용해야 한다(shall). 이 명령들은 `CLAUDE_CONFIG_DIR` 의 내용을 읽거나 고친다.
- **FR-ASH-32** 그 밖의 실행은 바꾸지 않아야 한다(shall not).

## 4. 결정

| ID | 결정 | 근거 |
|---|---|---|
| D-ASH-1 | 명령이 있는지는 서버가 아니라 그 탭의 셸 훅이 프롬프트마다 본다 | 서버가 아는 PATH 와 탭의 PATH 가 다를 수 있다. 서버가 shim 을 지우면 다른 탭에서는 계정 지정과 주입이 말없이 빠진다(D-CAC-25 에 어긋난다) |
| D-ASH-2 | 명령마다 폴더를 나누고 파일은 늘 모두 둔다 | PATH 는 폴더 단위라 한 폴더에 모으면 탭마다 다르게 보일 수 없다. 파일을 만들고 지우지 않으므로 탭끼리 다투지 않는다 |
| D-ASH-3 | `agent-shims/` 바로 아래의 shim 을 남긴다 | 업데이트 전에 열린 탭에서 주입과 계정 지정이 사라지지 않게 한다. 그 탭에서는 새로 열 때까지 전처럼 보인다 |
| D-ASH-4 | 등록한 계정의 토큰만 쓴다는 FR-GAC-82 는 그대로 둔다 | 사용자 결정(2027-01-01) |
| D-ASH-5 | claude 의 `agents`·`attach`·`respawn` 등은 바꾸지 않는다 | 대화를 띄우거나 잇는 명령이라 주입이 필요할 수 있다 |

## 5. 바뀌는 동작

| 대상 | 이전 | 새 동작 | 이유 |
|---|---|---|---|
| `omp update` 등 | 자식의 PATH 에 shim 이 있다 | 없다 | updater 가 shim 을 바꾸려다 실패한다 |
| 설치하지 않은 명령 | `command -v` 가 shim 을 내고 실행하면 shim 이 127 로 끝난다 | 셸이 없는 명령이라고 답한다 | 다른 프로그램이 있다고 잘못 안다 |
| `gh completion` 등 | 토큰이 없으면 거절 | 그대로 실행 | 로그인이 필요 없다 |
| `claude update` 등 | 주입하고 계정을 묻는다 | 그대로 실행 | 서버나 계정의 오류가 업데이트를 막는다 |
| `claude mcp` 등 | 주입하고 계정을 적용한다 | 계정만 적용 | 대화를 열지 않아 주입할 것이 없다 |

## 6. 위험

| 위험 | 등급 | 대응 |
|---|---|---|
| `npm i -g @openai/codex && codex` 처럼 한 줄로 설치하고 실행하면 그 한 번은 shim 을 지나지 않는다 | LOW | 다음 프롬프트부터 지난다 |
| PowerShell 훅을 이 PC 에서 실행해 볼 수 없다 | MEDIUM | Windows CI 에서 확인한다 |
| `claude update` 와 최신 pi 가 PATH 로 자신을 찾는지 모른다 | LOW | 모든 에이전트에 함께 적용하므로 어느 쪽이어도 된다 |

## 7. 비목표

1. 절대 경로로 부른 명령의 주입.
2. gh 자신의 로그인을 쓰는 것.
3. otterminal 이 에이전트를 대신 업데이트하는 것.

## 8. 검증

| ID | 검증 | 수단 |
|---|---|---|
| V-ASH-1 | 네 에이전트의 `update`·`upgrade`·`install` 에서 자식 PATH 에 shim 이 없고 나머지 차례가 같음. 일반 실행과 홈이 없을 때는 그대로 (FR-ASH-1·2) | Rust 단위 |
| V-ASH-2 | 설치가 명령별 폴더와 옛 자리를 모두 만들고, 깨지면 보고함 (FR-ASH-10) | Rust 단위 |
| V-ASH-3 | zsh, bash, PowerShell 훅: 있는 명령만 보임, 설치와 삭제의 반영, 옛 폴더를 물려받은 PATH, 빈 칸과 차례의 보존 (FR-ASH-11·12, NFR-ASH-1) | Rust 통합, 진짜 셸 |
| V-ASH-4 | 명령별 폴더만 있는 PATH 에서는 진짜 명령이 없음 (FR-ASH-13) | Rust 단위 |
| V-ASH-5 | gh 의 로컬 명령, 로그인이 필요한 `extension install`·`search` 의 거절, 거절 문구 (FR-ASH-20·21) | Rust 단위, 가짜 gh |
| V-ASH-6 | claude 의 세 부류, 서버 오류일 때의 실행과 거절 (FR-ASH-30~32) | Rust 단위 |
