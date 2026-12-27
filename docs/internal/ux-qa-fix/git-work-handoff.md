# 착수 문서 — UX·QA git-work 의 남은 9건

읽는 사람: 이 일을 이어받는 세션. 작업이 끝나면 이 파일을 지우고 커밋한다.

## 착수 블록

1. `/Users/dykim/personal/otterminal-uxqa/briefs/git-work.md` 를 끝까지 읽는다. 지시의 원본이고 규칙·포트·끝내는 법이 모두 있다.
2. `docs/internal/ux-qa-fix/git-work.md`(요구사항 표·동작 변경 기록)를 읽는다. `docs/internal/ux-qa-2026-12-27/git-work.md` 는 남은 발견(F-git-work-07·12·13·14·16·17·19·22·23)의 절만 읽는다. 전부 읽으면 맥락을 많이 쓴다.
3. 아래 "남은 일" 을 순서대로 한다. 묶음마다 표를 채우고 커밋한다.

## 어디까지 왔나

- 완료 21건: FR-UQF-69~74, 76~79, 83, 86, 87, 89, 92~98. 커밋 `c2ba2998`(69·70·98), `17c4eb3b`(서버), `05b84ac9`(화면과 e2e).
- 남은 것 9건: 75·80·81·82·84·85·88·90·91. 관련 코드를 읽고 설계만 했다. 아직 고친 것은 없다.
- 새 e2e 는 `e2e/git-uxqa-work.spec.ts` 22건이다. 남은 것도 여기에 더한다. 저장소를 만드는 도우미(`repoWith`·`conflictedMerge`·`open`·`commit`·`row`·`confirmBox`·`note`)가 있다.
- 새 e2e 는 수정 전 바이너리에서 20건이 실패했고, 통과한 2건은 바뀌지 않아야 할 동작을 재는 시험이다. 고친 뒤에는 22건이 모두 통과했다.
- 회귀: 개발용 바이너리로 git-commit·commit-slots·confirm·discard-all·staging·operation·index-lock·job-indicator·remote·submodule-notice·file-actions·dialog·feedback 을 돌렸다. 122건이 통과하고 4건이 실패했다. 4건은 바뀐 동작의 옛 기대값이라 고쳤고, 그 뒤 해당 시험만 다시 돌려 통과했다.
- **아직 확인하지 않은 것**: 릴리스 바이너리로 돌린 e2e. `git-changes`·`tooltips`·`git-stash`·`git-branch-actions`·`git-remote-actions`·`git-view-refresh`·`git-diff`·`diff-no-change`·`git-repos-push`·`git-sidebar`·`sidebar-tabs` 와 `e2e/baseline/ui-layout.*.json` 을 쓰는 배치 스펙. 05b84ac9 가 `.git-clean-note` 요소를 더하고 `git-jobs`·`git-partial-note`·`gc-hint`·`gc-err` 에 킷 스크롤 클래스를 더했으므로 배치 기준선이 어긋날 수 있다.

## 남은 일과 설계

파일 위치는 `web/js/git/` 기준이다. 설계는 코드를 읽고 세운 제안이다.

