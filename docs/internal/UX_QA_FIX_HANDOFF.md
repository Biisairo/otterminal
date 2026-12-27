# 착수 문서 — UX·QA 감사 발견 267건의 수정과 ADE·IDE 비교 분석

- 작성: 2026-12-27, 감사를 마치고 수정 스펙까지 적은 세션
- 읽는 사람: 이 일을 잇는 다음 세션. 아래 착수 블록이 지시 전부다

## 착수 블록

사용자의 지시(2026-12-27, 원문):

> "작게라도 찾은 문제를 모두 해결해보자. 모든 문제가 완벽하게 수정 된 이후 현재 동작을 무조건 유지하지 않아도 되니 다양한 ade, ide 의 동작들을 참고해 개선방향을 분석해보자."

1. 읽는다: 이 문서 → [`UX_QA_FIX_SRS.md`](./UX_QA_FIX_SRS.md) 전부 → [`UX_QA_FULL_AUDIT_2026-12-27.md`](./UX_QA_FULL_AUDIT_2026-12-27.md) 1·4·5·6·8절 → [`FEATURE_DEV_RULES.md`](./FEATURE_DEV_RULES.md) 2~4절. 영역별 부록은 맡기는 에이전트가 읽는다.
2. 상태를 확인한다: `git -C ~/personal/otterminal-uxqa/int status`, `git worktree list`.
3. **1차 묶음** 에이전트를 띄운다(4절). 끝나는 대로 통합 브랜치에 병합하고, 1차가 모두 병합된 뒤 **2차 묶음** 을 띄운다.
4. 통합본 전체를 검증한다(5절).
5. 수정하지 않은 에이전트가 감사 발견의 절차를 통합본에서 다시 실행한다. 남은 것이 있으면 고치고 되풀이한다. **모두 고친 뒤에만** 6으로 간다.
6. ADE·IDE 의 동작을 조사해 개선 방향을 분석한 문서를 쓴다(6절).
7. 사용자에게 보고하고 main 병합 여부를 묻는다. **main 병합과 push 는 사용자가 확인하기 전에 하지 않는다.**

## 1. 끝난 것

| 일 | 결과 | 근거 |
|---|---|---|
| 감사 | 동작 1,712개, 발견 267건(S1 2 · S2 36 · S3 138 · S4 91) | `b7db4350` |
| 재검증 | S1·S2 전부와 S3 표본 14건. 반증 0. 정정 내용은 부록의 `독립 검증` 줄에 있다 | `b7db4350` |
| 수정 스펙 | FR-UQF-1~267, 결정 D-UQF-1~4 | `b7db4350`, `6665cbb6` |
| 제품 코드 수정 | **아직 없다** | — |

## 2. 사용자 결정 — 모두 유효하다

- **병렬 에이전트로 한다.** 사용자가 골랐다. 통합 브랜치는 `fix/ux-qa-2026-12` 다.
- **떠날 때 확인:** 저장하지 않은 편집이 있을 때만 묻는다. 설정이 꺼져 있어도 묻는다.
- **Enter 기본값:** 되돌릴 수 없는 확인창에서도 **지금대로 실행**이다. 권장안(취소)을 고르지 않았다. 강조색과 포커스를 같은 단추에 맞추고, 무엇을 잃는지 분명히 보이는 것만 한다.
- `Revert lines`·`Stage lines` 는 고른 줄에만 걸린다.
- 그 밖의 스펙 조항이 발견과 부딪치면 발견 쪽에 맞춰 스펙을 고친다.

## 3. 자리와 도구

| 무엇 | 어디 |
|---|---|
| 통합 worktree | `~/personal/otterminal-uxqa/int` (브랜치 `fix/ux-qa-2026-12`, main `719f8ee6` 에서 갈라짐) |
| 영역 worktree 를 둘 자리 | `~/personal/otterminal-uxqa/<영역>` |
| 영역별 요구사항 표 | `docs/internal/ux-qa-fix/<영역>.md` |
| 격리 실행 하네스 | `/private/tmp/otter-qa/lib/qa.mjs`. `QA_BIN` 으로 시험할 바이너리를 준다 |
| 발견 JSON, 재현 스크립트의 사본 | `~/personal/otterminal-uxqa/qa-kit/`(`findings`·`scripts`·`lib`). `/private/tmp` 가 비워졌으면 이것을 `/private/tmp/otter-qa` 로 되돌린다. 하네스가 그 경로를 쓴다 |
| 영역 배정 | `qa-kit/lib/fix-assign.json` |

- 새 worktree 에는 `node_modules` 가 없다. `cp -cR ~/personal/otterminal/node_modules <worktree>/node_modules` 로 복제한다(심볼릭 링크는 git 에 추적 안 된 파일로 보인다).
- 격리 인스턴스의 포트는 `61200 + idx*10` 이다. 에이전트마다 idx 를 겹치지 않게 준다(0~23 을 감사가 썼고 모두 내렸다).
- main 체크아웃(`~/personal/otterminal`)에는 감사 문서 셋이 추적 안 된 채 남아 있다. 통합 브랜치의 사본과 같다. main 에 병합할 때 먼저 같은지 비교하고 치운다.

## 4. 에이전트 나누기

요구사항이 어느 영역에 있는지는 표가 정한다. 같은 파일을 여러 영역이 고치므로 두 차례로 나눈다.

| 차례 | 영역(요구사항 수) |
|---|---|
| 1차 | a11y-conn(24, 대화상자·팔레트·포커스·Esc 공통) · settings(31) · git-work(29) · terminal(28) · layout(18) · chat-popup(25) |
| 2차 — 1차 병합본에서 시작 | git-hist(29) · editor(22) · agents(21) · mobile(20) · cli(19) |

