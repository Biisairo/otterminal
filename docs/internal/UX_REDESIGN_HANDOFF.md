# UX 재설계 — 인계 문서 (다음 세션 착수 블록)

> 브랜치: `ux/redesign-2026-12` (main `386d1791` 에서 분기). 직전 세션: 2026-12-13(13차).
> 정본 조사 문서: [`UX_REDESIGN_AUDIT_2026-12-11.md`](./UX_REDESIGN_AUDIT_2026-12-11.md) — 기준 K1~K15, 발견 UX-01~43, 재설계안 6부, **로드맵 7부**, 뒤집는 결정 8부.

## 착수 블록 — 이번 세션이 할 일

사용자 지시(2026-12-11): **"전체 진행 순서대로. 브랜치 새로 만들어서."** → 조사 문서 7부 로드맵을 **0단계부터 순서대로** 진행한다.

> **2026-12-11 2차 세션: 0단계 10/10 완료.** `make gates` 통과, 0단계 e2e 176/176 통과.
>
> **1단계 일관성 묶음 완료 (3차 세션, 2026-12-11).** [`UX_CONSISTENCY_SRS.md`](./UX_CONSISTENCY_SRS.md) 승인·구현완료 — 3.1 행 메뉴(`799d45b5`) · 3.2 탭 메뉴(`85560659`) · 3.3 툴팁 위임(`7c4c9724`)·문구 사전(`62a7ed1f`) · 3.4 글자 · 3.5 상태 어휘. 시험 정리 `420e64d4`. `make gates` 통과, 단위 2225, e2e 전체 2454 중 실패 2(아래 "끝에 보고할 것").
>
> **1단계 Git 압축 묶음 완료 (4차 세션, 2026-12-12).** [`GIT_COMPACT_SRS.md`](./GIT_COMPACT_SRS.md) — 인터뷰에서 커밋 분할 단추·커밋 후 푸시(사용자: "커밋과 푸시는 각각")·머리 한 줄(아이콘 줄 유지)·F7 이동이 빠지고 **Diff 접기 기본 켬**만 남았다(`d14db077`). `make gates` 통과, e2e 전체 2456 중 실패 9 → 이번 변경 탓 4건은 고침, 나머지는 단독 재실행 통과 또는 변경 전에도 실패(`fd-leak`·TC-RCU-4).
>
> **5차 세션(2026-12-12): 소 규모 셋 + 명령 팔레트 완료.** [`COMMAND_PALETTE_SRS.md`](./COMMAND_PALETTE_SRS.md) 승인·구현완료(사용자 추가 요구 — 내용 찾기 파일 필터, 모든 찾기의 와일드카드·정규식 — 포함). `make gates` 통과, e2e 전체 2463 중 실패 3 → 고침 1·단독 통과 1·기존 실패 1(TC-RCU-4).
>
> **6차 세션(2026-12-12): 6.4 인박스 닫음.** [`AGENT_INBOX_SRS.md`](./AGENT_INBOX_SRS.md) 승인·구현완료 — SRS 검토에서 사용자가 "나를 기다림" 구역과 `다음 대기로` 를 뺐다("지금도 불편하지 않고 구현시 오히려 복잡해"). 상태바 `⚑ 기다림 n` 도 넣지 않는다. 남은 범위는 **알림 문구** 하나(`a8aa2683`). `make gates` 통과, 단위 2240 통과, `attention.spec.ts` 11·`perf-uiact-bundle.spec.ts` 4 통과.
>
> **2단계 '새 기능' 끝.** 7부 **2단계 '구조'** — 사용자 결정: 셋 다(6.11 크기 정책 · 6.3 B안 프로젝트 짝 · 6.12 설정 탭화).
>
> **6.11 터미널 크기 정책 완료** — [`TERMINAL_SIZE_OWNER_SRS.md`](./TERMINAL_SIZE_OWNER_SRS.md) 승인·구현완료(`578d5a1c`). 남이 쥔 창은 손대기로만 가져가고, 보기 화면은 평소 색·비율 맞춤·칩. `make gates` 통과, 단위 2249, e2e 전체 2473 중 실패 11 → 이번 변경 탓 7건 고침(시험 전제), 단독 통과 2(TC-CAC-27·R12), 기존 실패 TC-RCU-4, 격리 V-M10-16.
>
> **6.3 B안 프로젝트 짝은 보류(사용자 결정 2026-12-12)**: "지금의 windows/repos 구조를 벗어나서 다른 구조를 고민해보는 걸로" — 지금 구조 안의 짝 연결(B안)은 하지 않는다. 창·저장소 모델 자체를 다시 설계하는 일은 따로 다룬다(3단계 골격·6.3 A안과 함께 볼 것).
>
> **6.12 설정 탭화(UX-38) — 인터뷰 끝, SRS 승인.** [`SETTINGS_TAB_SRS.md`](./SETTINGS_TAB_SRS.md) (승인·구현중). 결정: 작업 영역 탭 · 포커스 칸에 워크스페이스 하나만(동기 뒤 중복은 첫 것만 남김) · 칸이 여럿이어도 설정 탭이 보이는 칸은 하나(다른 칸은 이웃 탭) · 창 배치에 저장 · 항목 단위 검색 + `수정됨`·`기본값으로`(서버 패널 저장 단추 유지) · 모바일도 탭.
>
> **7차 세션(2026-12-12): 6.12 설정 탭화 완료.** [`SETTINGS_TAB_SRS.md`](./SETTINGS_TAB_SRS.md) 승인·구현완료 — 구현 기록은 그 §8. `make gates` 통과, 단위 2255 통과, e2e 전체 2471 중 실패 10 → 이번 변경 탓 4건 고침, 단독 재실행 통과 5(TC-CAC-27·D10·TC-UIP-14·TC-RTR-1 터미널·TC-STD-1), 기존 실패 TC-RCU-4. darwin 레이아웃 기준선을 다시 떴다. **2단계 '구조' 끝 — 다음은 3단계 골격(창·저장소 구조 재설계와 함께).**
>
> **8차 세션(2026-12-13): 3단계 골격 — 창·저장소 구조 인터뷰 끝, SRS 승인.** [`WINDOW_UNIFY_SRS.md`](./WINDOW_UNIFY_SRS.md) — Repo·채팅 창 종류를 없애고, 왼쪽 패널을 `창 | Git | 탐색기 | 채팅` 으로, Git·탐색기 위에 사용자가 고르는 접이식 저장소 구역, 편집기·Diff·채팅은 포커스 칸의 탭, 상단바는 포커스 탭 표시줄, 모바일 아래 막대(작업·창·Git·탐색기·에이전트). 조사·목업 기록은 [`WORKSPACE_MODEL_RESEARCH_2026-12-12.md`](./WORKSPACE_MODEL_RESEARCH_2026-12-12.md)(사용자 전제: "기능 많은 터미널 에뮬레이터" — 프로젝트 계층 없음, 저절로 따라가기 없음). 리더 키(6.9)·상단바 제거는 범위 밖. **실패하는 시험은 커밋했다**(단위 `web/js/test/window-unify.test.mjs` 5건, e2e `e2e/window-unify.spec.ts` TC-WSU-1~14 — 지금은 실패가 맞다). **다음: SRS §9 2단계부터 구현.** 시험이 정한 화면 계약: 머리 탭 `#sb-tabs .sb-tab[data-panel="windows|git|explorer|chat"]` · 저장소 구역 `#sb-repo-sec`(안에 `#repo-entries .ed-entry[data-ed-root]`·`#repo-root` 그대로, 고른 행 `.selected`, 머리 `.sb-repo-head` 누르면 접힘 `data-collapsed="1"`) · Git 본문 `#sb-panel-git .ed-side .git-view.git-changes`(진입점 단추 `.ed-side-act[data-view=…]`) · 탐색기 `#sb-panel-explorer .ed-side .ed-explorer .ed-tree` · 채팅 `#sb-panel-chat` · `app.testing.repoSel()`(새 이름, `editor.repoSel`) · 루트 탭 레코드 `root` · 옮기기 `app.layout.winState._migrateKindWindows(list, isDirtyTab)` → `{removed, recovered}`, 복구 창 이름 `winState.recoveredName()`. 기존 e2e 의 `#area .ed-side` 는 `#sidebar .ed-side` 로, `#area .ed-area` 는 `#area` 로 기계적으로 옮길 수 있게 `.ed-side` 감싸개를 왼쪽 패널에 남긴다. 모바일 시험(TC-WSU-16~18)과 TC-WSU-4·7·11 은 아직 쓰지 않았다.
>
> **9차 세션(2026-12-13): WINDOW_UNIFY 2단계·3a단계 완료.** 2단계 `8e140ec9` — 루트 탭(Diff·Git 뷰)이 레코드에 `root` 를 싣고, 본문·닫기·dirty·저장·패널 회수가 `tab.root` 를 읽는다. 감시 판정은 `gitTabShows(root)`(루트 탭이 보이는 창에 있다)·`gitSideShows(root)`(Changes 사이드가 보인다) 둘로 — **4단계에서 `gitSideShows` 를 왼쪽 패널 Git 탭 기준으로 바꾼다.** 옛 Repo 창의 root 없는 git 탭은 읽을 때 창 root 를 받는다(`editor.open._fillRootTabs`, 3b 에서 삭제). 3a `4ffb9921` — `_tabTypeFits` 는 옛 Git 창만 막고, `_migrateEditorTabs` 삭제, `_chatNormalize` 는 채팅 창 합치기만, 창 사이 이동 경계 해제. **사용자 결정: §9 순서를 3a → 4 → 3b 로**(SRS §9 개정). FR-WSU-13 은 6단계(표시줄), FR-WSU-14·5 는 3b. 단위 TC-WSU-4a~e·4m·11 을 더했다. **다음: 4단계(왼쪽 패널 `창 | Git | 탐색기 | 채팅`·저장소 구역·여는 길, FR-WSU-20~30·40~44).** e2e `window-unify.spec.ts` 중 4단계 목표는 TC-WSU-2·3·5·8·9·10·12·13 이다(TC-WSU-1 은 3b, 6·14 는 6단계).
>
> **9차 세션 후반 — 4단계+3b 를 한 번에 진행 중(wip 커밋 `wip(wsu)`, 빌드·시험 깨진 상태).** 사용자 지시(2026-12-13): "전부 진행하고 끝나면 알려줘. 중간에 물어보지마" — §9 남은 단계 전부(4·3b·6 표시줄·7 모바일·8 정리)를 끝까지 하고 마지막에 한 번 보고한다. **질문 금지.** 4단계 뒤 Repo 창은 들어갈 길이 없어지므로 임시 공존 코드를 만들지 않고 4+3b 를 최종 구조로 한 번에 한다(임시 코드 방지 판단).
> - **이미 한 것(wip)**: 상수 `GIT_TAB_ID`·`EXPLORER_TAB_ID`·`GIT_PANEL_ID`·`EXPLORER_PANEL_ID`·`REPO_SEC_ID`·`REPO_SEL_KEY`·`REPO_SEC_FOLD_KEY`(`constants-editor.js`), `REPO_TAB_*`·`ACTIVE_EDITOR_ROOT_KEY`·`REPO_SIDE_TABS/DEFAULT/W_*`·`REPO_SEG_EDITOR` 삭제(`REPO_SIDE_CHANGES/EXPLORER` 는 뷰 이름으로 남김). 사전 `sidebar.tab_git/tab_explorer/repo_sec/repo_changes/repo_fixed_git/recovered_name`·`tip.sb_git/sb_explorer`(ko·en), `tip.sb_repo` 삭제. `index.html` 의 `#sb-panel-repo` → `#sb-repo-sec`(머리 `.sb-repo-head` > `.sb-repo-title`·`.sb-repo-sum`, 몸 `.sb-repo-body` 안에 `#repo-add`·`#repo-entries`·`#repo-root`) + 빈 `#sb-panel-git`·`#sb-panel-explorer`. `EditorController`: `repoSel`·`repoPick`·`repoFolded`·`repoFold`·`repoFixed`·`edRootForPath` 추가, `isEditorWin`·`edWindows`·`edRootOf`·`edWindowFor` **삭제**(부르는 곳 아직 많음). `sidebar-tabs.js`: `repo` 서술자 → `git`(저장소 목록 `list` 를 든다, 행 `selected`·누르면 `repoPick`) + `explorer` 서술자, 창 탭·채팅 탭의 `onActivate`(창 전환) 삭제. `sidebar-tab-bar.js` `labelForWindow`·`syncToWindow`, `app.sbSyncTabToWindow` 삭제. `renderer-chrome.js`: `_rSide`·`_rEdHandle` 삭제, `_rRepoSec`·`_rSbGit`(`gitPanelAt(repoSel,0)` 의 changes 뷰 + 진입점)·`_rSbExplorer`(`edTree(root)` — **아직 없음**, 루트 키로 새로 만들 것)·`_sbWait`·`_rSideActions()`(인자 없음, 누를 때 `repoSel`)를 `_rLists` 가 부른다. 왼쪽 패널 골격은 `_keep` 이 아니라 렌더러 필드(`_sbGitSide` 등)에 둔다 — `_domGC` 가 `_rLayout` 안에서 돌아 그보다 앞서 그린 `_keep` 키를 거둔다. `renderer-pane.js` `_screenLoad(name)` 분리. `git-surfaces.js`: `gitSideShows(root)`=`sbTab==='git'`·패널 펼침·`repoSel===root`·고정 행 아님, `gitHeadOf(root)`, 회수의 살아 있는 루트에 `repoSel`, `_gitRootOfActive`=`repoSel`; `app.gitPanel` getter 는 `gitPanelAt(repoSel,0)`. `git-controller.js`: `isChatWin`·`isKindWin`·`_gitPlainTarget`·`_gitActiveRepo`·`_gitPaneOf` 삭제, `plainWindows` = 옛 Git 창만 뺀 전부, `openGitWindow(repo)` = 등록 → `layout.tabOps.sbShowTab(GIT_TAB_ID)`(**아직 없음 — 만들 것: 탭 고르기 + 데스크톱이면 접힘 풀기**) → `repoPick`, `gitOpenFile`·`gitOpenFileHead` 는 `edOpenFile` 만, `gitOpenTerminal` 은 활성 창 포커스 칸(`edEnsurePane(aw())`)
> - **남은 production 참조**(지운 이름을 부르는 곳 — `rg -n "isEditorWin|edRootOf|edWindowFor|edWindows\(|isChatWin|isKindWin|edSideOf|edSetSide|REPO_SIDE_TABS|REPO_SIDE_W_|REPO_SEG_EDITOR|mobileSideSlots|mobileOnSide|_edLinkedWindow|edActivateTarget|edOpenWindow|gitBackTarget|_lastEditorWindow|ACTIVE_EDITOR_ROOT_KEY|edSideTabs|edSideFixed|edSideWidth|_edTreeFor|edActiveTree|chatWindow\(|WINDOW_TYPE_CHAT|REPO_TAB_ID|REPO_PANEL_ID|REPO_TAB_LABEL" web/js --glob '!test/**'` 로 다시 뽑는다): `editor-pane.js`(사이드·`_edLinkedWindow`→`edRootForPath`·`_edKeepActive` 삭제), `editor-open.js`(`edActivateTarget`·`edOpenWindow` 삭제, 트리를 `edTree(root)` 루트 키로, `_edVisibleTrees` = 탐색기 탭이 보일 때의 `repoSel` 트리, `edActiveTree` 같음), `file-tree.js:91`(생성자 `(app,root)`), `editor-file.js`(`edOpenFile` → 활성 창 포커스 칸, 기존 미리보기 규칙), `editor-sync.js`(`_edReconcile` 의 창 관리·`_edMkWindow`·`_edWinDirty` 류 삭제 — 남는 것은 `edMirror`·트리 회수·`_gitPanelReap`), `editor-search.js`(검색 루트 = `repoSel`), `editor-section.js:38·168`, `editor-doc-render.js:121`, `lsp-client.js:259`, `focus-highlight.js`(트리 = `edTree(repoSel)`), `repo-win-controller.js`(`gitDiffOpen`·`gitDiffPin` → 활성 창 포커스 칸, `gitDiffPanelActive` 의 창 종류 조건 삭제), `git-selection.js:130·143·184`(`openView`: changes → `sbShowTab(GIT)`+`repoPick`, 나머지 → 포커스 칸에 `addTab(...,{gitView,root})`), `git-changes.js:405`, `git/panel.js:143·153`, `renderer-layout.js`(`_rEditorWin`·`_rChatEmpty`·`_paintEdEmpty` 삭제, 321~371), `renderer-chrome.js:154·166·191`(분할 단추는 모든 창, `#nav-ctl` 은 데스크톱 모든 창 — 6단계 FR-51), `renderer-pane.js:278·288`, `renderer-pane-wire.js:72`, `layout-*.js`(window-state 의 keep 필터·폴백·`_persistActiveWindow` 의 Repo 루트, tab-ops 158·220, dnd-move 64·188, tab-reopen 14·77, controller 37·53·114·409·416), `layout-tree.js:70·270~292`, `app.js:61·245·269`, `settings-tab.js`·`settings-presets.js`, `statusbar-controller.js:467`(6단계 FR-52 로), `command-palette.js:207`, `tool-life.js:51`, `chat-window.js`·`chat-window-open.js`(채팅 창 없앰 → 포커스 칸에 방 탭, 같은 방 탭이 있으면 그리로, `_chatNormalize` 는 합치기도 없애고 `_migrateKindWindows` 가 대신), `mobile-*.js`(7단계), `tool-cmd-remote.js:105`(FR-43 location), `app-testing.js`(`repoSel` 추가, 지운 이름 빼기)
> - **3b 옮기기**: `layout.winState._migrateKindWindows(list,isDirtyTab)` → `{removed,recovered}`, `winState.recoveredName()`=`t('sidebar.recovered_name')`, `_normalizeIncomingWorkspace` 의 `_migrateGitWindow` 자리에서 부르고 `editor.open._fillRootTabs` 는 지운다(FR-62: 루트 없는 git 탭 삭제). dirty 판정은 `_edDocs` 의 문서 dirty(탭 `filePath`)
>
> **10차 세션(2026-12-13): 4+3b production 정리 끝, 단위 통과 — e2e 미적응(커밋 `wip(wsu)` 둘째).** 위 "남은 production 참조" 목록은 **모두 처리했다**(`rg` 결과 0). 단위 2257 통과. `make gates`·e2e 는 아직 돌리지 않았다.
> - **새 이름(코드로 확인)**: `editor.pane.edTarget()`(활성 창 포커스 칸 `{w,rid}` — 여는 길 전부가 이것), `editor.pane.edFocusTab()`(포커스 탭), `editor.open.edTree(root)`(루트 키, `FileTree(app,root)`), `edSelTree()`(고른 저장소의 트리), `edActiveTree()`=`sbShows(EXPLORER_TAB_ID)` 일 때만, `_edVisibleTrees`=그것 하나, `_edReveal` 키=루트. `layout.tabOps.sbShowTab(id)`(접힘 풀기+탭 고르기+render)·`sbShows(id)`(모바일은 `drawerOpen`). `layout.winState._migrateKindWindows`·`recoveredName`·`_tabDirtyNow`(`_edDocs` dirty), 옛 type 값은 `LEGACY_WINDOW_TYPE`(`constants-file.js`). 저장소 구역 머리 클릭·Enter/Space 배선은 `editor-section.js _initEditorSection`. Git·탐색기 서술자 `onEnter` 가 render·감시 재예약
> - **지운 것**: `_fillRootTabs`·`_chatNormalize`·`chatWindow`·`chatWindowEnsure`·`chatWindowOpen`·`_chatPaneOf`·`_edKeepActive`·`_edMkWindow`·`_edNotifyHeld`·`_edWinDirty`(창 닫기용으로 **남김**)·`gitBackTarget`·`_lastEditorWindow`·`sbBusy`·`onActivate`/`onSelect`·`mobileSideSlots`·`mobileOnSide`·Repo 세그먼트(`mobileRepoSeg*`, CSS `.m-seg*`)·Repo 사이드 위치·폭(`repoSideDock`·`setRepoSideDock`·`repoSideNormalize`·`repoSideDropTarget`·`panel-layout` 의 `repoSide`/`repoSideW`·`STORE_KEYS.repoSideDock`)·`_rEditorWin`·`_rChatEmpty`·`_paintEdEmpty`·`mergeUnseenLayout` 의 Editor 창 갈래·`WINDOW_TYPE_EDITOR/CHAT`. CSS `.ed-win`·`.ed-area`·`.ed-ex-handle`·`.ed-side-tab*`·`.ed-empty`·`data-repo-side`·`.chat-window-empty`. 사전 키 `editor.empty_*`·`editor.side_*`·`editor.seg_editor`·`tip.repo_side_*`·`tip.repo_seg_editor`·`editor.act.repo_tab_label`·`editor.held_dirty`·`chat.window_*`
> - **앞당겨 한 것**: FR-WSU-51(`#nav-ctl` 데스크톱 모든 창)·52(상태바 `_cwdOfTab`), FR-74(모바일 세그먼트·사이드 자리 삭제)
> - **판단(끝에 보고)**: ① 편집기 찾기 키(`_edSearchRoot`)는 포커스 탭이 터미널이면 '' — 키가 지금처럼 터미널로 내려간다. 편집기 탭=그 경로의 루트(없으면 고른 저장소), git 탭=`tab.root`, 왼쪽 패널에 포커스=고른 저장소. `edSaveAll` 의 Repo 창 전용 관문은 지웠다(같은 관문) ② `edOpenFile` 은 이미 열린 탭이면 그 탭의 창·칸으로 간다(FR-41 "지금 규칙에서 창 종류 조건만 뺀다") ③ 저장소 구역 `max-height:40%`
> - **남은 일(순서대로)**: ① `make gates` ② e2e 도우미(`fixtures.ts` 의 `switchToEditorRoot`·`gotoWithEditors`·`openExplorerAt`·`openExplorerSide`·`openGit`) → `#sidebar .ed-side` 길 + `window-unify.spec.ts`(TC-WSU-3 의 `moveTabToWindow` 인자, `mkWindow` 유무) → e2e 전체 → 4+3b 최종 커밋(wip 둘을 넘어서는 `feat(wsu)`) ③ 6단계 표시줄 FR-50 ④ 7단계 모바일 아래 막대 FR-70~73·75~77 ⑤ 8단계 정리·기준선
>
> **11차 세션(2026-12-13): e2e 도우미 새 길 · 6단계 표시줄 — e2e 전체 2419 중 실패 152(커밋 `wip(wsu)` 셋째).** `make gates` 통과(`#sb-repo-sec[hidden]` 규칙 하나 지움 — 숨김 어휘 게이트). 단위 시험 실패 0.
> - **한 것**: `fixtures.ts` 도우미를 새 길로 — `switchToEditorRoot` = `repoPick`+`sbShowTab('git')`, `openExplorerSide` = `sbShowTab('explorer')`, `gotoWithEditors` = `repoSel()` 를 기다림, `openGit` = `openGitWindow` 뒤 `repoSel===repo`, `openGitTab` = `data-panel="git"`·`#sb-panel-git`. 스펙 121개를 기계적으로 옮김(`#area .ed-side`·`.ed-win .ed-side` → `#sidebar .ed-side`, 맨 `'#sidebar .ed-side'` → `'#sidebar .ed-side:visible'`(git·탐색기 두 패널이 DOM 에 함께 남는다), `#area .ed-area` → `#area`, `edSetSide(w,'explorer'|'changes')` → `sbShowTab('explorer'|'git')`, `edRootOf(aw())` → `repoSel()`, `edOpenWindow(p)` → `repoPick(p)`). Repo 창·사이드 탭·사이드 폭·Repo 세그먼트·채팅 창 전제 시험은 지웠다(editor-tab E6·12~18·20~22·26, repo-tab W1~3·묶음 B·N·V-DSP-1 둘, slot-view-state 묶음 X·O·V, panel-dock Repo 사이드, git-window E1·E6·E7·V70·V72·V73·V73b, sidebar-tabs T5~T8, settings 프리셋 둘, explorer-root-keys V-M9-22·V-EXR-43, mobile-ux-overhaul Repo 세그먼트, notes-live V-WBR-40~42, window-slots TC-WSL-12·V-CLS-1·2, slot-live-refresh 'Editor 도 같은 원칙', ui-polish TC-UIP-9, git-remote R20b, ux-batch10 탐색기 폭, git-window-name·slot-title-boundary 의 Repo 창 제목). `a.testing.mkWindow` 는 `async (opts)` 이고 `{win}` 을 돌려준다 — TC-WSU-3·8·E19 를 고쳤다. TC-WSU-13 은 `execRemote(action,args)` 꼴로
> - **판단(끝에 보고)**: ④ 왼쪽 패널 기본 폭 200→**280px**(SRS A4, `style-main-panel.css`). 200px 에서는 Changes 행 가운데를 누르면 행 동작 단추(파일 열기)가 눌려 Diff 대신 편집기가 열렸다 ⑤ 표시줄 구분자 ` › ` 는 사전 `core.crumb_sep` 에 두고 TC-UXF-98 허용 목록(KEY_OK)에 이유와 함께 넣었다
> - **6단계(FR-WSU-50) 구현됨, 미커밋 아님(이 wip 에 포함)**: `renderer-chrome.js` `_rTabCrumbs`·`_rPathCrumbs`·`_rPaintCrumbs`·`_rTitleSep`·`_rWinTabRec`, `CRUMB_SEP`(constants.js). 칸이 여럿이면 종전대로 칸 머리(`_rWinTitleParts`). 표시줄 시험 갱신: TC-UXF-1·TC-ITW-1·git-window-name·slot-title-boundary. TC-WSU-6 은 이 빌드 전 회차라 졌다 — 다시 돌려 볼 것
> - **남은 일(순서대로)**: ① [`wsu-e2e-fail-10차.txt`](./wsu-e2e-fail-10차.txt) 의 152건을 파일별로 고친다(가장 많은 것: repo-tab-diff-preview 12 · explorer-root-keys 9 · tab-reopen 7 · editor-link 6 · editor-ops 6 · repo-tab-pane-preview 6 · editor-git-ux 5 · explorer-keys-multi 5 · focus-highlight 5 · mobile-ux-overhaul 5). 판정: 옛 Repo 창 규칙(편집기 열기 라우팅 FR-EDT-95~101, 창 전환, 칸마다 Changes)을 재는 것은 지우거나 새 규칙(FR-WSU-13·40·41)으로 바꾸고, 같은 동작을 새 자리에서 재는 것은 선택자만 고친다. 진 것은 단독 `--repeat-each=3`·stash 비교로 회귀인지 가른다 ② e2e 전체 → `feat(wsu)` 커밋(4+3b+6) ③ 7단계 모바일 아래 막대 FR-70~73·75~77(TC-WSU-16~18 은 아직 쓰지 않았다) ④ 8단계 정리·기준선(darwin `LAYOUT_BASELINE=write`)
> - **운영 앱**: 사용자 요청으로 이 빌드(6단계 포함)를 `/Applications/Otterminal.app` 에 넣고 `otterminal start` 로 세션을 유지하며 교체했다. 옛 앱 백업 `/tmp/Otterminal.app.bak-1797131890092`, 워크스페이스 사본 `/tmp/workspace.json.bak-1797131920`(교체 직후 — 이미 옮긴 뒤일 수 있다, 옮기기 전은 `~/.otterminal/workspace.json.bak.1~3`)
>
> **12차 세션(2026-12-13): e2e 실패 152 → 지금 확인한 남은 실패 약 20(모바일·기준선·기존 실패 포함) — 커밋 `wip(wsu)` 넷째.** 고친 파일 46개를 다섯 묶음으로 다시 돌려 마지막 묶음 382 중 380 통과. `make gates`·단위 시험·e2e 전체는 아직 돌리지 않았다.
> - **시험 도우미(fixtures.ts)**: `focusExplorer(page)` 새로 만듦(탐색기 탭을 열고 트리에 포커스 — 편집기 찾기 키 `Mod+P`·`Mod+Shift+F` 는 포커스 탭이 터미널이면 터미널로 내려가므로(판단 ①) 그 시험들이 먼저 부른다). `openGit` 은 `#area .pn-tab[data-git-view]` 수가 아니라 **그 저장소(root)의 git 탭 수**를 센다(Git 뷰 탭은 저장소마다 따로 선다, FR-WSU-12). `clickGitView` 는 첫 탭을 누르지 않고 `gitPanel.selection.openView(v)`(고른 저장소의 뷰)로 간다. 시험 쪽 `edTree(aw())` → `edTree(repoSel())`
> - **시험 판정 규칙**: 일반 창에는 터미널 탭이 함께 있다 — 탭 수·첫 탭을 재는 시험은 `type!=='terminal'`·`.pn-tab:not([data-toolid])` 로 거른다(repo-tab·repo-tab-diff-preview·repo-tab-pane-preview·tab-reopen·diff-no-change·doc-render·editor-tab E19·ux-consistency). "다른 창" 이 필요한 시험은 `app.layout.addWindow()` 로 만든다(옛 `plainWindows()[0]` 은 같은 창이다). 옛 창 라우팅 시험은 새 규칙으로 바꿨다: editor-nested-root N1~4 = 표시줄(`#window-name`)이 가장 깊은 루트에서 시작(FR-WSU-13), editor-ops R1~3·R5 = 포커스 칸·`edRootForPath`, R4(Git Open File 은 리포 창) 삭제, editor-link L1~6 = 저장소 행·창 안 생김·고른 저장소 폴백(FR-WSU-25), reload-continuity 묶음 Q = 새로고침 뒤 보던 창·패널 탭이 창을 바꾸지 않음(옛 RLC-5·8·9 삭제), mobile-chat-tab TC-MCT-2·sidebar-collapse SBC8·slot-view-state TC-SVS-42 = 패널 탭이 저절로 바뀌지 않음(FR-WSU-21), settings-tab TC-STB-3 = FR-WSU-44, handle-size-hud `.ed-ex-handle` 항목 삭제, git-sidebar S7 의 "목록이 남은 높이 전부" 단정 삭제(구역은 상한이 있다)
> - **production 고침(동작 변경 — 끝에 보고)**: ⑥ `+ 추가` 경로 채우기(D-FLW-6): 포커스 칸의 활성 탭이 Git·편집기 탭이면 같은 칸의 터미널을 못 찾아 빈 칸이었다 → `FocusController.navRecent()`(포커스 기록, 최근 것부터) 를 `GitController._recentTermToolId()` 가 먼저 본다 ⑦ 저장소 구역: 몸통(`.sb-repo-body`)이 통째로 스크롤해 고정 항목이 구역 밖으로 밀렸다 → 몸통은 `overflow:hidden`, 목록(`#repo-entries`)만 스크롤. 높이 400px 에서 고정 항목(메모장·~·플러그인)+머리만으로 40% 를 넘어 목록이 0px 이 됐다 → 상한 **40%→50%**(판단 ③ 개정) ⑧ 왼쪽 패널 기본 폭 `280px` → `min(280px,40vw)`(좁은 화면에서 작업 영역이 110px 로 줄어 UIK14c 가 졌다) ⑨ 280px 에서 `샌드박스` 라벨이 보이자 런타임 없음(흐림 `opacity:.4`) 글자가 대비 검사(axe)에 걸렸다 → 흐린 단추에 `aria-disabled="true"` (`tool-controller.js _sbxButtonPaint`)
> - **남은 일 ①의 나머지(다음 세션이 먼저)**: (a) `a11y-keyboard` TC-A11Y-7 — 저장소 행에서 Enter 뒤 `#sb-tabs` 의 탐색기 탭까지 키보드로 가는 길(Shift+Tab 으로 탭 줄에 닿은 뒤 Tab 으로는 탐색기 탭에 못 감 — 탭 줄이 roving 인지 확인, ArrowRight 도 실패했다) (b) `small-traffic` SMT2 — 넣은 가짜 OSC cwd 를 셸 프롬프트가 덮는 경합으로 보았으나, 분할이 가라앉은 뒤 넣어도 `app.cwd` 가 홈이다. `app.tools.get(id)` 가 그 터미널인지·`setFocus` 가 `updateCwd` 를 부르는지 직접 재 볼 것 (c) `git-polling` P2 — 창을 떠나 토픽 구독이 0 이 된 뒤에도 파일을 쓰면 status 요청이 1건 나간다(`_pollOk` 밖에서 `collect` 를 부르는 자리를 찾을 것 — `git.sync._onGitChanged`·저장소 구역 요약줄 후보) (d) `tab-reopen` TC-RTR-5 Diff — `setTop 1500` 이 0 으로 남는다(접기 키 `gitDiffHideUnchanged` 와 접기 기본값 키가 다른지 확인), TC-RTR-1 "터미널 탭은 다시 열리지 않는다" — `closeTabFocused` 뒤 탭이 2 그대로(단독 `--repeat-each=3` 로 가를 것) (e) `perf-uiact-bundle` TC-UAB-4 는 대기를 `expect.poll` 로 고쳤고 아직 돌리지 않았다 (f) `bundle-strip` TC-BST-1 은 보지 못했다 (g) 7단계로 미룬 모바일 실패: mobile-ux-overhaul TC-MUX-1·2·3·4·16·17, ux-audit-fix TC-UXF-7·12·13·15, ux-audit-fix-6 TC-UXF-81·97, git-ui-metrics V81 — 모바일에서 `openGitWindow`/`sbShowTab` 이 서랍을 열지 않아 `#sidebar .ed-side` 가 안 보인다. 아래 막대(FR-WSU-70~72)에서 `sbShowTab` 이 그 칸을 고르게 하면 함께 풀린다 (h) 8단계: ui-layout-defaults V-LAY-1·1b 기준선 다시 뜨기 (i) 기존 실패: TC-RCU-4·fd-leak
> - **그다음**: `make gates`(e2e 파일의 쓰지 않는 import 경고가 게이트에 걸리는지 확인 — 진단에 여럿 보였으나 기존 것도 섞여 있다) → e2e 전체 → `feat(wsu)` 커밋(4+3b+6) → 7단계 모바일 → 8단계
>
> **22차 세션 착수 지시 (2026-12-15, 21차가 적음) — 이 단락이 이번 세션의 지시 전부다.** 직전 커밋 `268a963b`. 작업 트리는 깨끗하다.
> - **21차 후반에 한 것**: unslop-anything 전수 점검 `3e2e42b6`(입력칸 이름·단축키 되돌리기 상태·모바일 375 탭 잘림·그룹 머리 바탕, e2e `unslop-anything.spec.ts` US-01~04, 기록 `.unslop-anything/visits/2026-12-14-1526-all.md`, 차트 `.unslop-anything/chart.md`) → 사용자 지시 "물어볼 것 전부 다른 규격들에 맞춰서 통일" + "창 행 ⋯ 는 선택이 아니라 hover 만" `268a963b`(작은 단추 `--ui-btn-h-sm` 22→24px, 편집기 줄 번호 `--text-muted`, Claude 자동 전환 카드 행·`자동 전환 사용`, FR-UXC-56·TC-UXC-2 개정, UNSLOP2 FR-UN2-C2-1 개정, US-05·06, darwin 레이아웃 기준선 다시 뜸). `make unit` 2276·`make gates` 통과. **e2e 전체는 아직 한 번도 돌지 않았다**(사용자가 두 번 멈춤)
> - **사용자 규칙(21차)**: ① **e2e 전체는 모든 수정이 끝난 뒤 마지막에 한 번만** 돌린다. 수정 중에는 돌리지 않는다(관련 스펙 몇 개도 아끼고, 전체는 끝에 한 번) ② e2e 전체가 끝나면 **Rust 캐시 정리** — `cd rust && cargo clean`(`rust/target` 31GB. 사용자: "하루도 길어" → `cargo sweep --time 1` 아님, 전부 지움). `~/.cargo/registry` 는 남긴다 ③ "모든 수정이 끝났다" 를 릴리즈 가능으로 말하지 말 것 — 남은 것: e2e 전체, main 병합 준비, linux·win32 기준선(CI), 로드맵 닫기 문서
> - **할 일(순서대로)**:
>   1. **이슈 트리 Run 고침 (사용자 지시 원문)**: "왜 issue tree run 에서 병렬 이슈 처리할 때 마다 run 이 늘어. 같은 run 에서 다수의 이슈를 병렬로 가는 것 뿐이잖아. 그리고 병렬 끝나면 워크트리 정리 안해? 제대로 하도록 만들어." — 병렬 가지마다 새 Run 이 서는 것을 **하나의 Run 안의 여러 멤버(병렬 가지)** 로 바꾸고, 가지가 끝나면(머지·종료) 그 가지의 git worktree 를 정리한다. 조사 출발점: 스킬 `shared/runtime/assets/agentplugin/commands/issue-tree.md`(병렬 가지는 새 window·「트리 종료」), `otterctl run --help`(start·member·report·status·coordinate·succeed·launch), 서버 Run 도메인 `rust/` 안 `webserver/domain/run`(`preamble.rs` 등) — 가지가 왜 새 Run 을 여는지(`run start` 를 가지마다 부르는지, 서버가 가지를 Run 으로 모델링하는지) 코드로 먼저 확인. 중 규모 이상이므로 CLAUDE.md 절차: 인터뷰(한 번에 하나, 권장안) → SRS(기존 이슈 트리·Run SRS 가 있으면 FR 개정) → 실패하는 시험 → 구현. 비목표·리스크를 적는다
>      - **인터뷰 끝 — 사용자 결정 둘(2026-12-15, 21차가 물음)**: ① **가지 모델 = "Run 하나 + 가지 멤버"** — 트리 전체가 Run 하나. 병렬 가지는 같은 Run 의 멤버로 서고 자기 worktree·window 를 가진다. 사슬 자식은 부모 멤버의 worktree 를 이어 쓴다. Run 에 "멤버별 worktree, 사슬은 부모 것 공유" 격리 방식을 새로 넣는다(지금 `--isolation` 은 none·per-run·per-member 이고 Run 하나에 값 하나 — FR-WKT-1). **D-IAT-6(가지 = Run = window = worktree)·FR-IAT-32·FR-IAT-49·FR-ITU-1·3(`--branch` 가지 Run)·FR-ITX-32(가지 Run 부터 닫기)·FR-ITX-47·48·ISSUE_TREE_OPS FR-ITC-6("병렬 가지(다른 Run)") 를 뒤집는다** ② **가지 정리 = "부모가 병합 뒤 곧바로 정리"** — 가지 멤버가 끝났다고 보고하면 부모 노드가 그 가지 브랜치를 자기 브랜치에 병합한다(충돌이면 멈추고 알림). 병합이 확인되면 서버가 그 가지의 worktree·브랜치·window 를 바로 정리한다. 병합 안 된 것은 지우지 않는다(D-ITX-5 의 "병합 안 된 것은 지우지 않는다" 는 유지, "트리 종료 때만" 을 "가지 종료 때" 로). 조사로 확인한 것: `otterctl run start --isolation per-member` 는 있다. 정리 코드 자리 `worktree/remove`(SRS 는 Go 경로 `internal/webserver/domain/worktree/remove.go` 를 가리키나 지금 서버는 Rust — `rust/` 에서 찾을 것). 스킬 파일은 `shared/runtime/assets/agentplugin/commands/issue-tree.md` 경로에 없다 — `rg -l "issue-tree" rust/crates/shared/runtime/assets` 로 찾을 것. 다음: SRS(ISSUE_AGENT_TREE·ISSUE_TREE_CLOSE 개정, 이전/새/이유) → 실패하는 Rust 시험 → 구현 → 스킬 문서
>   2. 모든 수정 뒤 **e2e 전체 한 번**(`make e2e > 파일`, ~27분) → 실패 처리(단독 `--repeat-each=3` 으로 흔들림 가르기. 알려진 흔들림: TC-KIT-6a·TC-UXF-94) → Rust 테스트(`cargo test --workspace`, 이슈 트리 고침이 Rust 면) → 커밋
>   3. `cd rust && cargo clean`
>   4. `./scripts/build.sh` → 운영 앱 교체(아래 20차 결과 줄의 절차, 교체 전 `~/.otterminal/workspace.json` 사본, 옛 앱 `~/.Trash`) → 사용자에게 보고
> - **보고할 것(누적)**: 21차 점검에서 하지 않은 것 — 빈 터미널 첫 화면 안내(맞출 규격 없음), 모바일 Repo 창 상단 저장소 이름(19차 "모바일은 이동 경로 숨김"과 부딪침), Git 사이드 아이콘 이름표(AU-21 "그대로"). `.unslop-anything/` 은 커밋했다(차트·기록)
>
> **21차 세션 결과 (2026-12-14) — 사용자 지시 1~3 끝(`1bd5edaa`), 4번은 사용자 답 대기, 운영 앱 교체 끝.**
> - **1 원인(재현함)**: `창`·`저장소` 칸이 FR-SBT-22 대로 활성 창도 바꿨다. `저장소` 를 누르면 작업 화면이 `~` Repo 창(빈 탐색기)으로, `창` 을 누르면 터미널 창으로 돌아왔다 — 서랍이 화면을 덮어 보이지 않다가 닫으면 다른 창이 나왔다. 고침: 모바일 칸은 `setTab(…,{silent:true})`, `syncToWindow` 는 모바일이면 창이 바뀔 때만 탭을 따라간다(옛 채팅 예외를 일반화)
> - **2·3**: 고른 칸을 다시 누르면 `actSheetLeave`. `작업` 칸·심볼 `panes`·사전 `mobile.tab_work` 삭제 — 고른 칸 없음 = 작업 화면(저장 값 `work` 는 내부 값으로 남김). SRS §6.2 FR-WSR-20·21·22·24 개정 + 개정 표, TC-WSR-25·26, ICON_SET_SRS 행 삭제 표시
> - **4 "저장소에는 git 도 없네"** → 사용자 답: "git 은 문제없고 탐색기 상단탭쪽이 깨진 것처럼" — Repo 창 사이드가 상단바 덮개 밑(y=0)에 깔려 변경 화면 Git 뷰 단추 3개·탐색기 머리 단추 셋이 가려졌다(`.ed-win` 이 absolute 라 `#area` 여백이 듣지 않음). 고침 `4a19da73`(FR-WSR-28·TC-WSR-27). 운영 앱 다시 교체: 옛 앱 `~/.Trash/Otterminal-mbar21b-1797226332786.app`, 사본 `/tmp/workspace.json.bak-1797226332786`
> - **검증**: `make unit` 2276 통과, `make gates` 통과, window-split-restore·ux-audit-au·ux-audit-fix·ux-audit-fix-6 81 통과, 다른 모바일 스펙 27 파일 277 중 실패 1(TC-UXF-94 키바 — 서버 설정 공유, 단독 3/3 통과). e2e 전체는 돌리지 않음
> - **운영 앱**: 옛 앱 `~/.Trash/Otterminal-mbar21-1797225203064.app`, 워크스페이스 사본 `/tmp/workspace.json.bak-1797225203064`
>
> **21차 세션 착수 지시 (2026-12-14, 20차가 적음) — 이 단락이 이번 세션의 지시 전부다.** 직전 커밋 `e762531b`(모바일 서랍 × 되살림).
> - **사용자 답(20차 보고에 대한)**: ① AU-22 계정 상세 기본 접힘 = **그대로(펼친 채)** ② AU-17 Telegram·Claude 글꼴 = **그대로** ③ AU-05 × 삭제는 잘못 — "왜 x 를 뺐어. 빼니까 패널 닫기를 못하잖아" → 20차가 `e762531b` 로 되살림
> - **할 일(사용자 지시, 순서대로)** — 모바일 아래 막대(`web/js/core/mobile-nav.js` `mTabGo`·`_mTabs`·`M_TAB_WORK`, SRS `WINDOW_SPLIT_RESTORE_SRS.md` §6.2 FR-WSR-20~27):
>   1. **"패널을 왔다갔다 반복하면 오류인지 안 닫히고 화면도 깨진다"** — 20차 e2e(`ux-audit-au.spec.ts` 'AU-05 개정', 아래 막대 칸·× 를 19번 번갈아 누름)는 **재현하지 못했다**. 실제 기기·터치·전환 애니메이션·빠른 연속 누름(`page.touchscreen.tap`, 클릭 사이 대기 없음, 시트 `transition` 중 누르기)으로 다시 시도하고, 그래도 안 되면 사용자에게 어떤 순서로 눌렀는지·어느 기기인지 묻는다(운영 서버를 Playwright 로 열지 말 것)
>   2. **"하단 칸을 열었다가 다시 누르면 패널 닫기"** — 고른 칸(창·저장소·채팅·에이전트)을 다시 누르면 서랍·시트를 닫고 작업 화면으로
>   3. **"그러면 작업 버튼이 필요없지 않을까? 기본값인 거잖아"** — `작업` 칸을 아래 막대에서 뺀다(아무 칸도 고르지 않은 상태 = 작업 화면). FR-WSR-20·21·24(저장한 칸이 `work`)·TC-WSR-20~24, `icon-set.test.mjs` 의 work 항목, `data-m-tab="work"` 를 누르는 e2e 를 함께 고친다. 1~3 은 동작 변경이므로 SRS §6.2 에 FR 개정·이전/새/이유
>   4. **"저장소에는 git 도 없네"** — 뜻이 불분명하다. 모바일 `저장소` 화면(아래 막대)에서 저장소를 골랐을 때 Git(변경·Repo 창 세그먼트)으로 가는 길이 없다는 말로 보인다. 먼저 e2e 인스턴스에서 모바일 412×839 로 저장소 화면 → 행 누르기를 찍어 보고(임시 `e2e/zz-*.spec.ts`, 커밋하지 않음), 원인이 분명하면 고치고, 아니면 사용자에게 무엇을 기대했는지 한 번 묻는다
> - 끝나면 관련 e2e·`make unit`·`make gates` → 커밋 → `./scripts/build.sh` → 운영 앱 교체(아래 20차 결과 줄의 절차와 같음) → 사용자에게 보고
>
> **20차 세션 결과 (2026-12-14) — 남은 감사 전부 끝, e2e 전체 2512 중 실패 1(단독 3/3 통과), 운영 앱 교체 끝.** 결과 표는 [`WINDOW_SPLIT_RESTORE_SRS.md`](./WINDOW_SPLIT_RESTORE_SRS.md) §6.4. 커밋 `cc560bc1`(AU-16) · `e4de707a`(17) · `5eda2ea1`(20) · `fe64cfe0`(23) · `5f08234a`(24) · `3cf83d27`(25) · `7dd86dc7`(26) · `39e82447`(27) · `be9232e4`(30) · `4b32bb0b`(32) · `04738832`(34) · `86dae8b2`(33) · `72d5fe75`(35 확인만) · `e48ca287`(AU-09, COMMAND_PALETTE FR-CPL-35~37) · `8a75ac7a`(AU-14, UX_CONSISTENCY FR-UXC-60). e2e 전체 실패 1 = `kit-button` TC-KIT-6a(`act-usage-sum` 83px, 단독 `--repeat-each=3` 통과 — 계정 경고 두 줄의 부하 흔들림). 운영 앱: 옛 앱 `~/.Trash/Otterminal-split19-1797221976162.app`, 워크스페이스 사본 `/tmp/workspace.json.bak-1797221976162`
> - **사용자에게 물을 것(20차)**: ① AU-22 계정 상세 기본 접힘 — features "데스크톱은 펼친 채 시작" 을 뒤집는 ⚑ 결정이라 하지 않음 ② AU-17 `Telegram`·`Claude` 설정 탭 글꼴 차이 — FR-B-5(`lang="en"`) 때문에 Chrome 이 언어별 기본 글꼴(Helvetica ↔ Apple SD Gothic Neo)을 고른다. `--sans` 에 `system-ui` 를 더하면 풀리지만 앱 전체 라틴 글꼴이 바뀐다 — 할지
> - **판단(20차)**: AU-16 슬롯 방향 `가로 ● 세로` 는 D-3a 그대로 · AU-20 권장안(합치기) 대신 이름을 가름 · AU-23 `Update`·`Sync` 는 git 명령 이름이라 그대로 · AU-25 `.git` 보이기 설정은 넣지 않음 · AU-27 `check-check` 는 ICON_SET 결정 그대로 · AU-30 앞 말줄임 대신 끝 말줄임 · AU-33 꺼짐 상태의 흐린 견본은 FR-TCH-9 그대로 · AU-14 왼쪽 패널 레일 시작은 하지 않음
> - **배운 것(20차)**: ① `waitForInit(page,{mode:'desktop',viewport})` 는 viewport 를 듣지 않는다 — `page.setViewportSize` 를 먼저 ② 툴팁 위임이 `title` 을 거두므로 시험은 `aria-label` 이나 hover 전 값을 본다 ③ flex 세로 배치로 바꾸면 자식의 `min-height:auto` 가 내용 높이가 된다 — 긴 목록은 `min-height:0` ④ V-LAY-1 은 계산값을 잰다 — `min-height` 같은 군더더기 선언도 걸린다
>
> **20차 세션 착수 지시 (2026-12-14, 19차가 적음) — 이 단락이 이번 세션의 지시 전부다.** 아래 19차 단락의 사용자 지시("전부 진행")·항목마다 절차·끝에 할 일(e2e 전체 → `./scripts/build.sh` → 운영 앱 교체)은 그대로다.
> - **19차가 한 것**(커밋 순서): ① 상단 표시줄 `f3ccc2f2`(FR-WSR-10, Repo 창 탭만 이동 경로) → ② 모바일 아래 막대 `da45b989`(FR-WSR-20~27, `작업·창·저장소·채팅·에이전트`) → ③ AU-05·10·13 `d8827956`(§6.3) → 뒷마무리 `d1f158cc`(키바 bottom 을 `body.mobile:not(.keyboard-up)` 로 좁힘 — 데스크톱 V-LAY-1 이 바뀌었었다, AU-10 문구 박은 단위 시험) → ④ AU-15 `1d2ba10b`(팔레트 단추 `command` 아이콘). SRS `WINDOW_SPLIT_RESTORE_SRS.md` §6.1~6.3 에 결과
> - **다음 할 일(순서대로)**: ④ 의 남은 감사 — AU-16 · 17 · 20 · 22 · 23 · 24 · 25 · 26 · 27 · 30 · 32 · 33 · 34 · 35(정체부터 확인), 그리고 **AU-09(팔레트 명령 모드 전체 목록)·AU-14(좁은 창 작업 패널 덮개)는 중 규모 — 사용자 "전부 진행" 이므로 권장안으로 진행하고 끝에 보고**(기존 `COMMAND_PALETTE_SRS.md`·`UX_CONSISTENCY_SRS.md` 에 FR 추가 → 시험 → 구현). AU-21·29 는 제외(사용자 "그대로"). AU-28·31 은 이미 다시 얹혔다. 감사 행은 `docs/internal/UX_AUDIT_2026-12-13.md` — 나뉜 구조에서 뜻이 달라진 것은 화면부터 찍어 본다(임시 `e2e/zz-*.spec.ts` → `page.screenshot` → `tools.Read`, 커밋하지 않고 지운다)
> - 그다음 **e2e 전체**(~27분, 파일로 받기) → `./scripts/build.sh` → **운영 앱 교체**(CHAT_COLLAB_HANDOFF "설치 절차": 교체 전 `~/.otterminal/workspace.json` 사본, 옛 앱은 `~/.Trash` 로 `mv`, `ditto`, `otterminal start`, `health`) → 사용자에게 보고
> - **끝에 보고할 판단(19차)**: ① 표시줄: 일반·채팅 창은 종전 `<창 이름> · <탭 이름>` 그대로 두었다(옛 FR-WSU-50 은 창 이름을 뺐지만 나뉜 구조에서는 창 이름이 그 창의 정체다). 모바일은 `#window-name` 이 원래 숨어 있어 데스크톱만 해당 ② 아래 막대: 옛 Git 칸 변경 수 배지는 넣지 않았다(고른 저장소가 없다, 행마다 배지가 있다). `창`·`저장소` 칸은 패널 탭과 같은 길이라 그 탭의 종전 동작(FR-SBT-22 창 전환)을 그대로 한다 — 되살릴 때(새로고침)만 창을 바꾸지 않는다 ③ AU-05: 서랍 머리는 `×` 를 뺀 뒤 빈 44px 띠다(16차 ② 와 같은 질문 — 화면 이름을 넣을지) ④ AU-10: 나뉜 구조의 빈 상태는 ko 문구만 고쳤다(en 은 이미 할 일을 말함) ⑤ AU-13: 창 목록만 내용 높이(저장소 목록은 UX-04 의 고정 항목 배치 때문에 그대로)
> - **배운 것(19차)**: ① playwright 줄 출력은 ANSI 가 섞여 `grep` 이 바이너리로 본다 — `grep -a` ② 사전 문구를 바꾸면 `web/js/test/ui-polish-wording.test.mjs` 가 박아 둔 값이 있는지 `make unit` 으로 먼저 본다 ③ `#mobile-keybar` 처럼 데스크톱에도 있는 요소의 규칙은 `body.mobile` 으로 좁혀야 V-LAY-1(데스크톱 계산값)이 그대로다 ④ 옛 합친 판 커밋의 e2e 변경은 `git show <커밋> -- <파일들> > p; git apply --reject p` 로 얹고 `.rej` 만 손으로 — 대부분 그대로 맞았다
>
> **19차 세션 착수 지시 (2026-12-14, 18차가 적음) — 이 단락이 이번 세션의 지시 전부다.**
> **큰 방향 바뀜(사용자 결정 2026-12-14)**: "window/repo 합친 판이 오히려 불편하다" → **창·저장소(Git·탐색기)·채팅 분리를 되살렸다.** [`WINDOW_SPLIT_RESTORE_SRS.md`](./WINDOW_SPLIT_RESTORE_SRS.md)(승인·구현중)이 [`WINDOW_UNIFY_SRS.md`](./WINDOW_UNIFY_SRS.md) 를 **폐기**했다. 아래 9~18차 단락의 WINDOW_UNIFY 이름(`repoSel`·`sbShowTab('git')`·`#sb-repo-sec`·`#m-bottom-bar`·`edTarget` 등)은 **지금 코드에 없다** — 코드는 `b8b89443`(합치기 전)의 나뉜 구조다(왼쪽 패널 `창 · 저장소 · 채팅`, 저장소마다 Repo 창, 채팅 창).
> - 18차가 한 것: AU-10·12·13(합친 판 위, 되돌림으로 AU-10·13 은 빠짐) → 사용자 결정 → SRS → 되돌림 `17f34e83` → 구조와 상관없는 16 커밋 다시 얹음(SRS §4.2) → 맞춤 `608cdb6e`·`a90e28dc`(AU-02 production: 굴리기 전에 넘침 표시를 먼저)·`c35f0576`(darwin 기준선) → e2e 전체 통과(남은 것 unslop2 모바일 한 줄 머리는 부하 흔들림, 단독 45/45) → 운영 앱 교체(옛 앱 `~/.Trash/Otterminal-unify-1797208389208.app`, 워크스페이스 사본 `/tmp/workspace.json.bak-1797208389208`) → §4.3 의 3번 `25055acd`(샌드박스 aria-disabled. 폭 280px·`+ 추가` 최근 터미널은 원인이 나뉜 구조에 없어 얹지 않음)
> - 사용자 지시(원문): **"전부 진행"** — SRS §4.3 의 남은 것을 전부. 순서: **① 상단 표시줄(이동 경로, 옛 FR-WSU-50 — `git show 0e99bff9`·`97d92174` 의 `renderer-chrome.js` `_rTabCrumbs`·`_rPathCrumbs`·`_rPaintCrumbs`·`CRUMB_SEP`·사전 `core.crumb_sep`·TC-UXF-98 KEY_OK·`lazy-entries.txt` 를 참고해 나뉜 구조에 새로 — Repo 창의 편집기 탭은 창 루트 기준)** → **② 모바일 아래 막대(옛 FR-WSU-70~78, `4c88ce62`·`1c9bb42b`·`b701d841` 참고. 나뉜 구조의 칸은 `작업 · 창 · 저장소 · 채팅 · 에이전트` 를 권장 — 왼쪽 패널 탭과 일대일)** → ③ AU-05(모바일 서랍 `×` 삭제 등)·AU-10(나뉜 구조의 저장소 빈 상태)·AU-13(모바일 창 화면 목록 높이)을 나뉜 구조에서 다시 본다 → ④ 남은 감사 AU-09·14·15·16·17·20·22~35(**AU-21·29 제외**, 사용자 결정 "그대로"). AU-09·14 는 중 규모 — 사용자 "전부 진행" 이므로 권장안으로 진행하고 끝에 보고한다. AU-15 는 하던 중에 멈췄다: 아이콘 표(ICON_SET_SRS §3.2)가 `search` 를 '칸 찾기' 에 배정했고 D-ICN-6(한 뜻 = 한 아이콘)이므로 **팔레트 단추를 `command`(Lucide `<path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0 3-3"/>`)로** — 표에 행 추가, `icon-set.test.mjs` MEANINGS 에 `{ id: 'palette', symbols: ['command'], uses: [html('palette-btn','command')] }`, search 의 uses 에서 palette-btn 빼기, 스프라이트에 `i-command`
> - 항목마다: 작업 이해 + 가정 + 검증 → 실패하는 시험 → 고침 → 관련 e2e·`make unit`·`make gates` → 커밋(이전/새/이유). SRS §4.3 에 결과를 적는다. 끝나면 e2e 전체 → `./scripts/build.sh` → 운영 앱 교체(CHAT_COLLAB_HANDOFF "설치 절차": 옛 앱은 `~/.Trash` 로 `mv`, `ditto`, `otterminal start`, `health`, 교체 전 `~/.otterminal/workspace.json` 사본)
> - **끝에 보고할 것(누적)**: 18차 — AU-12 "내 대화 중복" 은 D-UN2-6 이라 안 고침, AU-13 "채팅 기본 접힘" 은 FR-WSU-71(지금은 폐기) 때문에 안 했음(나뉜 구조에서 다시 볼 것), 운영 워크스페이스를 옛 코드가 읽은 뒤 탭이 이상하면 사본으로, WINDOW_UNIFY 가 개정했던 다른 SRS 문장(FR-UXF-1·FR-PNT-3 등)이 되돌린 코드와 어긋나는지 확인. 17차 보고 셋(AU-07 영어 아이콘 D-35 · AU-07 폰트 경합 재현 못 함 · GIT_REPO_MISSING FR-RMS-10·10a "핀 제거" 문서 수정 여부)과 17차 판단 ①~⑥
> - **배운 것(18차)**: ① cherry-pick 충돌에서 시험 파일을 `--theirs` 로 통째로 받으면 합친 판 시험이 들어온다 — 옛 파일 위에 그 커밋의 diff 만 `git apply --reject` 로 얹는다 ② 나뉜 구조는 `ws.windows` 에 Repo 창(type editor)이 함께 있다 — 위치 라벨 `W2` 를 가정하지 말고 일반 창 순번을 센다 ③ `make e2e` 출력은 크다 — 파일로 받고 `grep "\] +[0-9]+ (failed|flaky|passed)"`·`"\]   +\[chromium"` 으로 본다
>
> **18차 세션 착수 지시 (2026-12-14, 17차가 적음) — 이 단락이 이번 세션의 지시 전부다.** 아래 "17차 세션(…)" 단락과 그 아래 "16차 세션 착수 지시" 의 1번(고치기 순서·규칙)·"감사 하네스에서 배운 것"·"배운 것(16차)" 은 그대로 유효하다.
> 1. **다음 할 일(순서대로)**: 레이아웃 M 의 남은 것 — AU-10 → AU-12 → AU-13 → AU-15 → AU-16 → AU-17 → AU-20 → AU-22, 그리고 **AU-09(팔레트 명령 모드 전체 목록)·AU-14(좁은 창에서 작업 패널 덮개)는 동작 변경이라 중 규모** — 짧은 인터뷰(AskUserQuestion 한 번에 하나, 권장안 함께) → 기존 SRS(`COMMAND_PALETTE_SRS.md`·`UX_CONSISTENCY_SRS.md`)에 FR 추가 → 시험 → 구현. 그다음 L(AU-23~35, **AU-21·AU-29 제외** — 둘 다 사용자 결정 "그대로"). AU-35 는 정체부터 확인. 발견 목록 `docs/internal/UX_AUDIT_2026-12-13.md`, 근거 그림 `docs/internal/ux-audit-2026-12-13/`(커밋됨)
> 2. 항목마다: 작업 이해 1줄 + 가정 + 검증 계획 → 실패하는 시험(AU 시험은 `e2e/ux-audit-au.spec.ts` 에 이어 쓴다. 기존 스펙에 같은 하네스가 있으면 그 스펙에 AU-nn 을 달아 넣어도 된다) → 고침 → 관련 e2e·`make unit`·`make gates` → 커밋(동작이 바뀌면 이전/새/이유). 새 코드 주석 금지, 커밋에 AI 서명 금지
> 3. **기존 결정과 부딪치면 고치기 전에 확인한다**(17차가 두 번 겪었다): 감사 권장안이 SRS 의 사용자 결정(D-nn·"사용자 지시")과 부딪치면 그 결정을 따르고, 필요하면 묻는다. 예: AU-07 "활성 탭만 라벨" 은 D-35 와 부딪쳐 되돌렸다, AU-29 는 FR-CAC-83 과 부딪쳐 물었다
> 4. **배운 것(17차)**: ① 모듈 크기 게이트 — JS 500줄 초과 수·CSS 최대 줄(지금 408, `style-activity.css` 406)이 기준선보다 나빠지면 실패. `web/js/git/diff-view.js` 는 **딱 500줄** — 더하면 짝 파일로 ② `web/js` 줄 길이 198 코드포인트(TC-FR2-4) ③ auto 모드 REPL 에서 `\\uXXXX` 이스케이프가 든 스크립트는 실행이 거절된다 — `String.fromCharCode` 로 ④ e2e 에서 `const` 전역(`IS_MAC`)은 `window.X` 로 안 보인다 — `page.evaluate('IS_MAC')` ⑤ AskUserQuestion 이 2시간 응답 없으면 닫힌다 — 그때는 질문을 메시지 끝에 남기고 다른 일을 한다 ⑥ CSS 줄 하나를 지우는 edit 은 앞뒤 줄바꿈까지 먹을 수 있다 — `git diff` 로 확인
> 5. **끝에 사용자에게 보고할 것(누적)**: 17차 단락의 "보고할 것" 셋(AU-07 영어 아이콘만은 D-35 그대로 · AU-07 폰트 경합 고침은 시험으로 재현 못 함 · GIT_REPO_MISSING_SRS FR-RMS-10·10a 의 "핀 제거" 문서 수정 여부)과 "끝에 보고할 판단(17차)" ①~⑥
> 6. 그다음 원래 15차 지시의 2번(로드맵 닫기 문서)·3번(main 병합 준비 — e2e 전체 ~27분, 한 번에 하나)
>
> **17차 세션(2026-12-13~14): 문구·표기 묶음 일곱 중 여섯 끝 — AU-29 는 사용자 결정 "그대로 두기"(2026-12-14). 근거 그림 커밋 `7838fa22`.** 커밋 `44a8f3fd`(AU-08) · `3c646041`(AU-11) · `a563dd66`(AU-18) · `699e8c63`(AU-19) · `b3e05fd6`(AU-28) · `4ed76568`(AU-31). 항목마다 실패하는 시험 → 고침 → 관련 e2e·`make unit`·`make gates` 통과 뒤 커밋.
> - **AU-29 답 대기**: 탭 메뉴 `Claude 계정…` 은 셸 탭에 미리 계정을 정해 두는 길이다(FR-CAC-83 shim 이 다음 실행에 적용, `cacct.map.tab_note`). 감사 권장안("에이전트 탭에서만")은 그 길을 막는다. 선택지: 그대로 두기(권장) / 이름만 바꾸기 / 에이전트 탭에서만. AskUserQuestion 이 2시간 응답 없이 닫혔다 — 다시 물을 것
> - **근거 그림 커밋 여부도 아직 묻지 못했다**(미커밋 그대로)
> - **끝에 보고할 판단(17차)**: ① AU-08 `displayKey(s,mac=IS_MAC)` — macOS 는 기호를 붙여 쓰고(`⌃⇧,`·`⌘⇧P`), 그 밖은 `Ctrl+Shift+,`. `html.slot_dir_hint` 의 박힌 `Ctrl+Shift+S` 를 `{key}`(`data-i18n-shortcut="slotAdd"`)로, `applyShortcuts` 가 `data-i18n` 본문도 채운다. 모바일 키바(`mkbComboLabel` `^⇧↑`)는 다른 표면이라 건드리지 않았다 ② AU-11 사유 코드는 지우지 않고 툴팁으로 옮겼다 — GIT_REPO_MISSING_SRS §1.1 "표시가 참인지 판정" 근거. 단추 `목록에서 제거` 는 서버 `pin_remove` 가 목록 행도 지우므로(FR-EDT-32) 행 메뉴와 같은 결과다. **SRS FR-RMS-10·10a 는 아직 `핀 제거` 라 부른다 — 문서 수정 여부를 물을 것** ③ AU-18 레일 카드에 `.ag-win`(창 이름, 레일에서만) — PANEL_SURFACE_SRS FR-AGG-13a 추가. CSS 줄 수 게이트(최대 408) 때문에 새 줄 없이 기존 선택자에 넣었고 그래서 창 이름도 두 줄까지 선다 ④ AU-19 `GitDialog.touched` — 빈 입력 사유(종류 `empty`, 서버 답 `empty_*`)는 칸을 건드리기 전에 숨기고 실행만 막는다. 다른 사유는 바로 보인다. 탭 닫기 확인은 `closeDirtyMsg(tab)`(파일 이름), 창 닫기는 여러 파일일 수 있어 이름 없이 ⑤ AU-31 줄임표 문자 `…` 하나로 ⑥ TC-UXC-10 이 16차 AU-05 가 지운 `TIP_SIDEBAR_CLOSE` 를 재고 있었다 → `TIP_SLOT_COUNT` 로
> - **17차 후반**: 사용자 추가 지시 "미리보기 시 분할하지 말고 현재 포커스에 띄우기" → 문서 렌더 탭을 포커스 칸에 연다(다른 칸의 렌더 탭은 옮겨 옴, `3eda9dd1`, DOC_RENDER_VIEW_SRS FR-DRV-5·7 개정·FR-DRV-8 지움). AU-06 `771a7c57`(기준 900→720px, 좁아 한 줄일 때 나란히 단추 흐림 + 툴팁, FR-CMR-51 개정. diff-view.js 가 딱 500줄 — 더 늘리면 모듈 크기 게이트에 걸린다). AU-07 (커밋 `fix(ux): AU-07`) — 폰트 로딩 뒤 다시 잼. **영어 아이콘만은 D-35(사용자 지시) 그대로라 두었다 — 보고할 것.** 감사 대안 "활성 탭만 라벨" 은 D-35 와 부딪쳐 되돌렸다
> - **다음**: 레이아웃 M 의 남은 것(AU-09·10·12·13·14·15·16·17·20·22, AU-09·14 는 중 규모 인터뷰) → L(AU-23~35, AU-21·29 제외)
> - **보고할 것(17차 후반)**: ① AU-07 영어 아이콘만(D-35) ② AU-07 폰트 경합 고침은 시험으로 재현 못 함 ③ GIT_REPO_MISSING_SRS FR-RMS-10·10a 의 "핀 제거" 문서 수정 여부
> - flaky 로 보인 것(재시도 통과): AU-04(`ux-audit-au.spec.ts:92`), TC-UXF-41
>
> **17차 세션 착수 지시 (2026-12-13, 16차가 적음) — 이 단락이 이번 세션의 지시 전부다.** 아래 16차 지시의 1번(고치기 순서·규칙)·2번·3번과 "감사 하네스에서 배운 것" 은 그대로 유효하다.
> 16차가 **H 다섯(AU-01~05)을 끝냈다** — 커밋 `4a34992b`(AU-01) · `760d92b8`(AU-02) · `ad23960f`(AU-03) · `4b598bad`(AU-04) · `222c3a87`(AU-05). 항목마다 실패하는 시험 → 고침 → 관련 e2e·`make unit`·`make gates` 통과 뒤 커밋. AU 시험은 한 파일 `e2e/ux-audit-au.spec.ts` 에 모은다(이어서 쓸 것).
> 1. **다음: 문구·표기 묶음**(AU-08·11·18·19·28·29·31) → 레이아웃 M(AU-06·07·09·10·12·13·14·15·16·17·20·22, AU-09·14 는 중 규모 — 짧은 인터뷰 → 기존 SRS 에 FR 추가) → L(AU-23~35, AU-21 제외)
> 2. **근거 그림 `docs/internal/ux-audit-2026-12-13/` 커밋 여부는 아직 사용자에게 묻지 않았다** — 물을 것(미커밋 그대로)
> 3. **끝에 보고할 판단(16차)**: ① AU-04 는 감사 권장안(두 글자 약칭)을 쓰지 않았다 — 쪼개짐의 원인은 상태 아이콘이 이름 칸 19px 를 먹은 것이었고, FR-RAL-2(사용자 지시 "한 글자는 구분에 쓰이지 않는다")가 이름을 보이기로 정했다. 레일에서는 아이콘 대신 행 점 색(FR-RAL-7 과 같은 규칙) ② AU-05: 모바일 서랍 `×`(`#drawer-close`)를 지웠다(PANEL_TEMPLATE_SRS FR-PNT-3·12·TC-PNT-8 개정) — 그 뒤 모바일 서랍 머리는 빈 44px 띠다(종전에도 × 하나뿐이었다, FR-PNT-5 상단바 정렬·안전 영역 때문에 남김). 화면 이름을 넣을지 물을 것 ③ AU-01 덮개에 `지금 다시 연결` 단추와 `재연결 중... · n초` ④ AU-02 넘친 탭 목록 단추 `.pn-tab-more`(줄 밖 탭 수) ⑤ darwin 레이아웃 기준선을 두 번 다시 떴다(`.pn-tab-more` 추가, `.toast-host` 오른쪽 16→56px) — linux·win32 는 CI 산출물로 ⑥ `_wireTabScroll` 을 `renderer-pane-wire.js` 로 옮겼다(`renderer-pane.js` 500줄 게이트)
> 4. **배운 것(16차)**: 단독 `term-pane.js` 를 싣는 `e2e/reconnect-storm.spec.ts` 는 상수를 손으로 세운다 — `constants-term.js` 에 상수를 더하면 거기에도 더한다. `brand-art.test.mjs` 하네스에 `UIKit` 대역이 있어야 덮개 단추가 선다. 모듈 크기 게이트(JS 500줄) — 새 코드는 `-wire` 같은 짝 파일로. e2e 첫 실행은 빌드 때문에 3~5분 걸린다
>
> **16차 세션 착수 지시 (2026-12-13, 15차가 적음) — 이 단락이 이번 세션의 지시 전부다.**
> 15차가 착수 지시 1번(전수 UX 감사)을 끝냈다: [`UX_AUDIT_2026-12-13.md`](./UX_AUDIT_2026-12-13.md) — unslop 5회차, 발견 **AU-01~35**(H 5 · M 17 · L 13), 커밋 `6f0b67cd`. unslop 판정은 Polish mode(슬롭 거의 없음 — 방향은 지금 브랜드에서 읽음, 문서 §1).
> **사용자 결정(15차)**: ① 고칠 범위 = **"전부 (L 포함)"** ② AU-21(Git 사이드 밀도) = **"그대로 둠"** — 고치지 않는다(커밋·푸시 분리 4차 결정도 그대로).
> 1. **고치기** — 문서 §4 순서대로: H(AU-01~05) → 문구·표기 묶음(AU-08·11·18·19·28·29·31) → 레이아웃 M(AU-06·07·09·10·12·13·14·15·16·17·20·22) → L(AU-23~35, AU-21 제외). 항목마다 소 절차(작업 이해 1줄 + 가정 + 검증 계획 → 실패하는 시험 → 고침 → 커밋, 동작이 바뀌면 이전/새/이유). **AU-09(팔레트 명령 모드 전체 목록)·AU-14(좁은 창에서 작업 패널 덮개)는 동작 변경이라 중 규모** — 짧은 인터뷰(AskUserQuestion 한 번에 하나, 권장안 함께) → SRS(기존 `COMMAND_PALETTE_SRS.md`·`UX_CONSISTENCY_SRS.md` 에 FR 추가로 충분하면 그렇게) → 시험 → 구현. AU-35(편집기 오른쪽 위 표식)는 정체부터 확인
>    - AU-01 근본 원인은 코드로 확인함: `statusbar-controller.js:153` 이 `app._latency!==null` 로 연결을 판정 — 채널이 닫혀도 마지막 값이 남는다
>    - AU-06: `GIT_DIFF_INLINE_BREAKPOINT=900`(`constants-git-diff.js:17`), `diff-view.js:249` 가 폭으로 split/unified 를 고른다 — 단추 상태가 따라가지 않는다
> 2. 그다음 원래 15차 지시의 2번(로드맵 닫기 문서)·3번(main 병합 준비)·4번 규약 그대로
> 3. **근거 그림 `docs/internal/ux-audit-2026-12-13/`(PNG 109장, 6.9MB)은 커밋하지 않았다** — 커밋할지 사용자에게 물을 것(문서가 그 경로를 가리킨다)
> - **감사 하네스에서 배운 것**: 테마는 `시스템 다크/라이트 따르기` 가 꺼져 있으면 `emulateMedia` 가 듣지 않는다 — 설정 테마 탭 `#theme-list .tl-item` 을 눌러 바꾼다. 로케일은 `PUT /api/settings {locale}` 뒤 goto. 설정 갈래 단추는 `#area .mtab[data-tab]`. 에이전트 카드는 `app.layout.tabAdd.addTab(rid,'terminal',{name})` → `app.testing.agentsToggle()` → `onToolActivity`(재검증이 지우므로 한 번 더 넣는다). 연결 끊김은 `page.routeWebSocket(/.*/, ws=>ws.close())` + `page.route('**/api/**', abort)` + `app.testing.channel.close()`(`context.setOffline` 은 loopback 에 듣지 않는다). 레일은 `sessionStorage.sidebarCollapsed='1'` 를 initScript 로 — 단 `openGit` 이 패널을 편다. `keepToolBusy` 는 이 하네스에서 서지 않았다
>
> **15차 세션 착수 지시 (2026-12-13, 14차가 적음) — 이 단락이 이번 세션의 지시 전부다.**
> 사용자 결정(14차 끝): **로드맵 7부는 닫는다**("딱히 할만한게 없다"). 리더 키(6.9)는 넣지 않는다 — 사용자: "리더키는 필요하면 키보드에 적용하는 것이지 여기에 적용할 게 아니다"(14차 판단: 단축키는 설정에서 바뀌므로 키보드 펌웨어·Karabiner 로 이으면 되고, 터미널 안 tmux prefix 와 헷갈리며, `Ctrl+Shift+Space` 는 OS 입력기 전환과 겹친다). 6.2 상단바 제거·활동 막대는 창 통합으로 대부분 대체돼 하지 않는다. 6.13 모바일 밀어서 닫기도 하지 않는다. → **브랜치 마무리**로 간다.
> 사용자 지시(원문): **"좋아 마무리하자. unslop 를 다회차 돌리면서 문제되는 불편한 부분을 전부 찾아보자. 또 ui ux 적으로 좋지 않은 건 있는지 모든 화면 모든 경우에서 파악해봐"**
> 1. **전수 UX 감사(조사 — 먼저 보고)**: `unslop` 스킬(`tools.Skill({skill:'unslop'})`)을 **여러 회차** 돌려 화면마다 불편·어색한 곳을 찾는다. 대상은 **모든 화면·모든 경우**: 데스크톱/모바일(412×839), ko/en, 다크/라이트 테마, 왼쪽 패널 4탭(창·Git·탐색기·채팅)·저장소 구역 접힘/펼침·레일(40px), 작업 영역 탭 종류(터미널·편집기·Diff 나란히/한 줄·Git 뷰 7종·채팅·설정 탭 갈래 전부·Run), 오른쪽 작업 패널(에이전트·백그라운드·Run, 사용량 접힘/펼침), 명령 팔레트, 모든 메뉴(행·탭·카드)·대화상자(창 닫기·저장 확인·Git 대화상자)·토스트(창 닫기 되돌리기), 빈 상태(저장소 없음·채팅 방 없음·에이전트 없음), 오류 상태(연결 끊김·저장소 사라짐), 긴 이름·많은 항목(창 30개·탭 20개)·좁은 폭(작은 창·분할 4칸), 상태 아이콘(진행·대기·완료)과 알람, 모바일 아래 막대 다섯 화면·키바·소프트 키보드.
>    - **방법(값을 치르고 배운 것)**: 운영 서버(:58146)를 Playwright 로 열지 마라(사용자 터미널 크기를 바꾼다). e2e 인스턴스에서 임시 `e2e/zz-*.spec.ts` 로 상태를 만들어 `page.screenshot` → `tools.Read` 로 본다(한 스크립트에 그림 8장까지). 임시 스펙은 커밋하지 않고 지운다. 상태 만드는 길: `app.testing.execRemote('newWindow'|'newTab'|'renameWindow',{location,name})`(먼저 `app.testing.loadScreen('remote')`), 활동 위조 `app.testing.onToolActivity({toolId,state,tool})`, 알람 `app.testing.attn.set(id,{reason})`+`attnRefresh()`, 저장소 `openGit(page, copyFx('basic',…))`(fixtures 의 `gitFixture`·`makeCopyFx`), 모바일 `waitForInit(page,{mode:'mobile',viewport:{width:412,height:839}})`, 채팅 위조는 `window-unify-mobile.spec.ts` 의 `mockChat`, 계정 위조는 `stubTopic(page,'claude.accounts',…)`
>    - 발견은 `docs/internal/UX_AUDIT_2026-12-13.md`(새로) 에 화면·경우별로 적는다: 무엇이·왜 불편한가·근거 그림 경로·심각도·고칠 방향(권장안). 조사 문서 `UX_REDESIGN_AUDIT_2026-12-11.md` 의 기준 K1~K15·발견 UX-01~43 과 겹치면 그 번호를 단다
>    - **조사가 끝나면 사용자에게 목록을 보고하고 무엇을 고칠지 고르게 한다**(AskUserQuestion 한 번에 하나, 권장안 함께). 고치는 것은 규모에 따라 소 절차 또는 SRS
> 2. **로드맵 닫기 문서**: 조사 문서 7부 표 아래에 묶음마다 결과(완료 SRS·커밋 / 보류 / 하지 않음과 이유 — 위 사용자 결정)를 적는다
> 3. **main 병합 준비**(감사 결과 고친 뒤): main 과의 차이·충돌 확인, `make gates`·단위·e2e 전체(~27분, 한 번에 하나 — 두 벌 동시 금지). linux·win32 레이아웃 기준선은 병합 뒤 CI 산출물로
> 4. 단계마다 커밋, 새 코드에 주석 금지, 커밋에 AI 서명 금지. 맥락 50% 근처에서 `/otterminal:migration`
> - 참고(14차가 이미 고친 것 — 다시 보고하지 말 것): 창 행·탭의 상태 아이콘 폭(FR-UXC-56·57), 모바일 에이전트 칸 작업 중 점·수(FR-WSU-78), 레일 두 줄 이름 허용(FR-RCU-6 개정)
>
> **14차 세션(2026-12-13): 착수 지시 1번(고칠 것) 끝 — 결정 둘이 사용자 답 대기.** 커밋 `1c9bb42b`~`eeba5856`.
> - ① 모바일 에이전트 칸 작업 중 점·수 — FR-WSU-78·TC-WSU-21 추가, `mobile-nav.js _mWorkSync` (`1c9bb42b`). mobile-bundle 단위 시험 정규식(13차의 `i18n:true`)도 고침
> - ② 낡은 SRS 문장 개정 블록 — MUX-74~76·MUX-20·UXF-92·PNT-10·UIK-12(폐기)·UIP-23·조사 문서 6.2·6.4 (`89d46034`). CMR-52 는 이미 개정돼 있었다
> - ③ 낡은 주석 65 파일 — 지우거나 줄임, 코드 무변경 (`a1d0d720`)
> - ④ 모바일 untracked 행 → **오진이었다.** FR-RTU-51(비교할 왼쪽 없는 행은 편집기, 사용자 지시 "vsc 패턴") 그대로. TC-WSU-17b 로 못박음 (`09e5d08e`)
> - ⑤ FitAddon 52↔53 — `TermFit` 이 상자 크기·화소 비율·잰 글자 크기(`_charSizeService`)·글꼴·결과 칸 수가 같으면 fit 을 다시 걸지 않는다. TC-TFS-1~6 (`a75166d6`)
> - ⑥ otterctl 도움말 "36자 전체. short= 앞 8자리는 받지 않는다", 골든 6곳 (`c4651621`)
> - ⑦ 영어 툴팁 — production 리터럴 0, 고칠 것 없음
> - ⑧ RUSTSEC 셋 — serde_json 1.0.157, yanked serde 계열 1.0.230·ecdsa 0.17.1 (`94214b19`). `cargo deny check` 전부 ok
> - ⑨ fd-leak — **시험 전제가 낡았다**(openGit 이 창을 안 만들어 gitCycle 이 터미널 창을 닫고 되돌리기 유예 중 새로고침 → 백그라운드 도구, FR-WCU-3 설계대로). 시험 고침 3/3 (`d430eaa5`). TC-UXF-41 경합 고침 (`eeba5856`)
> - **사용자 답 대기 ①**: TC-RCU-4 — FR-UXC-40(최소 11px)이 `--sb-rail-fs` 를 9→11px 로 올려 레일 이름 칸 28px 에 `ccr#32` 가 안 든다(FR-RCU-6 충돌). 선택지: 레일 폭 40→46px(권장) / 레일만 9px 예외 / 두 줄 허용(시험·SRS 개정). AskUserQuestion 이 2시간 응답 없이 끊겼다 — 다시 물을 것
> - **사용자 답 대기 ②**: 다음 묶음. 7부에서 남은 것은 3단계 골격의 **6.2 활동 막대·상단바 제거(칸 −/+ 를 분할 메뉴로)** 와 **6.9 리더 키**, 6.13 둘째(모바일 행 × 밀어서 꺼내기)·에이전트 첫 화면 후보. WINDOW_UNIFY 는 6.2·6.9 를 비목표로 두었다(사용자 전제 "기능 많은 터미널 에뮬레이터"). 묻고 중·대 절차로
> - **14차 후반**: 사용자 답 ①은 "두 줄은 문제가 아니다 — 창 패널·탭에서 상태 표시가 이름 폭을 먹는 것이 문제" → FR-UXC-56·57(창 행 ⋯·× 는 보일 때만 자리, 탭은 상태 아이콘과 × 가 한 자리) + FR-RCU-6 '한 줄' 조건 삭제 + TermFit 열쇠에 렌더러 칸 크기 (`99129742`). e2e 전체 2397 통과 → 실패 15 처리(이번 변경 10 고침, 기준선 2, 단독 통과 2, 격리 1). 답 ②는 "남은 로드맵 전부 알려줘" — 목록을 보고했고 고르기를 기다린다
> - 고칠 수 없는 것: linux·win32 레이아웃 기준선(CI 산출물 필요)
> - 검증: `make gates` 통과, 단위 2263 통과, `cargo test --workspace` 통과, 터미널 크기 e2e 9파일 56 통과, window-unify-mobile 6 통과. **e2e 전체는 돌리지 않았다**(주석·시험·작은 production 변경 — 다음 세션이 묶음 시작 전에 한 번)
>
> **14차 세션 착수 지시 (2026-12-13, 13차가 적음)** — 사용자 지시: **"고칠 수 있는내용 전부 고치고 다음으로 진행"**. 13차 보고에서 사용자에게 물은 셋(작업 중 표시 되살리기 · 낡은 문서 문장 고치기 · 다음 묶음)에 대한 답이 이 지시다. 13차의 해석:
> 1. **고칠 것(아래 "끝에 보고할 것" 의 13차 항목부터, 이전 세션 항목도)**: ① 모바일 `에이전트` 칸에 작업 중 표시(옛 TC-MUX-24 의 점·수)를 되살린다 — 기다리는 수 배지(FR-WSU-73)는 그대로 두고 작업 중이면 점·수를 함께. SRS 에 FR 을 더하고 시험 먼저 ② 낡은 문서 문장(MOBILE_UX_OVERHAUL FR-MUX-74~76·UX_AUDIT_FIX FR-UXF-92·PANEL_TEMPLATE FR-PNT-10·CODEMIRROR_MIGRATION FR-CMR-52·UI_KIT FR-UIK-12·UI_POLISH FR-UIP-23·MOBILE_UX_OVERHAUL FR-MUX-9·조사 문서 6.2·6.4 표 등 "물을 것" 으로 남은 문서 수정 전부)을 코드에 맞게 고친다 ③ 낡은 기존 주석: 사용자 지시가 "전부" 이므로 **지운 이름을 가리키는 낡은 주석은 지우거나 사실에 맞게 줄인다**(새 설명을 덧붙이지 않는다 — CLAUDE.md 주석 금지) ④ 모바일 Changes 의 untracked 행 가운데 누름이 편집기를 여는 것 — 원인(행 동작 단추가 행 가운데에 겹침)을 고친다 ⑤ xterm FitAddon 52↔53 진동 — vendor 를 고치지 말고 우리 쪽 `TermFit`(`web/js/ui/term-fit.js`)이 같은 폭에서 칸 수를 다시 바꾸지 않게(근본 원인: `css.cell.width = canvas.width/cols`) ⑥ otterctl 도움말 "짧은 형식 모두 OK" 오해(골든 6곳 함께) ⑦ 남은 영어 툴팁(5차 항목) 확인 ⑧ `cargo deny` RUSTSEC 셋 확인 ⑨ 고칠 수 없는 것(linux·win32 기준선 = CI 산출물 필요, 기존 실패 TC-RCU-4·fd-leak 은 조사 후 판단)은 이유와 함께 남긴다
> 2. **그다음 "다음으로 진행"**: 조사 문서 [`UX_REDESIGN_AUDIT_2026-12-11.md`](./UX_REDESIGN_AUDIT_2026-12-11.md) **7부 로드맵**에서 WINDOW_UNIFY(3단계 골격) 다음 묶음을 찾아 중·대 규모 절차(인터뷰 → SRS → 실패하는 시험 → 구현)로 진행한다. 인터뷰가 필요하면 AskUserQuestion 으로 한 번에 하나, 권장안과 함께
> 3. 단계마다 커밋, 새 코드에 주석 금지, 커밋에 AI 서명 금지. 맥락 기준 50% 근처에서 `/otterminal:migration` 으로 넘긴다
>
> **13차 세션(2026-12-13): WINDOW_UNIFY_SRS 끝 — 4+3b+6 `0e99bff9` · 7단계 모바일 아래 막대 `4c88ce62` · 8단계 정리·기준선.** SRS 는 `승인·구현완료`(구현 판단은 SRS §10).
> - **12차 남은 일 (a)~(f)**: TC-A11Y-7·TC-RTR-5 Diff·SMT2 는 시험 쪽(탭 줄은 단추마다 Tab 정지점 → Shift+Tab, 나란히 Diff 의 스크롤 주체는 `.cm-mergeView`, 포커스 복귀 때 서버 스냅숏이 `_cwd` 를 고친다). git-polling P2 는 production — `gitSignal` 이 숨은 Git 탭 패널에도 신호를 주어 셸 프롬프트마다 status 를 물었다(표면이 보일 때만으로). TC-UAB-4·TC-BST-1·TC-RTR-1 터미널은 통과. `_rTabCrumbs` 를 `lazy-entries.txt` 에 등록
> - **7단계**: `#m-bottom-bar`(작업·창·Git·탐색기·에이전트, `mobile-nav.js`), 상단바 `#m-act-btn`·`#m-drawer-toggle` 삭제, 모바일 `#sb-tabs`·`#attn-badge` 숨김, 창 화면 아래 채팅 접이식 구역(`#m-chat-head`), `sbShowTab` 은 모바일이면 서랍을 연다, `mobileShowPane`·`_revealTab` 이 시트를 닫는다(FR-72), `chatPanelRender` 는 채팅 패널이 보이는지로 판정, 아이콘 `menu` → `panes`, 문구 조각 `i18n/mobile.<locale>.js`(`i18n:true`). 시험 TC-WSU-16~18 은 `e2e/window-unify-mobile.spec.ts`. 지운 단추를 누르던 e2e 19파일을 아래 막대로 옮겼고 `openGit` 도우미는 모바일에서 뷰를 연 뒤 Git 화면을 다시 고른다
> - **8단계**: FR-82 이름 0(낡은 주석만 남음 — 보고), CSS 기준선 414→408(`FE_MODULE_BOUNDARY_SRS`), darwin 레이아웃 기준선 다시 뜸(새 구조라 diff 가 크다), 드리프트 darwin 40→50(`UI_LAYOUT_DEFAULTS_SRS`, 늘어난 10 은 전부 면제분), 아래 막대 칸·채팅 머리에 `title`(V-TIP-6)
> - **검증**: `make gates` 통과, 단위 2094 통과, e2e 전체 2412 중 통과 2400·실패 7 → 고침 3(V-TIP-6·V-LAY-1·1b), 단독 재실행 통과 2(TC-CAC-27 3/3·TC-UXF-41 3/3), 기존 실패 2(TC-RCU-4·fd-leak)
> - **다음**: WINDOW_UNIFY 는 끝났다. 조사 문서 7부 로드맵의 다음 묶음은 사용자에게 묻는다(아래 "끝에 보고할 것" 의 문서 수정 질문과 함께)
> - **값을 치르고 배운 것**: e2e 를 두 벌(작업 트리 둘) 동시에 돌리면 cargo 빌드가 겹쳐 바이너리 복사가 실패한다 — 한 번에 하나. 회귀 판정용 옛 코드는 `git worktree add` + `CARGO_TARGET_DIR` 따로
>
> **4단계 설계 메모(9차 조사, 코드로 확인)**:
> - 목록 그리기는 `renderer-chrome.js:44` 가 `SB_TAB_DEFS` 중 `list` 가 있는 서술자를 모두 그린다 — 저장소 목록 서술자(지금 `repo` 탭의 `list`, `sidebar-tabs.js` 162~300)를 `git` 탭 서술자에 옮기고 DOM(`#repo-entries`·`#repo-root`·`#repo-add`)은 패널 밖 공용 구역 `#sb-repo-sec` 에 둔다(`index.html` 212~220). 구역은 `sbTab` 이 git·explorer 일 때만 보인다
> - 행 클래스는 `SidebarList` 가 `active` 로만 붙인다(`sidebar-list.js:236`) — 시험은 `.selected` 를 본다. 행 서술자의 `cls` 에 `selected` 를 더하고 `onOpen`·메뉴 `open`·`cycle.open` 은 창 전환(`edOpenWindow`) 대신 고르기(`editor.repoPick`)로
> - Git 탭 본문은 `renderer-chrome.js` `_rSide`(300~370)의 Changes 갈래를 그대로 쓴다: `.ed-side` > `_rSideActions` + `.ed-side-body` 에 `gitPanelAt(repoSel,0).viewRoots.elFor('changes')`. 탐색기 탭은 같은 골격에 트리. 트리는 지금 (창, 칸) 키(`editor.open.edTree(s,slot)`, `file-tree.js:91` 이 `edRootOf(win)` 로 루트를 정한다) — 루트 키로 바꿔야 한다(FR-WSU-28)
> - 여는 길: `repoWin.gitDiffOpen`·`gitDiffPin`(`edWindowFor(root)`) → 활성 창의 포커스 칸. `git-selection.js` `openView` 의 `edWindowFor`·`edSetSide` → 활성 창·Git 탭 고르기. 편집기 열기 `editor-file.js` `edOpenFile`·`editor-pane.js` `_edLinkedWindow` → 포커스 칸. 채팅 `chat-window-open.js` `_chatOpenTab` → 포커스 칸, 같은 방 탭이 있으면 그리로. `tool-cmd-remote.js:105` open-editor 는 `location` 의 칸
> - 감시: `git.surfaces.gitSideShows(root)` 를 "왼쪽 패널이 펼쳐져 있고 `sbTab==='git'` 이고 `repoSel===root`" 로. `sidebar-tab-bar.js` `syncToWindow`·`labelForWindow` 의 창 종류 분기 삭제(FR-WSU-21)
> - **e2e 도우미가 이 단계의 몸통이다**: `fixtures.ts` 의 `switchToEditorRoot`·`gotoWithEditors`·`openExplorerAt`·`openExplorerSide`·`openGit`(1020행, `#area .ed-win .ed-side` 를 기다린다)를 "저장소 구역에서 고르기 + 왼쪽 패널 탭" 으로 바꾸고, 스펙의 `#area .ed-side` → `#sidebar .ed-side`, `#area .ed-area` → `#area` 를 기계적으로 옮긴다. `TC-WSU-3` 은 `a.testing.moveTabToWindow(tab.id, dst.id)` 로 인자 둘을 넘기는데 그 함수는 `(srcPaneId, tabId, dstWinId)` 다 — 시험을 고쳐야 한다. `a.testing.mkWindow` 가 있는지도 확인
>
> ~~다음 세션: SETTINGS_TAB_SRS 의 실패하는 시험 → 구현.~~ 리스크 HIGH 는 섹션 코드의 '모달이 열릴 때' 계기(`onOpen`·`_rereadOnOpen`)를 탭의 `wake` 로 잇는 것. 설정 모달을 여는 e2e 가 많다 — 열기 도우미(`openSettingsTab` 등)를 한 자리에서 새 길로. 그다음 3단계 골격(창·저장소 구조 재설계와 함께).
>
> ~~다음 세션은 6.4 인박스(UX-16)다.~~ 인터뷰는 끝났다(아래 "2단계 진행" 의 결정 둘). **SRS `AGENT_INBOX_SRS.md` 작성 → 사용자 승인 → 실패하는 시험 → 구현.** 범위: ① 작업 패널 위 "나를 기다림" 요약 줄 구역(카드는 제자리, D-37 유지) ② `다음 대기로` 단축키 `Ctrl+Shift+G`(기다리는 다음 에이전트 탭으로, 설정에서 바꿈, 팔레트에도 뜬다) ③ 알림 문구를 `알림 신호` 대신 무엇을 기다리는지로(`uiact.ko.js` `attn.reason_signal`, `attn-center-view.js:42`) ④ 상태바 `⚑ 기다림 n`(6.2 표)은 SRS 에서 범위로 넣을지 사용자에게 묻는다.
>
> ~~다음 세션은 로드맵 7부 2단계 '새 기능'(6.5 명령 팔레트 UX-17 · 6.4 인박스·`다음 대기로` UX-16)부터.~~
>
> ~~다음 세션은 로드맵 7부의 다음 묶음(Git 압축 묶음)부터.~~ 중·대 규모 절차 그대로 — 조사 문서 7부에서 범위를 읽고, 인터뷰(AskUserQuestion, 한 번에 하나, 권장안 함께) → SRS → 실패하는 시험 → 구현. 8부의 ⚑ 결정은 그 묶음 인터뷰에서 묻는다.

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
| `799d45b5` | **3.1 행 메뉴** — 창·그룹·저장소 행(`sidebar-list.js` `_bindMenu`, 서술자 `menu(app,{at,open,rename})`)과 카드(`agents-menu.js` `AgentsMenu`). ⋯·우클릭·Shift+F10·길게 누르기·F2. 모바일 창 행 `×` 는 선택된 행에만 | TC-UXC-1~7 |
| `85560659` | **3.2 탭 메뉴** — `renderer-pane-wire.js` `_tabMenuItems`. 분할·다른 창으로·백그라운드·경로 복사·여러 탭 닫기 | TC-UXC-8, TC-CMU-3 |
| `7c4c9724` | **3.3 툴팁 위임** — `ui/tooltip.js` `Tooltip.install`(App.init). 300ms·키보드 이동 포커스만·누른 뒤엔 떠날 때까지 안 섬·모바일 제외 | TC-UXC-9 |
| `62a7ed1f` | **3.3 문구** — `TIP_*` → `tip.*`·`chat.tip_*`, index.html `title` → `data-i18n-title` | TC-UXC-10 (unit `ux-tips.test.mjs`) |
| `420e64d4` | darwin 레이아웃 기준선에 `.sbl-more`, V-EKB-1c 를 `Ctrl+Shift+D` 로 | V-LAY-1, V-EKB-1c |
| `a6c692ce` | UX-24 뒤 깨져 있던 단위 시험 TC-FEA-2(9b) 의 가짜 app 보강 | unit |
| `d14db077` | **Git 압축** — Diff 접기 기본 켬, 저장된 선택 존중 (`git-poll.js` `_foldPref`). FR-DOR-2 개정 | TC-GCP-1·2 (`git-compact.spec.ts`), V-DOR-1/2·3 개정 |
| `a48725ae` | 채팅 OS 알림 클릭 → 창 포커스·그 방(`_chatOpenRoom`) | unit peer-chat-ui |
| `dff7c639` | 남은 영어 툴팁 → 사전(`tip.*`, 지연 묶음 키는 git·editor 조각) | TC-UXC-10c |
| `6e52414e` | otterctl 짧은 uuid — 받는 명령이 없어(소스도 정확 조회뿐) 에이전트 안내 문서를 고침 | 수동 확인 |
| `93a669ba`·`9c46696d` | 찾기 문법 — 서버 `re`·`case`·`word`·`glob`(`fs_search_opts.rs`), `search-syntax.js`, 편집기 패널 Aa·ab·.* 와 파일 필터 칸 | fs_5572 7건, TC-SRX-1·3, TC-GRF-1 |
| `a8aa2683` | **알림 문구** — `AttnCenter._attnHead` 하나가 센터 사유와 데스크톱 제목을 만든다. `attn.reason_signal` 삭제 | TC-AWT-1~3 (`attn-reason.test.mjs`, `attention.spec.ts`) |
| `578d5a1c` | **터미널 크기 정책** — `FocusOwner.takeWindow/takeTool`, `_ownersKnown`, 부팅 주장 삭제, `TermFit._viewFit`, 칩 `.pn-dim-take` | TC-TSO-1~8 (`terminal-size-owner.spec.ts`, `term-size-owner.test.mjs`) |
| `dfe6da74` | **명령 팔레트** — 지연 묶음 `palette`, 진입점 `palette-entry.js`, `Mod+Shift+P`·`#palette-btn` | TC-CPL-1~7 (`command-palette.spec.ts`) |

