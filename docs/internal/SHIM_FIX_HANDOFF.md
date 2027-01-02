# 인계: shim 고침 넷과 v2.3.3 릴리즈

## 0. 착수 블록 — 이번 세션의 지시

사용자 승인(2027-01-02): "새 세션으로 넘겨서 네 가지를 모두 고치고, 이미 커밋한 연결 끊김 수정과 함께 v2.3.3으로 릴리즈하게 할까요?" 에 "응".

1. 브랜치 `fix/shims` 에서 시작한다. main(v2.3.2, `aa8a32a07`)에서 갈라 연결 끊김 수정을 이미 합쳤다. push 하지 않았다.
2. 2절의 네 가지를 스펙, 실패하는 테스트, 구현의 차례로 고친다. 고침 2 는 설계를 정해야 한다. 코드와 아래 사실로 정할 수 있으면 정하고, 사용자에게 보이는 동작이 갈리면 한 번만 묻는다. 물을 때 권장안을 함께 낸다.
3. 3절의 절차로 v2.3.3 을 릴리즈하고, 이 PC 의 앱을 바꿔 재시작한다. 앞선 네 번의 릴리즈도 재시작까지 했다.
4. 끝나면 4절의 남은 것을 보고한다.

## 1. 어디까지 왔나

- v2.3.2 가 최신 정식 판이고 이 PC 에서 돈다(`~/repo/otterminal/Otterminal.app`).
- `cec3690ba`: 연결 끊김 표시를 하나로 줄였다. 터미널 덮개가 보이면 위쪽 띠를 숨긴다(FR-UQF-235 개정). CHANGELOG 의 [Unreleased] 에 적었다.
- shim 점검을 끝냈다. 코드는 고치지 않았다.

## 2. 고칠 것

shim 은 `rust/crates/helper/runtimebin/src/shim.rs`(claude·codex·omp·pi)와 `gitacct.rs`(gh)다. 가짜 명령을 PATH 에 두고 실제로 돌려 확인했다.

1. **update 실행에서만 자식 PATH 의 `agent-shims` 를 뺀다.** omp 의 updater(`pi-coding-agent/src/cli/update-cli.ts:1019`)는 교체할 파일을 `$which("omp")` 로 찾아 shim 을 집고 `Refusing to replace …/otterminal` 로 실패한다. `run_planned` 와 `run_agent_shim` 이 `env.environ()` 을 그대로 넘긴다. 일반 실행은 PATH 를 그대로 둔다. 에이전트가 띄운 에이전트에도 주입이 필요하다. 모든 에이전트의 `update`·`upgrade`·`install` 에 함께 건다.
   - codex 는 `current_exe` 로 설치 방법을 정해 이 문제가 없다. pi 0.73 은 `argv[1]` 을 쓴다. 최신 pi 와 `claude update` 는 확인하지 못했다.
   - omp 는 19.9.2 로 이미 올라가 있어 `omp update --check` 로는 재현되지 않는다.
2. **설치하지 않은 명령이 있는 것처럼 보이지 않게 한다.** codex 와 pi 가 없는데 `command -v codex` 는 shim 을 내고, 실행하면 127 이다. omp 는 `$which("gh")` 로 gh 가 있는지 본다(`utils/git.ts:2443`, `export/share.ts:614`). shim 은 서버가 뜰 때 `rust/crates/shared/runtime/src/lib.rs` 가 모두 깐다. 진짜 명령이 있을 때만 둘지, 나중에 설치하면 언제 만들지 정한다.
3. **gh 의 로컬 명령을 토큰 없이도 실행한다.** 계정은 있고 토큰이 없으면 `gh completion`·`config`·`alias`·`extension list` 도 거절된다. `.zshrc` 에 gh 자동완성이 있으면 셸을 열 때마다 오류가 난다. `GH_PLAIN`(FR-GAC-83)을 늘린다. 거절 문구에는 토큰을 넣는 자리(설정 ▸ Git ▸ 편집 ▸ 더 보기)를 적는다. 등록한 계정의 토큰만 쓴다는 결정(FR-GAC-82)은 바꾸지 않는다.
4. **claude 의 관리 명령에는 주입과 계정 해석을 하지 않는다.** 지금은 `claude update`·`doctor`·`install`·`--version` 에도 `--settings` 등을 모두 붙인다. 2.1.358 은 받아들인다(`--help` 로 확인). 계정 해석이 실패하면 `claude update` 도 실행되지 않는다(코드로 봄). codex·omp·pi 에는 그대로 넘기는 목록(`PLAIN` 등)이 이미 있다. `claude mcp`·`auth` 는 계정 폴더를 따라야 할 수 있으니 구별한다.

보고한 이: 탭 `1c1ebe9a-7d82-4b12-909e-7bc8d2dafc07`(사용자가 전달을 지시했다). 물을 것이 있으면 `otterctl msg` 로 보낸다.

