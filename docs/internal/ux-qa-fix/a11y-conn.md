# 수정 요구사항 — 키보드·접근성·명령 팔레트·연결 복구·여러 화면 (a11y-conn)

> 상위 스펙: [`UX_QA_FIX_SRS.md`](../UX_QA_FIX_SRS.md). 발견의 절차·원인·검증: [`ux-qa-2026-12-27/`](../ux-qa-2026-12-27/)
> 상태: `대기` · `완료` · `완료(문서)` · `보류`(이유를 적는다)

| 요구사항 | 발견 | 심각도 | 없애야 할 현상 | 해야 할 동작 | 시험 | 상태 |
|---|---|---|---|---|---|---|
| FR-UQF-225 | F-a11y-conn-03 | S3 | 확인창 위에 명령 팔레트를 열면 Esc 가 아래 확인창을 닫고 팔레트가 키보드로 닫히지 않는다 | 팔레트를 EscapeStack 에 올린다. 확인창이 떠 있으면 팔레트를 열지 않는다 | `e2e/uxqa-palette-keys.spec.ts` | 완료 |
| FR-UQF-226 | F-a11y-conn-04 | S3 | 확인창이 떠 있어도 앱 단축키가 뒤 화면을 바꾼다 | DialogStack 에 모달이 있으면 앱 단축키를 막는다. 확인 문구에 탭 이름을 넣는다 | `e2e/uxqa-palette-keys.spec.ts` | 완료 |
| FR-UQF-227 | F-a11y-conn-05 | S3 | 입력칸에 포커스가 있으면 앱 단축키가 하나도 듣지 않는데 문서와 설정 설명은 듣는 것처럼 말한다 | 글자를 만들지 않는 `Ctrl/Cmd+Shift` 조합은 입력칸에서도 실행한다. 그대로 둔다면 문서와 설정 설명에 적는다 | `e2e/uxqa-palette-keys.spec.ts`, `web/js/test/text-safe-shortcut.test.mjs` | 완료 |
| FR-UQF-228 | F-a11y-conn-08 | S3 | 명령 팔레트를 바깥 클릭으로 닫으면 포커스를 잃는다 | mousedown 에서 `preventDefault` 하거나 click 에서 닫는다 | `e2e/uxqa-palette-keys.spec.ts` | 완료 |
| FR-UQF-229 | F-a11y-conn-09 | S3 | 팔레트 `:줄` 에 범위 밖 수를 넣으면 오류가 나고 아무 일도 일어나지 않는다 | `edGotoParse(text, lineCount)` 를 함께 쓴다 | `e2e/uxqa-palette-keys.spec.ts` | 완료 |
| FR-UQF-230 | F-a11y-conn-10 | S3 | 명령 팔레트의 선택이 스크린리더에 전달되지 않는다 | ARIA combobox 패턴을 붙이고 axe 스모크에 팔레트를 더한다 | `e2e/uxqa-palette-keys.spec.ts`, `e2e/a11y-axe.spec.ts` | 완료 |
| FR-UQF-231 | F-a11y-conn-11 | S3 | 터미널에 포커스가 들어가면 Tab 으로 나올 수 없고 나오는 방법을 알려 주지 않는다 | `목록 패널로 포커스` 단축키(예: `Ctrl+Shift+1` 두 번)와 팔레트 명령을 두고 문서에 적는다 | `e2e/uxqa-a11y-nav.spec.ts` | 완료 |
| FR-UQF-232 | F-a11y-conn-12 | S3 | 탭 메뉴·탐색기 메뉴·변경 목록의 Diff 열기를 키보드로 할 수 없다 | 같은 처리를 `.kb-nav` 공통으로 옮기고, 변경 행에 roving tabindex 를 준다 | `e2e/uxqa-a11y-nav.spec.ts` | 완료 |
| FR-UQF-233 | F-a11y-conn-13 | S3 | Tab 으로 닿으면 목록 패널 탭의 접근 이름이 사라지고, 백그라운드 탭의 이름은 `4` 뿐이다 | 탭에 고정 aria-label 을 둔다. 툴팁은 title 을 지우는 대신 aria-label 이 있을 때만 지운다 | `e2e/uxqa-a11y-nav.spec.ts`, `e2e/fe-fix.spec.ts` | 완료 |
| FR-UQF-234 | F-a11y-conn-14 | S3 | 한국어 화면인데 아이콘 단추의 접근 이름이 영어다 | 결정을 다시 볼 것을 제안한다. aria-label 을 툴팁과 같은 사전 값에서 만든다 | `e2e/uxqa-a11y-nav.spec.ts`, `e2e/unslop2.spec.ts` | 완료 |
| FR-UQF-235 | F-a11y-conn-17 | S3 | 끊긴 동안 다른 창으로 가면 덮개 없이 빈 검은 화면만 보인다 | 끊김 안내를 칸이 아니라 앱 전체의 띠 하나로도 보인다 | `e2e/uxqa-a11y-nav.spec.ts` | 완료 |
| FR-UQF-236 | F-a11y-conn-19 | S3 | 끊긴 동안 새 탭·새 창을 만들면 `create pane failed` 라는 영어 내부 문구가 뜬다 | status 0 이면 연결 끊김 문구를 쓴다 | `e2e/uxqa-a11y-nav.spec.ts` | 완료 |
| FR-UQF-237 | F-a11y-conn-20 | S3 | 느린 망에서 팔레트를 처음 열면 뜨기 전에 친 글자가 터미널로 들어간다 | 빈 팔레트를 먼저 띄우거나 부팅 뒤 한가할 때 묶음을 미리 받는다 | `e2e/uxqa-palette-keys.spec.ts` | 완료 |
| FR-UQF-238 | F-agents-12 | S3 | 닫기 확인창이 무엇이 도는지 말하지 않고, 강조된 단추와 Enter 가 하는 일이 다르다 | 강조색과 기본 포커스를 한 단추로 맞춘다. 작업 중인 에이전트 이름·상태와 남은 할 일 수를 문구에 넣는다 | `e2e/uxqa-confirm.spec.ts`, `web/js/test/close-detail.test.mjs` | 완료 |
| FR-UQF-239 | F-editor-09 (+F-a11y-conn-29) | S3 | 되돌릴 수 없는 삭제의 기본 포커스가 `영구 삭제` 다 | 휴지통으로 옮기거나, 영구 삭제만 예외로 `취소` 에 포커스를 둔다 | `e2e/uxqa-confirm.spec.ts` | 완료 |
| FR-UQF-240 | F-a11y-conn-21 | S4 | 팔레트의 `앞글자로 한 구역만 보세요` 안내가 통하지 않는 구역이 있다 | 앞글자가 있는 구역에만 뒷말을 붙인다 | `e2e/uxqa-palette-keys.spec.ts` | 완료 |
| FR-UQF-241 | F-a11y-conn-22 | S4 | 팔레트의 빈 결과 문구가 상황을 구별하지 않는다 | `:` 처럼 앞글자마다 안내 문구를 둔다. 정규식 오류는 한 번만 보인다 | `e2e/uxqa-palette-keys.spec.ts` | 완료 |
| FR-UQF-242 | F-a11y-conn-23 | S4 | `모두 저장` 이 명령 팔레트에 없다 | 맵에 `edSaveAll` 을 더한다 | `e2e/uxqa-palette-keys.spec.ts` | 완료 |
| FR-UQF-243 | F-a11y-conn-26 | S4 | 페이지에 main 랜드마크와 제목(h1)이 없다 | `#area` 를 main, 목록 패널을 nav, 작업 패널을 aside 로 둔다 | `e2e/uxqa-a11y-nav.spec.ts` (axe 구역 규칙) | 완료 |
| FR-UQF-244 | F-a11y-conn-30 | S4 | 단축키 목록과 저장소·채팅 탭으로 간 뒤 포커스가 어디에도 없다 | 설정을 키로 열면 검색 칸이나 고른 갈래에 포커스를 준다 | `e2e/uxqa-a11y-nav.spec.ts` | 완료 |
| FR-UQF-245 | F-a11y-conn-31 | S4 | 인터넷·서버 멈춤을 알아채는 데 11초가 걸린다 | `offline` 사건에서 바로 표시한다 | `e2e/uxqa-a11y-nav.spec.ts`, `web/js/test/channel.test.mjs` | 완료 |
| FR-UQF-246 | F-agents-13 (+F-a11y-conn-24) | S4 | 알림이 없을 때 `다음 알림으로` 가 화면을 막는 대화상자를 띄운다 | Toast.show 로 바꾼다 | `web/js/test/attn-next.test.mjs` | 완료 |
| FR-UQF-247 | F-layout-14 | S4 | 닫기 확인창의 기본 포커스가 프로세스를 죽이는 `닫기` 다 | F-layout-05 처럼 뜻하지 않게 열리는 길이 있으니 결정을 다시 볼 만하다 | `e2e/uxqa-confirm.spec.ts` | 완료 |
| FR-UQF-248 | F-layout-15 (+F-agents-16, F-a11y-conn-25) | S4 | 문서가 없는 단축키 `Ctrl+Shift+O` 를 안내한다 | 문서에서 `O` 를 뺀다 | 문서만 고쳤다. `rg "Ctrl\\+Shift\\+O" docs/external` 이 비었는지 본다 | 완료(문서) |

