# 착수 문서 — codex · pi 의 여러 계정

- 씀: 2026-12-29. 여섯 번째 세션이 구현 ③(codex 를 서버와 실행에 잇기)과 ④(전환과 복구)를 끝내고 넘긴다
- 읽는 사람: 이 일을 잇는 다음 세션

## 착수 블록

사용자의 지시(2026-12-29, 채팅, 원문):

> 실제 해당 기능을 하고있는 다른 프로젝트트 및 우리 프로젝트 양쪽을 전부 참고해서 만들도록해. 조서 더 한뒤 스팩 보강하여 시작

조사와 스펙 보강은 끝났고 구현하는 중이다. **다시 조사하지 말고 구현을 잇는다.** ⑤의 설계는 2절에 적었다. 읽고 확인한 것과 아직 읽지 않은 것을 나누어 두었다.

1. 읽는다: 이 문서 전부 → `AGENT_ACCOUNTS_SRS.md` 전부 → `AGENT_ACCOUNTS_RESEARCH_2026-12-29.md` 3절·4절·5절 → `AGENT_REVIEW_ANSWER_HANDOFF.md` 5절·6절(규약과 격리 실행) → `AGENT_PARITY_HANDOFF.md` 6절·8절. `CLAUDE_ACCOUNTS_SRS.md` 는 FR-CAC 번호가 나올 때 그 항목만 찾아 읽는다(전체는 길다).
2. 상태를 확인한다: worktree `/Users/dykim/personal/otterminal-uxqa/term`, 브랜치 `feat/agent-review-answer`, `git status`, `otterctl todo list`.
3. `chat_direct` 로 사용자와 개인채팅을 열어 이어받았다고 짧게 알린다. 참가자 id 는 `AGENT_REVIEW_ANSWER_HANDOFF.md` 5절에 있다. 앞 세션의 방은 읽을 수 없다.
4. 2절의 ⑤부터 차례로 한다. 묶음마다 실패하는 시험 → 구현 → 커밋이다. 스펙은 승인되었으므로 묶음마다 확인을 받지 않는다.
5. 정한 범위(4절)를 바꾸거나 위험이 커지는 것이 나오면 멈추고 채팅으로 묻는다.
6. 병합·push·릴리즈·운영 앱 교체, 진짜 계정을 쓰는 확인(V-MAC-9)은 하기 전에 사용자에게 묻는다.

## 1. 끝난 것

| 커밋 | 내용 |
|---|---|
| `ae1bde0a0` | 조사 문서와 스펙 보강. 바뀐 점은 스펙 10절. 사용자에게 채팅으로 알렸다 |
| `0a100557d` | ① `claudeacct` 의 조회 엔진·자동 전환·폴더 규칙을 자격증명에서 갈랐다. claude 의 시험 207건과 `httpapi` 의 1,044건이 시험을 고치지 않고 통과했다. clippy 통과. e2e 와 전체 workspace 는 돌리지 않았다 |
| `39fc6e10c` | ② pi 로그인 묶음의 등록, 탭·폴더별 지정, 실행. `/api/agent-accounts` 와 `agent.accounts` 토픽 |
| `a7c0b628e` | ③의 앞부분. codex 계정의 저장과 등록을 맡는 도메인 |
| `7857b9afe` | ③의 나머지. 어댑터, 서버, shim, `otterctl account login --agent codex [계정]` |
| `7c494dcca` | ④ 활성 계정 바꾸기와 도중에 끊긴 전환의 정리. `/api/agent-accounts/switch` |

바뀐 crate 의 시험, clippy, 게이트, Windows 대상의 검사를 통과했다. 진짜 pi 와 codex 로는 돌려 보지 않았다. e2e 와 전체 workspace 의 시험도 돌리지 않았다. push 하지 않았다.

### 1.1 ①이 만든 것

모두 `rust/crates/webserver/domain/claudeacct/src` 에 있다.