시험 파일: `e2e/ux-redesign-p0.spec.ts`(TC-UXR-1~4), `e2e/ux-redesign-p0-diff.spec.ts`(TC-UXR-5). 0단계 시험은 TC-UXR-n 으로 이어 붙인다.

## 값을 치르고 배운 것

- (9차) **e2e 회귀는 stash 비교로 판정한다** — 묶음에서 진 시험은 `git stash` → 같은 시험 `--repeat-each` → `git stash pop`. 감시 판정을 바꾼 뒤 `git-polling` P3 가 결정적으로 졌고(본문은 가려진 뒤 2초 지나서야 잠든다 — "깨 있음" 만으로 떠난 창을 못 가른다), stash 비교로 원인을 좁혔다
- (9차) `$` 셸의 `cd` 는 다음 명령에 남는다 — 경로는 늘 `cd <저장소> &&` 로 시작한다
- (8차) **화면 목업은 시험 인스턴스에서 실제 부품을 옮겨 붙여 찍는다**: 임시 `e2e/zz-*.spec.ts` 에서 DOM 을 복제·주입하고 `app.render` 를 잠시 막은 뒤 `page.screenshot`, 결과는 `otterctl open-editor --at <자기 탭> <png>` 로 사용자에게 연다. 사용자는 ASCII 그림보다 이미지를 원한다. 임시 스펙은 커밋하지 않고 지운다
- (8차) 터미널 크기 줄인 뒤엔 `resize` 사건을 내야 xterm 이 다시 맞춘다. 상태바(`#sb-items`)는 자주 다시 그려져 주입한 요소가 사라진다 — `#status-bar` 에 붙인다
- **e2e 는 매번 Rust release 바이너리를 빌드한다**(웹 자산이 바이너리에 들어간다). 첫 빌드 ~3분, 이후 증분 ~1분. `npx playwright test <파일> --reporter=line --retries=0` 으로 하나씩 돈다. 포트 60147~ 를 쓴다(운영 58146 과 다르다)
- **`make gates` 는 ~8분.** CSS 값은 토큰 게이트(font-size·spacing·radius·z-index·색)를 지나야 한다. 커밋 직전 묶음 끝에 한 번 돈다
- 여러 파일을 한 번에 돌리면 부하로 흔들린다(`tab-reopen` "터미널 탭은 다시 열리지 않는다" 가 묶음에서 1회 실패, 단독 3/3 통과). 실패하면 **단독 `--repeat-each=3` 과 변경 전(stash) 비교**로 판정한다
- e2e 는 `app._xxx` 를 못 쓴다(`check-e2e-private`) — `app.testing.*`(목록: `web/js/core/app-testing.js`)와 공개 이름(`app.render()`)만. 고정 대기(`waitForTimeout`)는 게이트가 근거를 요구한다 — `expect.poll` 을 쓴다
- 시험 도우미: `addEditorRoot`·`switchToEditorRoot`·`gotoWithEditors`(Repo 창), `stubTopic(page,'claude.accounts',…)`·`stubEmptyLimits`(계정 위조), 작업 패널 열기 `#agents-panel .ag-collapse` 클릭
- **심볼 도구**: LSP(`tools.LSP`)는 JS 에서 동작한다. **Serena 는 이 저장소의 `web/js` 를 무시 경로로 보아 JS 심볼을 못 다룬다** → CLAUDE.md 폴백대로 Edit 를 쓴다. Serena 세션 id 는 세션마다 다르다
- **운영 서버(`:58146`)를 Playwright 로 열지 마라.** 그 화면이 보는 터미널의 PTY 크기를 바꾼다(UX-42, 직전 세션이 사용자 탭 크기를 흔들었다). 화면 확인이 필요하면 e2e 인스턴스를 쓴다
- `DialogStack.stack`(모든 모달)·`Menu._cur`(열린 메뉴)이 오버레이 판정의 한 자리다
- **설정은 탭이다**(7차). e2e 에서 닫기는 `closeSettings(page)`(fixtures), 보이는지는 `#area #modal`. 설정 탭은 배치에 남으므로 새로고침 전에 닫지 않으면 포커스 칸이 터미널이 아니다
- `app.tool.life.aw()` 활성 창, `app.editor.isEditorWin/edRootOf`, `app.git.isChatWin`

