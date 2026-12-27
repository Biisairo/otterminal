# 부록 — CLI (cli)

> 본문: [`UX_QA_FULL_AUDIT_2026-12-27.md`](../UX_QA_FULL_AUDIT_2026-12-27.md). 결과 JSON 에서 만든 문서다.
> 근거로 적힌 `/private/tmp/otter-qa` 경로는 임시 폴더라 재부팅하면 사라질 수 있다.

## 1. 요약

- 실행한 동작 169개 — 좋음 113 · 보통 36 · 나쁨 20
- 종류 — 정상 113 · UX 34 · 오류 22
- 발견 18건

### 좋은 경험

- read-screen --last-command 가 종료 코드·걸린 시간·잘림 여부를 출력과 함께 준다
- wait 시간 초과가 exit 4 이고 "실패가 아니라 체크포인트" 라고 다음 행동까지 말한다
- 라벨(W1.P1.T1)을 거절할 때 왜 위험한지와 uuid 를 얻는 곳을 알려 준다
- 생성 명령이 새 창·칸·탭의 uuid 를 수십 ms 안에 돌려준다. 브라우저가 둘이어도 창은 하나만 생긴다
- send-input 이 한글·이모지·여러 줄·60KB 입력을 그대로 넣고, 엔터를 쳤는지 출력에 적는다
- 인자 오류(2)·실패(1)·시간 초과(4)의 종료 코드가 대체로 나뉘어 있다
- todo 의 stale_item 이 지금 목록을 함께 줘 바로 다시 고칠 수 있다
- 서버를 다시 띄워도 셸과 돌던 명령이 그대로 살아 있다

## 2. 발견

### F-cli-02 · S2 · 오류

**detach --run --cwd 가 없는 폴더·상대 경로를 받으면 조용히 홈에서 명령을 돌린다**

- **절차:** (1) detach --run "pwd > out" --cwd /…/typo (2) out 을 읽는다
- **기대:** 폴더가 없다고 알리고 돌리지 않는다. 상대 경로는 부른 폴더 기준이다
- **실제:** 두 경우 모두 홈(user-home)에서 실행됐고 exit 0, 경고 없음. --cwd 가 없을 때도 부른 폴더가 아니라 홈이다
- **영향:** 경로를 잘못 쓰면 지우거나 만드는 명령이 엉뚱한 폴더에서 돈다
- **재현:** 없는 폴더 3/3, 상대 경로 1/1
- **원인:** headless.rs create_headless_tool 이 cwd 를 확인하지 않고 넘기고, toolhub/src/env.rs:142 가 폴더가 아니면 버린다. 새 창 경로에는 확인이 있다(tools_api.rs:268)
- **고칠 방향:** headless 종단도 400 으로 거절하고, CLI 가 상대 경로를 절대 경로로 바꾼다
- **독립 검증:** 확인 (없는 폴더 3/3, 상대 경로 3/3, 대조(있는 절대 경로) 3/3 정상). 없는 폴더와 상대 경로는 모두 user-home 에서 돌았고 rc=0, 경고가 없다. 있는 절대 경로는 그 폴더에서 돌았다. --cwd 생략도 3/3 홈이다. new-window 는 같은 잘못에 "cwd is not a directory" 확인창과 rc=1 을 냈다(1회) **정정·조건:** 의도로 볼 문서를 찾지 못했다. 결정 D-A-7 은 "없는 --cwd 는 400" 이지만 검사 자리를 apiToolsCreate 로만 정해 headless 가 빠졌다. 상대 경로를 절대 경로로 바꾸거나 거절한다는 안내도 detach 도움말에 없다. --cwd 생략 때 홈인 것은 새 창의 규칙과 같아 결함으로 세지 않는다

![F-cli-02](./F-cli-02-1.png)
![F-cli-02](./F-cli-02-2.png)

### F-cli-01 · S3 · UX

**otterctl msg 가 에이전트 없는 bash 탭에 가면 본문이 셸 명령으로 실행된다**

- **절차:** (1) bash 가 도는 탭을 만든다 (2) otterctl msg --to &lt;uuid> "touch /…/ran1"
- **기대:** 에이전트가 없으면 보내지 않거나 경고한다
- **실제:** 엔벨로프 세 줄이 입력되고 가운데 본문 줄이 실행돼 파일이 생겼다. 보낸 쪽은 "에이전트 메시지 전송 완료", exit 0. zsh 에서는 첫 줄의 bad pattern 으로 멈춰 실행되지 않았다
- **영향:** 에이전트가 끝나 셸로 돌아온 탭에 말을 걸면 글이 명령으로 돌 수 있고, 보낸 쪽은 전달된 줄 안다
- **재현:** bash 2/2, zsh 0/1
- **원인:** 설계상 전제다: 도움말이 "수신 도구가 에이전트를 실행 중일 때만 의미가 있다 — 일반 쉘에는 send-input" 이라고 적는다(helptext.rs:425). 서버가 이 전제를 확인하지 않는 것으로 보인다(추정)
- **고칠 방향:** 전경 프로세스가 셸이면 거절하고 send-input 을 안내한다
- **독립 검증:** 부분 확인 (bash 3/3 실행됨, zsh 0/3, claude 훅이 온 적 있는 bash 탭 0/6) — 심각도 S2 → S3. 에이전트가 돈 적 없는 bash 탭에서는 봉투 세 줄이 차례로 실행돼 파일이 생겼고, 보낸 쪽은 "에이전트 메시지 전송 완료", rc=0 이었다. 평범한 문장은 "결제: command not found" 로 끝났다. zsh 는 "bad pattern" 으로 줄 전체가 멈췄다. claude 활동 보고가 한 번이라도 온 탭은 세션이 끝난 뒤에도 붙여넣지 않고 "전달 보류" 를 알렸다 **정정·조건:** S2→S3. 첫째, 셸에 넣고 제출하는 것은 AGENT_MSG_REWAKE_SRS D-AMW-3 의 결정이고 도움말도 일반 셸에는 send-input 을 쓰라고 적는다. 둘째, 적힌 영향 "에이전트가 끝나 셸로 돌아온 탭" 은 claude 에는 맞지 않는다(보류된다). codex·omp 가 끝난 탭은 코드로 보면 실행되지만 돌려 보지 않았다. 셋째, 기본 셸 zsh 에서는 실행되지 않고, 본문이 명령 꼴일 때만 해롭다. 남는 문제는 셸에 넣고도 "에이전트 메시지 전송 완료" 라고 말하는 것이다. claude 수명은 실제 claude 가 아니라 훅으로 만들었다

### F-cli-03 · S3 · 오류

**list-workspace·who-am-i 의 현재 포커스(▶, focused)가 언제나 비어 있다**