## 동작 변경 기록

| 요구사항 | 이전 동작 | 새 동작 | 이유 |
|---|---|---|---|
| FR-UQF-225·226 | 확인창이 떠 있어도 앱 단축키와 팔레트가 뒤 화면에서 돌았다. 팔레트의 Esc 는 입력칸에 포커스가 있을 때만 들었다 | `DialogStack` 에 뜬 것이 있으면 앱 단축키를 실행하지 않고 팔레트를 열지 않는다. 팔레트는 `EscapeStack` 에 오른다 | 보이는 창이 아닌 화면을 바꾸고, 안 보이는 탭의 프로세스를 끝낼 수 있었다 |
| FR-UQF-227 | 입력칸에서는 앱 단축키가 하나도 듣지 않았다 | 글자를 만들지 않는 `Ctrl/Cmd+Shift` 조합과 `Ctrl+Tab` 은 듣는다. 선택(화살표·Home·End)·지우기·되돌리기·서식 없이 붙여넣기는 입력칸의 것이다 | 문서와 설정 설명이 말하던 대로다. 편집 키를 뺏으면 입력칸을 못 쓴다 |
| FR-UQF-229 | 범위 밖 줄은 오류가 나고 움직이지 않았다 | `Ctrl+G` 와 같은 `edGotoParse` 로 첫 줄·끝 줄로 접고, 접은 수를 목록에 보인다 | 같은 일을 하는 두 길이 달랐다 |
| FR-UQF-237 | 묶음을 받은 뒤에야 입력칸이 생겼다 | 빈 팔레트(입력칸)를 먼저 띄우고 묶음을 받는다. 받지 못하면 닫고 토스트로 알린다. 껍데기(`palette-entry.js`)와 CSS 가 부팅에 든다 | 한가할 때 미리 받는 안은 페이지를 연 직후를 막지 못한다 |
| FR-UQF-240·241 | 모든 구역에 앞글자 안내가 붙었다. 막 친 앞글자와 오류가 `결과 없음` 과 구역마다의 오류로 보였다 | 앞글자가 있는 구역만 그 기호를 적는다. 앞글자마다 안내가 있고, 서버에서 찾는 동안은 `찾는 중`, 정규식 오류는 한 줄이다 | 없는 방법을 찾게 하고 막 시작한 입력을 실패로 보이게 했다 |
| FR-UQF-246 | 알림이 없으면 확인 대화상자가 떴다 | 토스트 한 줄이 뜬다 | 한 일이 없는데 한 번 더 눌러야 했다 |
| FR-UQF-231 | 터미널에서 Tab 으로 나올 수 없었고 나오는 키가 없었다 | `Ctrl+Shift+L`(`목록 패널로 포커스`)로 나오고, 목록에서 다시 누르면 돌아간다. 설정·팔레트·문서에 있다 | `Ctrl+Shift+1` 두 번은 이미 패널 접기다(FR-UXF-122) |
| FR-UQF-232 | Shift+F10 은 창 목록에서만 들었고, 탭의 F2 와 Git 변경 행은 키보드로 쓸 수 없었다 | `UIKit.roving` 이 메뉴 키와 F2 를 맡는다. 탐색기는 고른 파일의 메뉴를 연다. 변경 목록의 머리·폴더·파일 행을 화살표와 Enter 로 쓴다. 행 안의 단추에 포커스가 있으면 Enter 는 그 단추다 | 목록마다 키가 달랐다 |
| FR-UQF-233·234 | 툴팁이 뜨면 탭의 이름이 비었고, 고정 단추의 이름은 영어였다 | 탭의 이름은 라벨과 배지 수로 늘 있다. `aria-label` 을 적은 요소는 툴팁과 같은 사전 값을 갖는다 | D-UQF-4. 보이는 툴팁과 읽히는 이름이 달랐다 |
| FR-UQF-235·245 | 연결 끊김은 붙어 본 터미널의 덮개와 상태바에만 보였고, 오프라인은 11초 뒤에 알았다 | 앱 위쪽의 띠 하나가 어느 창에서나 알리고 다시 연결 단추를 준다. `offline` 사건이 오면 서버에 한 번 묻고 1초 안에 답이 없으면 끊긴 것으로 본다 | 같은 PC 의 서버는 인터넷이 끊겨도 붙어 있으므로 사건만 믿지 않는다. 서버가 멈춘 경우(SIGSTOP)의 11초는 ping 주기라 그대로다 |
| FR-UQF-236 | `create pane failed` 가 보였다 | 연결이 끊겼으면 그 사실과 할 일을, 까닭 없는 실패면 상태 코드를 적는다 | NFR-UQF-3 |
| FR-UQF-238·239·247 | `백그라운드로` 가 강조색이고 포커스는 `닫기` 였다. 마우스로 열면 포커스가 보이지 않았고 무엇이 도는지 말하지 않았다 | 강조와 포커스가 목적 단추 하나에 서고 파괴적이면 링을 늘 보인다. 도는 탭의 이름·프로그램·에이전트 상태·남은 할 일 수와 끝나는 수를 적는다. Enter 의 뜻은 그대로다 | D-UQF-3 |
| FR-UQF-243 | 구역 표지와 제목이 없었다 | `role` 로 banner·navigation·main·complementary·contentinfo 를 세우고 보이지 않는 `h1` 을 둔다 | 태그를 바꾸지 않아 CSS 와 시험의 선택자가 그대로다 |
| FR-UQF-244 | 키로 연 설정과 목록 탭에서 포커스가 어디에도 없었다 | 단축키 목록은 설정 검색 칸에, 목록 탭은 고른 행이나 탭에 포커스가 간다. 이미 다른 곳에 포커스가 있으면 옮기지 않는다 | 이어서 키보드로 쓸 수 없었다 |
