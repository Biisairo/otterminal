# 착수 문서 — UX·QA 감사 발견 267건의 수정과 ADE·IDE 비교 분석

- 고침: 2026-12-28 07:30, D-UQF-6 과 남은 12건을 마친 세션 (그 앞의 판은 `ab6631258`)
- 읽는 사람: 이 일을 잇는 다음 세션. 아래 착수 블록이 지시 전부다

## 착수 블록

사용자의 지시(2026-12-27, 원문):

> "작게라도 찾은 문제를 모두 해결해보자. 모든 문제가 완벽하게 수정 된 이후 현재 동작을 무조건 유지하지 않아도 되니 다양한 ade, ide 의 동작들을 참고해 개선방향을 분석해보자."

1. 읽는다: 이 문서 → [`UX_QA_FIX_SRS.md`](./UX_QA_FIX_SRS.md) → [`FEATURE_DEV_RULES.md`](./FEATURE_DEV_RULES.md) 2~4절. 감사 보고서와 영역별 부록은 6절에서 읽는다.
2. 상태를 확인한다: `git -C ~/personal/otterminal-uxqa/int status`, `git worktree list`, `otterctl todo list`.
3. **열한 영역을 모두 병합했다.** 요구사항 267건 가운데 266건이 완료이고 FR-UQF-46 하나가 보류다. 맡긴 에이전트는 모두 끝났고 탭도 닫았다.
4. 5절의 짧은 일은 끝났다. 전체 검증도 한 번 돌렸고, 감사 재실행은 **S1·S2 38건과 S3·S4 228건 모두** 끝났다(6절). 고칠 것 17건을 찾아 열다섯을 고쳤고, 둘은 정해진 동작이라 두었다(SRS 4.1).
5. D-UQF-6(`9556db841`)과 남은 12건(`01e93079d`)을 마쳤고 e2e 전량을 다시 돌렸다(6절). SRS 는 `승인·구현완료` 다. **이번 세션의 일은 6이다.** 사용자가 새 세션에서 이어 가라고 정했다(2026-12-28). 시작하기 전에 2절의 zbus 설명을 사용자에게 먼저 보이고 답을 묻는다. 답을 기다리는 동안 6을 한다.
6. ADE·IDE 의 동작을 조사해 개선 방향을 분석한 문서를 썼다(7절): [`UX_DIRECTION_RESEARCH_2026-12-28.md`](./UX_DIRECTION_RESEARCH_2026-12-28.md). 무엇을 만들지는 그 문서 6절의 물음에 사용자가 답한 뒤 정한다.
7. 사용자에게 보고하고 main 병합 여부를 묻는다. **main 병합과 push 는 사용자가 확인하기 전에 하지 않는다.**

## 1. 끝난 것

통합 브랜치는 `fix/ux-qa-2026-12`, 자리는 `~/personal/otterminal-uxqa/int` 다.

| 일 | 결과 | 커밋 |
|---|---|---|
| 감사·재검증·수정 스펙 | 발견 267건, FR-UQF-1~267 | `b7db4350`, `6665cbb6` |
| 결정 D-UQF-5 | 부팅 JS 상한은 올리지 않는다 | `f34acce9` |
| 명령 팔레트 단추의 ⌘ 아이콘 | 사용자가 따로 말한 것. 끊긴 고리를 이었다 | `617bb2d0` |
| a11y-conn | 24건 완료 | `c2c6610d` |
| layout | 18건 완료 | `0dc6cf68` |
| terminal | 27건 완료, 1건 보류(FR-UQF-46) | `9eaa0c50` |
| git-work | 30건 완료 | `a5bfce4f` |
| chat-popup | 25건 완료 | `bfa017a1` |
| settings | 31건 완료. 합친 뒤 드러난 분할 단추의 영어 이름도 고쳤다(FR-UQF-234) | `ddbf7b17`, `e5b1828c` |
| mobile (2차) | 19건 완료(207 은 agents 몫) | `0a20ab885` |
| cli (2차) | 19건 완료 | `62e98e24a` |
| git-hist (2차) | 29건 완료 | `d333515b5` |
| agents (2차) | 22건 완료(mobile 의 207 포함) | `356caaa7a` |
| editor (2차) | 22건 완료 | `cfa13e7d1` |
| CHANGELOG | `[Unreleased]` 에 열한 영역의 변경을 모았다 | `898953aa1` 과 위의 세 병합 |
| 부팅 JS 줄이기 | Claude 계정 화면을 지연 묶음 `cacct` 로 옮겼다. ko 1,160,120 → 1,140,647 B | `3951bafc` |

