# 착수 문서 — codex · pi 의 여러 계정

- 씀: 2026-12-29. 세 번째 세션이 범위를 정하고 스펙의 초안을 쓴 뒤 넘긴다
- 읽는 사람: 이 일을 잇는 다음 세션

## 착수 블록

사용자의 지시(2026-12-29, 채팅, 원문):

> 실제 해당 기능을 하고있는 다른 프로젝트트 및 우리 프로젝트 양쪽을 전부 참고해서 만들도록해. 조서 더 한뒤 스팩 보강하여 시작

1. 읽는다: 이 문서 전부 → `AGENT_ACCOUNTS_SRS.md` 전부 → `CLAUDE_ACCOUNTS_SRS.md` 3절·4절·7절 → `AGENT_PARITY_RESEARCH_2026-12-28.md` 9절 → `AGENT_REVIEW_ANSWER_HANDOFF.md` 5절·6절(규약과 격리 실행) → `AGENT_PARITY_HANDOFF.md` 6절·8절.
2. 상태를 확인한다: worktree `/Users/dykim/personal/otterminal-uxqa/term`, 브랜치 `feat/agent-review-answer`, `git status`, `otterctl todo list`.
3. `chat_direct` 로 사용자와 개인채팅을 열어 이어받았다고 짧게 알린다. 사용자는 새 세션이 새 개인채팅으로 인사한다고 알고 있다. 참가자 id 는 앞 문서 5절에 있다. 앞 세션의 방은 읽을 수 없다.
4. **조사를 더 한다.** 2절의 두 갈래다.
5. **스펙을 보강한다.** 조사 결과를 문서로 남기고 `AGENT_ACCOUNTS_SRS.md` 를 고친다. 무엇이 왜 바뀌었는지 채팅으로 짧게 알린다.
6. **곧바로 구현을 시작한다.** 사용자가 "스팩 보강하여 시작" 이라고 했다. 순서는 스펙 9절이고, 묶음마다 실패하는 시험 → 구현 → 커밋이다. 다만 정한 범위(3절)를 바꾸거나 위험이 커지는 것이 나오면 멈추고 묻는다.
7. 병합·push·릴리즈·운영 앱 교체, 진짜 계정을 쓰는 확인은 하기 전에 사용자에게 묻는다.

## 1. 끝난 것

| 커밋 | 내용 |
|---|---|
| `6f345dba0` → `bce27fc99` | "나중에 보기" 와 "카드에서 바로 답하기" 의 스펙. 사용자가 하지 않기로 해서 거뒀다 |
| `3ad105976` | `AGENT_ACCOUNTS_SRS.md` 초안(FR-MAC-1~83). 사용자가 요약을 보았고, 위의 지시로 답했다 |

이 브랜치에서 한 일은 문서뿐이다. 코드는 바꾸지 않았다. push 하지 않았다.

## 2. 더 할 조사

### 2.1 다른 프로젝트

이번 세션은 codex·pi 의 소스만 읽었다. 여러 계정을 다루는 다른 프로젝트는 찾아보지 않았다.

- codex 의 여러 계정을 바꾸거나 한도를 보이는 공개 프로젝트를 찾는다. 이름을 짐작하지 말고 검색해서 확인한다. pi 의 것도 있는지 본다.
- omp 는 여러 계정과 한도가 들어 있는 본보기다. 받아 둔 소스가 있다: `/private/tmp/otter-agent-parity/omp/node_modules/@oh-my-pi/pi-ai/src/` 의 `auth-storage.ts`, `usage/openai-codex.ts`, `usage/openai-codex-reset.ts`, `auth/usage*.ts`. 아직 읽지 않았다.
- cswap 은 claude 쪽의 본보기다. 어디서 무엇을 가져왔는지는 `CLAUDE_ACCOUNTS_SRS` 1.4절과 2.3절에 있다.
- 프로젝트마다 본다: 로그인을 어디에 몇 벌 두는가, 갱신 토큰이 서로 무효가 되는 일을 어떻게 막는가, 도는 세션을 어떻게 다루는가, 한도를 무엇으로 얼마나 자주 읽는가, 자동 전환의 기준, 알려진 사고(이슈). 라이선스도 적는다. 코드를 옮겨 오지 않고 방법만 참고한다.
- 검색어와 요청에 사용자, 회사, 이 프로젝트의 이름을 넣지 않는다. 받은 소스는 새 빈 폴더에 두고 실행하지 않는다.

### 2.2 우리 프로젝트

- `rust/crates/webserver/domain/claudeacct/src` (6,561줄)를 끝까지 읽는다. 이번 세션은 공개 함수의 목록과 `service.rs` 의 `switch`, `shim.rs` 앞부분만 읽었다.
- 형식과 무관해 보이는 파일: `mappings.rs`, `policy.rs`, `pace.rs`, `smart.rs`, `auto.rs` 의 순위 셈, `history.rs`, `store.rs`. 정말 떼어 낼 수 있는지 확인하고 D-MAC-8 을 확정한다.
- 붙는 자리: `httpapi/src/claude_accounts.rs`(811줄), `helper/runtimebin/src/shim.rs` 의 `run_planned` 와 `claude_launch_dir`, `agentadapter/src/codex_home.rs`, `agentadapter/src/launch.rs`, `web/js/core/claude-maps.js`·`claude-accounts-*.js`·`settings-claude*.js`.
- `run_planned` 는 서버에 묻지 않는다. 계정을 묻는 걸음을 여기에 더해야 한다.

## 3. 정해진 범위