- **e2e 전체는 ~26분**(2454건, `npx playwright test --reporter=line --retries=0 > 파일`). 화면 전체에 걸리는 변경(툴팁·사전·CSS 공통)은 커밋 전에 전체를 돈다 — 관련 파일만 돌렸을 때 V-LAY-1·TC-UXR-8 을 놓쳤다
- **레이아웃 기준선**: 새 요소가 행마다 생기면 V-LAY-1 이 "지금에만" 으로 진다. darwin 은 `LAYOUT_BASELINE=write npx playwright test e2e/ui-layout-defaults.spec.ts -g "V-LAY-1 "` 로 다시 뜨고 diff 가 추가뿐인지 본다
- **모듈·함수 크기**: CSS 최대 파일 기준선(414줄)과 함수 100줄(TC-FR5-11)을 넘기면 진다 — 새 규칙은 덜 찬 파일로, 긴 함수는 메서드로 가른다. 타이밍 상수는 `constants*.js`(TC-FR2-5)
- **카탈로그 글자에 문자 아이콘 금지**(TC-UXF-98) — `▸` 대신 `…`
- **툴팁은 `title` 을 거둔다** — e2e 에서 `hover` 뒤 `title` 을 읽으면 빈 값일 수 있다. 상수 값은 `page.evaluate('TIP_X')`(전역 렉시컬은 문자열 평가로 닿는다)
- 카드(`.ag-card`)의 글 줄은 `pointer-events:none` — `_agCardFill` 이 자식을 통째로 바꾸므로 그 위를 누르는 사이 갱신되면 클릭이 사라졌다

