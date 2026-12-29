# 착수 문서 — codex · pi 의 여러 계정: 문서 갱신과 릴리즈

- 씀: 2026-12-29. 아홉 번째 세션이 격리 실행(⑦)과 전체 검증을 끝내고 넘긴다
- 읽는 사람: 이 일을 잇는 다음 세션

## 착수 블록

사용자의 지시(2026-12-29, 채팅, 원문, 온 차례대로):

> 검증 마무리되면 최종적으로 마이너버전 올려서 릴리즈

> 아 릴리즈 하기 전에 리드미를 포함한 문서들 전부 갱신해줘

만드는 일과 검증은 끝났다. 남은 것은 문서 갱신과 릴리즈다.

1. 읽는다: 이 문서의 착수 블록, 2절, 5절, 6절 → `AGENT_REVIEW_ANSWER_HANDOFF.md` 5절과 6절의 "릴리즈" 항목. 스펙은 `AGENT_ACCOUNTS_SRS.md` 이고 문서를 쓰다가 동작을 확인할 때 찾아 읽는다. 1절과 3절은 코드를 고칠 때만 읽는다.
2. 상태를 확인한다: worktree `/Users/dykim/personal/otterminal-uxqa/term`, 브랜치 `feat/agent-review-answer`, `git status`, `otterctl todo list`.
3. `chat_direct` 로 사용자와 개인채팅을 열어 이어받았다고 짧게 알린다. 참가자 id 는 `AGENT_REVIEW_ANSWER_HANDOFF.md` 5절에 있다.
4. 2절의 차례대로 한다. 위의 지시로 main 병합, push, 태그, 릴리즈까지 허락받았다. 다시 묻지 않는다.
5. 허락받지 않은 것: 이 PC 의 운영 앱을 새 버전으로 바꾸기, 진짜 계정을 쓰는 확인(V-MAC-9). 릴리즈가 끝난 뒤 채팅으로 묻는다.
6. CI 가 이번 변경 때문에 실패하면 고친 뒤 잇는다. 정한 범위(4절)를 바꿔야 하면 멈추고 묻는다.

## 1. 끝난 것

| 커밋 | 내용 |
|---|---|
| `ae1bde0a0` | 조사 문서와 스펙 보강. 바뀐 점은 스펙 10절. 사용자에게 채팅으로 알렸다 |
| `0a100557d` | ① `claudeacct` 의 조회 엔진·자동 전환·폴더 규칙을 자격증명에서 갈랐다. claude 의 시험 207건과 `httpapi` 의 1,044건이 시험을 고치지 않고 통과했다. clippy 통과. e2e 와 전체 workspace 는 돌리지 않았다 |
| `39fc6e10c` | ② pi 로그인 묶음의 등록, 탭·폴더별 지정, 실행. `/api/agent-accounts` 와 `agent.accounts` 토픽 |
| `a7c0b628e` | ③의 앞부분. codex 계정의 저장과 등록을 맡는 도메인 |
| `7857b9afe` | ③의 나머지. 어댑터, 서버, shim, `otterctl account login --agent codex [계정]` |
| `7c494dcca` | ④ 활성 계정 바꾸기와 도중에 끊긴 전환의 정리. `/api/agent-accounts/switch` |
| `84845b1e0` | ⑤ 한도 조회, 쉬는 계정의 갱신, 전략 전환과 자동 전환의 서버 쪽. `refresh`·`history`·`autoswitch` 경로 |
| `93e5e602e` | ⑥ `otterctl account --agent codex\|pi` |
| `4ab59af34` | ⑥ 활동 항목의 `agent` 와 `/api/agent-accounts/installed` |
| `3512a5eeb` | ⑥ 설정·메뉴·탭 색·한도 화면과 바깥 문서 |
| `c3bb52db6` | ⑦ 격리 실행의 결과(스펙 10절 ⑦)와 전환 알림의 고침 |
| `2d06a5083` | 전체 검증에서 실패한 다섯 건의 고침 |

바뀐 crate 의 시험, clippy, 게이트, Windows 대상의 검사를 통과했다. ⑤에서는 agentacct 72건, claudeacct 207건, httpapi 1,069건이 통과했다. ⑥에서는 httpapi 1,071건, runtimebin 250건, JS 2,530건과 계정·설정·활동·메뉴·접근성에 관계된 e2e 를 돌렸다. 그 뒤의 전체 검증은 1.8절에 있다. push 하지 않았다.

### 1.1 ①이 만든 것

