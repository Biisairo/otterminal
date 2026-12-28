# 착수 문서 — main 의 CI 실패 고치기와 마무리

- 씀: 2026-12-28, 명령 고정(TM-1)을 만든 세션
- 읽는 사람: 이 일을 잇는 다음 세션. 아래 착수 블록이 지시 전부다

## 착수 블록

사용자의 말(2026-12-28, 원문): "아 하지말자. ci 수정하고 마무리하자." — 하지 않는 것은 글로 보기(KB-1)다.

1. 읽는다: 이 문서 → [`FEATURE_DEV_RULES.md`](./FEATURE_DEV_RULES.md) 4·5절.
2. 상태를 확인한다: `git -C ~/personal/otterminal-uxqa/term status`(브랜치 `feat/term-pin-textview`), `otterctl todo list`.
3. main 에서 새 브랜치와 워크트리를 만든다. 예: `git -C ~/personal/otterminal worktree add ~/personal/otterminal-uxqa/ci -b fix/ci-uxqa main`. CI 수정은 TM-1 과 섞지 않는다.
4. 2절의 실패를 고친다. 순서는 Linux e2e 3건 → `verify` 11건 → Windows e2e 19건이다. Linux 의 셋 가운데 둘은 제품 결함일 수 있어 먼저 본다.
5. 실패마다 **시험이 틀렸는지 제품이 틀렸는지 먼저 가린다.** 시험을 건너뛰게 하는 것은 그 OS 에 없는 기능일 때만 하고, 까닭을 `test.skip` 에 적는다.
6. Windows 는 이 PC 에서 돌릴 수 없다. 확인하려면 브랜치를 GitHub 에 push 하고 `workflow_dispatch` 나 PR 로 CI 를 돌려야 한다. **push 허락은 아직 받지 않았다.** 두 번 물었으나 답이 없었다. 로컬에서 할 수 있는 것을 끝낸 뒤 한 번 묻는다.
7. CI 가 통과하면 사용자에게 보고하고, TM-1 과 CI 수정을 main 에 병합하고 push 할지 묻는다. **병합·push·운영 앱 빌드는 확인 뒤에만 한다.**

## 1. 지금 상태

- main 과 origin/main 은 `937bfaf24` 다. 지난 CI 통과(`719f8ee6f`) 뒤의 커밋 124개가 이 push 에서 처음 CI 를 돌았다.
- TM-1 은 `feat/term-pin-textview` 에 커밋했다(`b010b8d07` 스펙, `1493d994d` 구현). main 에 병합하지 않았다. 스펙은 [`COMMAND_PIN_SRS.md`](./COMMAND_PIN_SRS.md).
- KB-1 은 만들지 않는다.
- 운영 앱은 다시 빌드하지 않았다. 사용자가 "나중에" 라고 했다.
- 실패한 작업의 로그 전문: `~/personal/otterminal-uxqa/reports/ci-937bfaf24/`. 색 코드를 뺀 글이다. 실행 번호는 `verify` 52189456677, `e2e` 52189456558.

## 2. 실패 목록

"확인" 은 로그와 코드로 본 것이고, "추정" 은 아직 확인하지 않은 것이다.

### 2.1 Linux e2e — 3건

| 시험 | 증상 | 원인 |
|---|---|---|
| `uxqa-terminal.spec.ts:599` FR-UQF-43 백그라운드 작업 알림 뒤의 표식 | 재시도까지 두 번 모두 `toBe(true)` 가 `false` 로 실패. 어느 단정인지는 로그에서 확인한다 | 미확인. 제품 결함일 수 있다. 시험은 `[1] … done` 글을 기다리는데 Linux 의 셸은 다를 수 있다 |
| `uxqa-cli.spec.ts:203` FR-UQF-263 창을 만들지 못한 까닭 | 첫 시도: "브라우저가 결과를 답하지 않았습니다". 재시도: 종료 코드가 1 이 아니라 0 | 미확인. 제품 결함일 수 있다. 재시도의 결과가 다른 것은 앞 시도가 남긴 상태 때문일 수 있다 |
| `uqf-mobile-touch.spec.ts:209` FR-UQF-219 키바 이름표 | 여백이 7.96875 px 로 기준 8 px 에 못 미친다. Windows 에서도 실패 | 확인: 소수점 아래 픽셀 차이. 시험의 허용 오차나 배치의 반올림을 정한다 |