## 변하지 않는 규약 (CLAUDE.md)

- 한국어로 답한다. **주석 금지**(새 코드에 주석을 달지 않는다 — 저장소의 기존 주석은 건드리지 않는다). 커밋에 AI 서명 금지
- 국소 변경, 최소 구현. 동작이 바뀌면 커밋에 **이전 동작 / 새 동작 / 이유**
- 심볼 탐색은 LSP → Serena → grep. 문서와 코드가 다르면 코드가 우선, 어긋남은 끝에 보고
- 중·대 규모는 인터뷰 → SRS → 테스트 → 구현. 결정이 필요하면 멈추고 한 번에 하나 묻는다

## 유효한 사용자 결정

- 2026-12-11: UX 개선은 "갈아엎어도 된다" — 재설계 허용. 단 기존 결정을 뒤집는 것(조사 문서 8부 ⚑)은 해당 단계에서 사용자에게 묻는다
- 2026-12-11: 로드맵을 **전체, 순서대로**, 새 브랜치에서
- 기존 유지: D-UB14-3(접힌 계정 줄은 한 줄 — UX-40 은 경고가 있는 줄만 예외로 둠)

## 사용자 결정 (2026-12-12, "전부 권장대로") — 2단계 착수 전에 먼저 할 일

소 규모 절차(작업 이해 1줄 + 가정 + 검증 계획 → 실패하는 시험 → 고침 → 커밋)로 아래 셋을 먼저 한다.

