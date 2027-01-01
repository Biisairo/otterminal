# SRS: git 의 여러 계정 — 등록·폴더와 탭별 지정·실행 시점 주입 — IEEE 29148

> **문서 상태**: 승인·구현중
> **남은 것**: 진짜 원격과 진짜 gh 로 확인(V-GAC-9)
>
> 승인: 사용자(2027-01-01). 기본 계정 규칙(D-GAC-5)을 확인하고 gh 를 더했다. 원문: "gh도 지원하자. 그럼 폴더 지정 시 해당 폴더 아래서 진행되는 모든 깃 관련 동작(직접 명령어 입력, 에이전트가 사용, 스크립트 사용, gui 사용 등)이 설정된 계정에 맞게 되어야 하는거야. gh도 별개로 지원하도록 하자"

- 접수: 2027-01-01 사용자 지시. 원문: "외부 파일을 바꾸거나 하는 방식이면 안 되고, 지금의 클로드처럼 런타임으로 주입되는 방식", "otterminal의 터미널 창이나 그 터미널 위의 프로세스(스크립트나 에이전트)에서 깃 명령어를 쓰면 바로 주입", "~/.ssh 에 있는 건 완전 무시가 되고 우리가 관리하는 이름 id email password ssh 만 동작"
- 본보기: `CLAUDE_ACCOUNTS_SRS`(FR-CAC), `AGENT_ACCOUNTS_SRS`(FR-MAC)
- 요구사항 ID 접두어: `FR-GAC-` · `NFR-GAC-` · `D-GAC-` · `V-GAC-`

## 1. 개요

### 1.1 목적

git 계정을 여럿 등록하고 폴더나 탭마다 쓸 계정을 정한다. otterminal 안에서 도는 git 은 그 계정의 이름, 이메일, ID, 비밀번호, SSH 키만 쓰고, gh 는 그 계정의 토큰만 쓴다. 사용자의 `~/.gitconfig` 와 `~/.ssh` 는 고치지 않는다.

### 1.2 범위

| 묶음 | 내용 |
|---|---|
| **R** 등록과 보관 | 계정 등록·수정·삭제, 비밀번호와 SSH 키의 보관 |
| **P** 지정 | 기본 계정, 폴더 연결, 탭 지정 |
| **I** 주입 | 탭의 환경 변수, 관리 설정 파일, SSH 와 비밀번호 도우미, Git 화면 |
| **H** gh | gh shim, gh 토큰 |
| **V** 화면과 명령 | 설정, 폴더·탭 메뉴, `otterctl`, API |

### 1.3 용어

| 용어 | 뜻 |
|---|---|
| git 계정 | 이름, 이메일, ID, 호스트 목록, 비밀번호(선택), SSH 키(선택), gh 토큰(선택)의 묶음 |
| 비밀번호 | HTTPS 로 접속할 때 쓰는 값. GitHub 는 계정 비밀번호를 받지 않으므로 access token 을 넣는다 |
| 기본 계정 | 지정이 없는 곳에서 쓰는 계정. 등록한 계정이 있으면 언제나 하나 있다 |
| 관리 설정 | otterminal 이 `<home>/git-accounts/` 에 만드는 git 설정 파일 |
| 도우미 | git 이 부르는 `otterctl git-ssh` 와 `otterctl git-credential` |

`<home>` 은 `$OTTERMINAL_HOME`(기본 `~/.otterminal`)이다.

## 2. 지금 상태 (시험과 소스로 확인한 사실)

git 2.54.0(Apple Git-157)과 임시 폴더에서 시험했다. 진짜 원격에는 접속하지 않았다.