- `source.rs` 의 `trait AccountSource`: 자격증명을 다루는 부분이다. `type Cred`, `type Api`, `const LOG`(기록의 머리말)와 함수 `store`·`dir`·`sync_active`·`live_is_account`·`skips_as_candidate`·`switch`·`prepare`·`find`·`saved`·`fingerprint`·`expired`·`expires_at`(초)·`login_expires_at`(초, 모르면 0)·`refresh`·`usage`·`parse`·`resets` 가 있다. claude 의 `Service` 가 구현한다.
- `Engine<B: AccountSource = Service>`, `Auto<B = Service>`. 다른 구현으로 만들 때는 `Engine::with_source(svc, api, now)` 를 쓴다. `Engine::new` 와 제한 초기화(`claim` 등)는 claude 전용이다.
- `MappingStore { dir, store }`: 폴더·탭 지정. `resolve` 의 `config_dir` 은 비어 있고 부르는 쪽이 채운다.
- `Store::patch`·`Store::reorder`, 공개한 `Store::update_locked`.
- **아직 가르지 않은 것**: `Alert::text`·`text_en` 의 글에 "Claude" 가 박혀 있다. codex 의 알림은 이름을 바꿀 자리가 필요하다(claude 의 글은 그대로). `Sentinel` 의 문구 일부와 API 오류 코드(`claude_*`)도 claude 의 것이다.

### 1.2 ②가 만든 것

- `shared/agentadapter`: `homes.rs`(계정 홈을 만드는 공통 부분), `pi_home.rs`(pi 의 계정 홈), `Adapter.accounts: Option<Accounts>`(`login_file`, `source`, `asks`), `account_agents()`, `LaunchCtx.account`. `LaunchPlanFn` 은 이제 `io::Result<LaunchPlan>` 이다.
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

### 1.4 ③의 나머지가 만든 것

- `shared/agentadapter`: `Accounts.source` 가 `LoginSource::Named { empty }`(pi)와 `LoginSource::Own(OwnLogin)`(codex)로 갈린다. `OwnLogin` 에는 폴더의 환경 변수와 기본 이름, 로그인 인자, 빈 폴더에 둘 설정, `outside_file`, 기본 자리를 찾는 `origin()` 이 있다. `LaunchAccount.pinned` 는 `source` 가 `active` 가 아니라는 뜻이다. 시험은 `tests/codex_account.rs` 다.
- shim: 계정 요청에 `pid` 를 싣는다. 서버가 4xx 로 거절하면 응답의 `message` 를 보이고, 5xx 이면 `HTTP 500 <코드>` 를 보인다. 시험은 `tests/shim_logins.rs` 다.
- `otterctl/account/login.rs`: 로그인 명령이다. 시험은 `tests/account_login.rs` 다. `codex login --device-auth` 같은 인자는 받지 않는다. 원격 브라우저로 otterminal 을 쓰는 사용자에게는 필요할 수 있다. 스펙에 없어 만들지 않았고, 사용자에게 묻지도 않았다.
- `shared/platform/src/interrupt.rs` 의 `hold_interrupt()`: Ctrl+C 를 부모만 무시한다. 자식은 평소대로 끝난다.
- 서버: 목록은 모든 에이전트가 `{activeId, accounts, ranges}` 이고 계정은 `claudeacct::build_views` 의 모양이다. `view()` 는 `needing_login` 의 계정에만 `Row` 를 만들어 넣는다. ⑤에서 엔진의 행으로 바꾼다.
- 오류 코드 다섯을 더했다: `agent_account_mismatch`, `agent_login_busy`, `agent_login_unsupported`, `agent_not_logged_in`, `agent_relogin_required`. 모두 409 다. 잠금을 기다리다 시한이 지나면 `Sentinel::ClaudeLockTimeout` 이고 `agent_login_busy` 로 옮긴다.
- 서버의 시험에서 기본 자리는 `Config.claude_home/.codex` 다. 비우면 진짜 `~/.codex` 이므로 codex 를 쓰는 시험은 꼭 준다(`httpapi/src/tests/agent_logins.rs` 의 `desk`).

### 1.5 ④가 만든 것