병합본에서 잰 것:

| 무엇 | 언제 | 결과 |
|---|---|---|
| 1차에서 바뀐 Rust crate 23개의 시험 | `bfa017a1` | 2,677 통과 · 0 실패 · 6 무시 |
| 단위(`web/js/test`, `scripts/test`) | `3951bafc` 와 같은 내용(`401d469c`) | 2,390건 중 2,389 통과 · 0 실패 · 1 건너뜀 |
| 게이트 `scripts/check-*`(`check-cross` 제외), typecheck, eslint | `401d469c` | 통과 |
| e2e — layout·a11y 관련 | `0dc6cf68` | 136 통과 |
| e2e — terminal 관련 | `9eaa0c50` | 95 통과 |
| e2e — git 62개 스펙 | `d9c8f3b1`(git-work 에이전트) | 639 통과 · 1 실패(배치 기준선, 4절) |
| e2e — 채팅·팝업·간선 | `bfa017a1` | 185 통과 |
| e2e — 계정 화면·부팅 묶음 | `3951bafc` | 44 통과 |
| 단위 | settings 를 합친 뒤 | 2,395건 중 2,394 통과 · 0 실패 · 1 건너뜀 |
| settings 가 바꾼 Rust crate 9개의 시험 | settings 를 합친 뒤 | 1,550 통과 · 0 실패 |
| e2e — settings 와 크기 토큰에 걸리는 65개 스펙 | `ddbf7b17` | 655 통과 · 3 실패 · 1 흔들림 · 3 건너뜀. 네 건은 고친 뒤 그 스펙을 다시 돌려 통과했다 |
| 단위 | mobile 을 합친 뒤 | 2,399건 중 2,398 통과 · 0 실패 · 1 건너뜀 |
| e2e — 모바일·터치·Git 기록·커밋·설정 55개 스펙 | mobile 을 합친 뒤 | 570 통과 · 0 실패 |
| 단위 | `62e98e24a` | 2,406건 중 2,405 통과 · 0 실패 · 1 건너뜀 |
| cli 가 바꾼 Rust crate 12개의 시험 | `62e98e24a` | 1,923 통과 · 1 실패 · 3 무시. 실패는 `otter-ctl-cli` 의 `migrate::empty_home_has_nothing` 이고 아래 까닭이다 |
| e2e — CLI·포커스·슬롯·팝업·터미널 등 47개 스펙 | `62e98e24a` | 503 통과 · 0 실패 · 3 건너뜀 |
| 게이트(`check-cross` 제외), typecheck, eslint | `62e98e24a` | 통과 |
| 부팅 JS | `62e98e24a` | ko 1,141,954 B |

2차의 남은 셋을 병합하며 잰 것:

| 무엇 | 언제 | 결과 |
|---|---|---|
| 단위 | git-hist 를 합친 뒤 | 2,406건 중 2,405 통과 · 0 실패 · 1 건너뜀 |
| Rust crate 12개 | git-hist 를 합친 뒤 | 2,126 통과 · 0 실패. 전에 포트 60201 탓에 실패하던 `migrate::empty_home_has_nothing` 도 통과했다 |
| e2e — Git·Diff·레이아웃·모바일 96개 스펙 | git-hist 를 합친 뒤 | 1,139 통과 · 4 실패 · 2 흔들림. 여섯 건 모두 시험 쪽을 고쳤고, 고친 시험을 6~10번 되풀이해 통과를 보았다 |
| 단위 | agents 를 합친 뒤 | 2,428건 중 2,427 통과 · 0 실패 · 1 건너뜀 |
| Rust crate 8개 | agents 를 합친 뒤 | 1,513 통과 · 0 실패 · 1 무시 |
| 단위 | editor 를 합친 뒤 | 2,447건 중 2,445 통과 · 1 실패 · 1 건너뜀. 실패한 `editor-doc-state` 는 가짜 앱을 고친 뒤 그 파일만 다시 돌려 통과했다. **전체는 다시 돌리지 않았다** |
| Rust crate 9개 | editor 를 합친 뒤 | 1,719 통과 · 0 실패 |
| 게이트(`check-cross` 제외), typecheck, eslint | 세 병합마다 | 통과. editor 때는 위의 시험 두 파일을 고치기 전에 돌렸고, 고친 뒤에는 `check-code-refs` 만 다시 돌렸다 |
| 부팅 JS | editor 를 합친 뒤 | ko 1,141,062 B · en 1,130,880 B |
| e2e — 편집기·에이전트·모바일·CLI·설정·채팅 등 139개 스펙 | `cfa13e7d1` | 1,412 통과 · 0 실패 · 2 흔들림 · 1 건너뜀 |