1. 탭의 셸 환경은 `shared/toolhub/src/env.rs` 의 `tool_env` 가 만든다. 탭에서 띄운 스크립트와 에이전트는 이 환경을 물려받는다.
2. Git 화면의 git 은 `webserver/domain/git/core/src/exec.rs` 의 `env()` 로 환경을 만든다.
3. 환경 변수 `GIT_CONFIG_COUNT`·`GIT_CONFIG_KEY_n`·`GIT_CONFIG_VALUE_n` 로 `include.path` 를 넘기면 git 이 그 파일을 읽는다. 그 안의 `includeIf "gitdir:…"` 도 동작한다.
4. 이렇게 넘긴 값은 `~/.gitconfig` 와 저장소의 `.git/config` 보다 앞선다. 저장소에 적힌 `user.email` 과 `core.sshCommand` 도 덮는다. 사용자가 명령에 직접 준 `git -c` 는 이보다 앞선다.
5. `git` 을 절대 경로로 부르거나 다른 프로그램이 자식으로 띄워도 적용된다. PATH shim 은 이 경우에 건너뛰어진다.
6. 관리 설정을 고치면 이미 열린 탭의 다음 git 명령부터 적용된다.
7. `git config --global` 로 쓰는 값은 그대로 `~/.gitconfig` 에 간다.
8. `credential.helper` 에 빈 값을 먼저 두면 앞의 도우미(키체인 등)를 모두 버린다.
9. `git clone` 은 만들 폴더를 기준으로 계정이 걸린다. 저장소 밖에서 부른 `git ls-remote` 는 `includeIf` 가 걸리지 않고 기본 계정의 설정을 쓴다.
10. 저장소 밖에 만든 worktree 는 원래 저장소의 위치를 따른다.
11. `GIT_AUTHOR_EMAIL` 같은 환경 변수는 설정보다 앞선다.
12. `ssh -F /dev/null -i <키> -o IdentitiesOnly=yes -o IdentityAgent=none -o UserKnownHostsFile=<파일>` 의 유효 설정에는 `~/.ssh` 의 경로가 없다.
13. 원래 저장소가 연결한 폴더 밖에 있고 worktree 만 안에 있으면 `includeIf "gitdir:…"` 가 걸리지 않는다. git 2.54.0 에 worktree 의 위치로 가르는 조건은 없다.
14. gh 는 호스트마다 활성 계정이 하나이고 폴더로 가르지 않는다. 환경 변수 `GH_TOKEN`(github.com, `*.ghe.com`)과 `GH_ENTERPRISE_TOKEN`(그 밖의 호스트)이 저장한 로그인보다 앞선다(gh 공식 문서).
15. gh 가 부르는 인증 git 은 `-c credential.helper=` 로 도우미를 gh 로 바꾼다(gh 소스 `git/client.go`). 그래서 gh 에 넘긴 토큰이 그 git 에도 쓰인다.

## 3. 기능 요구사항

### 3.1 묶음 R — 등록과 보관

- **FR-GAC-1** 계정은 `{id, label, name, email, username, hosts[], color}` 로 저장하고, 비밀번호와 SSH 키가 있는지를 함께 보여야 한다(shall). `label`(계정 이름)과 `email` 은 꼭 있어야 한다. 계정 이름은 화면의 표시와 커밋의 작성자에 함께 쓴다. `name`(커밋 작성자 이름)은 선택이고, 있으면 커밋에만 그 이름을 쓴다. `hosts` 의 기본은 `github.com` 이다.
- **FR-GAC-2** 비밀번호는 macOS 에서 키체인에, 그 밖과 키체인 실패 때는 0600 파일에 두어야 한다(shall).
- **FR-GAC-3** SSH 키는 새로 만들거나(ed25519) 쓰던 비밀키의 내용을 넣을 수 있어야 한다(shall). 화면은 붙여 넣기와 파일 선택을 받고, 서버는 내용만 받아 `<home>/git-accounts/keys/<id>` 에 둔다. 서버는 키 파일의 경로를 받지 않고 `~/.ssh` 를 읽거나 훑지 않는다(shall not). 계정을 등록할 때 함께 넣을 수 있고, 키가 맞지 않으면 계정도 등록하지 않는다.
- **FR-GAC-4** 계정의 공개 키를 보이고 복사할 수 있어야 한다(shall). 사용자가 GitHub 등에 등록할 때 쓴다.
- **FR-GAC-5** 암호가 걸린 SSH 키, 개인 키가 아닌 파일은 까닭을 알리고 거절해야 한다(shall).
- **FR-GAC-6** 계정을 지우면 비밀번호, 키, 그 계정의 폴더 연결과 탭 지정도 지워야 한다(shall). 되살릴 수 없으므로 확인을 받는다.