시험할 때 zsh 는 `$변수` 를 낱말로 나누지 않는다. 여러 낱말의 명령은 bash 로 돌린다.

## 3. 릴리즈 절차 (v2.3.0~v2.3.2 에서 한 대로)

1. 브랜치를 main 에 `--no-ff` 로 병합한다. `CHANGELOG.md` 의 [Unreleased] 아래에 `## [2.3.3] — 날짜` 를 넣고, `rust/Cargo.toml` 의 `version` 을 올리고, `cd rust && cargo update --workspace --offline` 을 한다. 커밋은 `release: v2.3.3 — 판 번호와 변경 이력(…)`.
2. main 을 push 하고 곧바로 태그 `v2.3.3` 을 push 한다. `GIT_SSH_COMMAND` 를 정하지 않는다. 정하면 등록한 계정을 비껴간다.
3. 태그의 `e2e`(35분 안팎)가 실패하면 로그를 읽는다. 바꾼 코드와 무관하면 `e2e` 를 먼저, 이어서 `release` 를 "Re-run failed jobs" 로 다시 돌린다. `release` 의 `e2e-gate` 가 그 커밋의 최신 e2e 를 보기 때문이다. 내 시험이 늘 실패하면 고치고, 발행 전이면 태그를 옮긴다.
4. `gh` 는 로그인하지 않았다. 로그와 다시 돌리기는 `ego-browser` 스킬로 GitHub 화면에서 한다. 상태는 `api.github.com` 을 로그인 없이 본다. 시간당 60번이 상한이라 한 번에 모아 2분마다 본다.
5. 발행되면 `Otterminal-darwin-universal.app.zip` 을 받아 `SHA256SUMS` 로 확인한다. 지금 앱을 `~/otterminal-backup-2.3.2/` 로 옮기고 그 자리에 넣은 뒤 `Otterminal.app/Contents/MacOS/otterminal start` 를 한다. 세션은 유지된다. 앞뒤로 탭의 `shellPid` 를 견준다.

## 4. 남은 것과 배운 것

- **조사할 것(승인 범위 밖)**: Windows e2e `git-tag.spec.ts:203`(V187)이 v2.3.2 를 두 번 막았다. 커밋 메뉴의 태그 생성이 "확인하는 중…" 에 20초 넘게 머문다. 메뉴가 서버의 답을 놓치는 경합으로 의심되지만 확인하지 않았다.
- **gh 확인(V-GAC-9)**: 사용자가 gh 토큰을 넣은 뒤에 한다. 진짜 push 는 확인했다.
- 가끔 실패하는 시험: 텔레그램 `bridge/home/tests.rs:251`, `term-scroll-touch.spec.ts:222`(Windows), `editor-uxqa-state.spec.ts:73`, `toolclient` 의 `auto_reconnect_to_replacement`, `otter-daemon-chat` 의 `hole_is_requested_and_filled`.
- 이 탭에는 등록한 계정의 `GIT_CONFIG_*` 가 있다. e2e 와 cargo test 는 그것을 빼고 돌린다. 빼지 않으면 `V-GAC-3` 이 실패한다: `env $(env | grep -oE '^GIT_CONFIG_[A-Z0-9_]+' | sed 's/^/-u /') npx playwright test … --reporter=line`.
- `make gates` 는 clippy(Rust 1.100)와 `check-cross.sh` 에서 멈춘다. 나머지 `scripts/check-*` 를 따로 돌리고 `npm run unit`·`typecheck`·`npx eslint .` 를 더한다. CI 의 `cargo deny` 는 이 PC 에 없다. 새 보안 권고로 실패할 수 있다.
- CSS 는 파일마다 410줄이 상한이다. `style-activity.css`·`style-system.css` 는 꽉 찼다.
- 스펙의 결정을 고치면 `cargo run -q --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions` 를 저장소 뿌리에서 돌린다.
- `rust/target` 은 사용자 지시로 지웠다. 첫 빌드가 오래 걸린다.
- 포트 58198 의 `./otterminal`(PID 65602)은 이 작업의 것이 아니다. `scripts/shots/manual.sh` 는 그것을 끄고 지우므로, 그림을 찍을 때는 포트와 폴더를 바꾼 사본을 쓴다.

## 5. 유효한 사용자 결정

- 이 프로젝트의 커밋은 `dongyoonkim` 명의다. 커밋에 AI 서명을 넣지 않는다. 코드에 주석을 새로 쓰지 않는다. 답은 한국어로, 쉽고 자세히 한다.
- 태그를 먼저 올리고 실패하면 실패한 작업만 다시 돌린다.
- 릴리즈에 필요한 일은 되묻지 말고 알아서 한다.
- "패치버전" 은 정식 판이다. 베타가 아니다.
- 연결 끊김은 가운데 표시만 남긴다. 터미널이 없는 화면에서만 위쪽 띠를 쓴다.
