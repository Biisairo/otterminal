# UX 재설계 — 인계 문서 (다음 세션 착수 블록)

> 브랜치: `ux/redesign-2026-12` (main `386d1791` 에서 분기). 직전 세션: 2026-12-11.
> 정본 조사 문서: [`UX_REDESIGN_AUDIT_2026-12-11.md`](./UX_REDESIGN_AUDIT_2026-12-11.md) — 기준 K1~K15, 발견 UX-01~43, 재설계안 6부, **로드맵 7부**, 뒤집는 결정 8부.

## 착수 블록 — 이번 세션이 할 일

사용자 지시(2026-12-11): **"전체 진행 순서대로. 브랜치 새로 만들어서."** → 조사 문서 7부 로드맵을 **0단계부터 순서대로** 진행한다.

> **2026-12-11 2차 세션: 0단계 10/10 완료.** `make gates` 통과, 0단계 e2e 176/176 통과.
>
> **1단계 진행 중 (2차 세션 후반).** 사용자 결정: 일관성 묶음 네 덩어리를 **SRS 하나**로 — [`UX_CONSISTENCY_SRS.md`](./UX_CONSISTENCY_SRS.md) (승인·구현중, 인터뷰 결정은 그 §1.4). 끝난 것: **3.4 글자**(`0584986d`, --fs-xs 11px·.mono 하한) · **3.5 상태 어휘**(`fefba808`, 진행·대기·완료·멈춤 + 카드 아이콘을 탭·창 행에). **다음 세션은 3.1 행 메뉴부터** → 3.2 탭 메뉴 → 3.3 툴팁 순. 시험은 `e2e/ux-consistency.spec.ts`(TC-UXC-n), 단위는 `web/js/test/ux-state.test.mjs`. 3.1 착수 메모: 행은 `sidebar-list.js` `buildRow` 하나가 그리고 서명(`sig`)이 바뀌면 새로 만든다 — 서술자에 `menu(app)` 를 더하고 `⋯`(`.sbl-x` 처럼 `aria-hidden` 표식)·우클릭·Shift+F10·F2 를 건다. `UIKit.menu`(`ui/menu.js`) 항목 필드: `sep`·`danger`·`key`·`disabled`(문자열=사유)·`cur`·`icon` — **하위 메뉴는 없다**, `그룹으로 옮기기 ▸` 는 고르면 그 자리에 둘째 메뉴를 여는 식으로. 그룹 이동은 `layout.groups.moveWindowTo(id,{to:groupId|WIN_ORDER_TOP})`. 1단계 이후 Git 압축 묶음이 남는다.

1. `git status` 가 깨끗한지, 브랜치가 `ux/redesign-2026-12` 인지 확인한다.
2. 0단계의 **남은 항목**을 아래 순서로 한다 (항목마다: 작업 이해 1줄 + 가정 + 검증 계획 → 실패하는 e2e 먼저 → 고침 → 회귀 → 커밋).
   1. **UX-01** 새 탭 `+` 를 마지막 탭 바로 뒤로 (지금은 탭 줄 오른쪽 끝 `.pn-tab` 줄의 "Add a tab to this pane"). 분할 단추는 오른쪽에 남긴다
   2. **UX-09** Run 카드의 `종료`·`삭제` 를 떼고 `삭제` 를 위험 모양으로. 모바일 창 목록 행 `×` 상시 노출은 **1단계(행 메뉴)로 미룬다** — 창 행에 메뉴가 없어 `×` 를 숨기면 닫을 길이 없어진다
   3. **UX-15** Docker 가 없으면 `새 창` 안의 샌드박스 단추를 흐리게 + 사유 툴팁 (지금은 눌러야 "컨테이너 런타임이 없습니다" 가 뜬다)
   4. **UX-30** 편집기(Repo 창) 탭 줄의 비활성 분할 단추 숨기기 (활성화는 ⚑ 결정이라 0단계에서는 숨기기만)
   5. **UX-04** Repo 탭의 고정 항목(메모장·~·플러그인)을 목록 바로 아래로 (지금은 패널 바닥)
   6. **UX-27** `Ctrl+Shift+W`=탭 닫기. **⚑ 사용자 결정이 필요하다 — 착수 전에 AskUserQuestion 으로 하나만 묻는다**: "창 닫기의 새 기본 키는? (권장: 기본 키 없음, 메뉴·팔레트로)". 동작 변경이므로 커밋에 이전/새/이유
