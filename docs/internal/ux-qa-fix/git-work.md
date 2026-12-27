# 수정 요구사항 — Git 작업(변경·스테이지·커밋·Diff) (git-work)

> 상위 스펙: [`UX_QA_FIX_SRS.md`](../UX_QA_FIX_SRS.md). 발견의 절차·원인·검증: [`ux-qa-2026-12-27/`](../ux-qa-2026-12-27/)
> 상태: `대기` · `완료` · `완료(문서)` · `보류`(이유를 적는다)

| 요구사항 | 발견 | 심각도 | 없애야 할 현상 | 해야 할 동작 | 시험 | 상태 |
|---|---|---|---|---|---|---|
| FR-UQF-69 | F-git-work-01 | S1 | `Revert lines` 가 고르지 않은 줄까지 파일에서 지운다 | 새 줄은 고른 것만 보내고, 짝이 있는 교체만 함께 묶는다. 묶을 수밖에 없으면 고른 범위를 넓혀 보여 주고 확인창에 실제 줄 번호와 내용을 싣는다 | `write/src/tests/patch.rs` patch_lines_* 4건 · `hunk-coords.test.mjs` pickForLines 5건 · `git-hunk.spec.ts` UQF-69 | 완료 |
| FR-UQF-70 | F-git-work-02 | S2 | `Stage lines` 가 고르지 않은 줄까지 스테이지한다 | F-git-work-01 과 함께 고친다. 묶을 때는 라벨을 `Stage hunk` 로 바꾼다 | `write/src/tests/patch.rs` patch_lines_* · `git-hunk.spec.ts` UQF-70 | 완료 |
| FR-UQF-71 | F-git-work-03 | S2 | 많은 파일을 되돌리는 확인창에서 실행·취소가 화면 밖으로 밀리고, Enter 는 그대로 삭제한다 | 명령 칸에 높이 상한과 스크롤을 주고, 많으면 `git stash push -u` 처럼 줄인다. 단추 줄은 늘 보이게 고정한다 | `git-uxqa-work.spec.ts` UQF-71 2건 | 완료 |
| FR-UQF-72 | F-git-work-04 | S2 | `#` 으로 시작하는 커밋 메시지 줄이 조용히 사라진다 | 입력칸에서 온 메시지는 `--cleanup=whitespace` 로 보낸다. commit.template 을 쓸 때만 strip 을 쓴다 | `write/src/tests/commit.rs` · `git-uxqa-work.spec.ts` UQF-72 2건 | 완료 |
| FR-UQF-73 | F-git-work-05 | S3 | 머지 충돌을 다 해결해도 직접 쓴 메시지로 커밋할 수 없고, Continue 는 그 메시지를 버린다 | 충돌이 0 이면 머지의 Commit 을 열거나, Continue 가 입력칸의 메시지를 쓴다. 최소한 문구를 "Continue 를 누르세요" 로 고친다 | `gitapi/src/tests/write_ops.rs` commit_* · `git-uxqa-work.spec.ts` UQF-73 3건 | 완료 |
| FR-UQF-74 | F-git-work-06 | S3 | 충돌이 남은 채 Continue 를 누르면 오류 글이 사이드를 채워 충돌 파일 목록이 사라진다 | 충돌이 남으면 Continue 를 끄고 툴팁으로 말한다. 목록에 최소 높이를 준다 | `git-uxqa-work.spec.ts` UQF-74 | 완료 |
| FR-UQF-75 | F-git-work-07 | S3 | 기본 폭에서 충돌 행의 단추가 파일 이름을 덮고, 행 가운데를 누르면 `Theirs` 가 눌린다 | 충돌 행은 두 줄로 두거나 Ours·Theirs 를 `…` 메뉴로 옮긴다 | `git-parts-pure.test.mjs` _actCols · `git-uxqa-work.spec.ts` UQF-75 2건 · `git-changes.spec.ts` C12~C14 | 완료 |
| FR-UQF-76 | F-git-work-08 | S3 | 실패 사유가 좁은 사이드 안에서 서너 번 되풀이된다 | 커밋 실패는 커밋 칸 한 자리에 요약하고 전문은 작업 카드에만 둔다 | `git-uxqa-work.spec.ts` UQF-76·77 | 완료 |
| FR-UQF-77 | F-git-work-09 | S3 | 커밋에 성공해도 앞의 실패 안내가 남는다 | 성공 갈래에서 `_note=null` 로 비운다 | `git-uxqa-work.spec.ts` UQF-76·77 | 완료 |
| FR-UQF-78 | F-git-work-10 | S3 | 저장소의 첫 커밋은 `되돌리기` 가 늘 실패한다 | 부모가 없으면 `git update-ref -d HEAD` 로 되돌리거나 토큰을 주지 않는다 | `write_ops.rs` undo_first_commit_* · `git-uxqa-work.spec.ts` UQF-78 | 완료 |
| FR-UQF-79 | F-git-work-11 | S3 | amend 를 되돌리면 쓰던 초안이 amend 메시지로 덮인다 | amend 를 되돌리면 amend 를 다시 켜고 그 슬롯에 넣는다. 초안은 두 슬롯 규칙(F-7.2)대로 둔다 | `git-uxqa-work.spec.ts` UQF-79 | 완료 |
| FR-UQF-80 | F-git-work-12 | S3 | 이름 변경을 스테이지했다 풀면 원본의 Diff 가 "파일을 찾을 수 없습니다" 에 멈춘다 | 상태에서 그 경로가 돌아오면 `_refused` 를 풀고, 같은 행을 다시 누르면 다시 받는다 | `git-uxqa-work.spec.ts` UQF-80 2건 | 완료 |
| FR-UQF-81 | F-git-work-13 | S3 | 파일을 스테이지하면 열린 Diff 가 "커밋됐거나 되돌려졌습니다" 라고 말한다 | 같은 경로가 스테이지됨 묶음에 있으면 "스테이지됐습니다" 와 그 Diff 로 가는 단추를 보인다 | `git-uxqa-work.spec.ts` UQF-81 · `diff-no-change.spec.ts` TC-DNC-1 | 완료 |
| FR-UQF-82 | F-git-work-14 | S3 | 줄 끝만 바뀐 파일은 Diff 가 아무 말 없이 똑같은 두 판을 보인다 | 줄 끝과 파일 모드가 다르면 머리에 그 사실을 적는다 | `query/src/tests/hunk_log.rs` hunks_report_mode_change · `git-parts-pure.test.mjs` gitEolNote · `git-uxqa-work.spec.ts` UQF-82 5건 | 완료 |
| FR-UQF-83 | F-git-work-15 | S3 | 안쪽만 바뀐 서브모듈을 되돌리면 성공으로 끝나지만 아무 일도 일어나지 않는다 | 되돌리기도 `submodule_inner_only` 로 끄고 서버도 거절한다 | `write_ops.rs` discard_rejects_* · `git-stage-sub.test.mjs` · `git-uxqa-work.spec.ts` UQF-83 2건 | 완료 |
| FR-UQF-84 | F-git-work-16 | S3 | 충돌 표식이 남은 파일을 경고 없이 해결됨으로 표시한다 | 표식이 있으면 확인창에 줄 번호와 함께 경고한다 | `git-parts-pure.test.mjs` gitConflictMarkLines · `git-uxqa-work.spec.ts` UQF-84 2건 | 완료 |
| FR-UQF-85 | F-git-work-17 | S3 | 변경 목록의 행을 키보드로 고르거나 열 수 없다 | 목록을 roving tabindex 로 만들고 ↑↓·Enter·Space 를 준다 | | 대기 |
| FR-UQF-86 | F-mobile-07 (+F-git-work-20) | S3 | 커밋 옵션 `⋯` 상자가 바깥을 눌러도, Esc 로도 닫히지 않고 다른 대화상자 위에 뜬다 | 킷 메뉴와 같은 바깥 누르기·Esc 닫기를 붙인다 | `git-uxqa-work.spec.ts` UQF-86 | 완료 |
| FR-UQF-87 | F-git-work-18 | S4 | 추적 중인 파일을 `.gitignore 에 추가` 하면 효과가 없는데 말하지 않는다 | 추적 파일이면 알리고 `git rm --cached` 를 안내하거나 항목을 끈다 | `git-uxqa-work.spec.ts` UQF-87 | 완료 |
| FR-UQF-88 | F-git-work-19 | S4 | 그림 `겹쳐` 보기는 두 판의 글자가 겹치고 어느 쪽인지 말하지 않는다 | 두 이름과 크기를 위 한 줄에 모으고 왼쪽 위로 맞춘다. 투명도 손잡이를 준다. 그림일 때 글 보기 단추를 숨긴다 | | 대기 |
| FR-UQF-89 | F-git-work-21 | S4 | 직접 언스테이지한 직후의 되돌리기 확인창에 "대상이 변경되었습니다" 가 잘못 뜬다 | 쓰기 응답 뒤 처음 온 signature 는 기준으로 삼는다 | `git-uxqa-work.spec.ts` UQF-89 | 완료 |
| FR-UQF-90 | F-git-work-22 | S4 | 한국어 화면에 영어와 내부 코드가 섞인다 | CodeMirror phrases 와 사유 문구를 카탈로그에 넣는다 | | 대기 |
| FR-UQF-91 | F-git-work-23 | S4 | 저장하지 않은 편집이 있는 파일을 되돌리면 서로 어긋난 안내가 함께 선다 | 확인창에 "저장하지 않은 편집도 버립니다" 선택을 넣는다 | | 대기 |
| FR-UQF-92 | F-git-work-24 | S4 | 되돌리기가 거절될 때 엉뚱한 문구가 나온다 | undo 전용 문구를 둔다 | `git-uxqa-work.spec.ts` UQF-92 | 완료 |
| FR-UQF-93 | F-git-work-25 | S4 | 리베이스 Skip 뒤 다음 충돌로 넘어가면 실패처럼 보인다 | 진행 중 상태가 이어지면 단계와 남은 충돌 수로 말한다 | `git-uxqa-work.spec.ts` UQF-93 | 완료 |
| FR-UQF-94 | F-git-work-26 | S4 | 성공한 커밋의 작업 카드가 닫을 때까지 남는다 | 성공하면 토스트와 함께 접는다 | `git-uxqa-work.spec.ts` UQF-94·97 | 완료 |
| FR-UQF-95 | F-git-work-27 | S4 | 핀한 저장소가 64개를 넘으면 변경 수가 비어 깨끗한 것처럼 보인다 | 관측이 없으면 `–` 로 표시하고 상한을 핀 수에 맞춘다 | `store/src/tests.rs` observed_cap_follows_pins · `git-uxqa-work.spec.ts` UQF-95 | 완료 |
| FR-UQF-96 | F-git-work-28 | S4 | 복사용 명령과 확인창의 빈 자리 | 이름·메일 입력칸을 그 자리에 두고, 내용이 없으면 칸을 숨긴다 | `git-uxqa-work.spec.ts` UQF-96 2건 | 완료 |
| FR-UQF-97 | F-git-work-29 | S4 | 변경이 없을 때 빈 상태를 말하지 않는다 | 목록 자리에 "작업 트리가 깨끗합니다" 한 줄을 둔다 | `git-uxqa-work.spec.ts` UQF-94·97 | 완료 |
| FR-UQF-98 | V-git-work-01 | S3 | 변경 블록이 하나뿐인 파일을 `Revert lines` 로 되돌리면 Diff 오른쪽이 빈다 | 되돌린 뒤 파일 전체를 보인다 | `git-hunk.spec.ts` UQF-98 | 완료 |

