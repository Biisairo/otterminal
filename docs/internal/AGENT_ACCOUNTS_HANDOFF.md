# 착수 문서 — codex · pi 의 여러 계정

- 씀: 2026-12-29. 네 번째 세션이 조사, 스펙 보강, 구현 ①을 끝내고 넘긴다
- 읽는 사람: 이 일을 잇는 다음 세션

## 착수 블록

사용자의 지시(2026-12-29, 채팅, 원문):

> 실제 해당 기능을 하고있는 다른 프로젝트트 및 우리 프로젝트 양쪽을 전부 참고해서 만들도록해. 조서 더 한뒤 스팩 보강하여 시작

조사와 스펙 보강은 끝났고 구현을 시작했다. **다시 조사하지 말고 구현을 잇는다.**

1. 읽는다: 이 문서 전부 → `AGENT_ACCOUNTS_SRS.md` 전부 → `AGENT_ACCOUNTS_RESEARCH_2026-12-29.md` 3절·4절·5절 → `AGENT_REVIEW_ANSWER_HANDOFF.md` 5절·6절(규약과 격리 실행) → `AGENT_PARITY_HANDOFF.md` 6절·8절. `CLAUDE_ACCOUNTS_SRS.md` 는 FR-CAC 번호가 나올 때 그 항목만 찾아 읽는다(전체는 길다).
2. 상태를 확인한다: worktree `/Users/dykim/personal/otterminal-uxqa/term`, 브랜치 `feat/agent-review-answer`, `git status`, `otterctl todo list`.
3. `chat_direct` 로 사용자와 개인채팅을 열어 이어받았다고 짧게 알린다. 참가자 id 는 `AGENT_REVIEW_ANSWER_HANDOFF.md` 5절에 있다. 앞 세션의 방은 읽을 수 없다.
4. 2절의 ②부터 차례로 한다. 묶음마다 실패하는 시험 → 구현 → 커밋이다. 스펙은 승인되었으므로 묶음마다 확인을 받지 않는다.
5. 정한 범위(4절)를 바꾸거나 위험이 커지는 것이 나오면 멈추고 채팅으로 묻는다.
6. 병합·push·릴리즈·운영 앱 교체, 진짜 계정을 쓰는 확인(V-MAC-9)은 하기 전에 사용자에게 묻는다.

## 1. 끝난 것

| 커밋 | 내용 |
|---|---|
| `ae1bde0a0` | 조사 문서와 스펙 보강. 바뀐 점은 스펙 10절. 사용자에게 채팅으로 알렸다 |
| `0a100557d` | ① `claudeacct` 의 조회 엔진·자동 전환·폴더 규칙을 자격증명에서 갈랐다. claude 의 시험 207건과 `httpapi` 의 1,044건이 시험을 고치지 않고 통과했다. clippy 통과. e2e 와 전체 workspace 는 돌리지 않았다 |

push 하지 않았다.

### 1.1 ①이 만든 것

모두 `rust/crates/webserver/domain/claudeacct/src` 에 있다.

- `source.rs` 의 `trait AccountSource`: 자격증명을 다루는 부분이다. `type Cred`, `type Api`, `const LOG`(기록의 머리말)와 함수 `store`·`dir`·`sync_active`·`live_is_account`·`skips_as_candidate`·`switch`·`prepare`·`find`·`saved`·`fingerprint`·`expired`·`expires_at`(초)·`login_expires_at`(초, 모르면 0)·`refresh`·`usage`·`parse`·`resets` 가 있다. claude 의 `Service` 가 구현한다.
- `Engine<B: AccountSource = Service>`, `Auto<B = Service>`. 다른 구현으로 만들 때는 `Engine::with_source(svc, api, now)` 를 쓴다. `Engine::new` 와 제한 초기화(`claim` 등)는 claude 전용이다.
- `MappingStore { dir, store }`: 폴더·탭 지정. `resolve` 의 `config_dir` 은 비어 있고 부르는 쪽이 채운다.
- `Store::patch`·`Store::reorder`, 공개한 `Store::update_locked`.
- **아직 가르지 않은 것**: `Alert::text`·`text_en` 의 글에 "Claude" 가 박혀 있다. codex 의 알림은 이름을 바꿀 자리가 필요하다(claude 의 글은 그대로). `Sentinel` 의 문구 일부와 API 오류 코드(`claude_*`)도 claude 의 것이다.