1. **채팅 알림 클릭** — `chat-controller.js:121` 의 `new Notification` 에 클릭 처리기를 단다. 데스크톱 알림(`attn-controller.js:404`, `jumpToTool`)과 같은 규칙으로, 누르면 창에 포커스하고 그 채팅 자리로 간다
2. **남은 영어 툴팁** — `TIP_*` 밖의 `title` 리터럴(예: `sidebar-tabs.js` 탭 설명, `sidebar-list.js` 의 `'Remove'`)과 다른 사전 키의 영어 툴팁 값을 ko·en 사전으로 옮긴다 (FR-UXC-34 의 연장)
3. **otterctl 짧은 uuid** — 안내 문서(`rust/crates/shared/runtime/assets/agentmemory/CLAUDE.md`)는 앞 8자리를 받는다고 하는데 `open-editor --at <8자리>` 는 "uuid 만 허용" 으로 거절된다. 다른 명령이 8자리를 받는지 먼저 확인하고, 받으면 `open-editor` 를 그 규칙에 맞추고(근본 원인), 아무 명령도 받지 않으면 문서를 고친다

그다음 로드맵 2단계 '새 기능'으로 간다.

## 2단계 진행 (5차 세션, 2026-12-12)

- 소 규모 셋 완료: 채팅 알림 클릭 `a48725ae` · 남은 영어 툴팁 `dff7c639` · otterctl 짧은 uuid(받는 명령이 없어 문서를 고침) `6e52414e`
- 명령 팔레트: [`COMMAND_PALETTE_SRS.md`](./COMMAND_PALETTE_SRS.md) 승인 — 인터뷰 결과는 그 §1.4
- (6차) 인박스: SRS 검토에서 "나를 기다림"·`다음 대기로`·상태바 기다림 수를 모두 뺐다. 알림 문구만 구현(`a8aa2683`)
- 인박스 인터뷰 결과 (1차, 위 6차 결정으로 대체): ⚑ "나를 기다림" 구역 = **카드는 제자리(D-37 유지), 패널 위에 요약 줄만** · `다음 대기로` 기본 키 = **Ctrl+Shift+G** (Ctrl+Shift+J 는 Win/Linux Chrome 개발자 도구와 겹침)