흔들림 1건: `git-uxqa-work.spec.ts:195` UQF-95. 재시도에서 통과했다.

### 2.2 `verify` 의 Windows 단위 시험 — 11건

| 시험 | 증상 | 원인 |
|---|---|---|
| `runtimebin` `behavior::detach_payloads` | `--cwd /w` 가 현재 폴더 아래의 `…\\w` 로 간다 | 확인: Windows 에서 `/w` 는 절대 경로가 아니다. 시험의 경로를 고친다 |
| `sandbox` `wire_uses_the_stored_shape` | `~/.ssh` 대신 `\\home\\u\\.ssh` | 추정: 시험의 홈 `/home/u` 가 구분자를 바꾸어 붙인 경로의 앞부분과 맞지 않는다. 실제 Windows 홈에서도 그런지 `config.rs` 의 `shrink_home` 을 본다. 그렇다면 제품 결함이다 |
| `git/write` `patch_lines_touch_only_picked_additions` · `patch_lines_keep_order_of_replaced_pairs` · `patch_lines_survive_missing_final_newline` | 되돌린 파일이 CRLF 다 | 추정: Windows Git 의 `core.autocrlf`. 다른 시험(`exec_count.rs:124`, `resolve.rs:146`)은 `false` 로 둔다 |
| `httpapi` `files::file_write_failure_is_500` · `golden_files::files_match_go_golden` | 500 이 아니라 403 | 확인: 폴더에 쓰면 Windows 는 권한 오류를 준다. 서버는 그것을 403 으로 답한다. 시험이 다른 실패를 만들거나 OS 마다 다른 기대를 둔다 |
| `httpapi` `fsapi::editor_add_answers_where_it_went` · `editor_add_expands_home` | `…\\proj` 와 `…/proj` | 확인: 시험이 `/` 로 이어 붙인 경로를 기대한다 |
| `httpapi` `headless::a_headless_tool_is_made_in_the_background` | `/tmp` 가 없거나 절대 경로가 아니라며 400 | 확인: 시험의 경로를 임시 폴더로 바꾼다 |
| `httpapi` `golden_5572::search_ignore_watch_zip_match_go_golden` | `box/link.txt` 를 지우다 NotFound | 추정: Windows 에서 심볼릭 링크를 만들지 않는데 지우기는 한다 |

### 2.3 Windows e2e — 19건

| 스펙 | 시험 | 살필 것 |
|---|---|---|
| `editor-uxqa-state` | UQF-51 · 52 · 54(둘) · 55 · 62 | 읽기·쓰기 권한과 심볼릭 링크. 추정: `chmod` 가 Windows 에서 듣지 않는다 |
| `editor-uxqa-explorer` | UQF-64 이름이 바뀐 루트(125줄) · 읽을 수 없는 하위 폴더(138줄) | 뒤의 것은 권한. 앞의 것은 미확인 |
| `git-uxqa-work:518` | UQF-82 실행 권한만 바뀐 변경 | 추정: Windows 에 실행 권한이 없다 |
| `popout-pane:531` | FR-UQF-187 | 확인: PowerShell 에 bash 의 `for` 문을 입력한다 |
| `uqf-agents-bg:28` | FR-UQF-161 | 미확인 |
| `uqf-agents-todo:81` | FR-UQF-169 | 미확인 |
| `uqf-settings-panels:23` | 샌드박스 마운트 | 미확인. 2.2 의 `sandbox` 와 같은 원인인지 본다 |
| `ux-fix-layout` | FR-UQF-10(271줄) · FR-UQF-17(566줄) | 미확인. 뒤의 것은 경로 구분자일 수 있다 |
| `git-remote:144` | R11 fetch·pull·push | 미확인 |
| `editor-external-change:116` | V-EXC-3 | 미확인 |
| `skill-contract:207` | msg 의 엔벨로프 | 미확인 |
| `uqf-mobile-touch:209` | FR-UQF-219 | 2.1 과 같다 |