모두 `rust/crates/webserver/domain/claudeacct/src` 에 있다.

- `source.rs` 의 `trait AccountSource`: 자격증명을 다루는 부분이다. `type Cred`, `type Api`, `const LOG`(기록의 머리말)와 함수 `store`·`dir`·`sync_active`·`live_is_account`·`skips_as_candidate`·`switch`·`prepare`·`find`·`saved`·`fingerprint`·`expired`·`expires_at`(초)·`login_expires_at`(초, 모르면 0)·`refresh`·`usage`·`parse`·`resets` 가 있다. claude 의 `Service` 가 구현한다.
- `Engine<B: AccountSource = Service>`, `Auto<B = Service>`. 다른 구현으로 만들 때는 `Engine::with_source(svc, api, now)` 를 쓴다. `Engine::new` 와 제한 초기화(`claim` 등)는 claude 전용이다.
- `MappingStore { dir, store }`: 폴더·탭 지정. `resolve` 의 `config_dir` 은 비어 있고 부르는 쪽이 채운다.
- `Store::patch`·`Store::reorder`, 공개한 `Store::update_locked`.
- **아직 가르지 않은 것**: `Sentinel` 의 문구 일부와 API 오류 코드(`claude_*`)도 claude 의 것이다.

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

### 1.6 ⑤가 만든 것

모두 `agentacct/src` 에 있다. 시험은 `tests/limits.rs`·`client.rs`·`meter.rs` 다.

- `meter.rs` 의 `Meter`: `AccountSource` 의 codex 구현이다. `finish()` 는 진행 중인 갱신을 기다리고 새 갱신을 막는다.
- `client.rs`: `trait LoginApi`(`limits`, `renew`)와 진짜 `Client`. `login.rs` 의 `Login` 은 로그인 문서 전체다. 토큰이 나가지 않게 `Debug` 를 두지 않았다.
- `renew.rs`: 갱신과 저장이다. 활성이거나 도는 계정은 갱신하지 않고 파일만 다시 읽는다. `turns.rs` 는 계정마다의 차례다. 갱신, `launch`(2초), `switch`(5초)가 저장소의 락보다 먼저 잡는다. 이 차례를 바꾸면 서로 기다리다 멈춘다.
- `limits.rs`: 5시간은 `five_hour`, 주간은 `seven_day`, 나머지는 `scoped` 다. 계정 전체의 창은 이름이 `30d`·`3h` 이고, 모델별 창은 `<이름> 5h` 다. `claudeacct/src/usage.rs` 의 `is_span` 이 앞의 것을 언제나 판단에 넣는다.
- 서버: `agent_accounts.rs` 의 `Desk { logins, limits }`. pi 는 `limits` 가 없어 한도와 전환 경로가 400 이다. `start_agent_accounts` 와 `finish_agent_accounts` 는 `serve/mod.rs` 가 부른다. 목록에 `autoswitch: {enabled, status}` 가 더해졌다(codex 만).
- 시험에서 API 주소는 `Config.agent_api` 다. 비우면 진짜 서버이므로 계정을 등록하는 시험은 꼭 준다.
- FR-MAC-44: 서버의 `limit_entries` 가 등록한 계정이 있는 에이전트를 뺀다. 화면에서 따로 거르지 않아도 된다.
- 알림의 본문에 `agent`(codex)가 있다. 텔레그램 글은 그 이름을 쓴다. **화면의 글은 아직 claude 의 것이다**(2절).

### 1.7 ⑥이 만든 것