## 끝에 보고할 것 (사용자에게)

- (13차) xterm FitAddon 이 같은 폭에서 칸 수를 52↔53 으로 오간다(`css.cell.width = canvas.width/cols` 반올림, `web/vendor/addon-fit.js`). 폭이 소수(예: 462.5px)일 때 포커스를 돌릴 때마다 그 터미널이 재접속·스냅숏을 받는다. vendor 라 고치지 않았다 — SMT2 는 계약만 재게 고쳤다
- (13차) 모바일 에이전트 칸은 기다리는 수만 보인다(FR-WSU-73). 옛 Activity 단추의 작업 중 점·수(TC-MUX-24)는 없어졌다 — 되살릴지 물을 것
- (13차) 모바일 Changes 에서 untracked 파일 행 가운데를 누르면 Diff 가 아니라 편집기가 열렸다(행 동작 단추가 눌림). TC-WSU-17 은 tracked 파일로 쟀다
- (13차) 낡은 기존 주석(주석 규약상 손대지 않음): `style-main-panel.css:211`(`#m-drawer-toggle`), `style-git-commit.css:346`(`REPO_SIDE_W_MIN`), `file-tree.js:325`(`_rEditorWin`), `chat-window.js:13`(`_chatNormalize`), `style-mobile.css` "FR-UXF-92: 새 판 — ☰ 위의 점", `mobile-keybar.spec.ts:494·510`·`sidebar-collapse.spec.ts:240` 의 옛 단추 설명, `update-controller.js` "☰ 의 점" 주석
- (13차) MOBILE_UX_OVERHAUL_SRS FR-MUX-74~76(상단바 Activity 단추)·UX_AUDIT_FIX_SRS FR-UXF-92(☰ 의 점)·PANEL_TEMPLATE_SRS FR-PNT-10(시트=화면 전체) 문장은 낡았다 — 문서 수정 여부를 물을 것
- (13차) linux·win32 레이아웃 기준선은 옛 구조 그대로다 — CI 산출물로 다시 떠야 한다