흔들림: `todo-tab:65`, `editor-uxqa-explorer:112`, `ux-fix-layout:77`, `git-stash:119`, `view-scroll-restore:150`.

## 3. 이 PC 에서만 본 실패

`term-attach.spec.ts` 의 V-TMA-7 세 건이 이 PC 에서 실패한다. TM-1 을 넣기 전 바이너리에서도 똑같이 실패한다. `/api/cwd` 의 `actions['term.attach'].ok` 가 참이 되지 않는다. 같은 방법으로 복사한 node 는 `claude` 라는 이름으로 잘 돌았다. CI 의 실패 목록에는 없다. 시간이 남으면 원인을 본다.

## 4. 값을 치르고 배운 것

- e2e 바이너리는 빈 `rust/target` 에서 약 4분 걸린다. 한 번 만든 뒤 `OTTER_E2E_PREBUILT_BIN=<경로>` 로 다시 쓰면 스펙 하나가 20초 안팎이다. 웹 코드를 고치면 다시 빌드해야 한다.
- e2e 실행: `PATH` 앞에 `/private/tmp/otter-uxqa-fakebin`, `OTTER_E2E_RUN=/private/tmp/<새 폴더>`, `OTTER_E2E_KEEP_PEERS=1`, `E2E_PORT_BASE=60800`, `PW_WORKERS=4`. 설정의 리포터는 화면에 실패를 찍지 않으므로 `--reporter=list` 를 주고 출력을 파일로 받는다.
- 설정 화면을 열면 터미널이 문서에서 떨어진다. 터미널을 보는 단정은 설정을 닫은 뒤에 한다.
- 모바일은 창 폭이 아니라 표시 모드로 바뀐다. `sessionStorage` 의 `displayMode` 를 `mobile` 로 두고 다시 연다.
- `rust/` 밖에서 cargo 를 부르면 툴체인이 맞지 않는다. `rust/` 안에서 부르거나 `RUSTUP_TOOLCHAIN` 을 준다.
- `verify` 와 `e2e` 는 main 의 push, PR, `workflow_dispatch` 에서 돈다. 다른 브랜치는 push 만으로는 돌지 않는다. `gh workflow run <이름> --ref <브랜치>` 로 돌린다.
- `check-cross.sh` 는 Windows 대상의 컴파일을 이 PC 에서 본다. 시험을 돌리지는 않는다.

## 5. 이미 정한 것 — 다시 묻지 않는다

- KB-1(글로 보기)과 SF-1(닫은 탭 되돌리기)은 만들지 않는다.
- 명령 고정: 화면 맨 아랫줄 기준, 최대 3줄(모바일 1줄), 설정 기본 켬, TUI 제외.
- 부팅 JS 상한 1,151,500 B 는 올리지 않는다(D-UQF-5). 마지막 측정은 ko 1,142,985 B 다.

사용자에게 확인을 부탁한 것: Codex 와 fullscreen 을 끈 Claude Code 에서 고정 줄이 숨는지. 답은 아직 없다.

## 6. 변하지 않는 규약

- 주석을 새로 쓰지 않는다. TODO·미사용 import·`any`·하드코딩한 상수를 남기지 않는다.
- 커밋 메시지에 AI 서명을 넣지 않는다.
- 운영 서버(:58146·:58147, `~/.otterminal`)를 건드리지 않는다. 읽기 요청도 보내지 않는다. `pkill`·`killall` 금지.
- main 체크아웃에서 운영 이름으로 빌드하지 않는다.
- 다른 에이전트를 더 띄우는 것은 허락받지 않았다. 맥락이 차서 다음 세션으로 넘기는 것은 예외다.
- 자동 모드가 막은 명령은 우회하지 않는다.
- 끝나면 자기가 만든 워크트리와 브랜치를 정리할지 사용자에게 묻는다.
