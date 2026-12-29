# 착수 문서 — codex · pi 의 여러 계정

- 씀: 2026-12-29. 다섯 번째 세션이 구현 ②와 ③의 앞부분(codex 계정의 저장과 등록)을 끝내고 넘긴다
- 읽는 사람: 이 일을 잇는 다음 세션

## 착수 블록

사용자의 지시(2026-12-29, 채팅, 원문):

> 실제 해당 기능을 하고있는 다른 프로젝트트 및 우리 프로젝트 양쪽을 전부 참고해서 만들도록해. 조서 더 한뒤 스팩 보강하여 시작

조사와 스펙 보강은 끝났고 구현하는 중이다. **다시 조사하지 말고 구현을 잇는다.** ③의 설계도 2절에 정해 두었다.

1. 읽는다: 이 문서 전부 → `AGENT_ACCOUNTS_SRS.md` 전부 → `AGENT_ACCOUNTS_RESEARCH_2026-12-29.md` 3절·4절·5절 → `AGENT_REVIEW_ANSWER_HANDOFF.md` 5절·6절(규약과 격리 실행) → `AGENT_PARITY_HANDOFF.md` 6절·8절. `CLAUDE_ACCOUNTS_SRS.md` 는 FR-CAC 번호가 나올 때 그 항목만 찾아 읽는다(전체는 길다).
2. 상태를 확인한다: worktree `/Users/dykim/personal/otterminal-uxqa/term`, 브랜치 `feat/agent-review-answer`, `git status`, `otterctl todo list`.
3. `chat_direct` 로 사용자와 개인채팅을 열어 이어받았다고 짧게 알린다. 참가자 id 는 `AGENT_REVIEW_ANSWER_HANDOFF.md` 5절에 있다. 앞 세션의 방은 읽을 수 없다.
4. 2절의 ③의 남은 부분부터 차례로 한다. 묶음마다 실패하는 시험 → 구현 → 커밋이다. 스펙은 승인되었으므로 묶음마다 확인을 받지 않는다.
5. 정한 범위(4절)를 바꾸거나 위험이 커지는 것이 나오면 멈추고 채팅으로 묻는다.
6. 병합·push·릴리즈·운영 앱 교체, 진짜 계정을 쓰는 확인(V-MAC-9)은 하기 전에 사용자에게 묻는다.

## 1. 끝난 것

| 커밋 | 내용 |
|---|---|
| `ae1bde0a0` | 조사 문서와 스펙 보강. 바뀐 점은 스펙 10절. 사용자에게 채팅으로 알렸다 |
| `0a100557d` | ① `claudeacct` 의 조회 엔진·자동 전환·폴더 규칙을 자격증명에서 갈랐다. claude 의 시험 207건과 `httpapi` 의 1,044건이 시험을 고치지 않고 통과했다. clippy 통과. e2e 와 전체 workspace 는 돌리지 않았다 |
| `39fc6e10c` | ② pi 로그인 묶음의 등록, 탭·폴더별 지정, 실행. `/api/agent-accounts` 와 `agent.accounts` 토픽 |
| `a7c0b628e` | ③의 앞부분. codex 계정의 저장과 등록을 맡는 도메인. **서버, shim, `otterctl` 에는 아직 잇지 않았다** |

바뀐 crate 의 시험, clippy, 게이트, Windows 대상의 검사를 통과했다. 진짜 pi 와 codex 로는 돌려 보지 않았다. e2e 와 전체 workspace 의 시험도 돌리지 않았다. push 하지 않았다.

### 1.1 ①이 만든 것

모두 `rust/crates/webserver/domain/claudeacct/src` 에 있다.

- `source.rs` 의 `trait AccountSource`: 자격증명을 다루는 부분이다. `type Cred`, `type Api`, `const LOG`(기록의 머리말)와 함수 `store`·`dir`·`sync_active`·`live_is_account`·`skips_as_candidate`·`switch`·`prepare`·`find`·`saved`·`fingerprint`·`expired`·`expires_at`(초)·`login_expires_at`(초, 모르면 0)·`refresh`·`usage`·`parse`·`resets` 가 있다. claude 의 `Service` 가 구현한다.
- `Engine<B: AccountSource = Service>`, `Auto<B = Service>`. 다른 구현으로 만들 때는 `Engine::with_source(svc, api, now)` 를 쓴다. `Engine::new` 와 제한 초기화(`claim` 등)는 claude 전용이다.
- `MappingStore { dir, store }`: 폴더·탭 지정. `resolve` 의 `config_dir` 은 비어 있고 부르는 쪽이 채운다.
- `Store::patch`·`Store::reorder`, 공개한 `Store::update_locked`.
- **아직 가르지 않은 것**: `Alert::text`·`text_en` 의 글에 "Claude" 가 박혀 있다. codex 의 알림은 이름을 바꿀 자리가 필요하다(claude 의 글은 그대로). `Sentinel` 의 문구 일부와 API 오류 코드(`claude_*`)도 claude 의 것이다.

