# 인계: e2e 흔들림 정리 (E2E_STABILIZE)

> 작성: 2026-12-03. 넘기는 세션: `dev-update` 탭(맥락 43%에서 넘김)
> 직전 커밋: `d7e4aeeb` (main, **push 안 함**)

## 1. 할 일

**사용자 요청(원문)**: "흔들리는 테스트들 없애거나 안흔들리게 만들 수 있어? 매번 너무 흔들려서 테스트가 안 돼"
**사용자 결정(2026-12-03, 확정)**: **고치고, 안 되면 격리.** 원인을 찾아 시험 또는 앱을 고친다. 고치지 못한 것만 `@quarantine` 으로 격리해 게이트에서 뺀다. 재시도·대기 상한은 늘리지 않는다.
**스펙**: `docs/internal/E2E_STABILIZE_SRS.md` (승인·구현중). §2 실측, §3 요구 FR-EST-1~8, §4 TC-EST-1~6, §7 순서. **이 문서가 단일 진실 공급원이다.**

## 2. 어디까지 왔나

| 커밋 | 내용 |
|---|---|
| `d7e4aeeb` | FR-EST-1·2 완료. `scripts/lib/e2e-proc.mjs`(+`.d.mts`) — `stopChild`(SIGTERM 뒤 5초 지나면 SIGKILL) · `orphanPids` · `killOrphans`. `e2e/fixtures.ts` 워커 정리가 `await stopChild(child, SERVER_STOP_GRACE_MS)`. `e2e/global-setup.ts` 가 시작할 때 `killOrphans(E2E_PORT0, E2E_PORT0+10)`. 시험 `scripts/test/e2e-proc.test.mjs`(TC-EST-1a~c·2a·b, 5건 통과). SRS 에 원인 분석 기록 |
| `be2737c1` | v2.0.2 릴리스 커밋(이미 push·태그·발행 완료) |

## 3. 남은 일 — 이 순서로

1. **FR-EST-3 (앱 결함, 가장 중요)** — 파일 감시 등록이 채널 `hello` 를 막는다. SRS §2.2 「원인 확정」 을 먼저 읽어라.
   - `rust/crates/webserver/fswatch/src/manager.rs:163` `Manager::set` 이 상태 잠금(`st: Mutex<State>`)을 쥔 채 `self.start(&mut g)`·`self.acquire(&mut g, d)` 를 한다. 대상이 홈 전체면 오래 걸린다
   - 같은 잠금을 `attach`(:135)가 쓰고, `attach` 는 채널 `hello` 경로에서 불린다: `channel/mod.rs` `channel_session` → `channel_hello`/`channel_client`(`channel/cmd.rs:42`) → `attach_channel_leases`(`commands.rs:259`) → `w.attach(cid)`. 동기 std Mutex 라 async 워커도 함께 막힌다
   - `api_fs_watch`(`httpapi/src/fs_watch.rs`)는 async 함수 안에서 `watch.set` 을 동기로 부른다
   - 고칠 방향(SRS FR-EST-3): 무거운 일(백엔드 시작·감시 붙이기)을 잠금 밖으로, `api_fs_watch` 는 `spawn_blocking`. 먼저 `start`·`acquire` 가 하는 일을 읽고(백엔드가 무엇인지 — macOS 는 ANCHORED 기준점 감시) 잠금 밖으로 뺄 수 있는 경계를 정해라. 단위 시험(감시 등록이 끝나지 않은 동안 `attach` 가 바로 돌아온다)을 먼저 쓰고 실패를 확인한 뒤 고친다
   - 확인: `npx playwright test e2e/git-sidebar.spec.ts --retries=0` 이 **release 바이너리**로 22건 전부 통과(지금은 8건 실패, 번갈아 난다)
2. **FR-EST-3b** — e2e 서버의 편집기 루트가 실제 홈이 되지 않게(워커 홈 아래로). **3을 고친 뒤에** 적용(먼저 하면 앱 결함이 가려진다). e2e 서버 env 는 `e2e/fixtures.ts` `otterServer` 의 `hermeticEnv()`. 편집기 루트가 무엇으로 정해지는지 서버 코드에서 확인(`entries.roots()`)
3. **FR-EST-4·5** — SRS §2.1 표를 위에서부터: `uiux-sweep-fix.spec.ts:232`(12회 중 8) → `ux-audit-fix.spec.ts:149` → `ux-audit-fix-7.spec.ts:103` → 2회짜리들 → `git-live-triggers.spec.ts:63·74`(폴링을 `_stop()` 한 직후 `pollOn=false` 를 단정하는데 포커스·가시성 계기가 다시 켠다 — windows CI). 고친 것은 `--repeat-each=10 --retries=0` 통과가 조건
4. **FR-EST-6~8 격리 장치** — `@quarantine` 꼬리표, `docs/internal/E2E_QUARANTINE.md` 표, 게이트 실행의 `--grep-invert @quarantine`(`scripts/e2e-shard-run.sh`·CI `.github/workflows/e2e.yml`), `make e2e-quarantine`, 표·꼬리표 불일치 검사를 `make gates` 에
5. **TC-EST-6** — `make e2e` 2회 연속 flaky 0 · failed 0. 끝나면 SRS 상태 `승인·구현완료`, `QUALITY_FLAKY_SRS` §1.3 개정(SRS §8)

