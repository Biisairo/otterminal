# 착수 문서 — UX·QA 감사 발견 267건의 수정과 ADE·IDE 비교 분석

- 고침: 2026-12-28 00:35, 1차 전부와 2차의 mobile·cli 를 병합한 세션 (그 앞의 판은 `bb92a705`)
- 읽는 사람: 이 일을 잇는 다음 세션. 아래 착수 블록이 지시 전부다

## 착수 블록

사용자의 지시(2026-12-27, 원문):

> "작게라도 찾은 문제를 모두 해결해보자. 모든 문제가 완벽하게 수정 된 이후 현재 동작을 무조건 유지하지 않아도 되니 다양한 ade, ide 의 동작들을 참고해 개선방향을 분석해보자."

1. 읽는다: 이 문서 → [`UX_QA_FIX_SRS.md`](./UX_QA_FIX_SRS.md) → [`FEATURE_DEV_RULES.md`](./FEATURE_DEV_RULES.md) 2~4절. 감사 보고서와 영역별 부록은 필요할 때 읽는다.
2. 상태를 확인한다: `git -C ~/personal/otterminal-uxqa/int status`, `git worktree list`, `otterctl todo list`.
3. 1차는 끝났다. 병합하는 법은 3절, 남은 시험 갈래는 4절에 있다.
4. 2차 다섯 영역 가운데 **mobile·cli 는 병합했다.** git-hist·editor·agents 는 에이전트가 고치는 중이고, 끝나면 Todo 로 보고가 온다(5절).
5. 보고가 온 영역부터 3절의 순서로 병합한다. 기다리는 동안 할 일은 5절 끝의 "기다리는 동안" 이다.
6. 통합본 전체를 검증하고, 수정하지 않은 에이전트가 감사 절차를 다시 실행한다(6절). 남은 것이 있으면 고치고 되풀이한다. **모두 고친 뒤에만** 7로 간다.
7. ADE·IDE 의 동작을 조사해 개선 방향을 분석한 문서를 쓴다(7절).
8. 사용자에게 보고하고 main 병합 여부를 묻는다. **main 병합과 push 는 사용자가 확인하기 전에 하지 않는다.**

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

`migrate::empty_home_has_nothing` 은 포트 60201 이 비어 있다고 가정한다. git-hist 의 e2e 서버(`E2E_PORT_BASE=60200` 의 둘째 워커)가 그 포트를 쥐고 있어 여섯 번 모두 실패했다(`lsof` 로 확인). git-hist 가 끝난 뒤 `cargo test -p otter-ctl-cli --lib` 로 다시 확인한다. 아직 통과를 보지 못했다.

e2e 전량과 `check-cross` 는 아직 한 번도 돌리지 않았다.

## 2. 사용자 결정 — 모두 유효하다

- **병렬 에이전트로 한다.** 탭의 에이전트에게 `otterctl todo delegate` 로 맡긴다.
- **떠날 때 확인(D-UQF-2):** 저장하지 않은 편집이 있을 때만 묻는다. 설정이 꺼져 있어도 묻는다.
- **Enter 기본값(D-UQF-3):** 되돌릴 수 없는 확인창에서도 지금대로 실행이다. 강조색과 포커스를 같은 단추에 맞추고, 무엇을 잃는지 보이는 것만 한다. 표의 "취소에 포커스" 권장은 쓰지 않는다.
- `Revert lines`·`Stage lines` 는 고른 줄에만 걸린다. 그 밖의 스펙 조항이 발견과 부딪치면 발견 쪽에 맞춰 스펙을 고친다(D-UQF-4).
- **부팅 JS 상한 1,151,500 B 는 올리지 않는다(D-UQF-5).** 넘으면 첫 화면에 필요 없는 코드를 지연 묶음으로 옮긴다.

**마지막 보고 때 사용자에게 물을 것**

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
- 터치 태블릿의 데스크톱 화면에 키바와 큰 단추가 선다(FR-UQF-216). 실기기에서는 재지 못했다

## 3. 병합하는 법

1. 보고(`reports/<영역>.md`)와 제품 코드의 diff 를 읽는다. 새로 쓴 주석이 있으면 돌려보낸다(git-work 와 settings 가 그랬다).
2. `git merge --no-ff` 로 합친다. `uiact-bundle.test.mjs`·`bundles.txt`·`features.md`·`shortcuts.md` 는 양쪽을 다 살린다.
3. 생성물을 다시 만든다. `RUSTUP_TOOLCHAIN=1.96.0` 을 줘야 한다(기본 툴체인은 1.95 라 실패한다).
   - `cargo run -q --locked --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions`
   - `… -p otter-scripts-gen-errors`
   - `rust/crates/ctl/errdoc/testdata/errors.md` 는 `docs/external/errors.md` 와 같아야 한다. 두 영역이 코드를 하나씩 더하면 총수가 충돌 없이 틀리게 합쳐진다. 직접 견준다.
4. 단위·typecheck·eslint·게이트와 바뀐 crate 의 시험을 돌리고, 그 영역의 e2e 를 합친 바이너리로 돌린다.
5. 커밋한 뒤 그 탭을 닫고 worktree 의 `rust/target` 을 지운다.