### 1.2 ②가 만든 것

- `shared/agentadapter`: `homes.rs`(계정 홈을 만드는 공통 부분), `pi_home.rs`(pi 의 계정 홈), `Adapter.accounts: Option<Accounts>`(`login_file`, `empty_login`, `asks`), `account_agents()`, `LaunchCtx.account`. `LaunchPlanFn` 은 이제 `io::Result<LaunchPlan>` 이다.
- `helper/runtimebin/src/shim.rs`: `run_planned` 가 `asks` 와 `has_accounts`(`accounts.json` 이 있고 비지 않았는가)를 본 뒤 서버에 묻는다. 응답의 `accountId`·`loginFile` 을 쓴다. 시험은 `tests/shim_accounts.rs` 다.
- `httpapi/src/agent_accounts.rs`: 경로 아홉. 에이전트마다 `Arc<Logins>` 하나다. 어떤 에이전트가 있는지는 등록부(`account_agents()`)에서만 온다. **에이전트 이름을 등록부 밖의 코드에 적으면 `check-agent-names.sh` 가 막는다.**
- pi 의 `auth login` 에는 지정한 묶음을 적용한다. 스펙 10절에 까닭이 있다.

### 1.3 ③의 앞부분이 만든 것

모두 `webserver/domain/agentacct/src` 에 있다. 시험은 `tests/owned.rs` 20건이다.

- `LoginKind::Owned(OwnedShape { origin, outside_file, alive })`: codex 처럼 로그인의 주인을 아는 에이전트다. `origin` 은 기본 자리의 폴더(`~/.codex`), `outside_file` 은 로그인을 키체인에 두는 설정인지 보는 함수, `alive` 는 pid 가 살았는지 보는 함수다.
- `add_current`(지금 로그인), `add_login(폴더 이름, 계정 id)`(빈 폴더에서 한 로그인과 다시 로그인), `needing_login`(다시 로그인할 계정), `is_running`, `sweep`(남은 `.login-*` 폴더를 지운다. 서버가 뜰 때 부른다), `resolve`, `launch(탭, 폴더, pid)`.
- `settle` 이 FR-MAC-5 다. 기본 자리의 주인을 보고 활성 계정과 링크를 맞춘다. `state()` 를 부를 때마다 돈다. 읽지 못한 파일로는 판단하지 않는다.
- 지정이 없고 활성 계정이 있으면 `resolve` 와 `launch` 의 `source` 는 `active` 다.
- `files.rs` 에 링크를 바꾸는 함수와 codex 와 같은 두 잠금이 있다(`lock_origin`, `lock_login`). ④가 쓴다.
- 오류의 표지 둘을 `claudeacct` 의 `Sentinel` 에 더했다: `LoginUnsupported`, `AccountMismatch`.

## 2. 남은 일과 순서

Todo 에도 같은 번호로 있다.

**③ codex — 어댑터·서버·shim·로그인 명령** (FR-MAC-3·8·20~27, 갱신은 뺀다). 도메인은 끝났다. 정해 둔 설계다.

