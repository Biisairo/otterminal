# 착수 문서 — UX·QA git-work 의 남은 27건

읽는 사람: 이 일을 이어받는 세션. 작업이 끝나면 이 파일을 지우고 커밋한다.

## 착수 블록

1. `/Users/dykim/personal/otterminal-uxqa/briefs/git-work.md` 를 끝까지 읽는다. 지시의 원본이고 규칙·포트·끝내는 법이 모두 있다.
2. `docs/internal/ux-qa-fix/git-work.md`(요구사항 표·동작 변경 기록)와 `docs/internal/ux-qa-2026-12-27/git-work.md`(발견의 절차)를 읽는다. FR-UQF-86 은 `ux-qa-2026-12-27/mobile.md` 의 F-mobile-07 도 본다.
3. 아래 "남은 일" 을 순서대로 한다. 묶음마다 표를 채우고 커밋한다.

## 어디까지 왔나

- 완료: FR-UQF-69·70·98. 커밋 `c2ba2998`. 새 e2e 3건은 수정 전 바이너리에서 실패했고, 새 바이너리에서 `e2e/git-hunk.spec.ts` 21건이 모두 통과했다.
- 서버만 끝남(이 문서와 같은 커밋): FR-UQF-72·73·78·83·95. Rust 단위 시험·clippy(바꾼 crate)·`check-{action-reasons,error-docs,server-driven,http-error,gitwrite}` 통과. **화면과 e2e 가 남아 표의 상태는 `대기` 다.** 이 서버 변경이 든 릴리스 바이너리는 아직 빌드하지 않았다.
- 나머지는 코드만 읽었고 손대지 않았다.

## 남은 일과 순서

파일 위치는 `web/js/git/` 기준이다. 설계는 제안이고 e2e 로 확인해야 한다.

### 1. 서버가 끝난 것의 화면과 e2e

- **72**: 화면에서 바꿀 것이 없다. `#44 제목` + 본문, `#42 버그 수정` 한 줄을 실제로 커밋하는 e2e 만 더한다.
- **73**: Commit 이 열리는지 e2e 로 본다. `git-write.js` `runOperation` 에서 머지의 continue 이고 입력칸에 글이 있고 amend 가 아니면 그 글로 커밋한다(`commit.js` `_commit`). `_commit` 은 `_state().enabled` 가 아니면 조용히 돌아가므로 판정을 기다리는 중의 처리를 정한다. 머지 커밋은 `undoToken` 이 비어 오고 `_undoShow` 는 토큰이 없으면 토스트도 띄우지 않는다. 성공 토스트를 단추 없이 띄운다.
- **78**: 첫 커밋 → 되돌리기 e2e. 스테이지와 메시지가 남아야 한다.
- **83**: `git-change-rows.js` `_rowActBtn` 이 stage 만 본다(`_stageOff`). discard 도 `rowActionOf(path,'git.discard')` 로 끈다. JS 의 동작 id 표 `GIT_ACTION` 에 discard 를 더한다. 툴팁 표 `GIT_STAGE_WHY_TITLE`(영어)에 `submodule_not_discardable` 을 더한다. `why.*` 문구는 이미 넣었다. 그룹·폴더 일괄에서는 서브모듈 행을 대상에서 빼고 확인창에 적는 편이 낫다(섞이면 서버는 실행하고 그 행만 조용히 남는다).
- **95**: `web/js/ui/sidebar-tabs.js` 의 배지는 `b` 가 없으면 아무것도 그리지 않는다. 핀 항목이 `isRepo:true` 인데 `badge` 가 null 이면 `–` 와 툴팁을 보인다. 상한은 `Store::reserve_pins` 가 넓힌다.

### 2. FR-UQF-71 (S2)

`web/style-git-tabs.css` 의 `.gc-*` 와 `git-confirm.js` `_build`·`_paint`. `.gc-hint-cmd` 에 max-height 와 스크롤을, `.gc-targets` 에 최소 높이를 준다. `.gc-actions` 는 줄지 않게 한다. `git-files.js` `_discard` 의 명령은 많으면 `git stash push -u` 로 줄인다. 조건은 파일 수가 아니라 경로 길이의 합이다(짧은 이름은 300개여도 단추가 보였다). 줄인 명령은 고르지 않은 변경까지 담으므로 문구가 그 사실을 말해야 한다. 1440×900 에서 긴 경로 200개로 잰다.

### 3. S3