### 3.2 묶음 P — 지정

- **FR-GAC-20** 쓸 계정은 탭 지정, 가장 가까운 상위 폴더의 연결, 기본 계정의 차례로 정해야 한다(shall). 경로 규칙은 FR-CAC-80 과 같다.
- **FR-GAC-21** 처음 등록한 계정이 기본 계정이 되어야 한다(shall). 기본 계정은 바꿀 수 있고, 지우면 목록의 첫 계정이 기본이 된다.
- **FR-GAC-22** 연결한 폴더 아래의 저장소에서 하는 git 과 gh 의 동작은 모두 그 계정을 따라야 한다(shall). 예외로 worktree 는 만든 위치가 아니라 원래 저장소의 위치로 정한다. 저장소 밖에서 부른 명령은 현재 폴더로 판단한다.
- **FR-GAC-23** 탭 지정은 탭이 닫히면 지워야 한다(shall). FR-CAC-81a 와 같다.
- **FR-GAC-24** 바꾼 지정은 이미 열린 탭에도 다음 git 명령부터 적용되어야 한다(shall).

### 3.3 묶음 I — 주입

- **FR-GAC-40** 호스트에서 도는 모든 탭의 환경에 `include.path` 두 개를 `GIT_CONFIG_*` 로 넣어야 한다(shall). 첫째는 공통 관리 설정, 둘째는 그 탭의 관리 설정이다. 이미 `GIT_CONFIG_COUNT` 가 있으면 그 뒤에 잇고, 같은 항목이 있으면 겹쳐 넣지 않는다.
- **FR-GAC-41** 관리 설정은 계정마다 `user.name`, `user.email`, `core.sshCommand`, `ssh.variant`, 빈 `credential.helper` 와 도우미를 적어야 한다(shall). 폴더 연결은 얕은 폴더부터 적어 깊은 폴더가 이기게 한다. 비밀번호와 키의 내용은 적지 않는다.
- **FR-GAC-42** `git-ssh` 는 그 계정의 키만 쓰고 `~/.ssh` 의 설정, 키, `known_hosts` 와 ssh-agent 를 쓰지 않아야 한다(shall). `known_hosts` 는 `<home>/git-accounts/known_hosts` 를 쓴다.
- **FR-GAC-43** 처음 보는 서버의 호스트 키는 저장하고 접속하며, 저장한 값과 다르면 거절해야 한다(shall).
- **FR-GAC-44** `git-credential` 은 요청한 호스트가 그 계정의 `hosts` 에 있을 때만 ID 와 비밀번호를 주어야 한다(shall). `https` 가 아니면 주지 않는다. git 이 보내는 `store` 와 `erase` 로 저장한 값을 바꾸지 않는다.
- **FR-GAC-45** 계정에 SSH 키가 없는데 SSH 로 접속하면, 다른 키를 쓰지 않고 까닭을 알리며 멈춰야 한다(shall). 비밀번호가 없는 HTTPS 접속은 다른 도우미로 넘어가지 않는다.
- **FR-GAC-46** Git 화면이 부르는 git 에도 FR-GAC-22 로 정한 계정을 적용해야 한다(shall). 탭 지정은 적용되지 않는다.
- **FR-GAC-47** 사용자가 명령이나 환경 변수로 직접 준 값(`git -c`, `GIT_SSH_COMMAND`, `GIT_AUTHOR_*`, `GIT_COMMITTER_*`)은 그대로 두어야 한다(shall). `CLAUDE_CONFIG_DIR` 을 직접 정했을 때와 같은 규칙이다.
- **FR-GAC-48** 서버가 꺼져 있어도 이미 정한 계정으로 동작해야 한다(shall). 도우미는 서버에 묻지 않고 저장소를 직접 읽는다.
- **FR-GAC-49** 도우미는 관리 설정이 알려 준 계정을 써야 한다(shall). 저장소 밖이라 알려 준 계정이 없으면 FR-GAC-20 으로 스스로 정한다.

