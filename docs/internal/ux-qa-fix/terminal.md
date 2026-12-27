# 수정 요구사항 — 터미널 (terminal)

> 상위 스펙: [`UX_QA_FIX_SRS.md`](../UX_QA_FIX_SRS.md). 발견의 절차·원인·검증: [`ux-qa-2026-12-27/`](../ux-qa-2026-12-27/)
> 상태: `대기` · `완료` · `완료(문서)` · `보류`(이유를 적는다)

| 요구사항 | 발견 | 심각도 | 없애야 할 현상 | 해야 할 동작 | 시험 | 상태 |
|---|---|---|---|---|---|---|
| FR-UQF-19 | F-terminal-01 | S2 | 기록 보기가 처음 1,000줄에서 멈춰 그 위의 옛 기록을 볼 수 없다 | 기록 보기의 wheel·PageUp 처리에서 viewportY 가 0 이면 직접 다음 구간을 부른다. e2e 는 page.mouse.wheel 로 바꾼다 | e2e `uxqa-terminal` 두 건, `perf-term-history` H1(실제 휠), 단위 `term-history`(묶음을 받는 동안의 손짓 여섯 건 포함) | 완료 |
| FR-UQF-20 | F-terminal-02 | S2 | 기록 보기에서 선택한 글자를 복사할 수 없다 | 기록 보기에 선택이 있으면 복사 키는 닫지 않고 복사한다. 메뉴도 열린 기록 보기의 선택을 쓴다 | e2e `uxqa-terminal` 세 건(Cmd+C·Ctrl+C·메뉴), 단위 `term-history` | 완료 |
| FR-UQF-21 | F-terminal-03 | S2 | clear 를 한 뒤에는 이전 기록에서 찾기가 있는 출력을 없음 이라고 한다 | 번호를 모르면 기록 보기처럼 먼저 번호를 다시 맞추거나(resync) before 없이 묻는다 | e2e `uxqa-terminal` 두 건(clear 뒤·새 탭), 단위 `search-older` | 완료 |
| FR-UQF-22 | F-terminal-04 | S2 | 이전 기록에서 찾기의 결과 목록이 화면 아래로 벗어난다 | bottom:100% 로 위쪽에 편다 | e2e `uxqa-terminal` | 완료 |
| FR-UQF-23 | F-terminal-05 | S2 | 붙여넣은 글 속의 ESC[201~ 가 걸러지지 않아 명령이 Enter 없이 실행된다 | 붙여넣기 앞단에서 ESC 를 걸러 낸다(우클릭 붙여넣기도 같은 길) | e2e `uxqa-terminal` 세 건(단축키·메뉴·ESC 없는 글) | 완료 |
| FR-UQF-24 | F-terminal-07 | S2 | 셸이 끝난 뒤의 안내가 0.3초 만에 사라져 죽은 화면만 남는다 | _onWsReady 에서 _exited 면 돌아간다. 끝난 터미널은 재우지 않는다 | e2e `uxqa-terminal`, 단위 `term-history` | 완료 |
| FR-UQF-25 | F-terminal-08 | S3 | download 가 실패해도 내려받는 중… 만 보이고, 폴더는 설명서와 달리 받지 못한다 | download 명령이 경로를 먼저 확인해 터미널에 오류를 쓴다. 폴더는 zip 종단으로 보내거나 설명서를 고친다 | e2e `uxqa-terminal`, Rust `runtimebin` download, `httpapi` `terminal_download_of_a_folder_is_a_zip_anywhere` | 완료 |
| FR-UQF-26 | F-terminal-09 | S3 | 명령 표식 메뉴를 쓰고 나면 포커스가 사라져 타자가 버려진다 | 표식 mousedown 에 preventDefault 를 더하거나 메뉴가 닫힐 때 pane.focus() 를 부른다 | e2e `uxqa-terminal` | 완료 |
| FR-UQF-27 | F-terminal-10 | S3 | 검색 강조 위의 글자를 읽을 수 없다 | 배경과 미리 섞은 불투명 색을 넘기고 글자 대비 4.5:1 을 확인한다 | e2e `uxqa-terminal`, 단위 `search-decor`(내장 테마의 대비 4.5) | 완료 |
| FR-UQF-28 | F-terminal-13 | S3 | 탭을 2초 넘게 숨기면 보던 자리와 선택이 사라진다 | 잠들 때 맨 아래에서의 거리(또는 줄 번호)를 적어 두고 깨어난 뒤 되돌린다 | e2e `uxqa-terminal` 두 건, 단위 `term-history`·`term-scroll-nudge` | 완료 |
| FR-UQF-29 | F-terminal-14 | S3 | 업로드 실패의 이유가 보이지 않는다 | 탐색기처럼 이유를 덧붙인다 | e2e `uxqa-terminal`, Rust `httpapi` `upload_into_read_only_dir_says_permission` | 완료 |
| FR-UQF-30 | F-terminal-15 | S3 | OSC 8 링크를 누르면 영어 브라우저 확인창이 뜬다 | linkHandler 를 달아 실제 주소를 보이는 앱 대화상자를 쓴다 | e2e `uxqa-terminal` | 완료 |
| FR-UQF-31 | F-terminal-16 | S4 | 이전 기록 찾기의 잘못된 정규식에서 내부 영어 오류가 보인다 | searchOlder 에서도 먼저 검사한다 | e2e `uxqa-terminal`, 단위 `search-older` | 완료 |
| FR-UQF-32 | F-terminal-17 | S4 | 찾기 줄을 연 채 탭을 바꾸면 앞 탭의 결과 수가 남는다 | 활성 터미널이 바뀌면 찾기 줄이 열려 있을 때 다시 찾는다 | e2e `uxqa-terminal` | 완료 |
| FR-UQF-33 | F-terminal-18 | S4 | 기록 보기가 열린 채 창을 줄이면 오른쪽과 아래가 잘린다 | 크기 변경 때 기록 보기도 다시 맞춘다 | e2e `uxqa-terminal` | 완료 |
| FR-UQF-34 | F-terminal-19 | S4 | 기록 보기가 실시간 화면과 구별되지 않고 찾은 줄도 표시하지 않는다 | 배너를 눈에 띄게 하고 찾은 줄을 강조한다 | e2e `uxqa-terminal`, 단위 `term-history` | 완료 |
| FR-UQF-35 | F-terminal-20 | S4 | 한글 조합 중인 글자가 테마와 상관없이 검은 상자로 보인다 | .composition-view 색을 테마 변수로 덮고 밑줄로 표시한다 | e2e `uxqa-terminal`(CDP 로 조합을 일으켜 색과 밑줄을 잰다) | 완료 |
| FR-UQF-36 | F-terminal-21 | S4 | 위를 보는 동안 새 출력이 온 것을 알 수 없다 | 맨 아래가 아닐 때 작은 ↓ 단추를 띄운다 | e2e `uxqa-terminal` | 완료 |
| FR-UQF-37 | F-terminal-22 | S4 | 화면 지우기 단축키와 메뉴가 없다 | 우클릭 메뉴와 팔레트에 지우기를 더한다 | e2e `uxqa-terminal`, Rust `termstate` clear_tests·`toolhub`·`daemon-ipc`·`httpapi` | 완료 |
| FR-UQF-38 | F-terminal-23 | S4 | 터미널 찾기는 선택한 낱말을 검색어로 쓰지 않는다 | 한 줄 선택이면 검색어로 넣는다 | e2e `uxqa-terminal` | 완료 |
| FR-UQF-39 | F-terminal-24 | S4 | Ctrl+F 가 고정이라 less·vim·셸의 Ctrl+F 를 쓸 수 없다 | mac 에서는 Cmd+F 만 쓰거나 바꿀 수 있게 한다 | e2e `uxqa-terminal` 두 건(macOS·Linux) | 완료 |
| FR-UQF-40 | F-terminal-25 | S4 | 복사 경로마다 알림과 결과가 다르다 | copyWithToast 를 쓰고 끝의 빈 줄을 뗀다 | e2e `uxqa-terminal` | 완료 |
| FR-UQF-41 | F-terminal-26 | S4 | ~ 로 시작하는 경로는 링크가 되지 않는다 | 홈을 펼치거나 features.md 에 적는다 | e2e `uxqa-terminal` | 완료 |
| FR-UQF-42 | F-terminal-27 | S4 | 명령 표식이 작아 잘 보이지 않고, 출력이 길면 표식에 닿지 못한다 | 왼쪽 여백을 넓히고, 기록이 잘린 명령도 맨 위에서 복사할 수 있게 한다 | e2e `uxqa-terminal`, 단위 `cmdmark` | 완료 |
| FR-UQF-43 | F-terminal-28 | S4 | 백그라운드 작업 완료 알림 뒤의 명령 표식이 엉뚱한 줄에 선다 | 명령이 시작될 때(C) 프롬프트 줄을 다시 찾는다 | e2e `uxqa-terminal`, 단위 `cmdmark`, Rust `termstate` marks_tests·`toolhub` shell_marks | 완료 |
| FR-UQF-44 | F-terminal-29 | S4 | 창을 키운 뒤 탭을 숨겼다 보면 아래가 비어 있다 | 키울 때 기록에서 행을 채우게 맞춘다 | e2e `uxqa-terminal`, Rust `termstate` compact_tests·`linestore` | 완료 |
| FR-UQF-45 | F-terminal-30 | S4 | 1MiB 를 넘는 OSC 52 복사가 조용히 버려진다 | 너무 커서 복사하지 못했다고 알린다 | e2e `uxqa-terminal` | 완료 |
| FR-UQF-46 | F-terminal-31 | S4 | 가족 이모지와 변형 선택자 이모지의 폭이 어긋난다 | unicode-graphemes 애드온을 검토한다. 셸·데몬의 폭 계산과 함께 맞춰야 한다 | — | 하지 않음(D-UQF-7): alacritty 와 zsh 는 글자마다 폭을 센다(가족 이모지는 8칸). 브라우저만 unicode-graphemes 로 바꾸면 커서 자리가 데몬·셸과 어긋난다. 셋을 함께 바꾸지 않기로 했다 |

## 동작 변경 기록

| 요구사항 | 이전 동작 | 새 동작 | 이유 |
|---|---|---|---|
| FR-UQF-19 | 기록 보기는 처음 받은 1,000줄에서 멈췄다. Shift+PageUp 은 그 안을 눌러야 들었다 | 맨 위에서 올릴 때마다 이어서 받는다. 터미널에 포커스가 있어도 Shift+PageUp·PageDown 이 기록 보기를 굴린다. 본문은 지연 묶음에 있고, 묶음을 받는 동안의 첫 손짓은 실린 뒤 처리한다. 그사이 입력하거나 탭이 잠들면 열지 않는다 | 서버 기록의 처음까지 볼 수 있어야 한다. 부팅 JS 상한(D-UQF-5) |
| FR-UQF-20 | 복사 키가 기록 보기를 닫았다. 메뉴는 뒤의 실시간 화면의 선택을 썼다 | 선택이 있으면 닫지 않고 복사한다. 메뉴의 복사·모두 선택은 기록 보기에 걸린다 | 찾아낸 옛 출력을 꺼낼 수 있어야 한다 |
| FR-UQF-21 | 줄 번호를 모르면 찾지 않고 없음이라고 했다 | 줄 번호를 모르면 서버 기록 전체에서 찾는다 | clear 뒤와 새 탭에는 번호가 없다 |
| FR-UQF-22 | 결과 목록이 찾기 줄 아래로 펴져 화면을 벗어났다 | 위로 편다 | 찾기 줄이 화면 아래에 있다 |
| FR-UQF-23 | 붙여넣은 글의 ESC 를 그대로 보냈다 | ESC 와 U+009B 를 뺀다. 우클릭 붙여넣기도 같다. 둘이 없는 글은 그대로다 | 글 속의 `ESC[201~` 가 붙여넣기를 일찍 끝내 명령을 실행했다 |
| FR-UQF-24 | 셸이 끝난 안내가 재접속 처리에 지워지고, 끝난 터미널도 잠들어 출력이 사라졌다 | 안내와 마지막 출력이 남는다 | 끝난 까닭과 다음 할 일을 볼 수 있어야 한다 |
| FR-UQF-25 | download 는 언제나 0 으로 끝나고 폴더는 받지 못했다 | 없거나 읽을 수 없으면 까닭을 쓰고 1 로 끝난다. 인자가 없으면 사용법과 1 이다. 폴더는 zip 이다. `/api/download` 는 `/` 로 끝나는 폴더에 zip 을 준다 | `/api/fs/download-dir` 은 편집기 루트 목록의 자리만 받아 터미널의 폴더에는 403 이었다 |
| FR-UQF-26 | 표식 메뉴를 쓰면 터미널이 포커스를 잃었다 | 포커스가 터미널에 남는다 | NFR-UQF-4 |
| FR-UQF-27 | 강조 색이 글자를 덮어 대비가 1.25 까지 떨어졌다 | 배경과 섞은 불투명 색을 쓰고 대비 4.5 이상을 지킨다. 글자와 배경의 대비가 원래 5.5 미만인 테마는 지키지 못할 수 있다 | 글자를 읽을 수 있어야 한다 |
| FR-UQF-28 | 다시 보이면 맨 아래로 갔고 선택이 사라졌다 | 보던 줄과 선택을 되돌린다. 줄 번호 근처에서 글자를 맞춰 찾고, 없으면 남은 기록의 맨 위로 간다. 폭이 바뀌었으면 선택은 되돌리지 않는다 | 데몬과 브라우저의 줄 번호가 어긋날 수 있다 |
| FR-UQF-29 | 업로드 실패만 알렸다. 권한이 없으면 서버가 500 이었다 | 까닭을 덧붙인다. 권한이 없으면 403 `permission_denied` 다(탐색기 업로드도 같다) | NFR-UQF-3 |
| FR-UQF-30 | OSC 8 링크가 브라우저의 영어 확인창을 띄웠다 | 실제 주소를 보이는 앱 확인창을 띄운다. http·https 만 연다 | 보이는 글자와 주소가 다를 수 있다 |
| FR-UQF-31 | 서버의 영어 오류가 보였다 | `정규식 오류` 를 보인다 | NFR-UQF-3 |
| FR-UQF-32 | 탭을 바꿔도 앞 탭의 결과 수가 남았다 | 바뀐 탭에서 다시 찾는다 | 결과 수는 보이는 터미널의 것이어야 한다 |
| FR-UQF-33 | 창을 줄여도 기록 보기는 옛 크기였다 | 실시간 화면과 함께 크기와 글꼴을 맞춘다 | 오른쪽과 아래가 잘렸다 |
| FR-UQF-34 | 기록 보기의 배너가 흐리고 찾은 줄 표시가 없었다 | 배너와 위쪽 선을 강조색으로 그리고 찾은 줄을 강조한다 | 실시간 화면과 구별되어야 한다 |
| FR-UQF-35 | 조합 중인 글자가 검은 상자였다 | 테마의 배경·글자색에 밑줄을 긋는다 | 밝은 테마에서 읽을 수 없었다 |
| FR-UQF-36 | 새 출력이 와도 알 수 없었다 | 맨 아래가 아니면 `↓` 단추가 서고, 새 출력이 오면 색이 바뀐다 | 보던 자리를 지키면서 알린다 |
| FR-UQF-37 | 화면을 지우는 메뉴가 없었다 | 메뉴·팔레트·단축키(기본값 없음)로 화면과 서버 기록을 비운다. 입력하던 줄은 남는다. 대체 화면이면 지우지 않고 알린다 | 데몬이 화면의 원본이라 브라우저만 지우면 다시 그릴 때 돌아온다 |
| FR-UQF-38 | 찾기 줄이 빈칸으로 열렸다 | 한 줄 선택이 검색어가 된다. 여러 줄이면 쓰지 않는다 | 편집기의 찾기와 같게 한다 |
| FR-UQF-39 | 모든 OS 에서 Ctrl+F 가 찾기였다 | mac 은 Cmd+F 만 찾기다. Windows·Linux 는 그대로다 | mac 의 Ctrl+F 는 셸·vim·less 의 키다. 다른 OS 에는 대신할 키가 없다 |
| FR-UQF-40 | 복사 길마다 알림과 끝의 빈 줄이 달랐다 | 모두 같은 글자를 쓰고 알린다. 끝의 빈 줄은 뺀다 | 같은 동작은 같은 결과를 내야 한다 |
| FR-UQF-41 | `~/` 경로는 링크가 아니었다 | 편집기의 홈으로 펼친다. 도구의 HOME 을 따로 둔 격리 인스턴스에서는 셸의 `~` 와 다를 수 있다 | 셸 출력에 흔한 꼴이다 |
| FR-UQF-42 | 표식이 8px 이고, 시작 줄이 밀려난 명령에는 표식이 없었다 | 왼쪽 여백 16px·아이콘 12px 이다. 밀려난 명령의 표식은 맨 윗줄에 선다. 터미널이 한 칸쯤 좁아진다 | 긴 출력도 복사할 수 있어야 한다 |
| FR-UQF-43 | 백그라운드 작업 알림 뒤의 표식이 알림 줄에 섰다 | 다시 그린 프롬프트 줄에 선다. 프롬프트를 찾는 범위는 1,000줄이다 | zsh 는 프롬프트를 다시 그릴 때 신호를 보내지 않는다 |
| FR-UQF-44 | 키운 뒤 다시 그리면 아래가 비었다 | 서버 기록의 새 줄로 화면을 채운다. 대체 화면 안에서 키운 경우는 채우지 않는다 | 브라우저의 xterm 과 같은 화면이어야 한다 |
| FR-UQF-45 | 1 MiB 를 넘는 OSC 52 를 말없이 버렸다 | 너무 커서 복사하지 못했다고 알린다 | NFR-UQF-3 |