- **74**: `git-write.js` `_paintOp` 에서 `s.conflicts.length` 가 있으면 Continue 를 끄고 title 로 이유를 말한다. `.git-files` 에 최소 높이를 준다(`web/style-git-commit.css`).
- **75**: `constants-git-changes.js` `GIT_ROW_ACTS.conflicts`. Ours·Theirs 를 `…` 메뉴로 옮기거나 두 줄로 둔다. `GIT_DIR_ACTS` 가 이 표에서 파생하고 기존 e2e 가 `[data-act="ours"]` 를 누른다. 고르기 전에 e2e 를 grep 한다.
- **76·77**: `commit.js` `_commit`. 실패는 `_err` 한 자리에 요약만 두고 `applyWriteFail` 의 안내 줄은 세우지 않는다. `index_locked` 의 `남은 lock 지우기` 는 작업 카드에 있다. status 반영(`adopt`)은 지킨다. 카드는 `remote-view.js` `_paintFail` 의 stderrTail 과 로그가 같은 글을 두 번 그린다. 성공 갈래는 `panel._note=null` 로 비운다.
- **79**: `commit.js` `_undoShow`·`_undoRun` 이 amend 였는지 들고 있게 한다. amend 를 되돌리면 `_amend=true` 로 두고 `_amendText` 와 입력칸에 메시지를 넣는다. `_draftSet` 은 부르지 않는다. `adoptJobDone`(다른 화면이 띄운 커밋)도 초안을 지우므로 함께 본다.
- **80**: `git-diff-pane.js` `reloadDiff` 가 `refused` 면 돌아가고, `_showTarget` 은 키가 같으면 다시 받지 않는다. 그 경로가 status 에 돌아온 때와 같은 행을 다시 누른 때 `_diffKey` 를 비운다. 매 회차 다시 받는 고리를 만들지 않는다.
- **81**: `git-diff-pane.js` `_paintDiff` 의 `lost`. 같은 경로가 staged 에 있으면 문구를 바꾸고 그 Diff 로 가는 단추를 둔다.
- **82**: 원인은 추정이다. 먼저 `diff-content` 응답의 글에 `\r` 이 남는지 본다. CodeMirror 는 줄 끝을 맞춘다. 파일 모드는 응답에 없으므로 `query/src/diff.rs` 에 더하거나 hunk 의 preamble(`old mode`)을 쓴다.
- **84**: `git-files.js` `_run` 의 충돌 stage 확인. 파일을 읽어 표식 줄 번호를 확인창에 싣는다. 이진·큰 파일·읽기 실패 때는 확인하지 못했다고 말한다.
- **85**: `git-change-rows.js` `_rowEl`·`_dirEl`. `UIKit.roving` 이 이미 있다(`git-confirm.js` 가 쓴다). 폴링이 행을 갈아 끼울 때 포커스를 지켜야 한다(`reconcileList`).
- **86**: `commit.js` `_menuOpen`. 바깥 누르기·Esc·포커스 복귀를 붙이고, 오른쪽 잘림과 `…` 의 흐림(opacity 0.4)도 없앤다. 확인란 셋이라 공용 메뉴(`ui/menu.js`)를 고치지 않고 쓸 수 있는지 먼저 본다.

### 4. S4

- **87**: `git-files.js` `ignorePath`. 추적 파일이면 적은 뒤 `git rm --cached` 를 안내한다. `_target` 의 `untracked` 로 가린다.
- **88**: `diff-image.js` 와 그 CSS.
- **89**: `git-confirm.js` `notify`·`_sig0` 와 `git-write.js` `adopt`.
- **90**: CodeMirror phrases(`$ unchanged lines`), `git-files.js` `_resolveSide` 의 영어 툴팁 본문, `git-blame.js` 의 `blame_path_not_found`.
- **91**: `git-files.js` `_discard` 와 문서의 dirty. `GitConfirm` 에는 선택 칸이 없다.
- **92**: `commit.js` `_undoRun`. `stale_observation` 이면 undo 전용 문구를 쓴다. 표 `GIT_WRITE_ERR` 의 것은 hunk 용이다.
- **93**: `git-write.js` `_runOp` 의 실패 갈래. 응답 status 의 `operation` 이 이어지고 충돌이 있으면 단계와 남은 수로 말한다. `remote.js` `_finish` 의 `_conflict` 판정이 같은 일을 한다.
- **94**: 성공한 commit 잡의 카드를 접는다(`remote.js` `_finish`). fetch·push 카드까지 접을지는 정하고 기록한다.
- **96**: `commit.js` `_paintBlocks` 의 `identity_missing` 에 이름·메일 칸을 두고 그 값으로 복사 명령을 채운다(`gitShQuote`). 어느 키가 없는지는 `fix` 글에만 있다. `git-confirm.js` 는 명령이 없으면 칸과 복사 단추를 숨긴다. `cancel` 확인창도 `command:''` 를 보낸다.
- **97**: `git-changes.js` 또는 `_paintGroup`. 관측이 온 뒤 세 그룹이 모두 비면 한 줄을 보인다. 관측 전에는 보이지 않는다.

### 5. 마무리

지시 문서의 "끝내기" 를 따른다. 사용자 문서(`docs/external/features.md`, `docs/manual/05-git.md`)에서 달라진 동작을 찾아 고친다. 아직 하나도 고치지 않았다. 할 일 항목은 맡은 것(origin 이 있다)이므로 done 과 result 가 맡긴 쪽에 보고로 간다.

## 통합 쪽 공지 (2026-12-27 19:28, 맡긴 에이전트 01a2b6f8-6441-7000-8011-a322d4c01872)