- **75 충돌 행의 단추**: `…` 메뉴로 정했다. 두 줄로 두면 행 가운데(x 약 310, 단추는 247~391)가 여전히 Theirs 에 닿는다. `constants-git-changes.js` 의 `GIT_ROW_ACTS.conflicts` 를 `['openFile','stage','side']` 로 하고 `side` 를 폐기 열(`GIT_ACT_COLS` 의 셋째)에 둔다. `GIT_ACT_ICON.side='ellipsis'`. `_rowActBtn` 에서 `UIKit.menu` 로 Ours·Theirs 를 열고 각 항목의 title 은 `gitRowActTitle` 이다(여는 예: `git-diff-pane.js` `_diffMoreMenu`). `GIT_DIR_ACTS.conflicts` 는 빈 배열로 덮으므로 폴더 행은 영향이 없다. 기존 시험은 `git-changes.spec.ts` 295·326·346 의 `clickRowAct(page, r, 'ours')` 와 `tooltips.spec.ts` 217~232, `git-parts-pure.test.mjs` 다. 쓰이지 않게 되는 `GIT_ACT_LABEL`·`.git-act-word` 를 확인한다.
- **80 멈춘 Diff**: `git-diff-pane.js` `_paintDiff` 에서 앞 회차의 `lost` 를 들고 있다가, 참에서 거짓으로 바뀌고 `_diffView.refused` 이면 `_diffKey=null` 로 비운다. 바뀔 때 한 번이라 매 회차 다시 받는 고리가 생기지 않는다. 같은 행을 다시 누르는 길은 `openView('diff')` → `repo-win-controller.js` `gitDiffOpen` → 탭의 패널 `diffTabApply` 인데 키가 같으면 바로 돌아간다. Diff 탭의 패널은 Changes 의 패널과 다르다(`p.obs.panels` 에서 `diffTabId` 로 찾는다. `git-files.js` `_after` 가 같은 순회를 한다).
- **81 스테이지된 파일의 안내**: `_paintDiff` 의 `lost` 에서 `list.find(x=>x.group==='staged'&&(x.path===f.path||x.origPath===f.path))` 가 있으면 "스테이지됐습니다" 와 단추를 보인다. 단추는 `_diffMove` 의 끝처럼 `gitDiffStep(this.p,target)` 로 간다. `diff-no-change.spec.ts` 76 은 커밋한 경우의 문구를 `toHaveText` 로 재므로 그 문구는 지킨다.
- **82 줄 끝과 파일 모드**: 서버의 `diff-content` 는 `\r` 을 지우지 않는 것으로 읽었다(`query/src/diff.rs` `decode_as`). 응답으로 먼저 확인한다. `diff-view.js` `show` 에서 `a.content`·`b.content` 의 줄 끝을 견줘 note 에 싣는다. 이 파일은 정확히 500줄이라 판정 함수는 다른 파일에 둔다. 파일 모드는 `/api/git/hunks` 응답의 `preamble`(`old mode`/`new mode`)에 이미 온다. `git-hunks.js` `_loadHunks` 가 버리고 있으니 받아서 `_hunkText` 의 "조각이 없습니다" 자리에 쓴다. 커밋 축은 hunks 를 받지 않는다.
- **84 충돌 표식**: `git-files.js` `_run` 의 충돌 stage 확인 앞에서 `gitFetch(GIT_API.diffContent,{repo,axis:GIT_GROUP_AXIS.conflicts,path})` 의 `modified.content` 를 읽는다. `<<<<<<<` 와 `>>>>>>>` 로 시작하는 줄만 센다. `=======` 는 마크다운 제목 밑줄과 겹친다. 파일마다 줄 번호를 확인창에 싣고, `kind` 가 text 가 아니거나 읽지 못하면 확인하지 못했다고 말한다.
- **85 키보드**: `UIKit.roving(container,{items,activate})` 를 `.git-files` 에 한 번 건다. 항목은 보이는 `.git-file`·`.git-dir` 이다. 행 단추는 `tabIndex=-1` 로 하고 → 로 들어가고 ← 로 나온다. 폴더는 → 펴기, ← 접기다. Enter 는 행의 click, Space 는 고르기(Cmd+클릭과 같다)다. `roving` 은 단추에 포커스가 있을 때의 Enter 도 행의 활성으로 가로채므로 단추에서는 먼저 처리한다. `reconcileList` 가 행을 갈아 끼우면 포커스가 사라지므로 칠하기 앞뒤로 (그룹, 경로)를 기억해 되돌리고 `UIKit.rove` 를 다시 부른다. `git-change-rows.js` 는 482줄이라 새 파일로 뺀다.
- **88 그림 겹쳐 보기**: `diff-image.js` `draw`·`pane` 과 `style-git-views.css` 132~152. 겹쳐 보기에서는 두 이름과 크기를 위 한 줄에 모으고 왼쪽 위로 맞추며 투명도 `range` 를 둔다. 그림일 때 `.git-diff-mode`·공백·접기를 숨긴다(뷰가 그림인지 패널에 알릴 길이 필요하다. `onLayout` 이 비슷한 일을 한다). `git-diff.spec.ts` 302~371 이 쓰는 클래스(`git-img-pane[data-side]`·`git-img-meta`·`git-img-mode`)를 지킨다.
- **90 섞인 영어**: 접힌 줄은 `diff-view.js` `_cmBuild` 의 확장에 `CM.EditorState.phrases.of({'$ unchanged lines':…})` 를 더한다. 문구의 키는 vendor 의 merge 코드에서 확인한다(`web/vendor` 에서 grep 으로 찾지 못했다). `_resolveSide` 의 본문은 `GIT_SIDE_TITLE`(영어 툴팁) 대신 카탈로그의 문장을 조작(merge·rebase·모름)과 쪽마다 둔다. 툴팁은 영어로 남긴다. `git-blame.js` `_loadBlame` 은 `d.error` 를 문구 표로 바꾸고, 다시 해도 같은 `blame_path_not_found` 에는 `다시 시도` 를 두지 않는다.
- **91 저장하지 않은 편집**: `git-files.js` `_discard` 에서 `app.editor.doc.edDocAt(this.p.poll.absPath(i))` 의 `dirty` 를 본다. `GitConfirm` 에 확인란 하나(`check:{label,checked}`)를 더하고 `run` 에 값을 넘긴다. 기본은 켬으로 하려 했다. 폐기를 누른 사람의 뜻이 변경을 버리는 것이기 때문이다. 성공하면 버퍼를 디스크 내용으로 바꾼다. `edDocRefresh` 는 dirty 면 돌아가고 `edDocReopen` 은 dirty 면 다시 묻는다. 묻지 않고 되돌리는 작은 함수가 `editor-doc.js` 에 필요한데 그 파일은 부팅 묶음일 수 있으니 바이트를 본다.