agents 와 editor 의 e2e 는 둘을 합친 뒤에 한 번에 돌렸다. **e2e 전량, `make all`, `check-cross`, clippy 는 통합본에서 그때까지 한 번도 돌리지 않았다.** 그 결과는 아래와 같다.

전체 검증(2026-12-28, `ac4c2d8bf` 에서 시작했다. e2e 가 도는 동안 `c5064fbdf` 를 커밋했으므로 뒤쪽 샤드에는 그 수정이 들어 있다):

| 무엇 | 결과 |
|---|---|
| `make -k all` | 게이트·typecheck·clippy 통과. Rust 5,132 통과 · 0 실패 · 6 무시. 단위 2,447건 중 2,446 통과 · 0 실패 · 1 건너뜀. `lint` 만 실패: `cargo deny` 의 zbus 권고 1건(2절). `eslint` 는 따로 돌려 통과했다 |
| `scripts/check-cross.sh` | 다섯 대상 모두 통과. editor 의 Windows 쪽도 컴파일된다 |
| `make e2e` | 2,990 통과 · 1 실패 · 2 흔들림. 실패(`term-gpu-boot`)와 흔들림 하나(`todo-tab`)는 고쳤고 그 스펙을 되풀이해 통과를 보았다. 남은 흔들림 `fd-leak` 는 브라우저의 연결 수가 8~10 을 오가서 난다. 6번 되풀이해 통과했고 누수는 아니다 |

그 뒤에 고친 것: `c5064fbdf`(스냅숏을 받는 동안의 크기가 PTY 로 나가던 경합), `6211ec0dd`(둘째 터미널부터 나던 `_wireDown` 예외). **`6211ec0dd` 뒤에는 `uxqa-terminal` 만 돌렸다. e2e 전량은 다시 돌리지 않았다.**

## 2. 사용자 결정 — 모두 유효하다

- **병렬 에이전트로 한다.** 탭의 에이전트에게 `otterctl todo delegate` 로 맡긴다.
- **떠날 때 확인(D-UQF-2):** 저장하지 않은 편집이 있을 때만 묻는다. 설정이 꺼져 있어도 묻는다.
- **Enter 기본값(D-UQF-3):** 되돌릴 수 없는 확인창에서도 지금대로 실행이다. 강조색과 포커스를 같은 단추에 맞추고, 무엇을 잃는지 보이는 것만 한다. 표의 "취소에 포커스" 권장은 쓰지 않는다.
- `Revert lines`·`Stage lines` 는 고른 줄에만 걸린다. 그 밖의 스펙 조항이 발견과 부딪치면 발견 쪽에 맞춰 스펙을 고친다(D-UQF-4).
- **디스크 내용과 다르면 수정 상태다(D-UQF-6, 2026-12-28).** 사용자의 말: "디스크내용 받기는 이상한 동작이야. 디스크내용과 다르면 수정상태인거야". 띠에 `디스크 내용 받기` 단추를 두지 않는다. 편집 중 밖에서 바뀐 파일을 `Cmd+Z` 로 끝까지 되돌려도 버퍼가 디스크와 다르면 수정 상태(`●`)로 남고, 디스크 내용이 덮지 않으며, 다시 실행으로 편집을 되살릴 수 있다. 저장하면 지금처럼 충돌을 묻는다. 버퍼가 디스크와 같아지면 수정 상태가 풀린다. 고칠 자리는 `web/js/core/editor-doc.js` 의 `edDocDirtySync` 끝줄(되돌린 순간 `edDocRefresh` 를 부른다)이다. 편집한 적 없는 문서가 밖의 변경을 바로 받는 동작은 이 말의 대상이 아니라고 보고 그대로 둔다. 함께 고칠 것: FR-EXC-3a, D-UQF 표(SRS), `perf-screen-life-editor` 의 끝(`theirs` 를 기다리는 줄), `editor-uxqa-state` UQF-56 의 둘째 시험, 결정 색인.
- **부팅 JS 상한 1,151,500 B 는 올리지 않는다(D-UQF-5).** 넘으면 첫 화면에 필요 없는 코드를 지연 묶음으로 옮긴다.