- `otterctl`: `account.rs` 의 `agent_of`(값 검사)와 `agent_with_limits`(한도와 전환이 있는 에이전트만), `path_of`(경로 고르기). 시험은 `tests/account_agent.rs` 다. 주지 않으면 출력이 전과 같다. 도움말은 바뀌었다.
- 화면은 claude 의 클래스를 이어받는다. claude 의 클래스에 갈아 끼울 자리를 냈다: `_acctList`·`_acctTitle`·`_acctUrl`(`claude-accounts-acts.js`), `ClaudeMaps` 의 `table`·`accts`·`_url`·`_askNorm`·`_note`·`_tabTitle`·`_saveWhat`, `ClaudeSection` 의 `_rootId`·`_desk`·`_ranked`·`_rowMore`·`_removeText`·`_hintId`·`_autoSave`·`_cacctBody`.
- `agent-accounts-controller.js`(부팅, `app.agentAccts`): `agent.accounts` 토픽을 받는다. 등록한 계정이 있을 때만 `cacct` 묶음을 싣는다. 탭 색(`tint`), 메뉴(`tabItems`·`folderItems`), 한도(`foots`)를 화면이 여기서 부른다.
- `agent-accounts.js`(`cacct` 묶음): 에이전트마다 `AgentAccountDesk` 하나다. 이름과 문구의 표는 `AGENT_ACCT_KINDS` 다. `signIn` 이 새 탭에서 `otterctl account login` 을 실행한다.
- `settings-agents.js`(`settings` 묶음): `CodexAccountsSection`, `PiLoginsSection`. 탭 단추는 `index.html` 에 숨긴 채로 있고, 계정이 있거나 설치되어 있으면 보인다. 그래서 `.mtab` 을 모두 세는 시험은 `:not([hidden])` 을 쓴다.
- 시험은 `web/js/test/agent-accounts.test.mjs` 10건과 `e2e/agent-accounts.spec.ts` 3건이다. e2e 의 서버 응답은 흉내 낸 것이다. 화면에서 진짜 서버의 계정 API 까지 이어 본 적은 없다.
- 폴더의 색 칩은 claude 만 있다. 스펙이 바라는 것은 메뉴뿐이라 만들지 않았다(스펙 10절).
- 부팅 JS 는 ko 1,147,130 B 다. 상한까지 4,370 B 남았다. `CHANGELOG` 의 `[Unreleased]` 에 두 줄을 적었다.

### 1.8 ⑦과 전체 검증

- 격리 실행에서 볼 것 여섯이 모두 되었다. 표는 스펙 10절 ⑦에 있다.
- 전체 검증은 `c3bb52db6` 에서 돌렸다. clippy, JS 단위, 게이트, Windows 대상 검사, 빌드가 통과했다. workspace 의 Rust 시험 1건과 e2e 4건이 실패했고 `2d06a5083` 에서 고쳤다. 고친 뒤에는 실패한 시험과 바뀐 crate 의 시험, clippy, 관계된 e2e 46건만 다시 돌려 모두 통과했다. 게이트도 다시 돌려 통과했다. e2e 전량과 workspace 전체 시험은 고친 뒤에 다시 돌리지 않았다. CI 가 돌린다.
- `tab-reopen` 의 한 건이 재시도로 통과했다. 따로 돌리면 통과한다.
- 배치 기준선(`e2e/baseline/ui-layout.*.json`)의 linux 와 win32 에는 darwin 에서 잰 숨은 탭의 값을 넣었다. 그 OS 에서 재지는 않았다. CI 에서 `V-LAY-1` 이 실패하면 여기를 본다.

## 2. 남은 일과 순서

Todo 에도 같은 차례로 있다.