### 3.4 묶음 H — gh

- **FR-GAC-80** 탭에서 `gh` 를 실행하면 shim 이 FR-GAC-20·22 로 계정을 정하고, 그 실행에만 토큰을 환경 변수로 넘겨야 한다(shall). 계정의 호스트에 `github.com` 이나 `*.ghe.com` 이 있으면 `GH_TOKEN`, 없으면 `GH_ENTERPRISE_TOKEN` 이다. 계정의 호스트에 `github.com` 이 없으면 `GH_HOST` 로 그 호스트를 정한다.
- **FR-GAC-81** 계정에 gh 토큰을 따로 둘 수 있어야 한다(shall). 없으면 그 계정의 비밀번호를 쓴다.
- **FR-GAC-82** 쓸 토큰이 없으면 다른 로그인을 쓰지 않고 까닭을 알리며 멈춰야 한다(shall).
- **FR-GAC-83** `gh auth` 의 `login`·`logout`·`switch`·`refresh`·`setup-git`, `gh help`, `gh version`, `--help`, `--version` 은 토큰을 넣지 않고 그대로 실행해야 한다(shall).
- **FR-GAC-84** 사용자가 `GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN`, `GITHUB_ENTERPRISE_TOKEN`, `GH_CONFIG_DIR` 가운데 하나라도 직접 정했으면 그대로 실행해야 한다(shall).
- **FR-GAC-85** gh 의 설정 파일과 로그인은 읽거나 고치지 않아야 한다(shall not).

### 3.5 묶음 V — 화면과 명령

- **FR-GAC-60** 설정에 `Git 계정` 구역을 두고 등록, 수정, 삭제, 기본 계정, 폴더 연결을 다뤄야 한다(shall). 목록은 계정마다 한 줄이고, 등록과 수정은 대화상자에서 한다. 등록할 때 처음 보이는 칸은 계정 이름, 이메일, 접속 방식과 고른 방식의 칸이고 나머지는 접어 둔다. 접속 방식은 SSH 키와 아이디·비밀번호 둘이며, 고르지 않은 방식의 값은 보내지 않는다. SSH 키를 고르고 비운 채 등록하면 새 키를 만들고 공개 키를 보인다.
- **FR-GAC-61** 탐색기의 폴더와 터미널 탭의 우클릭 메뉴에 `Git 계정…` 을 더해야 한다(shall). 등록한 계정이 없으면 보이지 않는다.
- **FR-GAC-62** `otterctl git-account` 로 같은 일을 할 수 있어야 한다(shall). 비밀번호는 표준 입력으로만 받는다. `which` 는 지금 폴더에서 쓰일 계정과 그 까닭(탭, 폴더, 기본)을 보인다.
- **FR-GAC-63** 서버의 경로는 `/api/git-accounts` 아래에 두어야 한다(shall). 비밀번호와 개인 키는 받기만 하고 돌려주지 않는다.

## 4. 비기능 요구사항