## 2. 남은 일과 순서

Todo 에도 같은 번호로 있다.

**② pi 로그인 묶음** (FR-MAC-6·7·20~22·25·26, NFR-MAC-2·7)
- 새 crate 를 두고(이름의 안: `otter-webserver-domain-agentacct`) `claudeacct` 의 `Store`·`MappingStore` 를 쓴다. 자리는 `<home>/agent-accounts/pi/`. 홈 아래에 폴더를 더하므로 `homelayout.rs`, `otterenv/src/names.rs`, `getting-started.md` 의 표, `go_cli_golden.json` 을 함께 고친다.
- 묶음을 만들 때 `<id>/auth.json` 을 `{}` 와 0600 으로 만든다. 그 뒤로는 내용을 읽지 않는다.
- 서버는 `/api/agent-accounts/launch?agent=pi` 로 **로그인 파일의 경로만** 알려 준다. pi 의 계정 홈은 shim 이 만든다(`agentadapter` 의 `codex_home.rs` 와 같은 방식). 거기의 `follow`·`link` 를 함께 쓸 수 있게 가른다.
- `helper/runtimebin/src/shim.rs` 의 `run_planned` 는 서버에 묻지 않는다. `claude_launch_dir` 을 본보기로 묻는 걸음을 더하고 `LaunchCtx` 에 계정(id, 로그인 파일)을 싣는다.
- pi 의 폴더에 무엇이 있는지는 조사 문서 4절에 있다. 폴더는 원래 자리에 미리 만들어야 한다. 끊어진 링크 위에는 `mkdir` 이 실패한다.
- pi 는 하위 명령일 때 실행 계획이 비어 있다(`subcommand_like`). 그때도 계정은 적용되어야 한다.

**③ codex 등록·로그인·지정·실행** (FR-MAC-1~8·20~27, 갱신은 뺀다)
- 계정 경로는 `<home>/agent-accounts/codex/<id>/auth.json` 이다. 활성이면 기본 자리로 이은 링크, 아니면 진짜 파일이다. 계정 홈의 링크는 언제나 계정 경로를 가리키고 바뀌지 않는다.
- 주인은 `id_token` 의 `https://api.openai.com/auth` 안의 `chatgpt_user_id`(없으면 `user_id`)와 `chatgpt_account_id`(파일의 `tokens.account_id` 가 앞선다)다. `Account` 의 `account_uuid`·`org_uuid` 에 넣으면 된다.
- 지금 `codex.rs` 의 `launch_plan` 은 대화를 여는 명령(`opens_chat`)에만 계정 홈을 만든다. 계정이 지정되면 `login`·`logout` 이 아닌 모든 명령에 만들어야 한다.
- 계정 홈의 이름은 원래 폴더와 계정 id 를 함께 해시해 `codex-<12자>` 를 지킨다. `.otterminal-origin` 표시도 그대로 둔다.
- shim 은 pid 를 보낸다. unix 는 `exec` 라 pid 가 같고, Windows 는 자식의 pid 다(FR-MAC-27).
- `otterctl account login --agent codex` 는 빈 폴더에 `cli_auth_credentials_store = "file"` 을 적은 `config.toml` 을 두고 진짜 codex 의 `login` 을 실행한다.

**④ codex 수동 전환과 복구** (FR-MAC-60~62, NFR-MAC-4)
- 차례는 스펙 FR-MAC-60 이다. 재현에 쓴 `/private/tmp/otter-macct-probe/probe.mjs` 의 `swap` 이 그 차례다: 앞 계정은 기본 자리의 하드 링크를 임시 이름으로 만들어 계정 경로에 이름 바꾸기, 고른 계정도 같은 방법으로 기본 자리에, 마지막에 고른 계정의 계정 경로를 링크로. 잠금은 그 스크립트에 없다.
- 잠금은 둘이다: 원래 폴더의 `auth.lock`, 그리고 푼 파일 옆의 `auth.json.lock`(기본 자리와 두 계정 경로). codex 는 Rust 표준 라이브러리의 `File::lock`·`try_lock` 을 쓴다. 같은 것을 쓴다. 둘째 잠금은 5초까지만 기다린다.
- codex 는 이름이 둘인 파일에 쓰지 않는다. 도중에 끊긴 뒤의 복구가 하드 링크를 남기면 안 된다.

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