## 동작 변경 기록

| 요구사항 | 이전 동작 | 새 동작 | 이유 |
|---|---|---|---|
| FR-UQF-69·70 | 고른 줄이 닿은 변경 블록 전체에 걸렸다. 확인창은 hunk 본문의 순번을 적었다 | 고른 새 줄과 차례로 짝지은 옛 줄에만 걸린다. `POST /api/git/patch` 가 `lines`(본문 순번 목록)를 받는다. 확인창은 줄마다 파일 줄 번호와 내용을 보인다 | D-UQF-4. 이어진 교체에서 일부만 고르면 한 범위(`from`·`to`)로 나타낼 수 없어 목록을 보낸다. 묶지 않으므로 라벨은 `… lines` 그대로다 |
| FR-UQF-98 | 포커스가 있는 Diff 는 밖에서 내용이 바뀌어도 접기를 다시 세우지 않아, 변경이 0 이 되면 전체가 접혔다 | 디스크를 다시 읽어 내용을 갈아 끼운 때는 포커스와 무관하게 접기를 다시 세운다 | 치는 중에 다시 세우지 않으려던 조건이 디스크 재읽기까지 막았다 |
| FR-UQF-72 | 커밋 메시지를 늘 `--cleanup=strip` 으로 정리해 `#` 줄이 사라졌다 | `--cleanup=whitespace` 로 보낸다. template 의 안내 주석이 메시지에 남아 있을 때만 strip 이다 | template 을 설정한 저장소에서도 안내를 지운 메시지의 `#44` 는 지켜야 한다 |
| FR-UQF-73(서버) | 머지 중에는 충돌이 없어도 커밋을 막았다 | 충돌이 0 이고 amend 가 아니면 커밋한다. 스테이지된 차이가 없어도 된다. 머지 커밋에는 되돌리기를 주지 않는다 | 되돌리면 MERGE_HEAD 가 사라져 다시 커밋할 때 부모 하나를 잃는다 |
| FR-UQF-78 | 늘 `reset --soft HEAD@{1}` 이었다 | 커밋 전에 저장소가 비어 있었으면 `update-ref -d HEAD` 로 되돌린다 | 부모 유무로 가르면 첫 커밋의 amend 와 orphan 브랜치를 잘못 다룬다 |
| FR-UQF-83 | 바뀐 서브모듈의 되돌리기가 200 으로 끝나고 아무 일도 하지 않았다 | 안쪽만 바뀐 것과 커밋이 옮겨진 것 모두 409 `submodule_not_discardable` 이다. 다른 경로가 섞이면 실행한다 | `git checkout -- <서브모듈>` 이 커밋이 옮겨진 서브모듈에서도 아무 일을 하지 않는 것을 실제 git 으로 확인했다. `submodule_inner_only` 의 문구는 스테이지의 것이라 코드를 나눴다 |
| FR-UQF-95(서버) | 관측값을 64개까지만 들고 있었다 | 상한이 64 + 핀 수다 | 핀한 저장소의 관측이 서로를 밀어내지 않게 한다 |
| FR-UQF-71 | 확인창의 명령 칸이 늘어나 단추를 화면 밖으로 밀었다 | 명령 칸은 16vh 에서 스크롤하고 안내·오류 칸이 줄어든다. 명령이 2,000자를 넘으면 `git stash push -u` 로 줄이고, 고르지 않은 변경까지 담는다고 말한다 | 넘치는 정도는 파일 수가 아니라 경로 길이의 합이 정한다 |
| FR-UQF-73(화면) | 머지의 Continue 가 입력칸의 글을 무시했다 | 입력칸에 글이 있으면 그 글로 커밋한다. 비어 있으면 종전처럼 git 의 기본 메시지다. 머지 커밋의 성공 토스트에는 되돌리기 단추가 없다 | Commit 과 Continue 가 같은 결과를 낸다 |
| FR-UQF-83(화면) | 일괄 되돌리기가 서브모듈을 대상에 넣고 조용히 남겼다 | 서브모듈을 대상에서 빼고 확인창이 그 이름을 말한다 | 되돌아가지 않을 것을 되돌린다고 적지 않는다 |
| FR-UQF-95(화면) | 관측이 없는 저장소의 행에 배지가 없었다 | `–` 와 "변경 수를 아직 모릅니다" 를 보인다 | 깨끗한 것과 모르는 것을 가른다 |
| FR-UQF-74 | 충돌이 남아도 Continue 를 누를 수 있었고 안내가 목록을 0px 로 밀었다 | 충돌이 있으면 끄고 툴팁이 이유를 말한다. 목록은 120px 아래로 줄지 않고, 넘치면 작업 카드와 안내 줄이 스크롤된다 | 고칠 파일에 늘 닿을 수 있다 |
| FR-UQF-76·77 | 커밋 실패를 커밋 칸·작업 카드(두 번)·주황 안내가 되풀이했고 성공해도 안내가 남았다 | 커밋 칸은 요약만, 전문은 작업 카드의 출력에 한 번 보인다. 출력이 펼쳐져 있으면 stderr 꼬리는 숨긴다. 커밋 결과가 오면 앞의 안내를 지운다 | index.lock 의 지우기 단추도 작업 카드 하나에만 선다 |
| FR-UQF-79 | amend 를 되돌리면 초안이 덮였다. 다른 화면에서 끝난 amend 도 초안을 지웠다 | amend 를 다시 켜고 그 칸에 메시지를 넣는다. 초안은 그대로다 | 두 슬롯 규칙(F-7.2) |
| FR-UQF-86 | 커밋 옵션 상자는 `⋯` 로만 닫혔다 | 바깥 누르기·Esc 로 닫히고 Esc 는 `⋯` 로 포커스를 돌린다. 사이드 안에 들도록 왼쪽으로 민다. Commit 이 꺼져도 `⋯` 는 흐려지지 않는다 | 공용 메뉴는 항목을 누르면 닫혀 확인란 여럿을 켤 수 없으므로 상자를 지키고 닫기만 붙였다 |
| FR-UQF-87 | 추적 파일을 .gitignore 에 넣으면 말이 없었다 | 목록에 남는 까닭과 `git rm --cached` 명령을 말한다 | 항목을 끄지 않는다 — 추적을 멈출 사용자에게는 필요한 첫 단계다 |
| FR-UQF-89 | 쓰기 전의 signature 가 확인창의 기준이었다 | 쓰기 응답이 기준을 비우고 처음 온 값이 기준이 된다. `GitDialog` 도 같다 | 자기 쓰기를 남의 변경으로 읽었다 |
| FR-UQF-92 | 되돌리기의 `stale_observation` 이 조각용 문구를 썼다 | "그 사이 다른 커밋이 생겨 되돌리지 않았습니다" | 사유와 할 일이 맞아야 한다 |
| FR-UQF-93 | 다음 충돌에서 멈춘 것을 "실패" 로 말했다 | 안내가 단계와 남은 충돌 수를 말하고, 작업 카드의 상태는 `충돌로 멈춤` 이다(merge·pull 도 같다) | 진행 중 상태가 이어지면 실패가 아니다 |
| FR-UQF-94 | 성공한 커밋의 카드가 닫을 때까지 남았다 | 성공한 커밋의 카드는 보이지 않는다. fetch·pull·push 의 카드는 그대로다 | 커밋에는 토스트가 있지만 원격 작업은 카드가 유일한 결과 표시다 |
| FR-UQF-96 | 해소 명령의 값이 `"…"` 였고, 명령 없는 확인창에 빈 칸과 복사가 있었다 | 이름·메일 칸의 값으로 명령을 채우고, 채우기 전에는 복사를 끈다. 명령이 없으면 `복구 수단`·명령·복사를 숨긴다 | 그대로 실행하면 이름이 `…` 이 됐다 |
| FR-UQF-97 | 깨끗한 저장소에 아무 말이 없었다 | 관측이 온 뒤 변경도 진행 중 작업도 없으면 "작업 트리가 깨끗합니다" 를 보인다 | 불러오는 중과 가른다 |
| FR-UQF-75 | 충돌 행에 Ours·Theirs 글자 단추가 서서 이름을 덮었다 | 두 동작이 `…` 메뉴로 갔다. 단추는 다른 행처럼 아이콘 셋이고 같은 열에 선다 | 두 줄로 두어도 행 가운데가 단추에 닿는다. 메뉴는 덮어쓰기까지 한 번 더 누르게 한다 |
| FR-UQF-80 | 서버가 거부한 Diff 는 다른 파일을 눌렀다 돌아와야 풀렸다 | 목록에서 사라졌던 경로가 돌아오면 다시 받는다. 같은 행을 다시 눌러도 다시 받는다 | 폴링이 거부된 대상을 되풀이해 묻지 않는 규칙(FR-GLV-6)은 그대로다 |
| FR-UQF-81 | 스테이지한 파일도 "커밋됐거나 되돌려졌습니다" 라고 했다 | "스테이지됐습니다" 와 `스테이지된 Diff 보기` 단추를 보인다. 커밋·되돌리기의 문구는 그대로다 | 변경이 남아 있는 자리를 말한다 |
| FR-UQF-82 | 줄 끝만, 또는 실행 권한만 바뀐 파일에 까닭을 말하지 않았다 | Diff 머리에 `줄 끝이 바뀌었습니다 — LF → CRLF`, `파일 모드가 바뀌었습니다 — 100644 → 100755` 를 적는다. `GET /api/git/hunks` 가 `mode`(`from`·`to`)를 준다 | 서버가 읽은 diff 머리말에 모드가 이미 있었지만 응답에 싣지 않았다. 커밋 축은 조각을 받지 않으므로 줄 끝만 말한다 |
| FR-UQF-84 | 충돌 파일을 해결됨으로 표시할 때 내용을 보지 않았다 | `<<<<<<<`·`>>>>>>>` 줄이 있으면 확인창이 파일마다 줄 번호를 적고 경고한다. 읽지 못한 파일은 확인하지 못했다고 말한다. 실행은 막지 않는다 | `=======` 는 마크다운 제목 밑줄과 겹쳐 세지 않는다 |