1. **등록부**: `Accounts` 의 `empty_login` 을 종류로 바꾼다. 하나는 pi 의 빈 묶음, 하나는 codex 의 것이다. codex 의 것에는 기본 폴더의 환경 변수와 이름(`CODEX_HOME`, `.codex`), 로그인 인자(`login`), 빈 폴더에 둘 파일(`config.toml` 에 `cli_auth_credentials_store = "file"`), `outside_file` 이 들어간다. 마지막 것은 `codex_home.rs` 의 `keyring_login` 에서 파일을 보는 부분을 가른 것이다.
2. **`asks`**: 사용자가 `CODEX_HOME` 을 정했거나(`homes::chosen_by_user`), 하위 명령이 `login`·`logout` 이거나, `--help`·`--version` 이면 묻지 않는다. 하위 명령은 `opens_chat` 의 고리에서 뽑는다.
3. **`launch_plan`**: 계정이 있으면 대화를 여는 명령이 아니어도, 옛 codex 여도 계정 홈을 만든다. 만들지 못하면 오류다. 계정이 없으면 지금과 같다(실패하면 조용히 겹치지 않는다). `build` 에서 `auth.json` 의 대상만 계정의 로그인 파일로 바꾼다. `homes::dir_for` 는 이미 계정 id 를 함께 해시한다. codex 안에서 띄운 `codex login`·`logout` 은 `CODEX_HOME` 이 계정 홈이므로 원래 폴더로 되돌려 넘긴다.
4. **키체인 설정**: 등록한 뒤에 사용자가 로그인을 키체인에 두도록 바꾸면 계정 홈의 파일이 쓰이지 않는다. 탭이나 폴더에 지정한 계정이면 까닭을 알리고 멈춘다. 활성 계정이라서 쓰는 것이면 지금처럼 띄운다. 그래서 `LaunchAccount` 에 지정인지(`source` 가 `active` 가 아닌지)를 싣는다.
5. **pid**: shim 은 자기 pid 를 보낸다. unix 는 `exec` 라 codex 의 pid 와 같다. Windows 의 shim 은 자식이 끝날 때까지 기다리므로 자기 pid 로 충분하고, 묻는 때에는 자식이 아직 없다. 스펙 FR-MAC-27 의 문장을 이에 맞춘다. pid 가 다른 프로세스에 다시 쓰이면 그 계정을 "도는 계정" 으로 잘못 안다. 그동안 갱신만 하지 않으므로 그대로 두었다.
6. **서버**: `add` 의 본문은 `{login?, id?}` 이고 `login` 이 없으면 `add_current` 다. 목록은 `claudeacct::build_views` 로 만들고, `needing_login` 의 계정은 `Row.status` 를 `relogin_required` 로 준다. `activeId` 를 더한다. 오류 코드는 `NotLoggedIn`, `LoginUnsupported`, `AccountMismatch`, `ReloginRequired` 에 하나씩 409 로 더한다. 코드를 더하면 `codes.rs` 의 안내(가나다가 아니라 코드 순), `errors.md` 둘, `api.md` 를 함께 고친다. 서버가 뜰 때 `sweep` 을 부른다.
7. **기본 자리**: 서버의 `CODEX_HOME`, 없으면 사용자 홈의 `.codex` 다. 시험에서는 `Config.claude_home` 이 사용자 홈이다. 시험이 진짜 `~/.codex` 를 보지 않게 한다.
8. **shim 의 오류**: 지금은 `HTTP 409 <코드>` 만 보인다. 이 경로에서는 응답의 `message` 가 있으면 그것을 보인다. claude 의 문구는 그대로 둔다.
9. **`otterctl account login --agent codex [계정]`**: 목록을 먼저 받아 서버가 살았는지와 계정을 확인한다 → `agent-accounts/codex/.login-<uuid>/` 를 0700 으로 만들고 `config.toml` 을 둔다 → 진짜 codex 를 `CODEX_HOME` 을 그 폴더로 하여 자식으로 띄운다(`find_real_command` 를 함께 쓴다) → 끝나면 `add` 에 폴더 이름을 보낸다 → 폴더를 지운다. Ctrl+C 는 두 프로세스에 함께 오므로 부모가 무시해야 폴더를 지울 수 있다. 그런 함수가 `shared/platform` 에 없어 새로 둔다. `--agent` 를 주지 않은 `login` 은 오류다.

**④ codex 수동 전환과 복구** (FR-MAC-60~62, NFR-MAC-4)
- 차례는 스펙 FR-MAC-60 이다. 재현에 쓴 `/private/tmp/otter-macct-probe/probe.mjs` 의 `swap` 이 그 차례다: 앞 계정은 기본 자리의 하드 링크를 임시 이름으로 만들어 계정 경로에 이름 바꾸기, 고른 계정도 같은 방법으로 기본 자리에, 마지막에 고른 계정의 계정 경로를 링크로. 잠금은 그 스크립트에 없다.
- 잠금은 둘이다: 원래 폴더의 `auth.lock`, 그리고 푼 파일 옆의 `auth.json.lock`(기본 자리와 두 계정 경로). codex 는 Rust 표준 라이브러리의 `File::lock`·`try_lock` 을 쓴다. 같은 것을 쓴다. 둘째 잠금은 5초까지만 기다린다.
- codex 는 이름이 둘인 파일에 쓰지 않는다. 도중에 끊긴 뒤의 복구가 하드 링크를 남기면 안 된다.
- 코드를 읽어 보면 `settle` 이 복구의 대부분을 한다. ① 뒤에 끊기면 기본 자리의 주인이 앞 계정이라 그 계정 경로가 다시 링크가 되고, ② 뒤에 끊기면 고른 계정이 활성이 된다. **시험은 아직 없다.** 단계마다 끊어 보는 시험(V-MAC-3)으로 확인한다. 임시 이름으로 남은 하드 링크를 지우는 일은 `settle` 에 없다.
- `~/.otterminal` 과 `~/.codex` 가 다른 디스크에 있으면 하드 링크가 되지 않는다. 어떻게 할지 정하지 않았다.
- 등록되지 않은 로그인이 기본 자리에 있으면 `add_current` 로 등록하고 이어 간다(FR-MAC-61).

