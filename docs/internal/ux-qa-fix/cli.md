# 수정 요구사항 — CLI (cli)

> 상위 스펙: [`UX_QA_FIX_SRS.md`](../UX_QA_FIX_SRS.md). 발견의 절차·원인·검증: [`ux-qa-2026-12-27/`](../ux-qa-2026-12-27/)
> 상태: `대기` · `완료` · `완료(문서)` · `보류`(이유를 적는다)

| 요구사항 | 발견 | 심각도 | 없애야 할 현상 | 해야 할 동작 | 시험 | 상태 |
|---|---|---|---|---|---|---|
| FR-UQF-249 | F-cli-02 | S2 | detach --run --cwd 가 없는 폴더·상대 경로를 받으면 조용히 홈에서 명령을 돌린다 | headless 종단도 400 으로 거절하고, CLI 가 상대 경로를 절대 경로로 바꾼다 | Rust `httpapi` `a_headless_tool_needs_an_existing_absolute_folder`, `runtimebin` `detach_*`(상대 경로·거절 문구) | 완료 |
| FR-UQF-250 | F-terminal-11 (+F-a11y-conn-01, F-layout-17) | S2 | 서버를 정상 종료하거나 다시 시작하는 동안 연결됨 으로 보이고 친 글자가 사라진다 | 종료를 시작할 때 채널 WebSocket 을 먼저 닫는다. 컨테이너 정리는 그 뒤에 한다 | e2e `uxqa-cli`(느린 가짜 docker 로 서버를 다시 띄운다), Rust `httpapi` `stopping_the_server_closes_open_channels_at_once` | 완료 |
| FR-UQF-251 | F-cli-01 | S3 | `otterctl msg` 가 에이전트 없는 셸 탭에 가면 본문이 명령으로 실행된다 | 전경 프로세스가 셸이면 거절하고 send-input 을 안내한다 | e2e `uxqa-cli`(셸 안에서 띄운 bash), Rust `httpapi` `message_to_a_bare_shell_is_refused`, `toolhub` `prompt_needs_a_shell_in_the_foreground`, `daemon-ipc` `shell_probe_real_shell`(실제 셸), `toolclient` `at_prompt_reads_the_probe` | 완료 |
| FR-UQF-252 | F-cli-03 | S3 | list-workspace·who-am-i 의 현재 포커스(▶, focused)가 언제나 비어 있다 | 포커스를 브라우저 채널로 따로 보고받거나, ▶·focused 를 출력과 문서에서 뺀다 | e2e `uxqa-cli`(새 탭·클릭·분할·새 창·`focus`·브라우저 닫기), JS `focus-place`, Rust `hub` `focused_tab_is_the_place_of_the_browser_used_last`, `httpapi` `focus_place_rejects_bad_body` | 완료 |
| FR-UQF-253 | F-cli-04 | S3 | 없는 대상을 줘도 성공(exit 0)으로 끝나는 명령이 있다 | 생성·그룹·복귀 명령도 otterctl_post_result 로 보내고 브라우저가 결과를 돌려준다 | e2e `uxqa-cli`(네 명령), JS `remote-actions`, Rust `runtimebin` `order_commands`, `hub` `cmd_actions_derived_predicates` | 완료 |
| FR-UQF-254 | F-cli-06 | S3 | edit 는 열린 브라우저가 없어도 성공으로 끝나고, 사람에게 날것 JSON 을 보인다 | otterctl_delivery 로 판정하고 성공이면 한 줄로 알린다 | e2e `uxqa-cli`(브라우저가 있을 때와 없을 때), Rust `runtimebin` `edit_opens_files_only` | 완료 |
| FR-UQF-255 | F-cli-07 | S3 | download 가 없는 파일·--help·빈 인자를 모두 성공처럼 처리한다 | edit 처럼 도움말과 파일 확인을 넣고, 브라우저는 404 를 토스트로 알린다 | e2e `uxqa-cli`(서버에 없는 파일의 토스트와 있는 파일의 내려받기). CLI 쪽은 FR-UQF-25 의 시험이 이미 지킨다 | 완료 |
| FR-UQF-256 | F-cli-08 | S3 | 서버가 꺼져 있으면 저수준 연결 오류만 나온다 | refused 면 주소와 otterminal start 를 안내한다 | Rust `runtimebin` `a_stopped_server_tells_how_to_start_it`(닫힌 포트에 실제로 접속한다), `httpexit_golden`, `ctl/cli` `no_server_is_failure` | 완료 |
| FR-UQF-257 | F-cli-09 | S3 | 닫힌 탭의 uuid 를 주면 "uuid 만 허용" 이라고 답한다 | 없는 uuid 는 따로 알리고 list-workspace 를 안내한다 | e2e `uxqa-cli`(방금 닫은 탭), Rust `httpapi` `coordinate_or_unknown_location_is_rejected` | 완료 |
| FR-UQF-258 | F-cli-10 | S3 | new-tab --cwd 를 조용히 무시한다 | 명령마다 받지 않는 플래그를 거절한다(--force 처럼) | e2e `uxqa-cli`(탭 수가 그대로다), Rust `runtimebin` `layout_usage_errors_never_post` | 완료 |
| FR-UQF-259 | F-cli-11 | S3 | detach --list 로는 무엇이 도는지 알 수 없다 | 명령(또는 전경 이름)과 시작 시각을 보인다 | e2e `uxqa-cli`(`--run` 두 개와 탭에서 보낸 도구), Rust `httpapi` `the_background_list_tells_what_runs`·`records_apply_snapshot_replaces_mirror`, `runtimebin` 의 `detach` 시험 | 완료 |
| FR-UQF-260 | F-cli-12 | S3 | who-am-i 의 shellPid 가 0 이고 탭 이름이 list-workspace 와 다르다 | 두 명령이 같은 행 만들기를 쓰게 한다 | e2e `uxqa-cli`(두 명령의 값을 견준다), Rust `httpapi` `whoami_matches_the_list_row`, `workspace` `auto_name_rule` | 완료 |
| FR-UQF-261 | F-cli-14 | S3 | open-editor 는 없는 파일도 열어 깨진 탭을 남긴다 | 절대 경로와 존재를 먼저 보고, 편집기 문구를 번역하고 원인을 적는다 | e2e `uxqa-cli`(CLI 의 거절과 편집기의 문구), Rust `runtimebin` `open_editor_checks_the_file_first` | 완료 |
| FR-UQF-262 | F-cli-15 | S3 | split-h N 에 상한도 확인도 없다 | 최소 칸 크기로 상한을 정하고 넘으면 거절한다 | e2e `uxqa-cli`(보이는 칸과 다른 창의 칸), JS `remote-actions` | 완료 |
| FR-UQF-263 | F-layout-11 (+F-cli-05) | S3 | 샌드박스 창 만들기가 실패할 때 이유를 말하지 않는다 | 만들기 전에 런타임 상태를 확인해 그 사유를 돌려주고, 화면에는 만드는 중 표시를 둔다 | e2e `uxqa-cli`(없는 폴더, 곧바로 실패하는 docker, 멎은 docker), Rust `httpapi` `sandbox_window_is_denied_with_the_reason`, JS `remote-actions` | 완료 |
| FR-UQF-264 | F-cli-13 | S4 | --help 가 명령마다 다르게 동작한다 | 레이아웃 명령별 짧은 도움말을 두고 그룹·send 도 --help 를 먼저 본다 | Rust `runtimebin` `layout_usage_errors_never_post`(명령 25개의 `--help`·`-h`), `helper_scenarios_match_go` | 완료 |
| FR-UQF-265 | F-cli-16 | S4 | 오류 문구가 한국어·영어·코드·날것 JSON 으로 섞이고 일부는 틀린 말을 한다 | 오류 렌더러를 하나로 모으고 코드마다 한국어 문장과 다음 행동을 둔다 | e2e `uxqa-cli`(실제 서버의 거절 여섯), Rust `runtimebin` `a_refusal_is_one_line_with_the_reason`·`layout_usage_errors_never_post`·`httpexit_golden`, `httpapi` `input_failures` | 완료 |
| FR-UQF-266 | F-cli-17 | S4 | commands.md 가 실제와 다른 곳 | 문서와 도움말을 고친다 | | 대기 |
| FR-UQF-267 | F-cli-18 | S4 | 실행 중인 탭의 close-tab·close-window 는 닫히지 않았는데 ok 로 끝난다 | 응답에 needsConfirm 을 싣고 두 플래그를 안내한다 | e2e `uxqa-cli`(탭·창·지목 없는 탭), JS `remote-actions`, Rust `httpapi` `close_reports_that_it_waits_for_an_answer` | 완료 |