- **NFR-GAC-1** `~/.gitconfig`, `~/.ssh`, 저장소의 `.git/config` 를 쓰지 않아야 한다(shall not).
- **NFR-GAC-2** 비밀번호와 개인 키는 기록, API 응답, 화면, 오류, 명령 인자, 환경 변수에 나가지 않아야 한다(shall not). `git-credential` 이 git 에 주는 표준 출력과, gh 한 번의 실행에 넘기는 환경 변수(FR-GAC-80)만 예외다.
- **NFR-GAC-3** `<home>/git-accounts/` 의 폴더는 0700, 파일은 0600 이고 쓰기는 원자적이어야 한다(shall).
- **NFR-GAC-4** 등록한 계정이 없으면 git 의 동작은 지금과 같아야 한다(shall).
- **NFR-GAC-5** macOS, Linux, Windows 에서 돌아야 한다(shall).
- **NFR-GAC-6** Claude, Codex, pi 계정의 동작과 저장 형식을 바꾸지 않아야 한다(shall not).
- **NFR-GAC-7** 새 화면은 지연 묶음에 두고, 문구는 한국어와 영어로 넣어야 한다(shall).

## 5. 결정

| ID | 결정 | 근거 |
|---|---|---|
| D-GAC-1 | 외부 파일을 고치지 않고 실행 시점에 주입한다 | 사용자 결정(2027-01-01) |
| D-GAC-2 | PATH shim 이 아니라 `GIT_CONFIG_*` 환경 변수로 주입한다 | 스크립트나 에이전트가 `/usr/bin/git` 을 바로 불러도 적용된다(2절 5번). `bash -lc`·`zsh -lc` 는 macOS 에서 `/usr/bin` 을 PATH 앞에 두어 shim 이 비껴가고, 환경 변수는 남는다(시험함) |
| D-GAC-3 | `GIT_CONFIG_GLOBAL` 은 쓰지 않는다 | `git config --global` 이 관리 설정에 쓰게 되고, 저장소의 설정이 계정보다 앞선다 |
| D-GAC-4 | 이름, ID, 이메일, 비밀번호, SSH 키를 모두 담는다 | 사용자 결정(2027-01-01) |
| D-GAC-5 | 계정을 하나라도 등록하면 지정이 없는 폴더도 기본 계정을 쓴다 | 제안. `~/.ssh` 를 무시하라는 지시를 모든 탭에서 지킨다 |
| D-GAC-6 | 비밀번호는 계정의 `hosts` 에만 보낸다 | 제안. 다른 서버가 인증을 요구할 때 토큰이 새는 것을 막는다 |
| D-GAC-7 | 탭 지정도 넣는다 | 제안. "지금의 클로드처럼" 이라는 지시에 맞추고, 탭마다의 관리 설정으로 된다 |
| D-GAC-8 | 처음 보는 서버의 호스트 키는 묻지 않고 저장한다 | 제안. Git 화면은 물을 수 없고, 기존 `known_hosts` 는 쓰지 않는다 |
| D-GAC-9 | gh 는 git 계정에 함께 담고 토큰만 따로 둘 수 있게 한다. 폴더 연결은 하나다 | 사용자 결정(2027-01-01). 폴더 하나의 지정이 git 과 gh 에 모두 걸려야 한다 |
| D-GAC-10 | gh 는 탭의 환경 변수가 아니라 shim 으로 주입한다 | `GH_TOKEN` 을 탭에 넣으면 폴더를 옮겨도 바뀌지 않고, 탭의 모든 프로세스에 토큰이 보인다 |
| D-GAC-11 | worktree 는 원래 저장소의 위치로 계정을 정한다 | 사용자 결정(2027-01-01). 원문: "워크트리의 경우만 예외로 원본 깃 위치를 보는걸로 하자". git 의 `gitdir` 조건과 같아 git shim 이 필요 없다(2절 13번) |
| D-GAC-12 | `GIT_SRS` FR-GIT-104(자격증명을 저장하거나 중계하지 않는다)를 git 계정에서만 바꾼다. Git 화면의 요청, 기록, 작업에는 지금처럼 자격증명이 없다. 정적 검사는 `httpapi/src/git_accounts.rs` 하나만 예외로 둔다 | 사용자 결정(2027-01-01): 관리하는 것에 비밀번호를 넣는다. 이전: 모두 git 의 도우미에 맡김 |
| D-GAC-17 | 접속 방식을 SSH 키와 아이디·비밀번호로 나누어 고르게 한다. 아이디를 비우면 이메일을 쓴다 | 사용자 지시(2027-01-01): "ssh는 ssh방식인데 이메일 비밀번호 방식을 사용하면? 그걸 구분해여지" |
| D-GAC-16 | 계정 이름을 필수로 하고 표시와 커밋에 함께 쓴다. 커밋 작성자 이름은 선택이다 | 사용자 지시(2027-01-01). 이전: 이름(커밋)이 필수이고 별칭(표시)이 선택이라 둘의 차이를 알기 어려웠다 |
| D-GAC-15 | 등록은 계정 이름, 이메일, SSH 비밀키 셋으로 끝나게 한다. 토큰만 넣으면 ID 가 없어도 된다 | 사용자 지시(2027-01-01): "그냥 일반 깃에 등록하듯이 하고싶은데 이러면 너무 많잖아". GitHub 와 GitLab 은 토큰을 쓰면 아이디를 보지 않는다 |
| D-GAC-14 | SSH 키, 비밀번호, gh 토큰은 모두 사용자가 직접 넣어 등록한다. 컴퓨터에 있는 키나 gh 로그인을 찾거나 가져오지 않는다. 계정을 등록할 때 모두 한 번에 넣을 수 있고, 하나라도 틀리면 등록하지 않는다 | 사용자 지시(2027-01-01): "ssh 포함해서 모든 계정은 직접 등록하는 방식으로 해야함. gh 도 마찬가지" |
| D-GAC-13 | 비밀키는 경로가 아니라 내용으로 받고, 계정과 한 번에 등록한다 | 사용자 지시(2027-01-01): 쓰던 환경을 옮기는 것이 아니라 처음 설치한 사람이 범용으로 쓰는 것을 기준으로 한다. 경로를 받으면 어느 키를 읽는지 알기 어렵고, 다른 기기의 브라우저에서는 쓸 수 없다. 이전: 서버가 경로의 파일을 복사 |