- **절차:** (1) 칸을 클릭한다 (2) otterctl list-workspace --json
- **기대:** 포커스된 탭이 ▶ / focused:true
- **실제:** 클릭·focus·tab-next·창 이동 뒤에도 모든 행이 false
- **영향:** 문서가 약속한 "사용자가 지금 보는 탭" 을 스크립트와 에이전트가 알 수 없다
- **재현:** 세 스크립트의 모든 조회
- **원인:** web/js/core/ws-save-controller.js 의 wsSaveBody 가 activeWindow·focusedPane 을 저장에서 빼는데(REFACTOR3_FE_REST3_SRS FR-FR3-4 의 결정) runtimebin/src/otterctl/rows.rs:257 은 그 값으로 판정한다
- **고칠 방향:** 포커스를 브라우저 채널로 따로 보고받거나, ▶·focused 를 출력과 문서에서 뺀다

### F-cli-04 · S3 · 오류

**없는 대상을 줘도 성공(exit 0)으로 끝나는 명령이 있다**

- **절차:** (1) otterctl new-window --group nope (2) otterctl rename-group --at no-such-group x (3) otterctl delete-group --at no-such-group (4) detach --restore no-such-tool
- **기대:** 못 찾았다고 알리고 exit 1
- **실제:** 네 명령 모두 exit 0, stderr 없음. new-window 만 본문에 error:"not_found" 가 있고 창은 생기지 않는다
- **영향:** 스크립트가 실패를 알 수 없다. 같은 오류를 move-* 는 exit 1 로 알린다
- **재현:** 명령마다 3/3 이상 (new-window·rename-group·restore), delete-group 3/3
- **원인:** order.rs 가 rename·delete 를 otterctl_post 로 보내 error 를 보지 않고, layout-groups.js:263-264 가 결과를 돌려주지 않는다. mod.rs 의 new-window 도 otterctl_post 다
- **고칠 방향:** 생성·그룹·복귀 명령도 otterctl_post_result 로 보내고 브라우저가 결과를 돌려준다

### F-cli-05 · S3 · 오류

**새 창 만들기가 실패하면 CLI 는 이유를 모르고 브라우저에는 모달이 쌓인다**

> 같은 현상의 대표 발견: F-layout-11

- **절차:** (1) otterctl new-window --cwd /no/such/dir
- **기대:** CLI 가 바로 "폴더가 없다" 고 알린다
- **실제:** 3.0초 뒤 "브라우저가 결과를 답하지 않았습니다". 이유 "cwd is not a directory: /no/such/dir" 는 브라우저 모달에만 뜬다. 세 번 실패하면 모달 셋이 겹쳐 화면이 거의 검어진다
- **영향:** 스크립트를 돌린 쪽은 원인을 못 찾고, 화면을 보던 사람은 하지 않은 일의 모달에 막힌다
- **재현:** 없는 폴더 2/2, 상대 경로 1/1, 모르는 샌드박스 1/1
- **원인:** 원격 명령의 실패가 결과로 돌아가지 않는다(추정)
- **고칠 방향:** 실패도 error 로 돌려주고, 원격 명령의 실패는 모달 대신 토스트로 보인다

### F-cli-06 · S3 · 오류

**edit 는 열린 브라우저가 없어도 성공으로 끝나고, 사람에게 날것 JSON 을 보인다**

- **절차:** (1) 브라우저를 모두 닫는다 (2) edit 파일.txt
- **기대:** "구독 중인 브라우저가 없습니다", exit 1
- **실제:** {"delivered":0,"ok":true} 와 exit 0. 성공했을 때도 같은 JSON 이 찍힌다
- **영향:** 아무것도 열리지 않았는데 이유를 알 수 없다
- **재현:** 3/3
- **원인:** runtimebin/src/edit.rs run_edit 가 otterctl_delivery 를 부르지 않는다(otterctl·detach 는 부른다)
- **고칠 방향:** otterctl_delivery 로 판정하고 성공이면 한 줄로 알린다

### F-cli-07 · S3 · 오류

**download 가 없는 파일·--help·빈 인자를 모두 성공처럼 처리한다**

- **절차:** (1) download /no/such/file (2) download --help (3) download
- **기대:** 셸에서 바로 오류나 도움말
- **실제:** 셸은 셋 다 exit 0·무출력. 브라우저는 "↓ /no/such/file 내려받는 중…" 만 보이고 다운로드는 canceled 로 끝난다. 실패 알림이 없다
- **영향:** 오타를 내면 받아지는 중이라고 믿고 기다린다. 도움말을 볼 방법이 없다
- **재현:** 없는 파일 2/2, --help 2/2, 빈 인자 2/2
- **원인:** runtimebin/src/download.rs 가 -h 와 파일 존재를 보지 않는다
- **고칠 방향:** edit 처럼 도움말과 파일 확인을 넣고, 브라우저는 404 를 토스트로 알린다
- **독립 검증:** 확인 (없는 파일 2/2, --help 2/2, 빈 인자 2/2). 셋 다 rc=0, 셸 출력 없음. 토스트는 "↓ … 내려받는 중…" 뿐이고 다운로드는 canceled. 4초쯤 뒤에는 토스트가 사라지고 실패 알림은 없다. --help 는 "&lt;현재 폴더>/--help" 를 받으려 한다. 있는 파일은 정상이다 **정정·조건:** 경로 정정: 원인 파일은 rust/crates/helper/runtimebin/src/download.rs. 헤드리스에서 봤다. 실제 크롬은 다운로드 목록에 실패를 따로 보일 수 있다(확인하지 않음). 증거 그림은 토스트가 사라진 뒤의 화면이다. 토스트 문구는 스크립트로 읽었다

### F-cli-08 · S3 · UX

**서버가 꺼져 있으면 저수준 연결 오류만 나온다**

- **절차:** (1) 서버를 끈다 (2) otterctl list-workspace
- **기대:** "서버가 돌고 있지 않습니다 — otterminal start"
- **실제:** otterctl: Get "http://127.0.0.1:61300/api/state": dial tcp 127.0.0.1:61300: connect: connection refused
- **영향:** 무엇을 해야 하는지 알 수 없다. 가장 흔한 실패인데 가장 불친절하다
- **재현:** 17개 명령 1회씩, 모두 같음
- **원인:** runtimebin/src/http.rs http_exit 가 오류를 그대로 찍는다. HttpOut.refused 로 이미 구분할 수 있다
- **고칠 방향:** refused 면 주소와 otterminal start 를 안내한다

### F-cli-09 · S3 · 오류

**닫힌 탭의 uuid 를 주면 "uuid 만 허용" 이라고 답한다**

- **절차:** (1) 탭을 닫는다 (2) otterctl close-tab --at &lt;그 uuid>
- **기대:** "그 uuid 의 탭이 없습니다"
- **실제:** location 은 list-workspace 의 uuid 만 허용 (좌표/라벨/toolId 거부): "44b426b3-…"
- **영향:** 올바른 uuid 를 넣은 사람이 형식을 의심하며 헤맨다
- **재현:** 4/4 (focus·rename-tab·open-editor 는 없는 uuid, close-tab 은 방금 닫은 uuid)
- **원인:** webserver/httpapi/src/commands.rs:70 이 형식 오류와 없는 uuid 를 같은 문구로 답한다
- **고칠 방향:** 없는 uuid 는 따로 알리고 list-workspace 를 안내한다

### F-cli-10 · S3 · 오류