## 마무리

1. 표에 `대기` 가 없는지 본다.
2. 사용자 문서(`docs/external/features.md`, `docs/manual/05-git.md`)에서 달라진 동작을 찾아 고친다. 아직 하나도 고치지 않았다.
3. 릴리스 바이너리를 빌드해 위 "아직 확인하지 않은 것" 과 새 e2e 를 돌린다.
4. 지시 문서의 "끝내기" 를 따른다. Rust fmt·clippy·바꾼 crate 시험도 마지막 커밋에서 한 번 돌린다.
5. 맡은 Todo(origin 이 있는 "UX·QA 1차 git-work 수정")는 30건이 모두 끝난 뒤 result 와 함께 done 으로 바꾼다.

## 통합 쪽 공지 (2026-12-27 19:28, 맡긴 에이전트 01a2b6f8-6441-7000-8011-a322d4c01872)

부팅 JS 상한(NFR-PRF-12, 1,151,500 B)의 여유가 통합 브랜치 기준 410 B 뿐이고 여섯 영역을 합치면 넘는다. 사용자가 **상한을 올리지 않기로 정했다**(D-UQF-5, 19:49). 이렇게 한다.

- 상한과 게이트(`check-boot-bytes`)를 고치지 않는다.
- 첫 화면에 필요 없는 새 코드와 문구는 지연 묶음(`web/bundles.txt`)과 그 묶음의 언어 조각(`git.ko.js`·`git.en.js`)에 둔다(FEATURE_DEV_RULES 3.3).
- 줄이려고 요구사항을 빼거나 무관한 기존 코드를 옮기지 않는다. 옮길 만한 기존 부팅 코드가 보이면 파일과 바이트를 보고에 적는다.
- 그래도 넘으면 계속하고, 마지막 ko·en 값과 부팅에 남긴 까닭을 보고에 적는다. 이 게이트 하나의 초과는 완료를 막지 않는다.

지금 값은 ko 1,151,370 B, en 1,140,608 B 다. 부팅에 더한 것은 `why.submodule_not_discardable` 과 `git.badge_unknown` 문구, `sidebar-tabs.js` 의 배지 한 줄이다. `why.*` 는 `check-action-reasons` 가 보는 표라 부팅 카탈로그에 두었다. 합친 뒤의 초과는 통합 쪽이 기존 코드를 옮겨 줄인다. 옮길 후보가 보이면 보고에 적는다.

## 보고에 적을 것 (지금까지)