**마지막 보고 때 사용자에게 물을 것** (`cargo deny` 는 Todo 에 `blocked` 로 올려 두었다. 답이 오면 그때 한다)

- **`cargo deny` 와 `cargo audit` 이 새 보안 권고로 실패한다(zbus 5.19, RUSTSEC-2026-0724).** 이 브랜치는 `Cargo.lock` 을 바꾸지 않았으므로 main 도 같다. Linux GUI 판에만 들어간다. 고친 판(6.9.0 이상)은 egui 쪽 의존(`^5`)이 막는다. 권장: `deny.toml` 에 까닭과 지울 조건을 적어 예외로 둔다.
  - **사용자가 "뭘 말하는 건지 모르겠다" 고 했다(2026-12-28).** 앞 세션의 탭은 닫혔으니 아래를 쉬운 말로 다시 보이고 예외로 둘지 묻는다. 답하기 전에는 `deny.toml` 을 고치지 않는다.
  - zbus 는 Linux 에서 프로그램끼리 메시지를 주고받는 통로(D-Bus)를 쓰는 라이브러리다. 우리가 직접 쓰지 않는다. GUI 의 egui 가 화면 낭독기 연결(accesskit)에 쓰려고 가져온다.
  - 문제: 모르는 헤더 필드가 든 메시지를 하나 받으면 읽기를 멈춰 D-Bus 연결이 끊긴다. 권고는 정보 유출이나 코드 실행을 말하지 않는다. Linux GUI 에서 화면 낭독기 연결이 끊길 수 있는 정도로 본다(의존 그래프에서 읽은 추정이고 재현하지 않았다).
  - 왜 묻나: `make lint` 가 이것으로 실패한다. 고친 판은 accesskit_unix·atspi 의 `^5` 가 막는다. 예외는 "알고 있고, egui 쪽이 새 판을 받으면 지운다" 는 메모다. 형식은 `rust/deny.toml` 의 `RUSTSEC-2026-0620` 을 따른다. `cargo audit` 도 같은 권고로 실패하는지 함께 본다.

- FR-UQF-46(가족 이모지의 폭): 브라우저만 고치면 데몬(alacritty)·셸(zsh)이 세는 폭과 어긋나 커서가 틀어진다. 셋을 함께 바꿀지, 지금대로 둘지.

**마지막 보고에 꼭 적을 동작 변화**