크기 토큰 `--row`·`--sb-rail-w`·`--panel-head-h`·`--m-top-h` 는 계산식이다(FR-UQF-143). 시험이 `getPropertyValue` 로 읽어 숫자로 바꾸면 `NaN` 이 된다. 그려진 크기로 잰다.

## 4. 1차 마무리

- **배치 기준선 V-LAY-1**: 끝났다. 원인을 모르던 1곳(`git:diff` 의 작은 단추 `minHeight`)도 `#conn-band` 의 단추가 첫 자리를 차지한 탓이었다. 그 띠를 빼고 재면 사라진다. 세 OS 의 기준선을 고쳤고, linux·win32 는 재지 않고 같은 값을 넣었다. 2차가 요소를 더하면 마지막에 한 번 더 갱신한다.
- **layout 이 시험하지 않은 갈래**: 저장하지 않은 편집기가 섞인 일괄 닫기 · 끌어 놓기 분할의 하한 · `otterctl split` 의 `too_small` 표시 · 칸이 여럿일 때 다른 화면이 닫은 창 · 되돌리기 전에 메모장에서 새 탭을 연 경우(`_absorbTwin`). 6절의 재실행에서 본다.
- **기존 불안정 시험** `tab-reopen.spec.ts:140`: 새 탭을 만든 직후 닫으면 막 뜨는 셸이 실행 중으로 판정될 때가 있다(16회 중 1회). 이번 변경 탓이 아니다. 고치지 않았다.

## 5. 2차 다섯 영역

| 영역 | 요구사항 수 | idx | `E2E_PORT_BASE` | 앞에서 넘어온 것 |
|---|---|---|---|---|
| git-hist | 29 | 30 | 60200 | 스테이지된 Diff 를 연 채 언스테이지하면 "커밋됐거나 되돌려졌습니다" 라고 한다. 열어 둔 그림이 또 바뀌어도 Diff 가 다시 받지 않는다. F-git-hist-07 은 상한이 아니라 문구가 결함이다 |
| editor | 22 | 31 | 60300 | 끊긴 상태의 파일 저장 실패가 까닭을 말하지 않는다. D-UQF-2 를 구현한다(`LEAVE_CONFIRM_TOGGLE_SRS` FR-LVC-7) |
| agents | 21 | 32 | 60400 | `menu.js` 의 `cur` 항목에 `aria-checked`(또는 `aria-current`)와 체크 표시가 공통으로 없다. 채팅의 `_chatNotifyMenu` 와 `style-main-panel.css` 의 `.tab-menu`·`.row-menu` 규칙이 저마다 메우고 있다 |
| mobile | 20 | 33 | 60500 | 연결 점의 접근 이름이 영어다(`mobile-controller.js`). F-mobile-06 은 자동화 터치에서만 확인됐다 |
| cli | 19 | 34 | 60600 | F-terminal-11(서버 종료가 docker 를 기다리는 동안 `연결됨` 으로 보인다)이 여기 있다 |

- 지시문은 `~/personal/otterminal-uxqa/briefs/<영역>.md` 다. 갈라진 자리는 그 안에 있다.
- 영역을 나눈 것: FR-UQF-207 은 agents 가 170 과 함께 한다. 206 의 떠날 때 확인은 editor 가 48 과 함께 하고 mobile 은 저장 단추만 한다. 223 의 `menu.js` 쪽은 agents 가 한다.
- settings 가 보고 고치지 않은 둘(언어 서버 경로 표가 지워질 수 있음, 받기 실패 사유가 영어 화면에서도 한국어)은 editor 에 맡겼다.
- 1차의 공통 부품 주인(a11y-conn)은 끝났다. 2차에서는 agents 가 `menu.js`·`toast.js` 를 맡고, 다른 공통 부품은 고치지 말고 보고에 적게 한다.
- 지시문에 더할 것: 부팅 JS 여유는 약 10.8 KB(ko 1,140,693 B)이고 다섯이 나눠 쓴다. **주석을 새로 쓰지 말라는 규칙을 어기면 돌려보낸다.**
- 맡기는 법: `git worktree add -b fix/uxqa-<영역>` → `cp -cR ~/personal/otterminal/node_modules <worktree>/node_modules` → `otterctl todo add` → `otterctl todo delegate <id> --rev <N> --cwd <worktree>`. 새 탭은 신뢰 확인 없이 바로 시작했다.
- 에이전트는 맥락이 차면 스스로 다음 세션에 넘긴다. 탭 uuid 가 바뀌므로 메시지를 보내기 전에 Todo 항목의 assignee 로 다시 찾는다.

**병합할 때 알아 둘 것**