- (9차) TC-UXF-41 이 e2e 전체 직후 부하 회차에서 2/7 졌다(설정 탭을 닫은 직후 `focusedTerminal()` 이 null). 변경 전 6/6, 변경 후 단독 12/12 — 시험이 닫힘을 기다리지 않고 읽는 경합으로 본다
- (9차) 3a 로 낡은 기존 주석: `repo-win-controller.js` `_diffTabTarget` 위 "저장소는 창의 루트이므로 싣지 않는다", `layout-dnd-move.js` `_moveTabAcrossWindows` 위 "Git·Editor 창의 경계·git 뷰 탭이 그대로 선다", `tool-life.js:49`·`editor-tab.spec.ts:808` 의 `_migrateEditorTabs` 언급 — 주석 규약 때문에 손대지 않았다
- (8차) 조사 문서 6.2 와 사용자 설명은 상단바가 창 이름·파일 경로를 보인다고 하지만, 코드는 `창 이름 · 탭 이름` 이고 경로는 없다(`renderer-chrome.js:92`). WINDOW_UNIFY_SRS FR-WSU-50 이 경로를 새로 보인다. 조사 문서를 고칠지 물을 것
- (8차) `#nav-ctl`(← →)은 Repo 창 전용이 아니라 창과 무관한 포커스 자리 기록이다 — SRS 에서 모든 창에 보이기로 했다(A2)