- `/api/download` 가 `/` 로 끝나는 폴더에 zip 을 준다(전부터 모든 절대 경로의 파일을 주던 종단이고, zip 에는 개수·크기 상한이 있다)
- mac 의 터미널 찾기는 `Cmd+F` 만이다. `Ctrl+F` 는 셸로 간다
- 충돌 행의 `Ours`·`Theirs` 가 `…` 메뉴로 갔다
- 채팅 초안을 메인과 팝업이 함께 쓴다(FR-SPU-43 을 고쳤다)
- 숫자 설정은 Enter 를 누르거나 칸을 떠날 때 적용된다. F1~F12 가 아닌 단축키에는 Ctrl·Alt·Meta 가 있어야 한다
- 720px 보다 좁은 모바일 Diff 에는 `나란히`·`통합` 단추가 없다(FR-UQF-222). 앞선 결정 D-2·D-29("남긴다")와 다르다. D-UQF-4 에 따라 요구사항 쪽을 따랐다
- `otterctl` 의 창·탭 명령이 실패하면 1 로 끝난다. 확인창이 뜬 `close-tab`·`close-window` 도 1 이다(전에는 0). 레이아웃 명령은 쓰지 않는 플래그를 거절한다
- `otterctl msg` 는 셸만 있는 탭에 보내지 않는다.
- `GET /api/tools/background` 와 `background` 토픽에 `detach --run` 의 명령 원문이 실린다. 디스크와 로그에는 남기지 않는다(FR-UQF-259)
- 갈라진 브랜치의 기본 Pull 이 merge 로 합친다. `pull.rebase`·`pull.ff` 를 설정했으면 그대로 따른다(FR-UQF-99)
- 원격이 없으면 `/api/git/fetch`·`/api/git/pull` 이 409 `no_remote` 다. git 종단의 `message` 는 내부 코드로 시작하지 않는다(코드는 `error` 에 있다)
- 리베이스·체리픽의 `Skip` 이 한 번 묻는다. dirty checkout 의 선택지가 셋에서 넷이 됐다
- 저장하지 않은 편집이 있으면 `떠날 때 확인` 을 꺼도 묻는다(D-UQF-2). 읽기 전용 파일은 저장할 때 묻는다
- 고치는 중에 밖에서 바뀐 파일은 편집을 모두 되돌려도 수정 상태로 남는다(D-UQF-6)
- 샌드박스 컨테이너를 만들지 못하면 500 `sandbox_create_failed` 다. `GET /api/edges` 의 `node` 에 `errorCode` 가 더해졌다
- `edit <파일>:<줄>:<칸>` 이 그 자리를 연다
- 채널 토픽 `attention` 의 값이 `true` 에서 사유 글로 바뀌었다. `otterctl notify` 라벨과 터미널 알림의 글이 화면에 보인다. `데스크톱 알림에 내용 보이기` 를 끄면 데스크톱 알림에는 싣지 않는다
- 채팅의 알림 단계 메뉴가 `menuitemradio` 에서 공통의 `menuitem`·`aria-current` 로 바뀌었다
- 터치 태블릿의 데스크톱 화면에 키바와 큰 단추가 선다(FR-UQF-216). 실기기에서는 재지 못했다

## 3. 고칠 때 지킬 것

병합은 끝났다. 6절에서 결함을 고칠 때도 같은 규칙을 지킨다.

- 생성물은 `RUSTUP_TOOLCHAIN=1.96.0` 으로 다시 만든다(기본 툴체인은 1.95 라 실패한다): `cargo run -q --locked --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions`, `… -p otter-scripts-gen-errors`. `rust/crates/ctl/errdoc/testdata/errors.md` 는 `docs/external/errors.md` 와 같아야 한다.
- 크기 토큰 `--row`·`--sb-rail-w`·`--panel-head-h`·`--m-top-h` 는 계산식이다(FR-UQF-143). 시험은 그려진 크기로 잰다.
- 웹 코드도 바이너리에 들어간다. 통합 worktree 에서 `npx playwright test …` 를 부르면 스스로 빌드한다. `E2E_PORT_BASE=60800`, `PW_WORKERS=4`(139개 스펙이 11분), `OTTER_E2E_KEEP_PEERS=1`, `OTTER_E2E_RUN` 은 실행마다 새 폴더로 준다.
- 여러 에이전트에게 맡길 때: `git worktree add -b fix/uxqa-<이름>` → `cp -cR ~/personal/otterminal/node_modules <worktree>/node_modules` → `otterctl todo add` → `otterctl todo delegate <id> --rev <N> --cwd <worktree>`. **주석을 새로 쓰면 돌려보낸다.**

## 4. 시험하지 않은 갈래

영역의 보고(`~/personal/otterminal-uxqa/reports/*.md`)가 남긴 것이다. 6절의 재실행에서 본다.