- 사용자의 말(2026-12-29, 채팅): "다 별로다 다중 계정만 하자", 권장 범위를 본 뒤 "일단 이대로 가자".
- codex 는 claude 와 같은 수준(등록, 탭·폴더별 지정, 한도, 전환, 자동 전환). pi 는 등록과 탭·폴더별 지정까지. omp 는 만들지 않는다.
- 정보보호팀의 승인 범위는 사용자가 확인했다(`AGENT_PARITY_SRS` D-AGP-4).
- 요약에서 사용자에게 알린 것: 계정 정지 위험, 진짜 계정 확인은 만든 뒤에 따로 묻는다, 키체인에 로그인을 둔 codex 는 안 된다, 자동 전환은 꺼진 채로 시작한다.

## 4. 이 세션이 배운 것

소스는 codex 0.180.0(`/private/tmp/otter-agent-parity/codex-src/codex/codex-rs`)과 pi 1.12(`/private/tmp/otter-agent-parity/pi/node_modules/@earendil-works/pi-coding-agent`)다. 모두 읽어서 안 것이고 돌려 보지 않았다.

- **갱신 토큰은 한 번만 쓸 수 있다.** `login/src/auth/manager.rs` `classify_refresh_token_failure`. 같은 로그인을 두 곳에 복사하면 한쪽이 `refresh_token_reused` 로 죽는다. 스펙의 D-MAC-2(복사하지 않고 옮긴다)가 여기서 나왔다.
- **도는 codex 는 파일의 계정이 자기 것과 다르면 갱신하지 않는다.** 같은 파일 `reload_if_account_id_matches` 가 `Skipped` 를 주면 토큰을 쓰지 않고 오류를 낸다. 갱신 토큰은 살아 있다. 견주는 값은 account id 뿐이므로, **같은 작업 공간을 쓰는 다른 사용자**이면 가려내지 못할 수 있다. 확인이 필요하다.
- 토큰을 쓴 뒤의 저장은 `persist_rotation` 이 앞의 토큰과 견주어 한다. 갱신 요청을 보낸 뒤 저장하기 전에 로그인을 옮기면 새 토큰을 잃을 수 있다. 전환이 `auth.lock` 만으로 이것을 막는지 확인하지 않았다.
- `auth.lock` 은 `CODEX_HOME` 아래에 생긴다(`storage.rs` `lock_for_write`). 계정 홈마다 `auth.json` 과 `auth.lock` 이 같은 자리를 가리켜야 잠금이 통한다.
- codex 는 로그인 파일이 하드 링크이면 쓰기를 거절한다(`storage_file.rs`). 심볼릭 링크만 쓴다.
- 갱신은 만료 5분 전이나 마지막 갱신 뒤 8일이 지났을 때 한다. client id 와 주소는 `manager.rs` 의 `CLIENT_ID`, `REFRESH_TOKEN_URL` 이고, 로그인에 `oauth_provenance` 가 있으면 그 값을 쓴다.
- 한도는 `{base}/wham/usage` 이고 헤더에 account id 가 들어간다(`backend-client/src/client.rs` `headers_with`). 창은 `primary_window`·`secondary_window` 이고 필드는 `used_percent`·`limit_window_seconds`·`reset_after_seconds`·`reset_at` 이다.
- `auth.json` 의 `other_sessions` 는 codex 가 만드는 중인 계정 둘의 저장이다(`storage/saved_sessions.rs`, 기능 이름 `chatgpt_account_switching`, 기본 꺼짐).
- pi 는 `auth.json` 과 `settings.json` 을 제자리에 쓴다. 링크가 남는다. 새 판은 링크를 푼 파일에 잠금을 건다.
- 이 PC 의 PATH 에 codex 는 shim 만 있다. 격리 실행용 codex·omp·pi 는 `/private/tmp/otter-agent-parity` 에 있다.
- 결정 색인: `RUSTUP_TOOLCHAIN=1.96.0 cargo run -q --locked --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions` 뒤에 `bash scripts/check-decisions.sh`.
- 사용자는 긴 요약보다 짧은 요약을 바란다. "스펙을 요약해서 보여줘" 라고 다시 청했다.

## 5. 변하지 않는 규약

`AGENT_REVIEW_ANSWER_HANDOFF.md` 5절과 같다. 새 주석을 쓰지 않는다. 커밋 메시지에 AI 서명을 넣지 않는다. 운영 서버(:58146, `~/.otterminal`)를 건드리지 않는다. `pkill`·`killall` 을 쓰지 않는다. 다른 에이전트를 더 띄우지 않는다. 토큰과 키를 코드·문서·채팅에 싣지 않는다. 사용자의 진짜 `~/.codex`·`~/.pi`·`~/.omp` 의 로그인 파일을 열지 않는다. 시험은 진짜 서버에 요청을 보내지 않는다.

하지 않기로 한 것은 다시 제안하지 않는다: 코드 훑기와 `F7`, 알림 "나중에 보기" 와 최근 알림, 텔레그램에서 선택지 고르기, 카드에서 바로 답하기, 닫은 탭 되돌리기, 지운 파일 보관, 편집 되살리기, 글로 보기.

## 6. 답을 기다리거나 물을 것

채팅에서 물음은 하나씩, 권장 답과 함께 한다. 급하지 않다.

- `codex queue` 가 메시지 본문을 명령 인자로 넘기는 것을 바꿀지(`AGENT_PARITY_HANDOFF.md` 2.1절).
- 바뀐 파일을 256개까지만 살피는 한계를 알리고 고칠지(`AGENT_REVIEW_ANSWER_HANDOFF.md` 6절).
- bash 훅의 문서 어긋남, 되돌리기용 백업 삭제, V-TAH-15 는 `AGENT_REVIEW_ANSWER_HANDOFF.md` 7절에 있다.