- diff 는 `git diff` 에 `":(exclude,glob)**/tests/**"` 처럼 glob 을 켜고 시험을 빼야 짧다. `merge-tree --write-tree --name-only` 로 충돌을 먼저 본다.
- 관련 e2e 를 고를 때 그 영역의 스펙만 고르면 낡은 시험을 놓친다. settings 때 다섯 건이 그랬다. 바꾼 동작(설정 저장, 크기 토큰, 접근 이름)을 읽는 스펙도 넣는다.
- 통합 worktree 의 e2e 는 `E2E_PORT_BASE=60800` 이다. 10분이 넘으면 백그라운드로 돌린다.
- editor 는 cli·mobile 과 `editor-doc.js`·`editor.{ko,en}.js`·`file-editor.js` 에서, agents 는 cli 와 `httpapi` 의 `attention.rs`·`agent_records.rs`·`usage.rs` 와, mobile 과 `mobile-nav.js`·`mobile-shell.js`·`style-mobile.css` 에서 부딪칠 수 있다. git-hist 는 mobile 과 `history.js`·`git.{ko,en}.js`·`style-git-views.css` 에서 부딪칠 수 있다.
- agents 는 `docs/internal/ux-qa-fix/mobile.md` 의 207 행을 고친다. 통합본에서는 그 행만 `대기` 다.

**기다리는 동안**

- `CHANGELOG.md` 의 `[Unreleased]` 초안을 쓴다. 재료는 `reports/*.md` 의 "CHANGELOG 에 넣을 줄" 이다(a11y-conn·layout·terminal·git-work·chat-popup·settings·mobile·cli 여덟이 있다). 앞 판들처럼 `더함`·`바뀜`·`고침` 으로 나누고 `합니다` 체로 사용자가 겪는 일을 적는다. 비슷한 줄은 묶는다. 요구사항 번호는 넣지 않는다.

**cli 가 남긴 의심(재현하지 않음)**

- 서버 종료 순서에서 워크스페이스 저장(`ws.close()`)이 샌드박스 정지 뒤에 있다. 정지가 느리면 새 서버가 뜬 뒤 옛 서버의 저장이 덮을 수 있다. 순서는 D-A-12 의 계약이다. 6절의 재실행에서 재현을 시도하고, 재현되면 사용자에게 묻는다.

**mobile 을 합치고 남은 확인**

- editor 를 합친 뒤: 뒤로 가기로 시트를 닫을 때 떠날지 묻지 않는지 본다(FR-UQF-213 과 48).
- agents 를 합친 뒤: `features.md`·`docs/manual/09-mobile.md` 의 에이전트 시트 설명이 FR-UQF-207 의 화면과 맞는지 본다. 모양이 바뀌었으면 `BIN=<바이너리> scripts/shots/manual.sh -g "09 휴대폰"` 으로 그림을 다시 찍는다. `features.md` 의 작업 패널 탭 수(둘 → 셋)도 고친다.
- 6절의 재실행에서 본다: 데스크톱 돋보기가 채팅·변경 화면에서 터미널 찾기로 가는지, 끊김 덮개(`.tp-overlay`)가 모바일 시트 위에 보이는지.

settings 를 합친 뒤 `git-ui-metrics` V103 과 `editor-ops` W2 가 낡아 실패했다. 통합 쪽에서 고쳤다. 다른 영역의 보고에 이 둘이 실패로 나오면 이미 고친 것이다.

## 6. 검증

- 병합이 끝나면 한 번: `make all`, `scripts/check-cross.sh`, e2e 전량(`make e2e`. `OTTER_E2E_RUN` 을 주지 않는다).
- 그 뒤 감사 재실행: 새 바이너리를 `QA_BIN` 으로 주고 부록(`docs/internal/ux-qa-2026-12-27/`)의 절차를 다시 밟는다. **수정하지 않은 에이전트**가 한다. S1·S2 는 전부, 나머지도 표의 모든 행을 본다. 감사에서 쓰지 않은 idx 35 부터 준다.
- `CHANGELOG.md` 에 `~/personal/otterminal-uxqa/reports/*.md` 의 "CHANGELOG 에 넣을 줄" 을 모아 넣는다. 아직 하나도 넣지 않았다.
- 끝나면 SRS 상태를 `승인·구현완료` 로 고친다.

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

- 병합이 끝난 worktree(a11y-conn·layout·terminal·git-work·chat-popup·settings·mobile·cli)는 `rust/target` 만 지우고 남겨 두었다. 1차를 확인한 뒤 치워도 된다.
- main 체크아웃(`~/personal/otterminal`)에는 감사 문서 셋이 추적 안 된 채 남아 있다. 통합 브랜치의 사본과 같은지 비교하고 main 병합 때 치운다.

## 9. 값을 치르고 배운 것

- **이 PC 의 docker 가 응답하지 않는다.** `docker` 명령은 1분이 넘게 멈춘다. 시험에는 곧바로 실패하는 가짜 docker 를 PATH 앞에 둔다.
- **격리 탭의 `claude` 도 진짜가 뜬다.** `session resume`·`todo delegate` 를 시험으로 돌리지 않는다.
- 웹 코드도 바이너리에 들어간다. 프론트만 고쳐도 e2e 전에 다시 빌드한다. 통합 worktree 에서 `npx playwright test …` 를 그냥 부르면 스스로 빌드한다. 포트는 `E2E_PORT_BASE=60800`, `PW_WORKERS=2`, `OTTER_E2E_KEEP_PEERS=1`, `OTTER_E2E_RUN` 은 실행마다 새 폴더로 준다.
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