- **layout**: 저장하지 않은 편집기가 섞인 일괄 닫기 · 끌어 놓기 분할의 하한 · `otterctl split` 의 `too_small` · 칸이 여럿일 때 다른 화면이 닫은 창 · 되돌리기 전에 메모장에서 새 탭을 연 경우(`_absorbTwin`)
- **cli**: 서버 종료 순서에서 워크스페이스 저장(`ws.close()`)이 샌드박스 정지 뒤에 있다. 정지가 느리면 새 서버가 뜬 뒤 옛 서버의 저장이 덮을 수 있다. 순서는 D-A-12 의 계약이다. 재현을 시도하고, 재현되면 사용자에게 묻는다
- **mobile**: 뒤로 가기로 시트를 닫을 때 떠날지 묻지 않는지(FR-UQF-213 과 48) · 데스크톱 돋보기가 채팅·변경 화면에서 터미널 찾기로 가는지 · 끊김 덮개(`.tp-overlay`)가 모바일 시트 위에 보이는지
- **editor**: Git Diff 화면에서 줄 끝이 섞인 파일을 저장할 때의 알림 · 읽을 권한이 없는 문서의 렌더 탭(`문서를 그리지 못했습니다` 라고만 한다)
- **agents**(모두 코드로만 보았다): 계정이 다시 로그인된 뒤 `새로 고침` 만 누르면 막힘 표시(`auth_dead_fp`)가 남아 정기 조회가 다시 시작되지 않을 수 있다 · `otterctl notify` 가 라벨을 64바이트에서 잘라 긴 한글의 끝 글자가 깨질 수 있고, 없는 도구 id 에도 0 으로 끝난다 · 창을 통째로 닫으면 고치던 할 일의 되돌리기 토스트가 늦게 뜬다

**전부터 흔들리는 시험** `tab-reopen.spec.ts` `터미널 탭은 다시 열리지 않는다`: 새 셸이 초기화하는 중에 닫으면 실행 중으로 판정된다(agents 가 20번에 3~7번 실패하는 것을 보았다). 바쁨을 판정하는 코드는 바꾸지 않았다. `ux-audit-fix-7` TC-UXF-94 는 `uiux-sweep-fix` 가 남긴 키바 매크로 때문에 순서에 따라 실패할 수 있다.

## 5. 끝난 짧은 일

- 흔들린 시험 둘을 고쳤다(`3a7f2aabf`). `perf-screen-life-editor` 는 흔들림이 아니라 거의 매번 실패했고, 2절의 첫 물음이 거기서 나왔다.
- 설명서의 그림 26개를 지금 화면으로 다시 찍고 글을 맞췄다(`ac4c2d8bf`). `scripts/shots/manual.sh` 는 이제 운영 탭에서 돌려도 촬영 인스턴스의 `otterminal` 을 쓴다. 가짜 docker 로 찍어 샌드박스 단추가 흐리게 보인다.
- 배치 기준선 V-LAY-1 은 전량에서 통과했다. 6절에서 요소를 더하면 세 OS 의 기준선을 함께 갱신한다.
- 병합이 끝난 worktree 들은 `rust/target` 만 지우고 남겨 두었다. 사용자가 1·2차를 확인한 뒤 치운다.

## 6. 검증

**끝났다.** `01e93079d` 에서 잰 것(2026-12-28):

| 무엇 | 결과 |
|---|---|
| `make -k all` | Rust 5,132 통과 · 0 실패 · 6 무시. 단위 2,452건 중 2,451 통과 · 0 실패 · 1 건너뜀. `lint` 만 실패: `cargo deny` 의 zbus 권고(2절) |
| `scripts/check-cross.sh` | 다섯 대상 모두 통과 |
| `make e2e` | 3,000 통과 · 2 실패 · 4 건너뜀 · 흔들림 0. 실패한 V-EXC-3·V-ELR-29 는 "수정 중인 문서는 디스크를 읽지 않는다" 는 옛 기대였다. 시험을 D-UQF-6 에 맞춰 고쳤고 그 세 스펙을 3번씩 돌려 69건이 통과했다. **전량은 다시 돌리지 않았다** |

- FR-UQF-160 과 202 의 시험은 전량에서 통과했다.
- `git-uxqa-hist` UQF-109 의 첫 시험이 좁힌 실행에서 한 번 실패했다. 6번 되풀이와 전량에서는 통과했다.
- 고친 바이너리는 `/private/tmp/otter-qa/bin-fix2/otterminal` 이다. `bin-fix` 는 옛 판이다.