**파일의 주인**

- a11y-conn: `web/js/ui/dialog*.js`·`toast.js`·`menu.js`·`ui-kit.js`·`tooltip.js`, `web/js/core/command-palette.js`. 1차의 다른 영역은 이 파일을 고치지 않고, 필요하면 결과에 적는다.
- `web/js/ui/input-binding.js`: 단축키 녹음은 settings, 나머지는 a11y-conn.
- `decisions.md`(생성물)와 `CHANGELOG.md`: 병합하는 쪽만 고친다.
- `web/js/i18n/*`: 누구나 더한다. 자기 화면의 키 옆에 넣는다.

**에이전트에게 꼭 줄 것**

- 자기 worktree·브랜치(`fix/uxqa-<영역>`)·idx·e2e 포트. 요구사항 표와 부록 경로.
- 순서: 표의 요구사항마다 실패하는 시험 → 구현 → 통과. 표의 `시험`·`상태` 와 `동작 변경 기록` 을 채운다. 어긋나는 기존 SRS 와 사용자 문서도 고친다.
- 원인이 `추정` 인 발견은 원인부터 확인한다. 증상만 막지 않는다.
- **주석을 새로 쓰지 않는다**(저장소에 주석이 많아도 같다). 이미 있는 주석은 틀리게 된 것만 고친다. TODO·미사용 import 를 남기지 않는다. TypeScript 의 `any` 와 하드코딩한 상수를 피한다.
- 커밋은 요구사항 묶음마다 한다. 메시지에 `(FR-UQF-n)` 을 적고 **AI 서명을 넣지 않는다**. push 하지 않는다.
- 운영 서버(:58146, `~/.otterminal`)를 건드리지 않는다. `pkill`·`killall` 금지. 외부 서비스와 키체인 금지. 하위 에이전트 금지.
- 자동 모드가 막은 명령은 우회하지 않는다. 감사에서 `backup`·`restore`·`rollback`·`migrate`·`uninstall`·`service`·`doctor`·`config set` 을 담은 스크립트가 막혔다.

## 5. 검증

- 하는 동안: 바꾼 crate 와 스펙만 좁혀 돌린다(`FEATURE_DEV_RULES.md` 4.1).
- 병합이 끝나면 한 번: `make all`, `scripts/check-*.mjs`·`.sh`, e2e 전량(`make e2e`, `OTTER_E2E_RUN` 을 주지 않는다).
- 그 뒤 감사 재실행: 새 바이너리를 `QA_BIN` 으로 주고 부록의 절차를 다시 밟는다. S1·S2 는 전부, 나머지도 표의 모든 행을 본다.
- 끝나면 SRS 상태를 `승인·구현완료` 로 고친다.

## 6. ADE·IDE 비교 분석 (수정이 모두 끝난 뒤)

- 산출물: `docs/internal/UX_DIRECTION_RESEARCH_<날짜>.md`. 구현하지 않는다. 분석과 권장 순서까지다.
- 현재 동작을 지키는 것이 조건이 아니다. 바꾸는 편이 나으면 그렇게 적는다.
- 먼저 볼 것: `ADE_CONVENIENCE_RESEARCH_2026-12-24.md`, `TERMINAL_CHAT_SWITCH_RESEARCH_2026-12-24.md`. 이미 조사한 제품과 결론을 되풀이하지 않는다.
- 다룰 것: 되돌리기와 편집 복구, 파괴적 동작의 안전장치, 줄 단위 Git, 터미널 기록과 명령 묶음, 에이전트 상태·알림, 재연결, 키보드·접근성, 모바일. 감사 보고서 6절의 되풀이되는 문제와 잇는다.
- 제품의 동작은 기억으로 적지 않고 공식 문서로 확인하고 주소를 단다.

## 7. 값을 치르고 배운 것

- **이 PC 의 docker 가 응답하지 않는다.** `docker` 명령은 1분이 넘게 멈춘다. 서버 종료도 10초 걸린다(F-terminal-11 의 조건). 시험에는 곧바로 실패하는 가짜 docker 를 PATH 앞에 둔다. 도구 셸에서는 PATH 순서가 바뀌어 가짜가 가려질 수 있다.
- **격리 탭의 `claude` 도 진짜가 뜬다.** 도구 셸의 PATH 가 가짜보다 앞선다. `session resume`·`todo delegate` 는 실제로 돌리지 않는다.
- `rust/target` 은 100GB 가 넘는다. worktree 마다 새 target 을 쓰면 수 GB 씩 는다. 남은 디스크는 162GB 였다. 병합한 worktree 의 target 은 바로 지운다.
- 웹 코드도 바이너리에 들어간다. 프론트만 고쳐도 e2e 전에 다시 빌드한다.
- 채팅 이미지와 기록 보기의 e2e 는 실제 경로를 지나지 않아 결함을 놓쳤다. 위조하거나 내부 함수를 부르는 시험으로 고쳤다고 하지 않는다.
- macOS 의 `sort | uniq` 는 한글만 다른 줄을 같은 줄로 센다. `LC_ALL=C` 를 붙인다.
- 에이전트 여섯이나 일곱이 함께 도는 것까지는 문제가 없었다. 열하나를 한꺼번에 띄우지 않는다.
- 발견을 고칠 때 함께 볼 자리: F-git-work-04 는 `domain/git/jobs/src/kinds.rs:123` 이 `--cleanup=strip` 을 고정으로 검사한다. F-terminal-03 은 원인이 둘이다(`clear` 뒤, 새 탭). F-git-hist-07 은 상한이 아니라 문구가 결함이다. F-mobile-06 은 자동화 터치에서만 확인됐다.