**new-tab --cwd 를 조용히 무시한다**

- **절차:** (1) otterctl new-tab --cwd /tmp
- **기대:** 적용하거나 "new-window 전용" 이라고 거절
- **실제:** exit 0, 탭은 포커스 칸의 폴더에서 뜬다
- **영향:** 다른 폴더에서 돌고 있다고 믿게 된다
- **재현:** 3/3 (폴더 확인은 1회)
- **원인:** mod.rs parse_otterctl_flags 가 모든 레이아웃 명령에 --cwd 를 받는다. 도움말은 new-window 전용이라고 적는다
- **고칠 방향:** 명령마다 받지 않는 플래그를 거절한다(--force 처럼)

### F-cli-11 · S3 · UX

**detach --list 로는 무엇이 도는지 알 수 없다**

- **절차:** (1) detach --run "sleep 101" 등을 여럿 돌린다 (2) detach --list
- **기대:** 명령이나 전경 프로세스 이름
- **실제:** 모든 줄이 name="Shell" 이고 폴더도 같다. toolId 만 다르다
- **영향:** 되살릴 것을 고를 수 없다
- **재현:** 4/4
- **원인:** 목록이 명령을 싣지 않는다. detach.rs 는 받은 since 도 버린다
- **고칠 방향:** 명령(또는 전경 이름)과 시작 시각을 보인다

### F-cli-12 · S3 · 오류

**who-am-i 의 shellPid 가 0 이고 탭 이름이 list-workspace 와 다르다**

- **절차:** (1) 탭 안에서 otterctl who-am-i (2) otterctl list-workspace 와 견준다
- **기대:** "같은 표준 라인" 이므로 같은 값
- **실제:** shellPid 0 대 92418, tab "Shell" 대 "~"
- **영향:** pid 나 이름을 쓰는 스크립트가 틀린 값을 받는다
- **재현:** pid 3/3, 이름 2/3(직접 지은 이름은 같음)
- **원인:** whoami.rs 의 toolId 경로가 shell_pid 를 채우지 않고 e.tab_name 을 그대로 쓴다. 목록은 tab_display_name 을 쓴다
- **고칠 방향:** 두 명령이 같은 행 만들기를 쓰게 한다

### F-cli-14 · S3 · 오류

**open-editor 는 없는 파일도 열어 깨진 탭을 남긴다**

- **절차:** (1) otterctl open-editor --at &lt;uuid> /no/such/file.txt
- **기대:** edit 처럼 파일 없음, exit 1
- **실제:** exit 0. 편집기에 영어 "Failed to load editor" 와 경로만 있는 탭이 남고, 원인(404·400)은 없다
- **영향:** 스크립트는 성공으로 알고 사용자는 깨진 탭을 치워야 한다
- **재현:** 2/2 (없는 절대 경로 1, 상대 경로 1)
- **원인:** toolio.rs run_otterctl_open_editor 가 경로를 확인하지 않는다
- **고칠 방향:** 절대 경로와 존재를 먼저 보고, 편집기 문구를 번역하고 원인을 적는다

### F-cli-15 · S3 · UX

**split-h N 에 상한도 확인도 없다**

- **절차:** (1) otterctl split-h 99
- **기대:** 화면에 들어가지 않는 수는 거절
- **실제:** 0.8초에 칸 98개와 셸 98개가 생겼다
- **영향:** 오타 하나로 창을 못 쓰게 되고 되돌리는 명령이 없다
- **재현:** 1/1
- **원인:** mod.rs run_otterctl_split 은 2 이상인지만 본다
- **고칠 방향:** 최소 칸 크기로 상한을 정하고 넘으면 거절한다

### F-cli-13 · S4 · 오류

**--help 가 명령마다 다르게 동작한다**

- **절차:** (1) otterctl new-group --help (2) otterctl send --help (3) otterctl split-h --help
- **기대:** 각 명령의 짧은 도움말, exit 0
- **실제:** 그룹 명령 셋은 usage 와 exit 2, send 는 서버로 보내 "unknown action: --help", statusline 은 무출력, 레이아웃 명령 17개는 5,562자 전체 도움말
- **영향:** "상세는 &lt;서브커맨드> --help" 라는 안내가 맞지 않고, 필요한 줄을 긴 글에서 찾아야 한다
- **재현:** 1/1 (결정적 출력)
- **원인:** order.rs run_otterctl_group 의 ArgSpec 에 rest_help 가 없다(send-input 에는 있다). mod.rs 는 레이아웃 명령에 OTTERCTL_HELP 를 낸다
- **고칠 방향:** 레이아웃 명령별 짧은 도움말을 두고 그룹·send 도 --help 를 먼저 본다

### F-cli-16 · S4 · UX

**오류 문구가 한국어·영어·코드·날것 JSON 으로 섞이고 일부는 틀린 말을 한다**

- **절차:** (1) otterctl new-tab --index x (2) otterctl todo edit &lt;id> --rev 2 --state nope (3) otterctl msg --to &lt;uuid> 안녕 (4) otterctl edge invite
- **기대:** 한 형식의 한국어 문장과 다음에 할 일
- **실제:** "unknown argument: --index"(값이 틀린 것) · {"error":"잘못된 JSON"}(상태 값이 틀린 것) · "본문 6 자"(실제 2자) · "node port is not listening" · "name_too_long: max 64" · "moveTab 실패: at_edge" · 없는 명령 이름 list_workspace · 폴더를 "파일 없음" · 공백 이름 허용 · 남는 인자 무시
- **영향:** 원인을 잘못 짚게 하고 제품이 덜 다듬어져 보인다
- **재현:** 문구마다 1회 이상(결정적 출력)
- **원인:** mod.rs:351 이 ArgError::Invalid 의 설명을 버린다. todo·session 은 raw_refusal 로 본문을 그대로 찍는다(추정)
- **고칠 방향:** 오류 렌더러를 하나로 모으고 코드마다 한국어 문장과 다음 행동을 둔다

### F-cli-17 · S4 · 문서 불일치

**commands.md 가 실제와 다른 곳**

- **절차:** (1) 문서와 실행 결과를 견준다
- **기대:** 문서와 같다
- **실제:** ① 브라우저가 없으면 timedOut:true 라고 하지만 실제는 false 다 ② new-window 의 --cwd 가 표에 없다 ③ 허용 action 목록에 openUrl 이 없는데 서버는 받는다 ④ otterctl --help 에 account 와 statusline 이 없다 ⑤ ▶ 설명은 F-cli-03 때문에 맞지 않는다
- **영향:** 스크립트 작성자가 잘못된 조건을 쓴다
- **재현:** 1/1
- **원인:** 문서가 따라가지 못했다
- **고칠 방향:** 문서와 도움말을 고친다

### F-cli-18 · S4 · UX

**실행 중인 탭의 close-tab·close-window 는 닫히지 않았는데 ok 로 끝난다**