아래는 그 앞 세션의 기록이다.

- **S3·S4 228건의 재실행은 끝났다**: 고쳐짐 221, 일부 5, 확인 못 함 2. 보고는 `~/personal/otterminal-uxqa/reports/rerun-s3s4.md` 다. 고칠 것 17건의 재현 스크립트와 실마리가 거기 있다. 1·2·7·10·17 은 `3440b4232` 에서 고쳤고 관련 e2e 234건과 단위·게이트가 통과했다. 나머지 12건은 SRS 4.1 의 표에 있다.
- 점검 스크립트는 `QA_BIN` 으로 바이너리를 받고, idx 47~59 를 쓴다.
- S1·S2 38건은 끝났다: 고쳐짐 36, 일부만 봄 1(FR-UQF-99 의 push 거절 갈래), 손으로 확인 못 함 1(FR-UQF-183). 보고는 `~/personal/otterminal-uxqa/reports/rerun-s1s2.md` 다. **그 안의 "잘못 잰 것" 을 먼저 읽는다.**
- 지시문 여섯을 써 두었다: `~/personal/otterminal-uxqa/briefs/rerun-1.md`~`rerun-6.md`. 영역, 인스턴스의 idx(35~46), 판정 기준, 따로 볼 갈래(4절), 결과 JSON 형식이 들어 있다. 지시문은 표의 모든 행을 보라고 하지만 S1·S2 는 이미 끝났다.
- **에이전트 여섯에게 `otterctl todo delegate` 로 맡기는 호출은 권한 검사(자동 모드)가 막았다. 우회하지 않는다.** 사용자가 허락하기 전에는 이 일을 잇는 세션이 직접 한다. 이 세션도 266건을 고치지 않았으므로 "수정하지 않은 에이전트" 조건에 맞는다.
- 바이너리는 `/private/tmp/otter-qa/bin-fix/otterminal`(`6211ec0dd`)이다. 고친 뒤에는 `BINARY=<그 경로> rust/scripts/hermetic.sh scripts/build.sh` 로 다시 만든다. `/private/tmp/otter-qa/bin/otterminal` 은 **고치기 전의 판**이다. 쓰지 않는다.
- 감사 때의 재현 스크립트는 `/private/tmp/otter-qa/scripts/<영역>/` 와 `verify-a`~`verify-h`, S1·S2 에 쓴 사본은 `scripts/rerun/` 이다. 사본을 만들어 인스턴스 이름과 idx 를 바꿔 돌리면 빠르다. `verify-h` 와 `verify-e` 에는 S3 도 들어 있다(`verify-h` 는 `40-conn` 만 돌렸다).
- docker 가 멈추므로 PATH 앞에 `/private/tmp/otter-uxqa-fakebin` 을 둔다.
- `bash /private/tmp/uq-verify/run.sh` 가 `make all`·`check-cross`·`make e2e` 를 차례로 돌린다. `make e2e` 만 35분 남짓 걸린다. 긴 실행이므로 새 탭에서 돌린다. 로그와 종료 코드는 그 폴더에 남는다.
- `CHANGELOG.md` 의 `[Unreleased]` 는 모두 채웠다. 재실행에서 고친 것 가운데 사용자에게 보이는 변화가 있으면 더한다. `c5064fbdf` 와 `6211ec0dd` 는 아직 내지 않은 수정이 만든 문제라 더하지 않았다.

## 7. ADE·IDE 비교 분석 (수정이 모두 끝난 뒤)

- 산출물: `docs/internal/UX_DIRECTION_RESEARCH_<날짜>.md`. 구현하지 않는다. 분석과 권장 순서까지다.
- 현재 동작을 지키는 것이 조건이 아니다. 바꾸는 편이 나으면 그렇게 적는다.
- 먼저 볼 것: `ADE_CONVENIENCE_RESEARCH_2026-12-24.md`, `TERMINAL_CHAT_SWITCH_RESEARCH_2026-12-24.md`. 이미 조사한 제품과 결론을 되풀이하지 않는다.
- 다룰 것: 되돌리기와 편집 복구, 파괴적 동작의 안전장치, 줄 단위 Git, 터미널 기록과 명령 묶음, 에이전트 상태·알림, 재연결, 키보드·접근성, 모바일. 감사 보고서 6절의 되풀이되는 문제와 잇는다.
- 제품의 동작은 기억으로 적지 않고 공식 문서로 확인하고 주소를 단다.