부팅 JS 상한(NFR-PRF-12, 1,151,500 B)의 여유가 통합 브랜치 기준 410 B 뿐이고 여섯 영역을 합치면 넘는다. 상한을 올릴지는 사용자에게 묻는 중이다. 정해질 때까지 이렇게 한다.

- 상한과 게이트(`check-boot-bytes`)를 고치지 않는다.
- 첫 화면에 필요 없는 새 코드와 문구는 지연 묶음(`web/bundles.txt`)과 그 묶음의 언어 조각(`git.ko.js`·`git.en.js`)에 둔다(FEATURE_DEV_RULES 3.3).
- 줄이려고 요구사항을 빼거나 무관한 기존 코드를 옮기지 않는다. 옮길 만한 기존 부팅 코드가 보이면 파일과 바이트를 보고에 적는다.
- 그래도 넘으면 계속하고, 마지막 ko·en 값과 부팅에 남긴 까닭을 보고에 적는다. 이 게이트 하나의 초과는 완료를 막지 않는다.

이 세션이 부팅에 더한 것은 `ko.js`·`en.js` 의 `why.submodule_not_discardable` 한 줄씩이다. git 묶음의 조각으로 옮길 수 있는지 보고, FR-UQF-95 의 배지 문구는 사이드바가 부팅에서 읽으므로 짧게 쓴다.

## 보고에 적을 것 (지금까지)

- 발견 밖에서 찾은 것: 커밋이 옮겨진 서브모듈도 되돌리기가 조용한 no-op 이었다. FR-UQF-83 에서 함께 고쳤다.
- 고친 기존 시험: `git-hunk.spec.ts` V-DHB-7(`선택 ` → `줄 10 · TEN`)과 V-DHB-13, `hunk-coords.test.mjs` 의 rangeForLines 묶음(함수를 `gitHunkPickForLines` 로 바꿈), `--cleanup=strip` 을 고정으로 본 commit 시험들, `action` 의 동작 수 49 → 50, `errdoc/testdata/errors.md`.
- 새 API: `POST /api/git/patch` 의 `lines`, 오류 코드 `submodule_not_discardable`, 동작 `git.discard`.
- `docs/internal/decisions.md` 는 고치지 않았다. `check-decisions` 는 아직 돌리지 않았다.
- 부딪칠 만한 파일: `web/js/i18n/ko.js`·`en.js`, `apierr/src/codes.rs`, `docs/external/errors.md`(생성물), `action/src/lib.rs`.

## 값을 치르고 배운 것

- 릴리스 빌드는 여섯이 함께 도는 동안 약 5분 걸렸다. 화면 변경을 여럿 모아 한 번에 빌드한다. 빌드 중에 `web/` 를 고치면 섞여 들어간다.
- 빌드와 실행은 다음과 같다.

```sh
TR=$(rustc -vV | sed -n 's/^host: //p'); ROOT="$(pwd -P)"; . scripts/lib/repro-rustflags.sh; export RUSTFLAGS="$(repro_rustflags "$TR")"
(cd rust && CARGO_BUILD_JOBS=3 scripts/hermetic.sh cargo build --quiet --release --locked -p otterminal --target "$TR")
cp rust/target/$TR/release/otterminal /private/tmp/uxqa-gw/otterminal-gw

OTTER_E2E_RUN=/private/tmp/uxqa-e2e-git-work-<번호> OTTER_E2E_KEEP_PEERS=1 E2E_PORT_BASE=60400 PW_WORKERS=2 \
PLAYWRIGHT_BROWSERS_PATH=/Users/dykim/Library/Caches/ms-playwright \
OTTER_E2E_PREBUILT_BIN=/private/tmp/uxqa-gw/otterminal-gw \
rust/scripts/hermetic.sh npx playwright test e2e/<스펙> --grep '<이름>' --retries=0
```

- 실행 번호는 1·2 를 썼다. 3 부터 쓴다.
- 수정 전 실패는 감사 때의 바이너리 `/private/tmp/otter-qa/bin/otterminal` 로 본다. 새로 빌드할 필요가 없다.
- 셸의 `cd` 가 다음 명령까지 남는다. 괄호로 감싼다.
- crate 이름은 `otter-webserver-domain-git-{core,query,write,jobs,store}`, `otter-webserver-{gitapi,action,apierr}`, `otter-ctl-errdoc` 이다. cargo 실패 출력은 길어 잘리므로 파일로 받는다.
- 오류 코드를 바꾸면 `cargo run -q --locked --manifest-path rust/Cargo.toml -p otter-scripts-gen-errors` 를 저장소 루트에서 돌리고 결과를 `rust/crates/ctl/errdoc/testdata/errors.md` 에 복사한다.
- `web/js` 는 한 줄 198자, 파일·함수 크기 상한이 있다(`check-file-size.mjs`, `fn-size`·`method-size` 시험). `diff-view.js`·`commit.js`·`git-change-rows.js`·`git-changes.js` 는 500줄에 가깝다.
- `GIT_*_TITLE`(툴팁)은 영어, 화면의 글은 카탈로그의 한국어다(FR-TIP-2·3).
- 격리 인스턴스(idx 26)는 아직 띄운 적이 없다. e2e 만 썼다.