## 동작 변경 기록

| 요구사항 | 이전 동작 | 새 동작 | 이유 |
|---|---|---|---|
| FR-UQF-249 | `detach --run --cwd` 가 없는 폴더·상대 경로를 받으면 홈에서 명령을 돌렸다. 거절은 서버 본문의 JSON 이었다 | CLI 가 부른 폴더 기준의 절대 경로로 바꾼다. `POST /api/tools/headless` 는 절대 경로인 폴더가 아니면 400 `tool_cwd_missing` 이고 돌리지 않는다. `--cwd` 가 없으면 지금처럼 홈이다. `detach` 의 거절은 `detach: 까닭` 한 줄이다 | 명령이 엉뚱한 폴더에서 돌았다 |
| FR-UQF-251 | claude 가 아닌 탭에는 무엇이 돌든 글을 넣고 제출했다 | 셸이 전경이면(셸 안에서 띄운 셸도) 넣지 않고 409 로 거절하며 `send-input` 을 안내한다(종료 코드 1). 판정은 데몬이 `shellprobe` 의 `prompt` 로 답한다. 이 값을 주지 않는 옛 데몬과 Windows 에서는 셸에 자식이 없을 때만 거절한다. ssh·sudo 안의 셸은 가리지 못한다. 아는 에이전트만 받게 하면 이름을 모르는 에이전트로 가는 글까지 막혀 쓰지 않았다(D-PSM-10). claude 가 있던 탭은 지금처럼 `전달 보류` 다 | 글이 명령으로 실행됐고 보낸 쪽은 전달된 줄 알았다 |
| FR-UQF-250 | 종료 중에도 채널 WebSocket 이 프로세스가 끝날 때까지 열려 있었다. 컨테이너 정리가 느리면 그동안 `연결됨` 이고 친 글이 사라졌다 | 종료 신호를 받으면 채널을 먼저 닫는다. 화면은 곧바로 끊김을 알리고 친 글을 붙잡았다가 다시 붙으면 묻는다. 나머지 종료 순서(D-A-12)는 그대로다 | 서버가 떠나는 것을 화면이 알 수 없었다 |
| FR-UQF-253 | `new-window --group`·`rename-group`·`delete-group`·`detach --restore` 는 대상이 없어도 0 으로 끝났다. 그룹 이름 바꾸기와 지우기는 붙어 있는 브라우저가 모두 실행했다 | 브라우저가 결과를 답하고, 없는 대상이면 까닭과 1 이다. 돌려줄 것이 없는 처리기는 `rejected` 로 답한다. 판정은 `otterctl_delivery` 한 곳이 한다. 그룹의 두 명령은 `newGroup`·`move*` 처럼 지정한 브라우저 하나가 실행한다 | 스크립트가 실패를 알 수 없었다. 여럿이 실행하면 아직 그룹을 받지 못한 브라우저의 `not_found` 가 먼저 닿을 수 있다 |
| FR-UQF-262 | `split-h 99` 가 칸 98개를 만들었다. layout 이 만든 하한은 그려지지 않은 칸을 막지 않았고 CLI 는 `too_small` 을 받아도 0 으로 끝났다 | `too_small` 이면 까닭과 1 이다. 그려지지 않은 칸은 본문 영역(`#area`)의 크기로 센다 | 칸은 본문 영역보다 클 수 없으므로 다른 창의 칸에도 상한이 선다 |
| FR-UQF-263 | 원격으로 창·탭을 만들지 못하면 화면에 모달이 뜨고 CLI 는 3초 뒤 답이 없다고만 했다. 샌드박스는 런타임이 멎으면 20초가 넘게 아무 말이 없었다 | 까닭을 `error` 로 답하고 화면에는 토스트로 알린다. 문장은 화면의 문구 카탈로그(`err.<code>`)에서 온다 — 서버 본문은 영어로 둔다(FR-B-8). `new-window --sandbox` 는 서버가 브라우저에 보내기 전에 런타임(상한 3초)과 프로파일 이름을 본다. 만드는 동안 `샌드박스 창을 만드는 중…` 을 보인다. 런타임이 답하는데 컨테이너를 만드는 데 3초가 넘으면 CLI 는 지금처럼 `timedOut` 이다 | 브라우저의 답은 3초 안에 와야 해서 확인을 브라우저 뒤에 두면 까닭이 닿지 않는다 |
| FR-UQF-267 | 확인창이 떴는데 `close-tab`·`close-window` 가 0 으로 끝났다. `--at` 없는 `close-tab --force` 는 `--force` 를 무시하고 확인창을 띄웠다 | 확인창을 띄우는 순간 `needsConfirm` 으로 답하고 CLI 는 두 플래그를 안내하며 1 로 끝난다. 확인창은 그대로 뜬다(D-M9-4). `--at` 없는 `close-tab` 도 두 플래그를 따른다. 닫기 명령은 닫힌 뒤에 끝난다 | 닫히지 않았는데 닫힌 줄 알았다. 안내한 플래그가 듣지 않으면 안내가 틀린다 |
| FR-UQF-254 | `edit` 는 응답 JSON 을 찍고 브라우저가 없어도 0 으로 끝났다 | 보냈으면 `편집기 탭으로 엽니다: <경로>` 한 줄, 브라우저가 없으면 까닭과 1 이다. 폴더는 폴더라고 알리고, 파일을 둘 이상 주면 2 다 | 열리지 않았는데 열린 줄 알았다 |
| FR-UQF-256 | 연결 거부를 `Get "http://…": dial tcp …` 로 찍었다 | `서버가 돌고 있지 않습니다 (주소) — otterminal start 로 켜세요`. 문장은 요청을 보내는 한 자리(`http.rs`)가 만들어 모든 명령과 채팅 MCP 가 같다. 시간 초과 같은 다른 연결 오류는 그대로다. `open-url` 은 지금처럼 이 컴퓨터에서 연다(FR-VUO-4). `otterminal health` 도 켜는 법을 적는다 | 가장 흔한 실패인데 할 일을 알 수 없었다 |
| FR-UQF-257 | 없는 uuid 를 "uuid 만 허용" 으로 거절했다 | 모양이 uuid 이면 `그 uuid 의 탭이 없습니다` 와 `otterctl list-workspace` 를 답한다. 상태 400 과 좌표·라벨의 거절은 그대로다. 살아 있는 toolId 도 탭의 uuid 가 아니므로 같은 답이다 | 맞게 넣은 사람이 형식을 의심했다 |
| FR-UQF-265 | 거절을 다섯 렌더러가 저마다 찍었다(날것 JSON, `… returned status N`, `코드: 문장`, 평문). 인자 오류는 영어였다 | `print_refusal` 하나가 `명령: 까닭` 한 줄로 찍는다. 간선·Todo 의 코드는 한국어 문장과 다음 행동으로 바꾸고 코드를 괄호에 남긴다. `stale_item` 은 지금 목록을 함께 내야 해 JSON 그대로다. 인자 오류도 한국어이며 레이아웃 명령에도 명령 이름이 앞에 붙는다 | 같은 실패를 여러 꼴로 말했다 |
| FR-UQF-265 | 받지 않는 위치 인자, 공백뿐인 이름, 1 보다 작은 `--index`, `notify` 의 모르는 플래그, `todo` 의 없는 상태 값을 CLI 가 거르지 않았다 | 서버에 보내지 않고 까닭과 2 로 끝난다. `new-tab --index` 가 탭 수보다 크면 지금처럼 끝에 만든다 | `close-tab <uuid>` 는 준 탭이 아니라 포커스 탭을 닫았다 |
| FR-UQF-265 | `msg` 의 본문 길이가 바이트 수였다. 상한을 넘은 본문은 상한이 얼마인지 말하지 않았다. 없는 id 의 거절이 없는 명령 이름(`list_workspace`)을 적었다. 탭 밖의 `who-am-i` 는 할 일을 말하지 않았다 | 글자 수를 적는다. 상한을 바이트로 적는다. `otterctl list-workspace` 를 적는다. 탭 안에서 부르라고 적는다 | 문구가 틀렸거나 다음 할 일이 빠졌다 |
| FR-UQF-255 | 터미널이 청한 내려받기의 파일이 서버에 없어도 화면은 `내려받는 중…` 만 보였다 | 받기 전에 `/api/file/probe` 로 묻고 404 면 오류 토스트를 보인다. CLI 가 경로를 먼저 확인하므로(FR-UQF-25) 남는 경우는 샌드박스·ssh 처럼 명령과 서버의 파일이 다른 때다. 폴더(404 가 아니다)는 지금처럼 받는다 | 받아지는 줄 알고 기다렸다 |
| FR-UQF-258 | 레이아웃 명령이 모든 플래그를 받고 쓰지 않는 것은 버렸다 | 플래그마다 받는 명령을 정해 두고, 아니면 `new-tab: --cwd 는 new-window 에만 쓴다` 처럼 알리며 2 로 끝난다. `new-window` 의 `--at` 도 거절한다. `--at`·`-n` 은 나머지 레이아웃 명령이 모두 받는다 | 다른 폴더에서 도는 줄 알았다 |
| FR-UQF-261 | `open-editor` 는 경로를 보지 않았다. 편집기는 영어 문구와 경로만 보였다 | `edit` 과 같은 함수(`openable`)로 확인한다. 상대 경로는 `edit` 처럼 부른 폴더 기준의 절대 경로로 바꾼다. 편집기는 `파일을 열지 못했습니다 — 까닭` 을 적는다 | 깨진 탭이 남고 까닭이 없었다 |
| FR-UQF-264 | 레이아웃 명령의 `--help` 는 전체 도움말이었다. 그룹 명령은 2 로 끝났고 `send --help` 는 서버로 갔으며 `statusline --help` 는 출력이 없었다 | 모두 자기 도움말을 stdout 에 쓰고 0 이다. 모르는 명령에 `--help` 를 주면 지금처럼 전체 도움말이다. `bogus --force` 는 플래그가 아니라 명령을 모른다고 알린다 | "상세는 <서브커맨드> --help" 라는 안내가 맞지 않았다 |
| FR-UQF-252 | `▶`·`focused` 를 저장된 `activeWindow`·`focusedPane` 으로 정했다. 두 값은 저장하지 않으므로 언제나 비어 있었다 | 브라우저가 보고 있는 탭이 바뀔 때마다 `POST /api/focus/place` 로 알리고 `/api/state` 가 `focusedTab` 으로 싣는다. 브라우저가 여럿이면 마지막으로 포커스를 받은 쪽이고, 연 브라우저가 없으면 `▶` 가 없다. 워크스페이스에는 지금처럼 저장하지 않는다(FR-FR3-4) | 표시를 빼는 안은 JSON 의 키, 출력 형식, 에이전트 안내문의 약속을 함께 없애고 고칠 곳도 적지 않다. 포커스를 받는 자리(`FocusRegistry`)가 이미 있어 거기에 탭을 더했다 |
| FR-UQF-259 | `detach --list` 가 id·이름(`Shell`)·폴더만 보였다 | `command="…"` 와 `since="…"` 를 더한다. `--run` 으로 만든 도구는 그 명령, 탭에서 보낸 도구는 전경 프로그램의 이름이다. 명령은 데몬의 도구 기록(`command`)에 두어 서버를 다시 띄워도 남고 디스크에는 쓰지 않는다. 이 기록을 모르는 옛 데몬에서는 서버를 다시 띄우면 전경 이름으로 돌아간다 | 같은 이름의 줄에서 되살릴 것을 고를 수 없었다. 전경 이름만으로는 `sleep 101` 과 `sleep 102` 를 가리지 못한다 |
| FR-UQF-260 | `who-am-i` 의 `shellPid` 가 0 이고 탭 이름이 저장된 이름이었다 | `shellPid` 는 도구 목록의 값, 이름은 목록과 같은 규칙(`workspace::tab_display_name`)이다 | 같은 줄이라고 적힌 두 출력이 달랐다 |