- 발견 밖에서 찾은 것: 커밋이 옮겨진 서브모듈도 되돌리기가 조용한 no-op 이었다(83 에서 고침). 다른 화면에서 끝난 amend 도 이 화면의 초안을 지웠다(79 에서 고침). 이 둘째는 e2e 로 재지 않았다.
- 고친 기존 시험: `git-hunk.spec.ts` V-DHB-7·V-DHB-13, `hunk-coords.test.mjs`, `--cleanup=strip` 을 고정으로 본 commit 시험들, `action` 의 동작 수 49 → 50, `errdoc/testdata/errors.md`, `git-job-indicator.spec.ts`(성공한 커밋 카드가 숨음, 충돌 상태 문구), `git-remote.spec.ts` R19(충돌 상태 문구), `git-submodule-notice.spec.ts` N6(되돌리기 꺼짐), `git-parts-pure.test.mjs`(클래스), `git-stage-sub.test.mjs`(`_stageOff` → `_actOff`).
- 새 API: `POST /api/git/patch` 의 `lines`, 오류 코드 `submodule_not_discardable`, 동작 `git.discard`.
- 새 파일: `web/js/git/commit-preflight.js`(`commit.js` 가 500줄을 넘어 나눔, `bundles.txt` 에 넣음). `PERFORMANCE_BUDGET.md` 의 등록부 한 줄도 옮겼다. FR-GIT-88 의 CSS 는 줄 수 상한 때문에 `style-git.css` 로 옮겼다.
- `scripts/check-decisions.sh` 가 실패한다. `decisions.md` 는 지시대로 고치지 않았으니 통합 쪽이 다시 만든다.
- 부딪칠 만한 파일: `web/js/i18n/ko.js`·`en.js`, `web/bundles.txt`, `web/js/ui/sidebar-tabs.js`, `apierr/src/codes.rs`, `docs/external/errors.md`(생성물), `action/src/lib.rs`.

## 값을 치르고 배운 것

- **개발용 바이너리** `/private/tmp/uxqa-gw/otterminal-dev` 는 이 worktree 의 `web/` 를 실행할 때 디스크에서 읽는다. 화면만 고치면 다시 빌드하지 않고 e2e 를 돌린다. e2e 가 도는 동안 `web/` 를 고치지 않는다. Rust 를 고치면 `zsh /private/tmp/uxqa-gw/devbuild.sh`(처음 약 2분)로 다시 만든다. 이 스크립트는 `rust/Cargo.toml` 에서 `debug-embed` 를 잠깐 빼고 끝나면 `git checkout` 으로 되돌린다. `Cargo.toml` 에 커밋하지 않은 변경이 있으면 사라지므로 쓰지 않는다.
- 릴리스 빌드는 `zsh /private/tmp/uxqa-gw/build.sh` 다(약 4분). `/private/tmp/uxqa-gw/otterminal-gw` 를 바꿔 쓴다. 지금 그 파일은 05b84ac9 이전의 것이다. 빌드 중에 `web/` 를 고치면 섞여 들어간다.
- e2e 실행:

```sh
OTTER_E2E_RUN=/private/tmp/uxqa-e2e-git-work-<번호> OTTER_E2E_KEEP_PEERS=1 E2E_PORT_BASE=60400 PW_WORKERS=2 \
PLAYWRIGHT_BROWSERS_PATH=/Users/dykim/Library/Caches/ms-playwright \
OTTER_E2E_PREBUILT_BIN=/private/tmp/uxqa-gw/otterminal-dev \
rust/scripts/hermetic.sh npx playwright test e2e/<스펙> --grep '<이름>' --retries=0
```

- 실행 번호는 1~9 를 썼다. 10 부터 쓴다.
- 수정 전 실패는 감사 때의 바이너리 `/private/tmp/otter-qa/bin/otterminal` 로 본다.
- 게이트가 자주 잡는 것: 스크롤하는 요소에는 만드는 자리에서 `ui-scroll`·`ui-scroll-sm` 을 단다(`check-scrollbar`). e2e 의 `waitForTimeout` 은 막힌다(`check-e2e-waits`). CSS 파일은 410줄, JS 파일은 500줄이 상한이다(`check-file-size`). 다시 그리는 자리를 옮기면 `PERFORMANCE_BUDGET.md` 의 등록부도 옮긴다(`check-repaint`).
- 셸의 `cd` 가 다음 명령까지 남는다. 괄호로 감싼다.
- crate 이름은 `otter-webserver-domain-git-{core,query,write,jobs,store}`, `otter-webserver-{gitapi,action,apierr}`, `otter-ctl-errdoc` 이다.
- 오류 코드를 바꾸면 `cargo run -q --locked --manifest-path rust/Cargo.toml -p otter-scripts-gen-errors` 를 저장소 루트에서 돌리고 결과를 `rust/crates/ctl/errdoc/testdata/errors.md` 에 복사한다.
- `GIT_*_TITLE`(툴팁)은 영어, 화면의 글은 카탈로그의 한국어다(FR-TIP-2·3). git 화면의 문구는 `git.ko.js`·`git.en.js` 에 둔다.
- 격리 인스턴스(idx 26)는 아직 띄운 적이 없다. e2e 만 썼다.
