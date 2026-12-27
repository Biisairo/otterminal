# 수정 요구사항 — Git 기록·브랜치·원격·부가 뷰 (git-hist)

> 상위 스펙: [`UX_QA_FIX_SRS.md`](../UX_QA_FIX_SRS.md). 발견의 절차·원인·검증: [`ux-qa-2026-12-27/`](../ux-qa-2026-12-27/)
> 상태: `대기` · `완료` · `완료(문서)` · `보류`(이유를 적는다)

| 요구사항 | 발견 | 심각도 | 없애야 할 현상 | 해야 할 동작 | 시험 | 상태 |
|---|---|---|---|---|---|---|
| FR-UQF-99 | F-git-hist-01 | S2 | 갈라진 브랜치에서 Pull 과 "가져와 merge" 가 언제나 실패한다 (pull.rebase 미설정 시) | 기본을 merge 로 약속했으면 --no-rebase 를 붙인다. 이 오류를 알아보고 rebase·merge 선택지를 보인다 | `gitapi/src/tests/uqf_hist.rs` pull_* 3건 · `git-uxqa-hist.spec.ts` UQF-99 4건 | 완료 |
| FR-UQF-100 | F-git-hist-02 | S2 | 원격 제거 확인창이 "refs/remotes 는 남습니다" 라고 하지만 실제로는 지워진다 | 문구를 사실대로 고치고(원격 추적 브랜치와 upstream 설정도 사라짐), 영향받는 로컬 브랜치 수를 센다. 복구 명령에 fetch 와 upstream 재설정을 더한다 | `git-uxqa-hist.spec.ts` UQF-100 2건 | 완료 |
| FR-UQF-101 | F-git-hist-03 | S2 | 로컬과 원격 삭제가 합쳐지지 않은 커밋을 경고 없이 지운다 | 지우기 전에 HEAD·기본 브랜치에 없는 커밋 수를 세어 확인창에 보인다 | `gitapi/src/tests/uqf_hist.rs` delete_both_* 3건 · `git-uxqa-hist.spec.ts` UQF-101 | 완료 |
| FR-UQF-102 | F-git-hist-04 | S2 | Stash 미리보기가 추적되지 않는 파일을 빠뜨려 "변경 파일이 없습니다" 라고 한다 | 셋째 부모의 파일도 함께 읽어 새 파일로 표시한다 | `gitapi/src/tests/uqf_hist.rs` stash_preview_lists_untracked_files · `git-uxqa-hist.spec.ts` UQF-102 | 완료 |
| FR-UQF-103 | F-git-hist-05 | S2 | Pop 이 시작도 못 했는데 "충돌을 해소한 뒤 drop 하면 된다" 고 안내한다 | unmerged 파일이 있을 때만 충돌 문구를 쓰고, 아니면 git 의 사유와 파일 이름을 보인다. drop 안내를 뺀다 | `gitapi/src/tests/uqf_hist.rs` stash_pop_* 3건 · `git-uxqa-hist.spec.ts` UQF-103 3건 | 완료 |
| FR-UQF-104 | F-git-hist-06 | S3 | 기본 정렬(date)의 그래프가 rebase 한 브랜치의 관계를 틀리게 그린다 | date 에 --date-order 를 붙인다 | `gitapi/src/tests/uqf_hist.rs` date_order_* · `query/src/tests/hunk_log.rs` log_argv | 완료 |
| FR-UQF-105 | F-git-hist-07 | S3 | 콘솔의 실행 기록이 배경 조회에 밀려 1분 안에 사라지고 "아직 실행한 명령이 없습니다" 라고 한다 | 쓰기 기록의 상한을 따로 둔다. 밀려난 뒤에는 "오래된 기록은 지워졌습니다" 라고 한다 | `git-uxqa-hist.spec.ts` UQF-105 | 완료 |
| FR-UQF-106 | F-git-hist-08 | S3 | 리비전 검색 결과 줄을 눌러도 그 커밋으로 가지 못한다 | 이동할 때 검색 거르기를 풀고 _commits 에서 찾는다. 멀면 그 커밋부터 log 를 받는다 | `git-uxqa-hist.spec.ts` UQF-106 2건 | 완료 |
| FR-UQF-107 | F-git-hist-09 | S3 | 같은 리비전을 다시 검색하면 결과 줄이 빈 띠로 나온다 | 비울 때 dataset.sig 도 지운다 | `git-uxqa-hist.spec.ts` UQF-107 | 완료 |
| FR-UQF-108 | F-git-hist-10 | S3 | 기존 브랜치로 워크트리를 만들면 제거 단추가 새로고침 전까지 꺼져 있다 | sigParts 에 제거 가능 여부를 넣고 작업이 끝나면 목록을 다시 받는다 | `git-uxqa-hist.spec.ts` UQF-108 | 완료 |
| FR-UQF-109 | F-git-hist-11 | S3 | 강제 push 확인창의 "원격의 현재 커밋" 명령이 낡은 값을 준다 | git ls-remote 로 실제 원격 해시를 읽어 보이고 덮이는 커밋 수를 센다 | `gitapi/src/tests/uqf_hist.rs` push_head_* 2건 · `core/src/tests/guard.rs` ls_remote_* · `git-uxqa-hist.spec.ts` UQF-109 3건 | 완료 |
| FR-UQF-110 | F-git-hist-12 | S3 | 되돌릴 수 없는 동작의 확인창이 잃을 것을 세지 않고 위험 표시도 없다 | 두 동작을 파괴적 목록에 넣고 대상 칸에 잃을 파일 목록과 수를 보인다 | `core/src/tests/misc.rs` destructive_actions_* · `git-uxqa-hist.spec.ts` UQF-110 3건 | 완료 |
| FR-UQF-111 | F-git-hist-13 | S3 | 확인창의 "복구 수단" 칸에 복구가 아닌 내용이 들어간다 | "실행할 명령" 과 "복구 수단" 을 나누고, 명령이 없으면 칸과 단추를 숨긴다 | `git-uxqa-hist.spec.ts` UQF-111 3건 | 완료 |
| FR-UQF-112 | F-git-hist-14 | S3 | 외부 워크트리에 "여기서 지울 수 없습니다" 라고 쓰였지만 지워진다 | 툴팁에서 "여기서 지울 수 없습니다" 를 뺀다 | `git-uxqa-hist.spec.ts` UQF-112 | 완료 |
| FR-UQF-113 | F-git-hist-15 | S3 | 워크트리 제거가 무시된 파일(.env)을 다시 묻지 않고 지운다 | 무시된 파일 수를 확인창에 보인다 | `gitapi/src/tests/worktree.rs` loss_* 2건 · `git-uxqa-hist.spec.ts` UQF-113 2건 | 완료 |
| FR-UQF-114 | F-git-hist-16 | S3 | Skip 이 확인 없이 커밋을 버린다 | 빠질 커밋의 제목과 되살릴 명령을 보이고 한 번 묻는다 | `git-uxqa-hist.spec.ts` UQF-114 · `git-uxqa-work.spec.ts` UQF-93 | 완료 |
| FR-UQF-115 | F-git-hist-17 | S3 | 끝난 충돌의 안내가 남아 "충돌이 남았습니다" 라고 한다 | unmerged 가 0 이 되면 충돌 안내를 걷는다 | `git-uxqa-hist.spec.ts` UQF-115 2건 | 완료 |
| FR-UQF-116 | F-git-hist-18 | S3 | 충돌·실패 때 같은 git 오류가 두세 번 되풀이되어 충돌 파일이 화면 밖으로 밀린다 | 실패하면 로그를 접고 원문은 한 번만 보인다. 충돌 그룹을 위로 올린다 | `git-uxqa-hist.spec.ts` UQF-116 | 완료 |
| FR-UQF-117 | F-git-hist-19 | S3 | 원격 경로가 틀렸을 때 "자격증명이 필요합니다" 라고 한다 | "could not read username/password" 로 좁힌다 | `gitapi/src/tests/uqf_hist.rs` missing_remote_path_* · `jobs/src/tests/classify.rs` · `git-uxqa-hist.spec.ts` UQF-117 | 완료 |
| FR-UQF-118 | F-git-hist-20 | S3 | 앞섬과 뒤처짐이 함께 있으면 Push 옵션 단추가 잘리고 사이드가 옆으로 밀린다 | 좁으면 줄을 넘기거나 … 를 하나로 합친다 | `git-uxqa-hist.spec.ts` UQF-118 | 완료 |
| FR-UQF-119 | F-git-hist-21 | S3 | 서브모듈 목록이 안쪽 커밋을 따라오지 않는다 | 관측이 바뀌면 서브모듈 목록도 다시 받는다 | `query/src/tests/signature.rs` signature_follows_submodule_head · `git-uxqa-hist.spec.ts` UQF-119 | 완료 |
| FR-UQF-120 | F-git-hist-22 | S3 | 서브모듈·워크트리 실행이 콘솔의 기본 목록에 나오지 않는다 | 두 동사를 하위 명령과 함께 쓰기로 분류한다 | `core/src/tests/write.rs` is_write_command_* · `git-uxqa-hist.spec.ts` UQF-120 | 완료 |
| FR-UQF-121 | F-git-hist-23 | S3 | 변경을 가진 채 브랜치를 옮길 수 없고, Stash 하고 옮긴 뒤 알려 주지 않는다 | "변경을 가지고 옮기기" 를 더하고, 성공 뒤 "stash 에 넣었습니다 — 꺼내기" 를 띄운다 | `git-uxqa-hist.spec.ts` UQF-121 5건 · `git-branches.spec.ts` B9 · `git-menu.spec.ts` N8 | 완료 |
| FR-UQF-122 | F-git-hist-24 | S3 | 날짜 필터가 잘못된 값을 말없이 받아 0개로 보인다 | 날짜 입력을 쓰거나 예시를 보이고, 빈 결과에 걸린 필터와 지우기를 보인다 | `git-uxqa-hist.spec.ts` UQF-122 2건 | 완료 |
| FR-UQF-123 | F-git-hist-25 | S3 | 원격이 없는데 Fetch 가 "완료" 라고 한다 | 원격이 0개면 단추를 끄고 이유와 추가 단추를 준다 | `gitapi/src/tests/uqf_hist.rs` remote_actions_need_a_remote · `git-uxqa-hist.spec.ts` UQF-123 3건 | 완료 |
| FR-UQF-124 | F-git-hist-26 | S3 | 두 커밋 비교에 파일 경로를 손으로 쳐야 하고, 결과 머리는 "커밋 ↔ 부모" 다 | 바뀐 파일 목록에서 고르게 하고 축 이름을 "두 커밋 비교" 로 한다 | `gitapi/src/tests/uqf_hist.rs` commit_range_lists_changed_files · `gitapi/src/tests/actions.rs` compare_input_answer · `git-uxqa-hist.spec.ts` UQF-124 2건 | 완료 |
| FR-UQF-125 | F-git-hist-27 | S3 | 커밋 목록을 키보드로 다룰 수 없다 | 목록에 초점과 ↑↓·Enter 를 준다 | `git-uxqa-hist.spec.ts` UQF-125 2건 | 완료 |
| FR-UQF-126 | F-git-hist-29 | S3 | 서브모듈 Update 실패가 "exit 1 로 끝났다" 만 보인다 | git 의 stderr 를 함께 보인다 | `git-uxqa-hist.spec.ts` UQF-126 | 완료 |
| FR-UQF-127 | F-git-hist-28 | S4 | 문구와 표시를 다듬을 곳 | 항목별로 고친다 | `gitapi/src/tests/uqf_hist.rs` messages_do_not_start_with_the_code 등 2건 · `git-uxqa-hist.spec.ts` UQF-127 8건 (항목별 결과는 아래) | 완료 |