1. **문서를 모두 갱신한다.** `README.md`, `docs/external/` 의 아홉 파일, `docs/manual/`(설명서와 그림)이다. 새 기능(Codex 의 여러 계정, pi 의 로그인 묶음)이 빠진 곳을 채우고, 지금 동작과 다른 글을 고친다. `v2.1.5` 뒤에 `docs/external` 의 `api`·`commands`·`errors`·`features`·`getting-started` 는 이미 고쳤다. `README.md` 는 고치지 않았고 `docs/manual` 은 보지 않았다. 코드와 문서가 다르면 코드가 맞다. 문서는 fluent-korean 과 완화한 ASD-STE100 을 따른다.
2. **CHANGELOG 를 본다.** `[Unreleased]` 에 두 줄이 있다. 진짜 ChatGPT 계정으로는 확인하지 않았다는 사실을 릴리즈 노트에 적기로 사용자에게 말했다.
3. **게이트를 돌리고 커밋한다.** `bash /private/tmp/otter-tcn/gates.sh` 에 `FAIL` 줄이 없어야 한다.
4. **main 에 병합하고 push 한다.** main 체크아웃은 `/Users/dykim/personal/otterminal` 이고 `c417d3a34` 다. 이 브랜치가 28개 넘게 앞서 있고 main 은 앞서 있지 않다(`git fetch` 로 다시 확인한다).
5. **릴리즈한다.** `v2.1.5` 다음의 마이너 버전은 `v2.2.0` 이다. 절차는 `AGENT_REVIEW_ANSWER_HANDOFF.md` 6절의 "릴리즈" 다: `release:` 커밋 → push → main 의 verify·e2e 통과 → 태그 push → release 작업의 통과. CI 가 통과하기 전에 태그를 밀지 않는다.
6. **보고하고 묻는다.** 릴리즈 주소를 알리고, 이 PC 의 운영 앱을 바꿀지와 V-MAC-9 를 할지를 하나씩 묻는다.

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
- 이 PC 에는 pi 가 설치되어 있다. 설정의 pi 탭이 e2e 에서도 보이므로, 탭의 수를 세는 시험은 `codex`·`pi` 를 뺀다.
- 두 지연 묶음이 함께 쓰는 문구 키는 게이트가 막는다. 묶음마다 키를 따로 둔다.
- 함수는 100줄, 줄은 198자가 상한이고 시험이 잰다(`fn-size`, `line-length`). 표의 `title:` 리터럴도 막힌다.
- JS 시험은 `node --test web/js/test/*.test.mjs scripts/test/*.test.mjs` 다. 결과는 파일로 받는다.
- 디렉터리의 권한을 바꿔 실패를 흉내 내는 시험은 락 파일을 먼저 만들어 둔다.
- Windows 대상의 검사는 저장소 루트에서 `rust/scripts/cross-check.sh x86_64-pc-windows-msvc` 다. 1분쯤 걸린다.
- `otterminal stop` 은 서버에 신호를 보내고 1초 뒤에 강제로 끝낸다(`ctl/cli/src/proc.rs` `STOP_GRACE`). 갱신 중이면 새 토큰을 잃을 수 있다. 스펙 6절에 위험으로 적었고 고치지 않았다.
- Rust 의 심볼 편집에 Serena 를 쓸 수 없다(`AGENT_PARITY_HANDOFF.md` 8절).
- **격리 환경**은 `/private/tmp/otter-acct7` 에 남아 있다. `rig.sh`(서버와 샌드박스), `fake.mjs`(로그인·한도·모델의 가짜 서버), `page.mjs`(브라우저), `otterminal-acct`(`OTTER_AGENT_BASE` 로 API 주소를 바꾸는 시험용 바이너리)다. 지금은 모두 꺼져 있다.
- 대화형 codex 는 `chatgpt_base_url` 이 https 이고 `/wham/accounts/check` 가 답해야 뜬다. 시험용 인증서는 `CODEX_CA_CERTIFICATE` 로 준다. `codex exec` 는 http 로도 된다.
- `codex login` 의 브라우저 로그인은 주소를 바꿀 수 없다. `--experimental_issuer` 는 `--device-auth` 와 함께일 때만 듣는다.
- 탭에서 `source ~/.zshrc` 를 하면 PATH 의 차례가 바뀌어 shim 을 건너뛸 수 있다.
- 숨은 설정 탭(Codex, pi)이 있으므로 `.mtab` 을 모두 여는 시험은 `:not([hidden])` 을 쓴다.
- `httpapi/src` 에는 자격증명을 뜻하는 낱말을 쓰면 안 된다. git-core 의 시험 `no_credential_words_in_git_surface` 가 막고, crate 하나만 돌리면 보이지 않는다.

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
- `otterminal stop` 이 토큰을 갱신하는 동안에는 1초보다 오래 기다리게 할지. 권장: 지금은 그대로 둔다. 갱신은 쉬는 계정의 토큰이 만료됐을 때만 하고 보통 1초 안에 끝난다. 사용자에게 아직 알리지 않았다.
- `codex queue` 가 메시지 본문을 명령 인자로 넘기는 것을 바꿀지(`AGENT_PARITY_HANDOFF.md` 2.1절).
- 바뀐 파일을 256개까지만 살피는 한계를 알리고 고칠지(`AGENT_REVIEW_ANSWER_HANDOFF.md` 6절).
- bash 훅의 문서 어긋남, 되돌리기용 백업 삭제, V-TAH-15 는 `AGENT_REVIEW_ANSWER_HANDOFF.md` 7절에 있다.
- 로그인이 만료된 탭에서 codex 는 "log out and sign in again" 이라고 안내한다. 그 말대로 탭에서 `codex login` 을 하면 지정한 계정이 아니라 기본 자리에 로그인하고, 활성 계정의 로그인을 덮는다. 덮인 계정은 `다시 로그인 필요` 로 보이고 되살릴 수 있다. 스펙(FR-MAC-21·5)대로지만 사용자가 놀랄 수 있다. 문서에 `다시 로그인` 단추나 `otterctl account login` 을 쓰라고 적는다. 동작을 바꿀지는 사용자에게 묻지 않았다.