3. 0단계가 끝나면 `make gates` 와 0단계 e2e 전부를 돌린다.
4. **1단계부터는 중·대 규모다** — 묶음마다 인터뷰(AskUserQuestion, 한 번에 하나, 권장안 함께) → SRS(`docs/internal/*_SRS.md`, IEEE 29148) → 실패하는 시험 → 구현. 조사 문서 8부의 ⚑ 결정은 해당 묶음 인터뷰에서 하나씩 묻는다.

## 끝난 것 (근거 커밋)

| 커밋 | 항목 | 시험 |
|---|---|---|
| `4152055b` | 조사 문서 | — |
| `60ea630a` | **UX-31** 모달·메뉴가 열린 동안 `_refocus` 가 포커스를 터미널로 가져가지 않음 (`renderer-layout.js`: `DialogStack.stack.length>0||!!Menu._cur` 이면 물러남) | TC-UXR-1·2 |
| `7fbbd73c` | **UX-24** 상태바 위치가 활성 창을 따름 (Repo 창=루트, 채팅 창=비움) + `features.md` 표 | TC-UXR-3 |
| `bf5e8876` | **UX-40** 경고·n분 전·사용 중이 있는 접힌 계정 줄만 두 줄 (원인: `:is(.act-usage-sum,.cacct-head) .cacct-who{flex-wrap:nowrap}` 이 줄바꿈 규칙을 덮음, D-UB14-3 은 유지) | TC-UXR-4 |
| `4a3337fe` | **UX-13** Diff 를 처음 열면 첫 변경을 가운데로 (`diff-view.js` `_cmBuild`, 커서는 안 옮김 — 조각 툴바가 뜨지 않게) | TC-UXR-5 |
| `4ca768af` | **UX-01** `+` 가 마지막 탭 바로 뒤(`.pn-tabs-tail`), 분할은 오른쪽 끝 `.pn-acts`. FR-CHR-2 개정 | TC-UXR-6 |
| `545b7cab` | **UX-09** Run 행 `삭제` 는 `ui-btn-danger`, `종료` 와 12px 더 뗌. 모바일 창 행 `×` 는 1단계로 | TC-UXR-7 (`runs.spec.ts`) |
| `63e561b9`·`939509ed` | **UX-15** 부팅 때 런타임을 물어 샌드박스 단추를 흐리게(`data-unavailable`) + 사유 툴팁. 누르면 종전 안내 | TC-UXR-8 (`sandbox-runtime.spec.ts`) |
| `f382212e` | **UX-30** Repo 창(편집기·Git 뷰)에서 분할 단추를 만들지 않음. FR-CHR-3 개정 | E17·E6·V70 |
| `54d56874` | **UX-04** 고정 항목을 목록 바로 아래로, 넘치면 바닥 (사용자 결정, D-33·FR-EDT-14 개정) | TC-UXR-10 |
| `dfaa4717` | **UX-27** `Ctrl+Shift+W`=탭 닫기, `Ctrl+Shift+D`=창 닫기 (사용자 결정: 맞바꿈). 옛 기본값 쌍을 저장한 설정은 `migrateCloseKeys` 가 맞바꿈 | TC-UXR-11, TC-UXR-11a~c (unit) |
| `3ba09cb6`·(정리) | (로드맵 밖, 사용자 접수) 데스크톱 알림 클릭이 `jumpToTool` 로 그 탭에 간다 | TC-ATN-CLICK |
| `a6c692ce` | UX-24 뒤 깨져 있던 단위 시험 TC-FEA-2(9b) 의 가짜 app 보강 | unit |

시험 파일: `e2e/ux-redesign-p0.spec.ts`(TC-UXR-1~4), `e2e/ux-redesign-p0-diff.spec.ts`(TC-UXR-5). 0단계 시험은 TC-UXR-n 으로 이어 붙인다.

## 값을 치르고 배운 것