## 동작 변경 기록

| 요구사항 | 이전 동작 | 새 동작 | 이유 |
|---|---|---|---|
| FR-UQF-99 | Pull 단추·"기본 (merge)"·"가져와 merge" 가 인자 없이 `git pull` 을 돌려, 합치는 방식을 정하지 않은 저장소에서 갈라지면 언제나 실패했다 | Pull 단추는 `pull.rebase`·`pull.ff`·`branch.<현재>.rebase` 가 없을 때만 `--no-rebase --ff` 를 붙인다. 옵션의 첫 선택지 `merge (--no-rebase)` 와 "가져와 merge" 는 설정과 무관하게 merge 다. 갈라져서 멈춘 Pull 은 잡에 `diverged` 를 싣고 rebase·merge 단추를 보인다 | 늘 `--no-rebase` 를 붙이면 rebase 를 설정한 사용자의 Pull 이 말없이 바뀐다. `--ff` 는 `pull.ff=only` 에서도 고른 merge 가 되게 한다 |
| FR-UQF-100 | 원격을 지우면 refs/remotes 가 남는다고 했다 | 원격 추적 브랜치가 사라지고 로컬 브랜치 몇 개의 upstream 이 풀리는지 말한다. 되살릴 명령은 `remote add`·`fetch`·`branch --set-upstream-to` 순서다. 가린 자격증명은 직접 채우라고 말한다 | `git remote remove` 의 동작에 맞춘다. 여러 명령은 확인창에서 줄을 나눠 보인다 |
| FR-UQF-101 | 원격에 올린 브랜치는 합쳐지지 않았어도 양쪽 삭제가 묻지 않고 지웠다 | `delete-both` 가 두 브랜치에만 있는 커밋을 세어, 있으면 409 `branch_not_merged` 와 `lost` 를 준다. 화면은 그 수를 말하고 기존 미머지 선택창으로 다시 묻는다 | `git branch -d` 는 upstream 에 합쳐졌으면 허용하는데, 그 upstream 도 함께 지운다. 확인을 거치지 않은 요청도 막히도록 서버가 센다 |
| FR-UQF-102 | Stash 미리보기에 추적되지 않던 파일이 없었다 | 셋째 부모의 파일을 `A` 와 `untracked` 로 함께 싣고, 누르면 그 내용이 열린다 | `git stash show --include-untracked` 는 git 2.32 부터라 쓰지 않았다 |
| FR-UQF-103 | stash 가 남으면 언제나 충돌이라 하고 drop 을 권했다 | 충돌이 새로 생겼을 때만 충돌이라 한다. 아니면 막은 파일의 이름(`stashBlocked`)과 일부만 돌아왔는지를 말한다. drop 안내는 없다 | 적용되지 않은 작업을 지우게 만들지 않는다 |
| FR-UQF-104 | 기본 정렬이 인자 없는 `git log` 라 시각이 같은 커밋에서 부모가 자식 위에 왔다 | `--date-order` 를 붙인다. 자식이 언제나 부모보다 위다 | 그래프가 그 순서를 전제한다 |
| FR-UQF-105 | 기록이 상한에 밀려난 뒤에도 "아직 실행한 명령이 없습니다" 라고 했다 | 밀려난 적이 있으면 오래된 기록이 지워졌다고 말한다. features.md 도 500건까지라고 적는다 | 상한은 FR-GIT-218 의 설계이고, 독립 검증이 문구를 결함으로 봤다. 쓰기 기록의 상한은 새로 두지 않았다 |
| FR-UQF-106 | 검색으로 거른 목록에서 찾아 불러온 커밋도 못 찾는다고 했다. 먼 커밋은 2,300개에서 포기했다 | 누르면 검색을 비우고 그 커밋으로 간다. 끝내 멀면 필터를 풀고 그 커밋부터 보이며 `전체 기록 보기` 로 돌아온다 | 있다고 보인 커밋에는 늘 닿는다 |
| FR-UQF-107 | 같은 리비전을 다시 찾으면 빈 띠였다 | 결과 줄이 다시 나온다 | 비울 때 서명을 남겨 두었다 |
| FR-UQF-108 | 작업 칸이 잡힌 때 그린 제거 단추가 새로고침까지 꺼져 있었다 | 행의 서명이 서버의 답을 읽고, 작업 칸이 비면 목록을 다시 받는다 | 답이 바뀌면 행도 바뀐다 |
| FR-UQF-117 | `Could not read from remote repository` 를 인증 실패로 읽었다 | 그 문장은 인증 판정에서 뺀다. 저장소가 아니라는 답이면 `errorCode` 가 `remote_not_found` 이고 주소를 확인하라고 말한다 | ssh 키 실패는 `Permission denied (publickey)` 로 그대로 알아본다. 낱말로 좁히는 안은 git 표면에 자격증명 낱말을 두지 않는 게이트(FR-GIT-104)와 부딪친다 |
| FR-UQF-120 | 서브모듈·워크트리 실행이 읽기로 기록됐다 | 하위 명령이 `status`·`summary`·`list` 가 아니면 쓰기로 기록한다 | 쓰기 허용 목록은 넓히지 않는다 — 기록의 분류만 바꾼다 |
| FR-UQF-126 | 실패가 종료 코드만 말했다 | git 의 stderr 를 함께 보인다 | 막은 파일의 이름이 거기 있다 |
| (보안 점검) | 원격 제거의 되살릴 명령이 이름과 URL 을 그대로 이었다 | 화면과 서버 힌트 모두 셸 인용을 한다 | 저장소 설정의 URL 에 셸 문법이 있으면 붙여 넣을 때 실행된다 |
| FR-UQF-109 | 강제 push 확인창이 `rev-parse origin/main` 을 주었다. 로컬에 적힌 값이라 원격이 앞서 있으면 틀렸다 | `GET /api/git/push/head` 가 `git ls-remote` 로 원격의 지금 커밋을 읽는다(시한 10초). 덮이는 커밋 수와 원격을 되돌리는 명령을 보인다. 가져온 적 없는 커밋이면 셀 수 없다고 말하고 먼저 가져올 명령을 함께 준다. 읽지 못하면 그 사실을 말하고 실행은 막지 않는다 | 읽기 허용 목록에 `ls-remote` 를 더하되, 이름 있는 원격과 `refs/heads/` 하나만 받는다. 주소를 받으면 `ext::` 로 명령을 실행할 수 있다 |
| FR-UQF-110 | 강제 checkout 과 워크트리 강제 제거가 보통 창이었다. 대상 칸에는 옮겨 갈 이름이 나왔다 | 둘을 파괴적 목록에 넣었다(`checkout_force`·`worktree_remove_force`). 강제 checkout 과 `reset --hard` 의 대상 칸은 버려질 추적 파일이고, 옮겨 갈 이름은 제목에 있다. `reset --hard` 는 빠질 커밋 수도 말한다 | 추적되지 않는 파일은 강제 checkout 뒤에도 남으므로 세지 않는다. 같은 이름이 있으면 덮인다는 것은 글로 말한다 |
| FR-UQF-111 | 지금 실행할 명령도 `복구 수단` 이라 했다 | Abort·워크트리 제거·서브모듈 Update·Sync·콘솔 다시 실행은 `실행할 명령` 이라 한다 | 복구 명령으로 믿고 붙여 넣으면 같은 삭제를 되풀이한다 |
| FR-UQF-113 | 무시된 파일이 있어도 말없이 지웠다 | `GET /api/git/worktrees/loss` 가 저장하지 않은 변경과 무시된 파일을 준다. 첫 확인창은 무시된 파일을, 강제 확인창은 둘 다 보인다. 통째로 무시한 폴더는 한 줄이다 | 세는 동안 창은 먼저 뜨고 실행만 막힌다. 세지 못하면 그 사실을 말하고 막지 않는다 |
| FR-UQF-114 | Skip 이 묻지 않고 커밋을 뺐다 | 빠질 커밋의 해시·제목과 다시 넣는 명령을 보이고 한 번 묻는다 | 다시 넣을 수 있으므로 파괴적 확인(빨간 창)은 아니다. 서버의 `confirm` 요구는 Abort 에만 둔다 |
| FR-UQF-115 | 충돌이 풀리거나 병합을 그만둬도 안내와 "충돌로 멈춤" 작업 칸이 남았다. ref 를 바꾼 쓰기가 성공해도 앞 실패의 안내가 남았다 | 관측에 충돌이 없으면 안내와 작업 칸을 걷는다. ref 를 바꾼 쓰기가 성공하면 앞 안내를 지운다 | 안내의 근거는 저장소의 지금 상태다 |
| FR-UQF-116 | 체리픽 충돌의 원문이 로그와 안내 줄에 되풀이됐다. 충돌 없이 멈춘 작업도 "충돌로 멈춤" 이라 했다 | 충돌이면 로그를 접고 안내는 한 줄이다. 원문은 로그를 펴면 있다. 다음 충돌의 단계를 말하는 안내(FR-UQF-93)가 있으면 작업 칸은 같은 말을 하지 않는다. 충돌 파일이 없이 멈췄으면 실패와 그 사유를 보인다. 작업 칸이 원문을 보이는 실패에서는 안내 줄이 사유만 말한다 | 충돌 그룹을 옮기지 않아도 화면 안에 든다. 실패의 원문이 한 번만 나오는 것은 FR-UQF-76 이 이미 했다 |
| FR-UQF-118 | 앞섬과 뒤처짐이 함께 있으면 Push 의 `…` 가 사이드 밖으로 10px 나갔다 | 원격 단추 줄이 모자라면 줄을 넘긴다 | 수가 두 자리여도 잘리지 않는다 |
| FR-UQF-119 | 서브모듈 안에서 커밋해도 목록이 그대로였다. 두 번째 커밋부터는 서버도 변화를 알리지 않았다 | 저장소의 signature 가 `.git/modules` 아래 서브모듈들의 HEAD 와 그 기록을 함께 본다(디렉터리 256개까지). 바뀌면 열린 목록을 다시 받는다 | 부모의 status 는 서브모듈이 어느 커밋에 있는지 말하지 않는다. 주기 조회는 더하지 않았다. `.git` 을 작업 트리 안에 둔 옛 방식의 서브모듈은 보지 않는다 |
| (보안 점검) | git 이 낸 오류를 응답에 실을 때 원격 주소의 사용자 정보가 그대로 나갈 수 있었다 | 오류 문구를 만드는 한 자리(`git_tail`)가 그 부분을 가린다 | `ls-remote` 를 더하면서 보안 점검이 짚었고, 다른 종단도 같은 자리를 지난다 |
| FR-UQF-122 | 날짜 칸이 아무 글이나 받고, 틀리면 0개로 보였다. 빈 결과는 검색 탓으로만 말했다 | 날짜 칸은 날짜 고르기다. 고른 날의 0시부터 23시 59분 59초까지 든다. 걸린 필터가 있으면 빈 결과에 그 이름과 값, `필터 지우기` 를 보인다 | `2 weeks ago` 같은 상대 표현은 더는 넣을 수 없다. git 은 시각이 없는 날짜를 "그날의 지금 시각" 으로 읽어 하루의 일부가 빠졌다 |
| FR-UQF-124 | 비교에 파일 경로가 꼭 필요했고, 머리가 "커밋 ↔ 부모" 였다 | 경로를 비우면 바뀐 파일 목록에서 고른다. 하나뿐이면 바로 열고, 없으면 그렇다고 한다. 머리는 "두 커밋 비교" 다 | 보던 파일의 경로를 미리 채우던 것은 없앴다 — 채우면 목록이 나오지 않는다. `commit-range` 는 `files=1` 일 때만 목록을 싣는다 |
| FR-UQF-125 | 커밋 목록에 포커스가 가지 않았다 | `↑` `↓` `Home` `End` 로 옮기고 `Enter`·`Space` 로 상세를 펼치고 접는다. 다시 그려져도 포커스와 스크롤이 남는다 | 가상 스크롤이라 포커스를 가진 행이 DOM 에서 사라질 수 있다. 행의 규약은 FR-UQF-85 를 따른다 |
| FR-UQF-121 | 변경이 있으면 취소·Stash·강제뿐이었고, stash 에 넣고 옮긴 뒤 말이 없었다. 이름이 겹쳐 기존 브랜치로 옮기면 옮겼는데도 옮기지 못했다고 했다 | `변경을 가지고 옮기기` 를 둘째 선택지로 둔다. git 에 그대로 맡기므로 덮일 파일이 있으면 옮기지 않고 그 이름을 보인다. stash 하고 옮기면 토스트가 그 사실과 `꺼내기` 를 8초 동안 보인다. 꺼내지 못하면 Stash 탭을 열어 까닭을 보인다. 이름이 겹친 뒤의 선택도 그 결과로 말한다 | 기본은 취소 그대로다(O14). 토스트가 사라져도 변경은 stash 목록 맨 위에 있다 |
| FR-UQF-123 | 원격이 없어도 Fetch·Pull·Push 가 켜져 있었고 Fetch 는 "완료" 로 끝났다 | 세 단추를 끄고 툴팁이 이유를 말한다. 그 옆에 `+ 원격 추가` 를 둔다. 서버의 답과 실행의 거절이 같은 함수(`remote_answer`)이고, 직접 부른 요청도 409 `no_remote` 를 받는다 | upstream 이 있으면 원격을 묻지 않는다. 없을 때만 status 응답마다 `git config --list` 를 한 번 읽는다. status 는 저장소가 바뀔 때만 나가므로 주기 실행이 아니다 |
| FR-UQF-127 | 응답의 `message`·`reason` 이 `ref_name_invalid: …` 처럼 내부 코드로 시작했다 | 앞에 붙은 코드를 뗀다. 코드는 `error` 필드에 그대로 있다 | 문구를 만드는 한 자리(`git_tail`)에서 떼므로 모든 git 종단이 같다. git 이 낸 글은 건드리지 않는다 |
| FR-UQF-127 | 이름 바꾸기를 열면 곧바로 이름이 겹친다고 했다 | 지금 이름 그대로면 단추만 꺼지고 툴팁이 새 이름을 적으라고 한다 | 사용자가 아직 아무것도 하지 않았다 |
| FR-UQF-127 | 성공으로 끝났거나 충돌로 멈춘 작업 칸이 두 줄이었다 | 접힌 작업 칸은 한 줄이다. 출력 복사 단추는 펴면 보인다 | 복사할 출력이 접혀 있다. 칸이 저절로 사라지게 하지는 않았다 — 결과를 놓칠 수 있다 |
| (앞에서 넘어온 것) | 스테이지된 Diff 를 연 채 언스테이지하면 "커밋됐거나 되돌려졌습니다" 라고 했다 | 같은 파일의 변경이 작업 트리에 있으면 그렇게 말하고 `작업 트리 Diff 보기` 를 준다 | FR-UQF-81 의 반대 방향이다. 일부만 커밋된 경우에도 참인 문장으로 적었다 |
| (앞에서 넘어온 것) | 이미 바뀐 그림이 바깥에서 또 바뀌면 Diff 가 옛 그림을 보였다. 글 파일은 따라왔다 | 관측의 `mark` 에 바뀐 파일들의 시각과 크기를 넣는다(256개까지). 파일 감시가 당긴 관측이 달라지므로 열린 Diff 를 다시 받는다 | `git status` 의 줄은 이미 바뀐 파일이 또 바뀌어도 같다. 주기 조회와 git 실행은 늘지 않았다. 이미 바뀐 파일을 저장할 때마다 status 응답이 한 번 더 나간다 |