- **절차:** (1) sleep 이 도는 탭에 otterctl close-tab --at &lt;uuid>
- **기대:** 확인이 필요하다고 알린다
- **실제:** 브라우저에 확인창이 뜨고 CLI 는 ok:true, exit 0. 탭은 그대로다
- **영향:** 스크립트는 닫힌 줄 알고 화면을 보던 사람은 갑자기 확인창을 만난다
- **재현:** 2/2 (탭 1, 창 1)
- **원인:** 문서와 결정 D-M9-4 대로다: 답은 --force·--background 로 미리 준다
- **고칠 방향:** 응답에 needsConfirm 을 싣고 두 플래그를 안내한다

## 3. 실행한 동작 전부

| ID | 동작 | 기대 | 실제 | 판정 | 종류 | 발견 |
|---|---|---|---|---|---|---|
| cli-001 | otterminal 17개 액션의 --help | 모두 도움말과 exit 0 | 17개 모두 stdout 에 한국어 사용법, exit 0, stderr 비어 있음 | 좋음 | 정상 | — |
| cli-002 | otterminal (인자 없음)·help·-h | 전체 도움말 | 같은 도움말, exit 0 | 좋음 | 정상 | — |
| cli-003 | otterminal bogus | 모르는 액션임을 알리고 exit≠0 | "알 수 없는 액션: bogus" + 전체 도움말을 stderr 로, exit 2 | 좋음 | 정상 | — |
| cli-004 | otterminal version·--version | 판과 대상 | "otterminal dev darwin/arm64", exit 0 | 좋음 | 정상 | — |
| cli-005 | otterminal version extra | 거절 | "알 수 없는 옵션: extra" + 사용법, exit 2 | 좋음 | 정상 | — |
| cli-006 | otterminal otp --help | 설치하지 않고 안내만 | 역할·잠금 규칙·복구 코드·설치 장소까지 설명, exit 0 | 좋음 | 정상 | — |
| cli-007 | otterminal otp (하위 명령 없음) | 사용법 | 사용법을 stderr 로, exit 2 | 좋음 | 정상 | — |
| cli-008 | otterminal health (서버 살아 있음) | 상태 요약 | HTTP·otterminald·데몬 코드·헬퍼 4줄 모두 ✅, exit 0 | 좋음 | 정상 | — |
| cli-009 | otterminal health --daemon | 데몬 낡음만 | 한 줄로 "otterminal start 는 세션을 유지합니다"까지 알림, exit 0 | 좋음 | 정상 | — |
| cli-010 | otterminal health --port 61309 (빈 포트) | 응답 없음과 exit 1 | "❌ otterminal HTTP :61309 — 응답 없음", exit 1. 다음에 할 일(otterminal start)은 말하지 않음 | 보통 | UX | F-cli-08 |
| cli-011 | otterminal health --port abc | 거절 | "--port 값이 포트 번호가 아닙니다: abc", exit 2 | 좋음 | 정상 | — |
| cli-012 | otterminal health --port (값 없음) | 거절 | "--port 에 값이 없습니다", exit 2 | 좋음 | 정상 | — |
| cli-013 | otterminal health --bogus | 거절과 사용법 | "알 수 없는 옵션: --bogus" + 사용법, exit 2 | 좋음 | 정상 | — |
| cli-014 | otterminal config (하위 명령 없음) | 고를 것을 알림 | "하위 명령이 필요합니다 (show\|validate\|set\|get)", exit 2 | 좋음 | 정상 | — |
| cli-015 | otterminal config show | 값과 출처 | host·port·logLevel·logFile 의 값과 출처(default/file) 표. 긴 경로에서 열 정렬만 어긋남 | 좋음 | 정상 | — |
| cli-016 | otterminal config show --json | 올바른 JSON | 들여쓴 JSON, 같은 값·출처 | 좋음 | 정상 | — |
| cli-017 | otterminal config get | 지금 바인드와 파일 값 | "지금 바인드: 127.0.0.1:61300 (expose 꺼짐)" 과 server.json 값·출처 | 좋음 | 정상 | — |
| cli-018 | otterminal config get port | 키를 받거나 받지 않음을 알림 | "인자가 너무 많습니다: port", exit 2. set 은 키를 받아 대칭이 아니지만 도움말과는 맞음 | 보통 | UX | — |
| cli-019 | otterminal config validate (정상 설정) | 불일치 0 | "서버 기동값: 정상 / 불일치 0건", exit 0 | 좋음 | 정상 | — |
| cli-020 | otterminal config bogus | 거절 | 하위 명령 목록과 함께 거절, exit 2 | 좋음 | 정상 | — |
| cli-021 | otterctl (인자 없음)·--help | 전체 도움말 | 5,562자 도움말, exit 0 | 좋음 | 정상 | — |
| cli-022 | otterctl bogus | 거절 | "unknown command: bogus" 뒤에 전체 도움말 5,500여 자가 이어져 첫 줄이 화면 위로 밀림, exit 2 | 보통 | UX | F-cli-13 |
| cli-023 | 레이아웃 명령 17개(new-window·split-h·focus·rename-tab 등)의 --help | 그 명령의 상세 도움말(전체 도움말이 그렇게 안내) | 17개 모두 5,562자 전체 도움말만 나옴 | 보통 | UX | F-cli-13 |
| cli-024 | otterctl new-group·rename-group·delete-group --help | 도움말, exit 0 | 세 명령 모두 stderr 에 usage 한 줄, exit 2. list-groups·move-* 는 정상 | 보통 | 오류 | F-cli-13 |
| cli-025 | otterctl send --help | 도움말 | --help 를 action 으로 서버에 보내 "unknown action: --help", exit 1 | 보통 | 오류 | F-cli-13 |
| cli-026 | otterctl statusline --help | 도움말 | 아무 출력 없이 exit 0 | 보통 | UX | F-cli-13 |
| cli-027 | 접합면·훅·todo·session·account·edge(s) 명령의 --help | 각 명령 도움말 | read-screen·send-input·msg·status·wait·todo·session·account·edge·edges·notify·activity·ctx-hook 등 모두 전용 도움말, exit 0 | 좋음 | 정상 | — |
| cli-028 | session resume·todo add·edge invite·account list 등 2단계 하위 명령의 --help | 도움말 | 10개 모두 상위 명령 도움말, exit 0 | 좋음 | 정상 | — |
| cli-029 | open-url --help | 도움말 | 동작 원리와 OTTERMINAL_URL_OPEN 까지 설명, exit 0 | 좋음 | 정상 | — |
| cli-030 | edit (인자 없음) | 사용법 | 사용법, exit 0 | 좋음 | 정상 | — |
| cli-031 | download --help | 도움말 | 도움말 대신 "&lt;cwd>/--help" 를 내려받는 OSC 를 출력, exit 0. 브라우저에 "↓ …/--help 내려받는 중…" 토스트 | 나쁨 | 오류 | F-cli-07 |
| cli-032 | download (인자 없음) | 사용법 | 빈 경로 OSC 를 출력, exit 0. 토스트 "↓ 내려받는 중…" | 나쁨 | 오류 | F-cli-07 |
| cli-033 | list-workspace·list-groups (빈 워크스페이스) | 비었음을 알림 | "(no tools)" · "(no groups)", --json 은 [], exit 0. 문구만 영어 | 좋음 | 정상 | — |
| cli-034 | who-am-i (도구 밖) | 밖임을 알림 | "clientPID=… 가 어느 도구에도 속하지 않음", exit 1. 터미널 탭 안에서 부르라는 말이 없음 | 보통 | UX | F-cli-16 |
| cli-035 | new-window·new-tab·split-h·close-tab·window-next (브라우저 없음) | 실패로 끝남 | 응답 JSON + "구독 중인 브라우저가 없습니다 — 페이지를 새로고침하세요", exit 1. 페이지를 안 연 경우에 열 주소는 말하지 않음 | 좋음 | 정상 | — |
| cli-036 | split-h 1 | 거절 | "split count must be >= 2", exit 2 | 좋음 | 정상 | — |
| cli-037 | split-h abc · 2.5 · -3 · "2 3" | 거절 | 모두 exit 2. 문구는 영어이고 -3 은 "unknown argument: -3" | 보통 | UX | F-cli-16 |
| cli-038 | focus (인자 없음) | 사용법 | "usage: otterctl focus &lt;uuid> (list-workspace 의 uuid 컬럼 값)", exit 2 | 좋음 | 정상 | — |
| cli-039 | focus 4.1.1 · W1.P1.T1 · 12 | 좌표·라벨 거절 | "uuid 만 허용 (좌표/라벨/toolId 거부)", exit 1 | 좋음 | 정상 | — |
| cli-040 | focus &lt;형식은 맞지만 없는 uuid> | 없는 탭임을 알림 | "location 은 list-workspace 의 uuid 만 허용 (좌표/라벨/toolId 거부): 550e8400-…" — 올바른 uuid 를 넣었는데 형식이 틀렸다고 함 | 나쁨 | 오류 | F-cli-09 |
| cli-041 | focus &lt;앞 8자리> | 거절 | 같은 문구로 거절, exit 1. 도움말에 short 는 받지 않는다고 적혀 있음 | 좋음 | 정상 | — |
| cli-042 | close-tab --force --background | 거절 | "함께 쓸 수 없다 (닫기의 답은 하나다)", exit 2 | 좋음 | 정상 | — |
| cli-043 | tool-left --force | 거절 | 닫기 전용 플래그임을 알림, exit 2 | 좋음 | 정상 | — |
| cli-044 | tab-next --bogus | 거절 | "unknown argument: --bogus", exit 2 | 좋음 | 정상 | — |
| cli-045 | window-next extra args | 남는 인자를 알림 | 조용히 무시하고 보냄 | 보통 | UX | F-cli-16 |
| cli-046 | new-tab --at (값 없음) | 거절 | "flag --at requires value", exit 2 | 좋음 | 정상 | — |
| cli-047 | new-tab --index x | 값이 틀렸음을 알림 | "unknown argument: --index" — 있는 플래그를 모르는 플래그라고 함 | 보통 | 오류 | F-cli-16 |
| cli-048 | rename-tab 인자 빠짐 3종 | 사용법 | usage 한 줄, exit 2 | 좋음 | 정상 | — |
| cli-049 | rename-window --auto | 거절 | "--auto 는 rename-tab 에만 쓴다 (창 이름에는 출처가 없다)", exit 2 | 좋음 | 정상 | — |
| cli-050 | new-group --name "   " | 거절 | usage, exit 2 | 좋음 | 정상 | — |
| cli-051 | delete-group --at 1.1 | 거절 | "uuid 만 받는다 — 좌표·라벨은 거부한다", exit 2 | 좋음 | 정상 | — |
| cli-052 | move-tab 위치 없음 · --next --prev 함께 | 정확히 하나 요구 | "위치 지정이 정확히 하나 필요하다: --index · --prev · …", exit 2 | 좋음 | 정상 | — |
| cli-053 | move-group --to · move-tab --ungroup | 거절 | 받지 않는 플래그임을 각각 설명, exit 2 | 좋음 | 정상 | — |
| cli-054 | send (인자 없음)·send bogus | 거절 | usage exit 2 · "unknown action: bogus" exit 1 | 좋음 | 정상 | — |
| cli-055 | send newTab '{bad' | JSON 오류 | "invalid json args: …", exit 2 | 좋음 | 정상 | — |
| cli-056 | read-screen 대상 없음 | 대상 지정 안내 | "--at &lt;uuid> 를 지정하라", exit 2 | 좋음 | 정상 | — |
| cli-057 | read-screen --at &lt;없는 uuid·toolId> | 못 찾음을 알림 | "id 해석 실패: … (list_workspace 로 확인)", exit 1. 실제 명령은 list-workspace | 보통 | UX | F-cli-16 |
| cli-058 | read-screen --at W1.P1.T1 | 라벨 거절과 이유 | 왜 라벨이 위험한지, uuid 를 어디서 얻는지까지 3줄로 설명, exit 1 | 좋음 | 정상 | — |
| cli-059 | read-screen --bytes -1·abc·모르는 플래그·남는 인자 | 거절 | 각각 이유를 말하고 exit 2 | 좋음 | 정상 | — |
| cli-060 | read-output --last-command | 거절 | "unknown argument: --last-command", exit 2 (read-screen 전용) | 좋음 | 정상 | — |
| cli-061 | send-input·msg 본문 없음 | 본문 요구 | "본문이 비었다 — 인자로 주거나 stdin 으로 넘겨라", exit 2 | 좋음 | 정상 | — |
| cli-062 | wait --for 없음 · --for x · --timeout-ms 0 | 거절 | 허용 값을 알림, exit 2 | 좋음 | 정상 | — |
| cli-063 | open-url ftp:// · javascript: · file:// · example.com | 위험한 스킴 거절 | "http/https 만 허용: …", exit 1 | 좋음 | 정상 | — |
| cli-064 | open-url 인자 없음·둘 | 사용법 | 도움말을 stderr 로, exit 2 | 좋음 | 정상 | — |
| cli-065 | open-url http://… (같은 PC) | 이 PC 의 브라우저로 | open 을 불렀음(QA 용 가짜 open 의 문구 확인). 실제 브라우저 열림은 보지 않음 | 좋음 | 정상 | — |
| cli-066 | todo bogus · todo add (제목 없음) | 거절 | 이유와 도움말, exit 2 | 좋음 | 정상 | — |
| cli-067 | session resume (대상 없음)·--all --at 함께 | 하나만 요구 | "--at &lt;uuid> 와 --all 가운데 하나가 필요하다", exit 2 | 좋음 | 정상 | — |
| cli-068 | session resume --all (끊긴 세션 없음) | 없음을 알림 | "(끊긴 세션 없음)", exit 1 — 문서의 종료 코드 규칙과 맞음 | 좋음 | 정상 | — |
| cli-069 | session resume --at &lt;없는 uuid> | 못 찾음을 알림 | 오류 JSON 이 날것으로 나옴 {"error":"id 해석 실패: …"}, exit 2 | 보통 | UX | F-cli-16 |
| cli-070 | edges · edges --json | 노드 상태 | 포트·listening·지문을 KEY=VALUE 와 JSON 으로, exit 0 | 좋음 | 정상 | — |
| cli-071 | edge add xxx · edge remove &lt;없는 지문> | 거절 | "초대 코드의 모양이 틀렸습니다" · "그 지문의 간선이 없습니다", exit 1 | 좋음 | 정상 | — |
| cli-072 | edge invite (노드 포트 꺼짐) | 켜는 법 안내 | "edge_port_closed: node port is not listening" — 영어이고 켜는 곳을 말하지 않음, exit 1 | 보통 | UX | F-cli-16 |
| cli-073 | notify (도구 밖) | 밖임을 알림 | "OTTERMINAL_TOOL_ID 미설정 (otterminal tool 안에서 실행해야 함)", exit 1 | 좋음 | 정상 | — |
| cli-074 | activity·ctx-hook·chat-wait·prompt-link·statusline (빈 stdin) | 에이전트를 막지 않음 | 조용히 exit 0 | 좋음 | 정상 | — |
| cli-075 | activity claude (JSON 아닌 stdin) | 에이전트를 막지 않음 | 조용히 exit 0 | 좋음 | 정상 | — |
| cli-076 | agent-context | 훅 JSON | hookSpecificOutput JSON, exit 0 | 좋음 | 정상 | — |
| cli-077 | account bogus·switch·pin·reset·auto 인자 빠짐, history --limit 0 | 거절 | 각각 필요한 인자·범위를 알림, exit 2 | 좋음 | 정상 | — |
| cli-078 | edit &lt;파일> (브라우저 없음) | 실패로 알림 | {"delivered":0,"ok":true} 만 찍고 exit 0. 아무것도 열리지 않음 | 나쁨 | 오류 | F-cli-06 |
| cli-079 | edit &lt;없는 파일> | 없음을 알림 | "edit: 파일 없음: …", exit 1 | 좋음 | 정상 | — |
| cli-080 | edit &lt;폴더> | 폴더임을 알림 | 있는 폴더를 "파일 없음: /tmp" 이라고 함, exit 1 | 보통 | UX | F-cli-16 |
| cli-081 | edit &lt;파일> second | 남는 인자를 알림 | 두 번째 인자를 조용히 버림 | 보통 | UX | F-cli-16 |
| cli-082 | detach (도구 밖) | 밖임을 알림 | "otterminal 터미널 안에서 실행해야 합니다", exit 1 | 좋음 | 정상 | — |
| cli-083 | detach --list (없음) | 비었음 | "백그라운드 도구 없음", exit 0 | 좋음 | 정상 | — |
| cli-084 | detach --bogus · --restore 값 없음 · --run "" · 충돌 플래그 · --cwd/--at 단독 | 거절 | 여섯 경우 모두 이유를 말하고 exit 2 | 좋음 | 정상 | — |
| cli-085 | list-workspace (브라우저 있음) | 표준 라인 | KEY=VALUE 한 줄, win_pos·tab_pos 포함 | 좋음 | 정상 | — |
| cli-086 | list-workspace 의 ▶/focused (칸을 클릭한 뒤) | 현재 포커스에 ▶, focused=true | 클릭·focus·tab-next 뒤에도 모든 행이 focused=false, ▶ 는 한 번도 나오지 않음(document.hasFocus()=true) | 나쁨 | 오류 | F-cli-03 |
| cli-087 | new-window --name "빌드 창🚀" | 창 생성과 uuid | 16ms 에 newWindows·newPanes·newTabs, exit 0 | 좋음 | 정상 | — |
| cli-088 | new-window -n | 포커스 유지한 채 추가 | 목록에 추가됨 | 좋음 | 정상 | — |
| cli-089 | new-window --cwd &lt;있는 폴더> | 그 폴더에서 시작 | 프롬프트가 work % | 좋음 | 정상 | — |
| cli-090 | new-window --cwd &lt;/no/such/dir> | 없는 폴더라고 알림 | 3초 뒤 "브라우저가 결과를 답하지 않았습니다", exit 1. 진짜 이유는 브라우저 모달에만 뜸 | 나쁨 | 오류 | F-cli-05 |
| cli-091 | new-window --cwd rel · --sandbox bogus | 이유를 알림 | 같은 3초 대기와 같은 문구. 브라우저에 모달이 겹겹이 쌓여 화면이 검어짐 | 나쁨 | 오류 | F-cli-05 |
| cli-092 | new-window --group nope | 실패 exit 1 | 만들지 않고 error:"not_found", stderr 없이 exit 0 | 나쁨 | 오류 | F-cli-04 |
| cli-093 | new-tab --name · --at · --after · --index 1 | 정한 자리에 생성 | 네 경우 모두 목록의 자리가 맞음 | 좋음 | 정상 | — |
| cli-094 | new-tab --index 99 · 0 | 범위 밖 오류 또는 끝 | 둘 다 조용히 맨 끝에 생성(move-tab 은 out_of_range) | 보통 | UX | F-cli-16 |
| cli-095 | new-tab --name 100자 | 길이 제한 안내 | "name_too_long: max 64", exit 1 — 코드 문구 | 보통 | UX | F-cli-16 |
| cli-096 | new-tab --name 줄바꿈·따옴표·ESC | 깨지지 않음 | 만들어지고 JSON 에 그대로 이스케이프됨 | 좋음 | 정상 | — |
| cli-097 | new-tab --name " " | 거절하거나 기본 이름 | 공백뿐인 이름의 탭이 생김 | 보통 | UX | F-cli-16 |
| cli-098 | new-tab --cwd /tmp | 적용하거나 거절 | 조용히 무시. 프롬프트가 work %(포커스 칸의 폴더) | 나쁨 | 오류 | F-cli-10 |
| cli-099 | split-h 3 · split-v -n | 균등 분할 | 칸 2개·1개 추가, 새 uuid 반환 | 좋음 | 정상 | — |
| cli-100 | split-h 99 | 확인 또는 상한 | 확인 없이 0.8초에 칸 98개와 셸 98개를 만듦 | 보통 | UX | F-cli-15 |
| cli-101 | focus &lt;uuid> · focus --at | 이동 | exit 0, 좌표로 번역됨 | 좋음 | 정상 | — |
| cli-102 | tab-next/prev · window-next/prev · tool-left/right/up/down | 이동 | 여덟 명령 모두 delivered 1, exit 0 | 좋음 | 정상 | — |
| cli-103 | rename-tab 여러 단어 | 이어 붙여 적용 | "새 이름 둘" 로 반영을 확인하고 끝남(1.5초) | 좋음 | 정상 | — |
| cli-104 | rename-tab --auto · rename-window | 자동 이름·창 이름 | 둘 다 반영 | 좋음 | 정상 | — |
| cli-105 | rename-tab 80자 | 길이 제한 | "name_too_long: max 64", exit 1 | 보통 | UX | F-cli-16 |
| cli-106 | rename-tab "  " | 거절 | 공백 이름으로 바뀜, exit 0. new-group 은 거절해 규칙이 다름 | 보통 | UX | F-cli-16 |
| cli-107 | new-group · list-groups(--json) · rename-group | 그룹 생성·조회 | uuid 반환, 목록 반영 | 좋음 | 정상 | — |
| cli-108 | rename-group·delete-group --at &lt;없는 그룹> | 실패 | ok:true, exit 0 | 나쁨 | 오류 | F-cli-04 |
| cli-109 | move-window --to 그룹 · --ungroup | 그룹에 넣고 뺌 | position 과 목록이 맞음 | 좋음 | 정상 | — |
| cli-110 | move-window --index 99 · --next(끝) · 탭 uuid | 오류 exit 1 | out_of_range · at_edge · not_found, exit 1. 사람 말 설명은 없음 | 보통 | UX | F-cli-16 |
| cli-111 | move-tab --index 1 · --before | 순서 변경 | position 이 맞음 | 좋음 | 정상 | — |
| cli-112 | move-tab --prev(끝)·--after zz·--index -1 | 오류 exit 1 | at_edge·not_found·out_of_range, exit 1 | 보통 | UX | F-cli-16 |
| cli-113 | move-group (빈 그룹) | 오류 | empty_group, exit 1 — 문서대로 | 좋음 | 정상 | — |
| cli-114 | new-window --group &lt;그룹> | 그룹 안에 생성 | 생성됨 | 좋음 | 정상 | — |
| cli-115 | list-workspace --window 빌드 | 필터 | 한 줄만 나옴 | 좋음 | 정상 | — |
| cli-116 | list-workspace --tab 없는것 (--json) | rc=1 | "(no match)"·[] 와 exit 1 | 좋음 | 정상 | — |
| cli-117 | list-workspace --window 값 없음·모르는 플래그·남는 인자 | 거절 | exit 2 | 좋음 | 정상 | — |
| cli-118 | who-am-i (탭 안) | 자기 식별 | uuid·label 이 맞음, exit 0 | 좋음 | 정상 | — |
| cli-119 | who-am-i 와 list-workspace 비교 | 같은 값 | shellPid 가 0(목록은 92418·897), tab 이 "Shell"(목록은 "~") | 보통 | 오류 | F-cli-12 |
| cli-120 | read-screen (셸) | 화면과 기록의 글자 | 한글 포함, ANSI 없음 | 좋음 | 정상 | — |
| cli-121 | read-screen --last-command | 결과와 출력 | state=failed code=1 ms=3 cut=false + 출력 | 좋음 | 정상 | — |
| cli-122 | read-screen --last-command --bytes 40 | 잘림 표시 | cut=true 와 끝 줄들 | 좋음 | 정상 | — |
| cli-123 | read-output --bytes 60 | raw 바이트 | ESC 시퀀스 포함 | 좋음 | 정상 | — |
| cli-124 | read-screen --bytes 0·10 | 전체·끝 10바이트 | 도움말대로 | 좋음 | 정상 | — |
| cli-125 | seq 1 3000 뒤 read-screen | 전체 기록 | 1부터 3000까지 13,944자 | 좋음 | 정상 | — |
| cli-126 | send-input (엔터 없음) · --execute | 타이핑만 · 실행 | 출력에 모드가 명시됨. 유니코드·이모지 그대로 실행됨 | 좋음 | 정상 | — |
| cli-127 | send-input stdin · - · 여러 줄 · -- | 그대로 입력 | 네 경우 모두 맞게 실행 | 좋음 | 정상 | — |
| cli-128 | send-input 60KB 한글 | 잘리지 않음 | wc -m 이 20001 로 정확 | 좋음 | 정상 | — |
| cli-129 | send-input 3MB | 크기 제한 | "본문이 상한을 넘었다", exit 1. 상한이 얼마인지는 말하지 않음 | 보통 | UX | F-cli-16 |
| cli-130 | msg → bash 셸 | 전달하지 않거나 경고 | 본문 줄이 셸 명령으로 실행됨(파일 생성 확인 2/2). 보낸 쪽은 "전송 완료", exit 0 | 나쁨 | UX | F-cli-01 |
| cli-131 | msg → zsh 셸 | 전달하지 않거나 경고 | "zsh: bad pattern" 으로 멈춰 본문은 실행되지 않음. 보낸 쪽은 "전송 완료" | 나쁨 | UX | F-cli-01 |
| cli-132 | msg "안녕" 의 글자 수 | 2자 | "본문 6 자" — 바이트 수 | 보통 | 오류 | F-cli-16 |
| cli-133 | status · --json | 상태 | live·state·quietMs, 훅 보고 뒤 working → done 반영 | 좋음 | 정상 | — |
| cli-134 | wait --for done 시간 초과 | 시간 초과를 구분 | exit 4 와 "실패가 아니라 체크포인트다 … 다시 호출하라" | 좋음 | 정상 | — |
| cli-135 | wait --for ready · done 성립 | 곧바로 끝 | reason=quiescence·hook, exit 0 | 좋음 | 정상 | — |
| cli-136 | notify "빌드 끝" | 알림 표시 | 종 배지·탭 표시·칸 테두리가 뜸(그림 확인) | 좋음 | 정상 | — |
| cli-137 | notify --bogus | 모르는 플래그 거절 | 라벨로 받아들임, exit 0 | 보통 | UX | F-cli-16 |
| cli-138 | edit &lt;한글·공백 파일> (탭 안) | 편집기에서 열림 | ~ 편집기에 열림. 사람이 치는 명령인데 응답 JSON 이 그대로 찍힘 | 보통 | UX | F-cli-06 |
| cli-139 | edit &lt;이진 파일> | 열지 않고 설명 | "이진 파일은 편집기로 열지 않습니다 — 열어서 저장하면 원본이 깨집니다." | 좋음 | 정상 | — |
| cli-140 | open-editor &lt;있는 파일> | 열림 | 열림, exit 0 | 좋음 | 정상 | — |
| cli-141 | open-editor relative.txt · /no/such/file.txt | 거절 | exit 0, 브라우저에 "Failed to load editor" 탭이 남음 | 나쁨 | 오류 | F-cli-14 |
| cli-142 | download &lt;한글·공백 파일> | 내려받기 | 원래 이름으로 내려받음, 토스트 표시 | 좋음 | 정상 | — |
| cli-143 | download /no/such/file | 없다고 알림 | 셸은 exit 0, 토스트는 "내려받는 중…", 실제 다운로드는 취소됨(canceled) | 나쁨 | 오류 | F-cli-07 |
| cli-144 | download &lt;폴더> | zip 또는 거절 | 셸은 exit 0 이고 "내려받는 중…" 토스트. 받은 파일의 내용은 확인하지 않음 | 나쁨 | UX | F-cli-07 |
| cli-145 | detach (sleep 도는 탭) | 탭만 사라지고 계속 돎 | 탭이 사라지고 --list 에 나타남 | 좋음 | 정상 | — |
| cli-146 | detach --restore &lt;id> | 탭으로 복귀 | 포커스 칸에 복귀, 목록에서 사라짐 | 좋음 | 정상 | — |
| cli-147 | detach --restore &lt;이미 복귀·없는 id> | 실패 | 아무 말 없이 exit 0 | 나쁨 | 오류 | F-cli-04 |
| cli-148 | detach --run … --cwd &lt;없는 폴더> | 거절 | 경고 없이 홈에서 실행됨(pwd 로 확인), exit 0 | 나쁨 | 오류 | F-cli-02 |
| cli-149 | detach --run … --cwd sub (상대 경로) | 부른 폴더 기준 | 홈에서 실행됨 | 나쁨 | 오류 | F-cli-02 |
| cli-150 | detach --run (--cwd 없음) | 어디서 도는지 앎 | 부른 폴더가 아니라 홈에서 돎. 도움말에 없음 | 보통 | UX | F-cli-02 |
| cli-151 | detach --run "a; b" | 셸 문법 그대로 | 리디렉션·; 가 동작하고 끝난 도구는 목록에서 사라짐 | 좋음 | 정상 | — |
| cli-152 | detach --list (도구 여럿) | 무엇이 도는지 구분 | 모두 name="Shell" 이고 명령이 없음 | 보통 | UX | F-cli-11 |
| cli-153 | close-tab (실행 중, 플래그 없음) | 확인 | 브라우저에 확인창이 뜨고 CLI 는 바로 ok:true, exit 0. 탭은 남아 있음 | 보통 | UX | F-cli-18 |
| cli-154 | close-window (실행 중, 플래그 없음) | 확인 | 같은 방식. "실행 중인 것만 백그라운드로" 선택지가 있음 | 보통 | UX | F-cli-18 |
| cli-155 | close-tab --background | 탭만 지우고 도구 유지 | 탭 사라지고 detach --list 에 남음 | 좋음 | 정상 | — |
| cli-156 | close-tab --force | 바로 닫음 | 탭 사라짐 | 좋음 | 정상 | — |
| cli-157 | close-tab --at &lt;방금 닫은 uuid> | 이미 닫혔음을 알림 | "uuid 만 허용 (좌표/라벨/toolId 거부)", exit 1 | 나쁨 | 오류 | F-cli-09 |
| cli-158 | 브라우저 둘에서 new-window | 하나만 생성 | delivered 2, 창은 1개만 생김 | 좋음 | 정상 | — |
| cli-159 | todo add·list·edit (탭 안) | 목록 JSON | rev 가 오르고 상태가 바뀜, exit 0 | 좋음 | 정상 | — |
| cli-160 | todo edit 낡은 rev | stale_item | stale_item 과 지금 목록, exit 1 — 곧바로 다시 시도할 수 있음 | 좋음 | 정상 | — |
| cli-161 | todo edit --state nope | 허용 값 안내 | {"error":"잘못된 JSON"} — 사용자가 준 것은 JSON 이 아님 | 보통 | 오류 | F-cli-16 |
| cli-162 | todo auto off·on·bogus | 전환·거절 | auto 값이 바뀜, bogus 는 "on 이나 off 가 필요하다" exit 2 | 좋음 | 정상 | — |
| cli-163 | todo add --at (탭 밖) | 거절과 이유 | {"error":"누가 고치는지 알 수 없다. otterminal 화면이나 탭 안에서 고친다"} 날것 JSON, exit 1 | 보통 | UX | F-cli-16 |
| cli-164 | 파이프: list-workspace \| head \| cut, --help \| head | 깨지지 않음 | 오류 없이 잘림 | 좋음 | 정상 | — |
| cli-165 | 서버를 다시 띄운 뒤 탭·도구 | 세션 유지 | 도구 셸과 sleep 이 그대로 살아 있음 | 좋음 | 정상 | — |
| cli-166 | 서버 꺼짐: list-workspace·new-tab·read-screen·send-input·msg·status·wait·todo·edges·detach 등 17개 | 꺼졌다고 알리고 켜는 법 안내 | Get "http://127.0.0.1:61300/api/state": dial tcp …: connection refused, exit 1 | 나쁨 | UX | F-cli-08 |
| cli-167 | 서버 꺼짐: edit | 연결 실패 | "edit: 서버 연결 실패 (port=61300)", exit 1 — 가장 읽기 쉽지만 켜는 법은 없음 | 보통 | UX | F-cli-08 |
| cli-168 | 서버 꺼짐: notify·agent-context | 에이전트를 막지 않음 | exit 0 | 좋음 | 정상 | — |
| cli-169 | 서버 꺼짐: open-url | 요청을 잃지 않음 | 이 PC 의 open 으로 대신 엶, exit 0 | 좋음 | 정상 | — |