- `agentacct/src/switch.rs`: `Logins::switch(id)` 는 claude 와 같은 `SwitchResult` 를 준다. 등록되지 않은 로그인을 먼저 등록했으면 `outgoing` 이 `added`(`OUTGOING_ADDED`)다. `pinned_running` 은 앞 계정으로 도는 탭이 있다는 뜻이다. 단계는 `Swap` 의 네 함수다.
- 잠금의 차례: 저장소의 락 → 원래 폴더의 `auth.lock` → 기본 자리 → 고른 계정 → 앞 계정의 `auth.json.lock`. 갱신의 저장도 이 차례를 지킨다.
- 하드 링크를 만들 수 없으면 전환하는 동안만 복사한다(D-MAC-12). 시험은 `with_link_file` 로 실패를 흉내 낸다.
- `sweep` 은 남은 로그인 폴더와 임시 이름(`auth.json.otterminal`)을 지우고 `state()` 로 활성 계정을 맞춘다. 서버가 뜰 때 한 번 부른다.
- 링크를 만들 수 없는 PC 에서는 `add_current` 가 거절한다.
- 시험은 `tests/switch.rs` 다. 전환을 단계마다 끊고 다시 시작하는 시험(V-MAC-3)이 들어 있다.

## 2. 남은 일과 순서

Todo 에도 같은 번호로 있다. ①~④는 끝났다.

**⑤ codex 한도·갱신·자동 전환** (FR-MAC-40~45·63)

읽고 확인한 것이다.

- `claudeacct/src/engine.rs` 의 `Engine::fetch` 는 `prepare` → `find` → 만료면 `refresh` → `usage` → 401 이면 `refresh(force)` → `usage` → `parse` 의 차례다. `refresh` 가 `ReloginRequired` 를 내면 지문을 적고 멈추며, 로그인이 바뀌어 지문이 달라지면 풀린다. 다른 오류이면 `token_expired` 로 물러나고 앞의 값(`last_good`)은 남는다. 그래서 FR-MAC-42 는 `refresh` 가 도는 계정과 활성 계정에 `ReloginRequired` 가 아닌 오류를 내면 채워진다.
- `tick` 은 `store().load()` 뒤에 `sync_active` 를 부른다. codex 에서는 `Logins::state()` 로 구현하면 된다.
- `httpapi/src/claude_accounts.rs` 의 `init_claude_accounts` 와 `start_claude_accounts` 가 엔진과 자동 전환을 잇는 본보기다. `line_for`·`models` 는 `OnceLock<Weak<Auto>>` 로 나중에 잇는다. `auto.procs` 는 `cswap` 을 찾는 일이라 codex 에는 주지 않는다. `put` 이 `None` 을 받아들이는지는 보지 않았다.
- `claudeacct::Usage` 는 `five_hour`, `seven_day`, `scoped`(이름, 사용률, 초기화 시각), `spend` 다.

설계다.