**⑤ codex 한도·갱신·자동 전환** (FR-MAC-40~45·63)
- 응답을 claude 의 `Usage` 로 옮긴다: 18,000초 → `five_hour`, 604,800초 → `seven_day`, 그 밖과 `additional_rate_limits` → `scoped`. 그러면 순위와 화면용 셈을 그대로 쓴다.
- `skips_as_candidate` 는 codex 에서 false 로 둔다. 전환해도 앞 계정의 codex 가 탭에 남아 있어, 도는 계정을 빼면 되돌아갈 수 없다.
- 갱신: client id 와 주소는 3절에 있다. 받은 토큰은 요청이 취소되어도 끝까지 저장한다(FR-MAC-43).

**⑥ 화면·`otterctl`·문서** (FR-MAC-80~84, NFR-MAC-6). 고칠 문서는 스펙 9절에 있다. 부팅 JS 는 ko 1,145,033 B 였고 상한은 1,151,500 B 다. 새 화면은 지연 묶음에 둔다.

**⑦ 격리 실행**(V-MAC-8) → 전체 검증 → 병합·push 를 물어보기.

## 3. 값을 치르고 배운 것

소스는 codex 0.180.0(`/private/tmp/otter-agent-parity/codex-src/codex/codex-rs`)과 pi 1.12(`/private/tmp/otter-agent-parity/pi/node_modules/@earendil-works/pi-coding-agent`)다.

- **갱신 도중의 전환**은 진짜 codex 로 재현했다. `cd /private/tmp/otter-macct-probe && node probe.mjs <move|keep|logout> <새 빈 폴더> <포트>`. `keep` 이 지금 스펙의 방식이다. 한 번에 25초쯤 걸린다. `codex exec` 는 표준 입력이 닫히기를 기다린다.
- 진짜 codex 바이너리는 `/private/tmp/otter-agent-parity/m4/v/codex/codex` 다. 꼭 `/private/tmp/otter-agent-parity/scripts/box.sh <홈> <명령>` 으로 띄운다. 환경 변수는 `BOX_ENV` 로 준다. 가짜 서버는 `CODEX_REFRESH_TOKEN_URL_OVERRIDE` 와 설정의 `chatgpt_base_url`·`openai_base_url` 로 붙인다.
- 갱신: `login/src/auth/manager.rs` 의 `CLIENT_ID`, `REFRESH_TOKEN_URL`. 로그인에 `oauth_provenance` 가 있으면 그 값을 쓴다. 본문은 JSON 이고 시한은 45초다. `refresh_token_expired`·`refresh_token_reused`·`refresh_token_invalidated`, 400 의 `invalid_grant`, 401 은 영구 실패다. codex 자신은 만료 5분 전이나 마지막 갱신 8일 뒤에 갱신한다.
- 한도는 `{base}/wham/usage` 이고 헤더에 account id 가 들어간다(`backend-client/src/client.rs` `headers_with`).
- `/logout` 은 계정 홈의 링크만 지운다. 계정 경로에는 취소된 토큰이 남는다. 다음 조회나 실행에서 `다시 로그인 필요` 로 바뀌어야 한다.
- otterminal 탭의 codex 는 `--no-daemon` 으로 뜬다. 데몬은 밖에서 띄운 codex 의 일이다.
- 다른 프로젝트의 소스는 `/private/tmp/otter-macct-research.xeNISJ` 에 있다. 실행하지 않는다. 옮겨 오지 않는다.
- 시험과 검사는 `rust/` 안에서 `scripts/hermetic.sh cargo test -q -p <crate>`, `cargo clippy -q --all-targets -p <crate> -- -D warnings` 다. 게이트는 저장소 루트에서 `bash /private/tmp/otter-tcn/gates.sh`(약 1분)이고 `FAIL` 줄이 없어야 한다.
- 스펙의 문서 상태는 정해진 낱말만 된다: 초안, 승인대기, 승인·구현중, 승인·구현완료, 폐기, 대체. `승인·구현중` 이면 바로 아래의 `남은 것` 줄을 묶음이 끝날 때마다 고친다.
- 결정 색인: `RUSTUP_TOOLCHAIN=1.96.0 cargo run -q --locked --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions` 뒤에 `bash scripts/check-decisions.sh`.
- codex 는 로그인을 임시 파일에 쓰고 이름을 바꿔 저장한다(`storage.rs` 의 `write`). 읽다가 반쯤 쓴 내용을 보는 일은 없다. 파일이 없으면 로그아웃한 것이다.
- pi 가 출력하는 이어 하기 명령에는 `--agent-dir <계정 홈>` 이 붙는다. 그 명령으로 띄우면 서버에 묻지 않고 그때의 계정을 그대로 쓴다.
- `check-home-layout.sh` 는 이름이 `home` 인 변수에 `.join` 하는 것을 otterminal 의 홈으로 본다. 다른 폴더에는 `origin` 같은 이름을 쓴다.
- 새 파일은 `git add` 한 뒤에 게이트를 돌린다. 일부 검사는 git 이 아는 파일만 본다.
- 홈의 표를 바꾸면 `go_cli_golden.json` 의 도움말 네 곳이 바뀐다. 줄바꿈은 `cargo run -q -p otterminal -- backup --help` 의 출력에 맞춘다.
- `errors.md` 는 `RUSTUP_TOOLCHAIN=1.96.0 cargo run -q --locked --manifest-path rust/Cargo.toml -p otter-scripts-gen-errors` 로 만들고 `rust/crates/ctl/errdoc/testdata/errors.md` 에 복사한다.
- Rust 의 심볼 편집에 Serena 를 쓸 수 없다(`AGENT_PARITY_HANDOFF.md` 8절).