## 4. 이 세션이 배운 것

- **진단 방법이 통했다**: 임시 스펙 `e2e/zz-diag.spec.ts`(`test.describe.serial` 로 a→b 두 시험, b 에서 DOM·`/api/state`·워커 홈의 `server.log`/`daemon.log` 덤프, `page.on('websocket')` 으로 `framesent`/`framereceived` 기록)로 원인을 잡았다. 결정적 증거: 실패할 때 브라우저는 `hello` 만 보내고 받은 프레임 0. 진단 파일은 지웠다 — 커밋하지 마라
- `OTTER_E2E_PREBUILT_BIN=<바이너리>` 로 빌드 없이 원하는 바이너리를 쓸 수 있다. **debug 바이너리로는 git-sidebar 가 통과한다** — 반드시 release(`rust/target/aarch64-apple-darwin/release/otterminal`)로 재현하라
- e2e 는 web/js 를 디스크에서 읽지만, 기본 실행(빌드 포함)은 JS 를 바꾸면 release 를 다시 빌드한다(1.5분)
- 고아 서버는 `kill`(SIGTERM)로 안 내려가는 경우가 있다 — `kill -9`. 확인: `ps -axo pid,command | grep otterminal-e2e` · `lsof -nP -iTCP:60147-60240 -sTCP:LISTEN`
- `make e2e` 출력을 `sed` 로 거르면 한글 바이트로 `sed: RE error: illegal byte sequence` 가 나 파이프가 죽고 make 까지 죽는다. **파일로 받아라**: `make e2e > /tmp/otter-e2e.log 2>&1`, 거를 때 `LC_ALL=C grep -a`
- `make e2e` 전량은 20분 이상 걸린다. 사용자가 오래 기다리는 것을 싫어한다 — 파일 단위로 좁혀 돌리고 전량은 마지막에
- CI 기록 모으기: `gh run view <id> -R Biisairo/otterminal --log` 를 perl 로 거르면 flaky/failed 목록이 나온다(SRS §2.1 의 표가 그렇게 만들어졌다). 287건이 한 회차에 몰린 것은 흔들림이 아니라 그 커밋의 결함이었다
- 로컬 동시성은 이미 낮다(`E2E_JOBS=2 × E2E_WORKERS=1`). 로컬 흔들림의 주원인은 부하가 아니라 위의 앱 결함과 고아 서버다
- `d24fae84`·`977c2b1f` 는 원인이 아니다(되돌려 확인함)

## 5. 규약 (변하지 않는다)

- 대답은 한국어. 스펙(IEEE 29148) → 시험(수정 전 실패 확인) → 구현
- 코드에 주석을 쓰지 않는다. 커밋 메시지에 AI 서명 금지. 형식 `fix(영역): 한국어 요약 — 이유`
- 심볼 탐색은 LSP → Serena → grep(Serena 는 이 저장소가 등록돼 있지 않다)
- 커밋 전 `make gates` 초록. 게이트 함정: OS 이름은 `std::env::consts::OS` 대신 `cfg!`(이음매 규칙) · SRS 상태는 enum(`승인·구현중` 이면 바로 아래 `> **남은 것**:` 줄 필수) · e2e 는 `app.testing.<이름>`(앞의 `_` 를 뗀 이름)만 · JS 파일 500줄 이하 · `docs/internal/decisions.md` 는 생성물(`cargo run -q --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions`)
- **push 는 `origin`(회사 키 dongyo12)으로 안 된다.** 소유자 키 별칭 `bii` 로: `git push bii:Biisairo/otterminal.git main`. push 는 사용자가 요청할 때만
- 문서와 코드가 다르면 코드를 따르고, 다른 점은 작업 끝에 사용자에게 보고
- 사용자에게 파일을 보일 때는 `otterctl open-editor --at <자기 탭 uuid> <경로>`

## 6. 사용자에게 보고할 것(이 세션에서 남은 것)

- `d7e4aeeb` 는 push 하지 않았다
- 앱 결함(FR-EST-3)은 실사용에도 닿는다: 편집기 루트가 홈인 사용자가 저장소 탭을 연 직후에 새로 붙는 화면(재연결·새 탭·휴대폰)이 멈출 수 있다