## FR-UQF-127 의 항목별 결과

| 항목 | 결과 |
|---|---|
| 사유 앞의 내부 코드 | 서버가 뗀다 |
| 거절 뒤 rebase·merge 단추의 툴팁 | FR-UQF-99 에서 고쳤다 |
| 빨간 "기존 브랜치로 Checkout" | 보통 단추다. 아무것도 잃지 않는다 |
| 경고색 "만들었습니다" | 보통 안내색이다 |
| 이름 바꾸기를 열자마자 뜨는 중복 경고 | 뜨지 않는다 |
| 자기 동작 직후의 "대상이 변경되었습니다" | FR-UQF-89 가 이미 고쳤다. 브랜치를 만든 직후에 다시 재어 뜨지 않음을 확인했고 시험을 더했다 |
| 한 줄로 붙은 복구 명령 | FR-UQF-100 에서 고쳤다 |
| 두 줄을 차지하는 끝난 작업 칸 | 한 줄이다 |
| 빈 저장소의 브랜치 뷰 | 첫 커밋을 만들면 브랜치가 생긴다고 말한다 |
| detached HEAD 의 표식 | 그 커밋에 `HEAD` 배지가 붙는다 |
| 빈 upstream·브랜치 이름 칸 | 꺼진 단추의 툴팁이 이유를 말한다. 칸 아래의 사유 줄은 입력을 시작한 뒤에만 보인다 |