## 4. 정해진 범위

- 사용자의 말(2026-12-29, 채팅): "다 별로다 다중 계정만 하자", 권장 범위를 본 뒤 "일단 이대로 가자".
- codex 는 claude 와 같은 수준(등록, 탭·폴더별 지정, 한도, 전환, 자동 전환). pi 는 등록과 탭·폴더별 지정까지. omp 는 만들지 않는다.
- 정보보호팀의 승인 범위는 사용자가 확인했다(`AGENT_PARITY_SRS` D-AGP-4).
- 사용자에게 알린 것: 계정 정지 위험, 진짜 계정 확인은 만든 뒤에 따로 묻는다, 키체인에 로그인을 둔 codex 는 안 된다, 자동 전환은 꺼진 채로 시작한다, 밖에서 띄운 codex 가 갱신하는 순간의 전환은 다시 로그인이 필요하다.

## 5. 변하지 않는 규약

`AGENT_REVIEW_ANSWER_HANDOFF.md` 5절과 같다. 새 주석을 쓰지 않는다. 커밋 메시지에 AI 서명을 넣지 않는다. 운영 서버(:58146, `~/.otterminal`)를 건드리지 않는다. `pkill`·`killall` 을 쓰지 않는다. 다른 에이전트를 더 띄우지 않는다. 토큰과 키를 코드·문서·채팅에 싣지 않는다. 사용자의 진짜 `~/.codex`·`~/.pi`·`~/.omp` 의 로그인 파일을 열지 않는다. 시험은 진짜 서버에 요청을 보내지 않는다. 사용자는 짧은 요약을 바란다.

하지 않기로 한 것은 다시 제안하지 않는다: 코드 훑기와 `F7`, 알림 "나중에 보기" 와 최근 알림, 텔레그램에서 선택지 고르기, 카드에서 바로 답하기, 닫은 탭 되돌리기, 지운 파일 보관, 편집 되살리기, 글로 보기.

## 6. 답을 기다리거나 물을 것

채팅에서 물음은 하나씩, 권장 답과 함께 한다. 급하지 않다.

- `codex queue` 가 메시지 본문을 명령 인자로 넘기는 것을 바꿀지(`AGENT_PARITY_HANDOFF.md` 2.1절).
- 바뀐 파일을 256개까지만 살피는 한계를 알리고 고칠지(`AGENT_REVIEW_ANSWER_HANDOFF.md` 6절).
- bash 훅의 문서 어긋남, 되돌리기용 백업 삭제, V-TAH-15 는 `AGENT_REVIEW_ANSWER_HANDOFF.md` 7절에 있다.