- **e2e 는 매번 Rust release 바이너리를 빌드한다**(웹 자산이 바이너리에 들어간다). 첫 빌드 ~3분, 이후 증분 ~1분. `npx playwright test <파일> --reporter=line --retries=0` 으로 하나씩 돈다. 포트 60147~ 를 쓴다(운영 58146 과 다르다)
- **`make gates` 는 ~8분.** CSS 값은 토큰 게이트(font-size·spacing·radius·z-index·색)를 지나야 한다. 커밋 직전 묶음 끝에 한 번 돈다
- 여러 파일을 한 번에 돌리면 부하로 흔들린다(`tab-reopen` "터미널 탭은 다시 열리지 않는다" 가 묶음에서 1회 실패, 단독 3/3 통과). 실패하면 **단독 `--repeat-each=3` 과 변경 전(stash) 비교**로 판정한다
- e2e 는 `app._xxx` 를 못 쓴다(`check-e2e-private`) — `app.testing.*`(목록: `web/js/core/app-testing.js`)와 공개 이름(`app.render()`)만. 고정 대기(`waitForTimeout`)는 게이트가 근거를 요구한다 — `expect.poll` 을 쓴다
- 시험 도우미: `addEditorRoot`·`switchToEditorRoot`·`gotoWithEditors`(Repo 창), `stubTopic(page,'claude.accounts',…)`·`stubEmptyLimits`(계정 위조), 작업 패널 열기 `#agents-panel .ag-collapse` 클릭
- **심볼 도구**: LSP(`tools.LSP`)는 JS 에서 동작한다. **Serena 는 이 저장소의 `web/js` 를 무시 경로로 보아 JS 심볼을 못 다룬다** → CLAUDE.md 폴백대로 Edit 를 쓴다. Serena 세션 id 는 세션마다 다르다
- **운영 서버(`:58146`)를 Playwright 로 열지 마라.** 그 화면이 보는 터미널의 PTY 크기를 바꾼다(UX-42, 직전 세션이 사용자 탭 크기를 흔들었다). 화면 확인이 필요하면 e2e 인스턴스를 쓴다
- `DialogStack.stack`(모든 모달)·`Menu._cur`(열린 메뉴)이 오버레이 판정의 한 자리다
- `app.tool.life.aw()` 활성 창, `app.editor.isEditorWin/edRootOf`, `app.git.isChatWin`

## 변하지 않는 규약 (CLAUDE.md)

- 한국어로 답한다. **주석 금지**(새 코드에 주석을 달지 않는다 — 저장소의 기존 주석은 건드리지 않는다). 커밋에 AI 서명 금지
- 국소 변경, 최소 구현. 동작이 바뀌면 커밋에 **이전 동작 / 새 동작 / 이유**
- 심볼 탐색은 LSP → Serena → grep. 문서와 코드가 다르면 코드가 우선, 어긋남은 끝에 보고
- 중·대 규모는 인터뷰 → SRS → 테스트 → 구현. 결정이 필요하면 멈추고 한 번에 하나 묻는다

## 유효한 사용자 결정

- 2026-12-11: UX 개선은 "갈아엎어도 된다" — 재설계 허용. 단 기존 결정을 뒤집는 것(조사 문서 8부 ⚑)은 해당 단계에서 사용자에게 묻는다
- 2026-12-11: 로드맵을 **전체, 순서대로**, 새 브랜치에서
- 기존 유지: D-UB14-3(접힌 계정 줄은 한 줄 — UX-40 은 경고가 있는 줄만 예외로 둠)

## 끝에 보고할 것 (사용자에게)

- linux·win32 레이아웃 기준선(`e2e/baseline/ui-layout.{linux,win32}.json`)은 갱신하지 않았다 — UX-01(\`pn-tabs-tail\` 추가)·UX-30(Git 뷰 분할 단추 제거)로 CI 에서 V-LAY-1 이 질 것이다. CI 산출물로 다시 떠야 한다
- 채팅 알림(`chat-controller.js` 의 `new Notification`)에도 클릭 처리기가 없다 — 사용자에게 고칠지 물었고 답 전이다
- UX-01·04 로 낡은 기존 주석(`renderer-pane.js` `_rTabs` 의 고정 구 설명 일부, `style-editor.css` `.sbl-fixed` 위·`index.html` 의 "패널 최하단")은 주석 규약 때문에 손대지 않았다

- 작업 안내 문서는 `otterctl` 이 uuid 앞 8자리를 받는다고 하지만, `open-editor --at 7614fbae` 는 "uuid 만 허용" 으로 거절됐다 — 문서 수정 여부를 물어볼 것
- 직전 세션의 Playwright 측정 때문에 사용자 탭 `work`·`otterminal/claude` 의 터미널 크기가 190×50 으로 남았을 수 있다