- (7차) 설정 탭: linux·win32 레이아웃 기준선은 옛 설정 모달 그대로다 — CI 산출물로 다시 뜰 때 바뀐다
- (7차) 설정 탭: 설정 모달 전제의 낡은 주석(`mobile-sheets.js` FR-MUX-13·EscapeStack 설명, `settings-controller.js` 머리의 onOpen 설명, `style-mobile.css` "설정은 전체 화면" 등)은 주석 규약 때문에 손대지 않았다
- (7차) 설정 탭: UI_KIT_SRS FR-UIK-12(모달 고정 크기)·UI_POLISH_SRS FR-UIP-23(갈래 거르기)·MOBILE_UX_OVERHAUL FR-MUX-9(전체 화면) 문장은 낡았다 — 문서 수정 여부를 물을 것

- (6차) 크기 정책: SRS FR-TSO-15(줄인 화면의 좌표 보정)는 구현 중 개정했다 — 누르면 곧 주인이 되어 줄임이 풀리므로 보정할 길이 없다. FR-TSO-6 에 '맵을 받기 전에는 주인 없음으로 보지 않는다' 를 더했다
- (6차) 크기 정책: linux·win32 레이아웃 기준선에 칩 버튼(`button.pn-dim-take`)이 없다 — CI 산출물로 다시 뜰 때 들어간다
- (6차) 크기 정책: `focus-controller.js` 머리의 "Each window has ONE focus owner — the last window that focused on it" 등 옛 규칙 주석, `term-reclaim.spec.ts`·`focus-owner.spec.ts` 머리말의 last-focus-wins 설명은 낡았다 — 주석 규약 때문에 손대지 않았다

- (6차) 조사 문서 6.4 의 상태 기호 표(`⚑`·`✕`·`✓`·`◌`)는 UX_CONSISTENCY_SRS §3.5(진행·대기·완료·멈춤, hourglass 등)와 다르다 — 코드가 §3.5 를 따른다. 조사 문서를 고칠지 물을 것
- (6차) `attn-center-view.js` `_attnCenterRender` 위 주석·`attention.spec.ts` 머리말 일부는 인박스 이전 설명 그대로다 — 주석 규약 때문에 손대지 않았다

- (5차) `make lint` 의 `cargo deny` 가 새 RUSTSEC 권고 셋(2026-0649·0650·0659)으로 진다 — 이번 변경과 무관, 손대지 않았다
- (5차) otterctl 도움말 "짧은 형식 모두 OK" 는 옛 `t1` 꼴 id 를 뜻하지만 8자리로 오해된다 — 골든(`helper_scenarios.jsonl`) 6곳이라 고치지 않았다. 고칠지 물을 것
- (5차) 상단바에 돋보기 단추가 둘이다(`#palette-btn` 팔레트, `#m-search-btn` 칸 안 찾기) — 아이콘 표(ICON_SET_SRS)의 '찾기' 뜻을 같이 썼다. 다른 아이콘을 원하면 SRS 표부터
- (5차) 팔레트 `#채팅방` 은 e2e 에 방이 없어 시험하지 않았다
- (5차) linux·win32 레이아웃 기준선에 `#palette-btn` 이 없다 — CI 산출물로 다시 뜰 때 들어간다
- (5차) TC-UXF-94(키바 구성)는 전체 묶음에서 1회 지고 단독 통과

- `fd-leak.spec.ts` "열기/닫기·재연결…fd" 는 변경 전 코드에서도 3회 중 1회 진다(IPv4 소켓 하나 차이) — 고치지 않았다
- 접기 기본값을 바꿨으나 `constants-git-diff.js` `GIT_DIFF_FOLD_KEY` 위·`diff-view.js` 생성자의 "기본은 꺼짐(FR-DOR-2)" 주석, `editor-git-ux.spec.ts` V-DOR-1/2 위 주석은 낡았다 — 주석 규약 때문에 손대지 않았다. `CODEMIRROR_MIGRATION_SRS` FR-CMR-52 의 "기본은 끔" 문장도 낡았다(문서 수정 여부를 물을 것)

- **TC-RCU-4**(레일의 창 이름 `ccr#32` 가 두 줄로 꺾임)는 3차 세션 착수 시점(`3f5006e1`)에도 실패한다 — 3.4 글자 11px(`0584986d`) 뒤로 보인다. 고치지 않았다
- linux·win32 레이아웃 기준선에는 `.sbl-more` 도 없다 — CI 산출물로 다시 뜰 때 함께 들어간다
- JS 의 `TIP_*` 밖 `title` 리터럴(예: `sidebar-tabs.js` 탭 설명, `sidebar-list.js` 의 `'Remove'`)과 다른 사전 키의 영어 툴팁 값은 FR-UXC-34 범위 밖이라 영어로 남았다 — 옮길지 물을 것
- `e2e/tooltips.spec.ts` 머리말과 FR-TIP-2 를 말하는 기존 주석들은 이제 낡았다(툴팁은 화면 언어) — 주석 규약 때문에 손대지 않았다

- linux·win32 레이아웃 기준선(`e2e/baseline/ui-layout.{linux,win32}.json`)은 갱신하지 않았다 — UX-01(\`pn-tabs-tail\` 추가)·UX-30(Git 뷰 분할 단추 제거)로 CI 에서 V-LAY-1 이 질 것이다. CI 산출물로 다시 떠야 한다
- 채팅 알림(`chat-controller.js` 의 `new Notification`)에도 클릭 처리기가 없다 — 사용자에게 고칠지 물었고 답 전이다
- UX-01·04 로 낡은 기존 주석(`renderer-pane.js` `_rTabs` 의 고정 구 설명 일부, `style-editor.css` `.sbl-fixed` 위·`index.html` 의 "패널 최하단")은 주석 규약 때문에 손대지 않았다

- 작업 안내 문서는 `otterctl` 이 uuid 앞 8자리를 받는다고 하지만, `open-editor --at 7614fbae` 는 "uuid 만 허용" 으로 거절됐다 — 문서 수정 여부를 물어볼 것
- 직전 세션의 Playwright 측정 때문에 사용자 탭 `work`·`otterminal/claude` 의 터미널 크기가 190×50 으로 남았을 수 있다