## 8. 자리와 도구

| 무엇 | 어디 |
|---|---|
| 지시문 · 보고 | `~/personal/otterminal-uxqa/briefs/` · `~/personal/otterminal-uxqa/reports/` |
| 영역별 요구사항 표 | `docs/internal/ux-qa-fix/<영역>.md` |
| 격리 실행 하네스 | `/private/tmp/otter-qa/lib/qa.mjs`. `QA_BIN` 으로 바이너리를 준다. 포트는 `61200 + idx*10` 이다 |
| 발견 JSON, 재현 스크립트의 사본 | `~/personal/otterminal-uxqa/qa-kit/`. `/private/tmp` 가 비워졌으면 `/private/tmp/otter-qa` 로 되돌린다 |

- 병합이 끝난 worktree 는 영역 이름의 폴더로 `~/personal/otterminal-uxqa/` 아래에 있다.
- main 체크아웃(`~/personal/otterminal`)에는 감사 문서 셋이 추적 안 된 채 남아 있다. 통합 브랜치의 사본과 같은지 비교하고 main 병합 때 치운다.

## 9. 값을 치르고 배운 것

- **이 PC 의 docker 가 응답하지 않는다.** `docker` 명령은 1분이 넘게 멈춘다. 시험에는 곧바로 실패하는 가짜 docker 를 PATH 앞에 둔다.
- **격리 탭의 `claude` 도 진짜가 뜬다.** `session resume`·`todo delegate` 를 시험으로 돌리지 않는다.
- 웹 코드도 바이너리에 들어간다. 프론트만 고쳐도 e2e 전에 다시 빌드한다. 통합 worktree 에서 `npx playwright test …` 를 그냥 부르면 스스로 빌드한다. 포트는 `E2E_PORT_BASE=60800`, `PW_WORKERS=2`, `OTTER_E2E_KEEP_PEERS=1`, `OTTER_E2E_RUN` 은 실행마다 새 폴더로 준다.
- **시험이 그리기보다 빠르면 실패한다.** 앱은 그리기를 다음 프레임으로 미룬다. 에이전트가 함께 돌던 때에는 느려서 통과하다가, 다들 끝나자 늘 실패한 시험이 있었다(`ux-fix-layout` FR-UQF-6). 누른 직후의 상태는 `expect.poll` 로 기다린다.
- 원격이 없는 픽스처에서는 Fetch·Pull·Push 가 꺼진다(FR-UQF-123). 원격 단추를 쓰는 시험은 `with-remote` 를 쓴다.
- 새 파일은 커밋해야 `check-code-refs` 가 안다. 커밋 전의 실패는 그 탓일 수 있다.
- 지연 묶음에만 쓰는 문구는 `check-i18n` 이 조각으로 옮기라고 한다. 코드가 조립하는 키는 `HOMED_PREFIXES` 에 자리를 적는다.
- 위조한 API 나 내부 함수를 부르는 시험으로 고쳤다고 하지 않는다. 채팅 이미지와 기록 보기가 그래서 결함을 놓쳤다.
- 에이전트 여섯이 함께 도는 것까지는 문제가 없었다. 디스크는 영역마다 target 이 10GB 안팎이다. 남은 자리는 122GB 다.
- macOS 의 `sort | uniq` 는 한글만 다른 줄을 같은 줄로 센다. `LC_ALL=C` 를 붙인다.

## 10. 변하지 않는 규약

- 주석을 새로 쓰지 않는다. TODO·미사용 import·`any`·하드코딩한 상수를 남기지 않는다.
- 커밋 메시지에 AI 서명을 넣지 않는다. push 하지 않는다.
- 운영 서버(:58146·:58147, `~/.otterminal`)를 건드리지 않는다. `pkill`·`killall` 금지. 외부 서비스와 키체인 금지.
- 자동 모드가 막은 명령은 우회하지 않는다.