## 4. 확인 못 한 것

| 동작 | 이유 |
|---|---|
| otterminal backup·restore·rollback·migrate·uninstall(목록만)·service install(화면 출력)·doctor·doctor --bundle·update(--check 없이)·config set | 자동 모드가 이 명령들을 담은 스크립트를 두 번 막았다(Destructive or Unwanted Actions). 나누어 다시 시도하지 않았다. |
| otterminal start 의 --server-only·--refresh-daemon·--isolated·포트 충돌, stop·stop --all | 포트를 쓰는 프로세스를 끝내는 명령이라 위 차단 뒤에 시도하지 않았다. start --foreground 만 하네스로 썼다 |
| [코드만 읽음] rollback --file settings.json 의 목록 끝 안내 | rollback.rs list_generations 는 언제나 "otterminal rollback --gen &lt;번호>" 를 안내한다. 그대로 따르면 --file 이 빠져 workspace.json 이 되돌아간다. 실행 확인 필요 |
| [코드만 읽음] backup --home &lt;오타> | backup.rs 는 홈이 있는지 보지 않고 출력 파일을 먼저 비운다. 빈 백업을 "✅ 백업 0개" 로 끝내며 기존 백업을 덮을 수 있다. 실행 확인 필요 |
| [코드만 읽음] start 가 다른 프로그램이 쓰는 포트를 만났을 때 | proc.rs kill_port 는 otterminal 인지 확인하지 않고 그 포트의 프로세스를 TERM→KILL 한다. 실행 확인 필요 |
| [코드만 읽음] service install (--out 없음) 의 macOS 안내 | service.rs darwin_hint 는 out 이 비면 ~/Library/LaunchAgents/… 를 같은 경로로 cp 하라고 안내한다. 실행 확인 필요 |
| otterminal window·gui·service 설치·otp 설치·verify, update --check·--install | 지시로 제외(도움말만 확인) |
| otterctl account add·switch·usage·reset, account list | 키체인·외부 API 를 건드릴 수 있어 인자 오류만 확인 |
| 간선이 있을 때의 edge add·remove·notify, 원격 노드 msg | 짝맞춘 두 번째 노드를 만들지 않았다 |
| todo delegate·hand-over, session resume 의 실제 재개, 샌드박스 창(scratch·dev) | claude·docker 를 실제로 띄우지 않았다 |
| open-url 의 원격 뷰어 확인 팝업 | viewer 강제는 CLI 프로세스의 환경변수로만 줬고 로컬로 열렸다. 원격 접속은 만들지 않았다 |