## 6. 위험

| 위험 | 등급 | 대응 |
|---|---|---|
| `~/.ssh/config` 의 별칭(`git@github-work:…`)이나 ProxyJump 를 쓰는 저장소는 접속되지 않는다 | HIGH | 지시대로 무시한 결과다. 호스트 이름에 점이 없으면 `git-ssh` 가 접속하기 전에 `~/.ssh/config` 를 쓰지 않는다고 알린다. 원격 주소를 진짜 호스트로 바꿔야 한다 |
| 같은 사용자로 도는 에이전트는 도우미를 불러 비밀번호를 읽을 수 있다 | MEDIUM | 지금의 git 자격증명 도우미도 같다. 범위가 좁은 토큰을 쓰도록 안내한다 |
| 첫 접속에서 호스트 키를 확인하지 않는다 | MEDIUM | 저장한 뒤에 바뀌면 거절한다(FR-GAC-43) |
| 커밋 서명을 켜 두었으면 서명 키는 `~/.gitconfig` 의 것이라 계정과 어긋날 수 있다 | MEDIUM | 이번에는 다루지 않는다. 문서에 적는다 |
| `gh` 를 절대 경로로 부르거나 PATH 를 다시 정하는 셸(`zsh -lc` 등)에서 부르면 shim 을 건너뛸 수 있다. 그때 gh 는 자기 로그인을 쓴다. git 은 환경 변수라서 해당하지 않는다(시험함) | MEDIUM | 막을 방법이 없다. 문서에 적는다 |
| gh 에 넘긴 토큰은 그 gh 가 띄운 프로세스(확장, 편집기)에도 보인다 | LOW | gh 의 공식 방법이다. 그 실행에만 넘긴다 |
| 이 PC 에 gh 가 없어 진짜 gh 로 확인하지 못한다 | MEDIUM | 가짜 gh 로 시험하고, 진짜 확인은 V-GAC-9 에서 한다 |
| 업데이트 전에 열린 탭에는 환경 변수가 없다 | LOW | 새 탭부터 적용된다고 알린다 |
| 회사 토큰의 보관은 회사 규정의 승인이 필요할 수 있다 | MEDIUM | 기존 승인은 AI 계정에 대한 것이다. 회사 계정을 등록하기 전에 사용자가 확인한다 |