1. `AccountSource` 를 codex 용으로 구현한다. `agentacct` 에 두고 `Logins` 를 쥔다. `Cred` 는 로그인 문서 전체(모르는 필드도 남긴다)와 거기서 읽은 토큰이다. `Api` 는 한도 조회와 갱신 두 함수의 trait 이고, 시험은 가짜로 바꾼다.
2. 응답을 claude 의 `Usage` 로 옮긴다: 18,000초 → `five_hour`, 604,800초 → `seven_day`, 그 밖과 `additional_rate_limits` → `scoped`. 그러면 순위와 화면용 셈을 그대로 쓴다. 창이 하나도 없으면 "모름" 이다(FR-MAC-45).
3. `skips_as_candidate` 는 false 로 둔다. 전환해도 앞 계정의 codex 가 탭에 남아 있어, 도는 계정을 빼면 되돌아갈 수 없다.
4. 갱신은 부르는 쪽이 준 `live` 만 믿지 말고 안에서 활성인지와 `is_running` 을 다시 본다. 자동 전환이 후보의 토큰을 미리 갱신할 때 `live=false` 로 부르는데(`auto.rs` 의 `eng.refresh(acc, false, true)`), 그 후보가 도는 계정일 수 있다. 도는 계정이 401 을 받으면 파일을 다시 읽어 codex 가 이미 갱신했는지 본다.
5. 갱신한 토큰은 요청이 취소되어도 끝까지 저장한다(FR-MAC-43). 갱신과 저장을 따로 띄운 task 에서 하고, 저장이 실패하면 60초 동안 거듭한다. 저장 직전에 파일의 토큰이 갱신에 쓴 것과 다르면 덮지 않는다. 서버는 끝나기 전에 그 task 를 기다린다.
6. 계정마다 갱신 잠금을 하나 둔다. `launch` 와 `switch` 는 갱신 중인 계정이면 그것을 기다린다(FR-MAC-43a). shim 의 시한은 3초다. `launch` 가 pid 를 적는 일과 갱신을 시작하는 일이 같은 잠금 아래에 있어야 둘이 엇갈리지 않는다.
7. 잠금과 파일 쓰기는 최대 5초까지 막는다. 비동기 문맥에서 바로 부르지 않는다.
8. `Alert::text`·`text_en` 에 "Claude" 가 박혀 있다. 이름을 바꿀 자리를 만들되 claude 의 글은 그대로 둔다(NFR-MAC-3).
9. 서버의 `switch` 는 `Logins::switch` 대신 `Engine::switch` 를 거치게 바꾼다. `strategy` 와 `by`, 전환 기록이 거기에 있다. `refresh`·`autoswitch`·`history` 경로를 더하고 pi 에는 400 을 준다(FR-MAC-84). `TooSoon` 과 `NoCandidate` 의 오류 코드도 새로 필요하다.
10. 자동 전환은 기본이 꺼짐이고 claude 와 파일이 따로다(`agent-accounts/codex/autoswitch.json`).
11. FR-MAC-44: 등록된 계정이 있으면 codex 가 대화 기록에 적는 한도 줄을 보이지 않는다. 그 줄의 코드는 `agentadapter/src/codex_usage.rs` 에서 시작한다. 화면의 어디에서 거를지는 보지 않았다.

아직 읽지 않은 것: `smart.rs` 의 `switch`·`switch_to`, `auto.rs` 의 `put`·`tick`·`candidates`, `client.rs` 의 요청 부분. 갱신의 client id 와 주소, 한도의 주소는 3절에 있다.

**⑥ 화면·`otterctl`·문서** (FR-MAC-80~84, NFR-MAC-6). 고칠 문서는 스펙 9절에 있다. `otterctl account` 는 `login` 만 `--agent` 를 받으므로 나머지 명령에 더한다. 전환할 때의 안내(FR-MAC-62)와 "다음 실행부터 적용된다" 는 글(FR-MAC-26)도 화면에 넣는다. `CHANGELOG` 의 `[Unreleased]` 에는 아직 아무것도 적지 않았다. 부팅 JS 는 ko 1,145,033 B 였고 상한은 1,151,500 B 다. 새 화면은 지연 묶음에 둔다.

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
- 화면에 뜨는 rust-analyzer 진단(`E0308`, "proc-macro not yet built")은 틀린 것이다. 컴파일과 clippy 로 판단한다.
- `otterctl` 의 도움말을 고치면 `runtimebin/testdata/helper_scenarios.jsonl` 의 세 곳도 고친다.
- 디렉터리의 권한을 바꿔 실패를 흉내 내는 시험은 락 파일을 먼저 만들어 둔다.
- Windows 대상의 검사는 저장소 루트에서 `rust/scripts/cross-check.sh x86_64-pc-windows-msvc` 다. 1분쯤 걸린다.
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

- `otterctl account login --agent codex` 가 `--device-auth`(다른 기기의 브라우저로 로그인)를 받게 할지. 권장: 받는다. 원격으로 otterminal 을 쓰면 `codex login` 이 서버 PC 의 브라우저를 연다. 스펙에 없으므로 물은 뒤에 만든다.
- `codex queue` 가 메시지 본문을 명령 인자로 넘기는 것을 바꿀지(`AGENT_PARITY_HANDOFF.md` 2.1절).
- 바뀐 파일을 256개까지만 살피는 한계를 알리고 고칠지(`AGENT_REVIEW_ANSWER_HANDOFF.md` 6절).
- bash 훅의 문서 어긋남, 되돌리기용 백업 삭제, V-TAH-15 는 `AGENT_REVIEW_ANSWER_HANDOFF.md` 7절에 있다.