## 7. 비목표

1. otterminal 밖에서 도는 git.
2. git 을 거치지 않고 직접 부르는 `ssh` 등 다른 프로그램의 로그인. gh 는 다룬다.
3. 커밋 서명 키.
4. 컨테이너 창과 원격 서버에 접속한 셸 안의 git.
5. 암호가 걸린 SSH 키.
6. OAuth 로그인 화면.

## 8. 검증

| ID | 검증 | 수단 |
|---|---|---|
| V-GAC-1 | 등록·수정·삭제, 빠진 값, 잘못된 키, 암호가 걸린 키, 키체인 실패, 파일 권한 (FR-GAC-1~6, NFR-GAC-3) | Rust 단위 |
| V-GAC-2 | 해석: 탭, 깊은 폴더, 기본, 삭제된 계정, 공백·한글 경로, 심볼릭 링크 (FR-GAC-20~23) | Rust 단위 |
| V-GAC-3 | 진짜 git 으로 커밋, clone, worktree, 저장소 밖, 저장소 설정과의 우선순위, 열린 탭의 반영 (FR-GAC-22·24·40·41·47) | Rust 통합, 가짜 ssh |
| V-GAC-4 | `git-ssh` 의 유효 설정에 `~/.ssh` 와 agent 가 없음, 키 없음, 바뀐 호스트 키 (FR-GAC-42·43·45) | Rust 단위, `ssh -G` |
| V-GAC-5 | `git-credential`: 맞는 호스트, 다른 호스트, `http`, 비밀번호 없음, `store`·`erase`, 서버 꺼짐 (FR-GAC-44·45·48) | Rust 단위 |
| V-GAC-6 | 등록 앞뒤로 `~/.gitconfig`·`~/.ssh`·`.git/config` 가 같고, 계정이 없으면 동작이 그대로임 (NFR-GAC-1·4) | Rust 통합 |
| V-GAC-7 | 비밀번호와 개인 키가 응답, 기록, 오류에 없음 (NFR-GAC-2) | Rust 단위 |
| V-GAC-8 | 설정, 폴더·탭 메뉴, Git 화면의 커밋 (FR-GAC-46·60·61) | JS 단위, e2e |
| V-GAC-9 | 진짜 원격에 두 계정으로 push, 진짜 gh 로 계정 확인 | 사용자에게 묻고 한다 |
| V-GAC-10 | worktree: 폴더 안의 원래 저장소와 밖의 worktree, 그 반대, gh 의 계정 (FR-GAC-22·49) | Rust 통합 |
| V-GAC-11 | gh shim: github.com, 그 밖의 호스트, 따로 둔 토큰, 토큰 없음, 그대로 두는 명령, 직접 정한 환경 변수, 계정 없음 (FR-GAC-80~85) | Rust 단위, 가짜 gh |

단위 시험은 정상, 경계, 실패를 모두 넣고 구현 전에 실패를 확인한다.

## 9. 구현 순서와 고칠 문서

순서는 R → P → I(탭) → H → I(Git 화면) → V(`otterctl`, API) → V(화면)이다.

고칠 문서: `docs/external/features.md`, `docs/external/api.md`, `docs/external/getting-started.md` 의 홈 폴더 표, `docs/manual/06-agents.md` 와 Git 장, `SECURITY.md`, `CHANGELOG.md`, `docs/internal/README.md`, `decisions.md`, `otterctl` 도움말과 `go_cli_golden.json`.
