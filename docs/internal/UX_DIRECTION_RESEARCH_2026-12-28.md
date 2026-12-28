# UX 개선 방향 — ADE·IDE 와 견준 분석 (2026-12-28)

> 사용자 지시(2026-12-27): "모든 문제가 완벽하게 수정 된 이후 현재 동작을 무조건 유지하지 않아도 되니 다양한 ade, ide 의 동작들을 참고해 개선방향을 분석해보자."
> 이 문서는 분석과 권장 순서다. 구현하지 않았다. 고른 항목은 따로 SRS 를 쓴 뒤 만든다.
> 다른 제품의 동작은 2026-12-28 에 공식 문서에서 확인했다. 직접 써 보지 않았다.
> otterminal 의 지금 동작은 `fix/ux-qa-2026-12`(`19cf7e7ce`)의 사용자 문서·스펙·코드에서 확인했다.

## 1. 결론

**방향은 하나다. "묻고 지우는 앱" 에서 "지워도 되찾는 앱" 으로 옮긴다.**

감사는 문제가 되돌리기·닫기·재연결처럼 무언가를 잃을 수 있는 순간에 몰려 있다고 결론지었다. 이번 수정으로 확인창은 무엇을 잃는지 정확히 말한다. 하지만 파일 삭제와 변경 버리기는 확인창을 지나면 되찾을 길이 없다. VS Code·IntelliJ IDEA·GitHub Desktop·GitButler 는 확인창과 별도로 되찾을 자리를 둔다.

먼저 할 것으로 다섯을 권한다.

| 순서 | 안 | 한 줄 설명 | 크기 | 위험 |
|:-:|---|---|:-:|:-:|
| 1 | SF-1 | 닫은 터미널 탭을 5초 안에 되돌린다 | 소 | LOW |
| 2 | RC-1 | 지운 파일과 버린 변경을 서버가 잠시 보관한다 | 중 | MEDIUM |
| 3 | RC-2 | 저장하지 않은 편집을 되살린다. 되살릴 수 있으면 떠날 때 묻지 않는다 | 중 | MEDIUM |
| 4 | TM-1 | 긴 출력을 볼 때 그 명령을 화면 위에 고정한다 | 소~중 | LOW |
| 5 | KB-1 | 터미널 출력을 보통 글로 보는 화면을 둔다 | 중 | LOW |

RC-1 과 RC-2 는 사용자가 정한 동작을 바꾼다. 만들기 전에 6절의 물음에 답이 필요하다.

크기: 소 = 한 묶음 안에서 끝남, 중 = 서버와 화면을 함께 고침, 대 = 새 저장소나 새 화면이 필요함. 크기와 위험은 코드를 읽고 한 어림이다.

## 2. 조사한 범위

| 종류 | 제품 |
|---|---|
| 편집기·IDE | VS Code, IntelliJ IDEA, Zed |
| ADE·에이전트 | Orca, Claude Code(agent view · Remote Control · 되감기), Grok Build |
| 터미널 | Warp, iTerm2, Ghostty, Windows Terminal, Mosh |
| Git | GitHub Desktop, GitButler |

- Orca·T3 Code·cmux 의 편의 기능은 [`ADE_CONVENIENCE_RESEARCH_2026-12-24.md`](./ADE_CONVENIENCE_RESEARCH_2026-12-24.md) 에서 이미 다뤘다. 거기서 낸 안은 7절에서 지금 상태만 적는다.
- 터미널과 채팅의 전환은 [`TERMINAL_CHAT_SWITCH_RESEARCH_2026-12-24.md`](./TERMINAL_CHAT_SWITCH_RESEARCH_2026-12-24.md) 에서 다룬다.
- Cursor 의 문서 주소(`cursor.com/docs`)는 이제 `docs.grok.com/build` 로 넘어간다. 이 문서는 넘어간 자리의 이름인 Grok Build 로 적는다.

## 3. 감사의 되풀이되는 문제와 잇기

감사 보고서 6절의 일곱 묶음이다. 발견은 모두 고쳤다(FR-UQF-46 만 보류). 여기서는 같은 문제가 다시 생기지 않게 하는 방향을 본다.

| 묶음 | 이번에 고친 것 | 남은 방향 |
|---|---|---|
| 포커스가 돌아오지 않는다 | 자리마다 포커스를 돌려주게 했다 | KB-2. 큰 구역 사이를 오가는 길을 하나로 만든다 |
| 실패를 성공처럼 알린다 | 결과를 확인한 뒤에 알린다 | AG-1. 지나간 알림을 다시 볼 자리를 둔다 |
| 오류의 까닭을 말하지 않는다 | 코드마다 문구를 두었다 | CN-1. 끊겼을 때 무엇이 안전한지까지 말한다 |
| 끝난 일의 안내가 남는다 | 상태가 바뀌면 안내를 걷는다 | 따로 낼 안이 없다. 지금 방식이 맞다 |
| 키보드로 할 수 없다 | 목록에 화살표·Enter·메뉴 키를 넣었다 | GT-1. Diff 안의 이동과 스테이지까지 넓힌다 |
| 좁은 사이드가 넘친다 | 원문은 한 번만 보인다 | GT-3. 많은 파일은 본문의 넓은 화면에서 본다 |
| 시험이 실제 길을 지나지 않는다 | 위조 없는 시험을 더했다 | 제품의 동작이 아니므로 이 문서에서 다루지 않는다 |

여기에 감사의 첫 결론인 "무언가를 잃을 수 있는 순간" 이 더해진다. RC 와 SF 가 그것이다.

## 4. 영역별 분석

### 4.1 되돌리기와 편집 복구

**다른 제품**

| 제품 | 동작 | 출처 |
|---|---|---|
| VS Code | 저장하지 않은 변경을 자동으로 백업하고, 종료했다 다시 열면 되살린다(Hot Exit) | [1] |
| VS Code | 저장할 때마다 로컬 이력을 남긴다. 파일마다 50개, 256KB 이하 파일이 기본이다. 실수로 지운 파일도 이력에서 되살린다 | [2] |
| IntelliJ IDEA | 버전 관리와 별개로 프로젝트의 모든 변경을 기록한다. 밖에서 바뀐 것도 담는다. 기본 보관은 작업일 5일이다 | [3] |
| Zed | `restore_unsaved_buffers` 가 켜져 있으면 다시 열 때 편집을 되살리고, **닫을 때 저장할지 묻지 않는다** | [4] |
| Zed | 원격 연결이 끊겨도 저장하지 않은 변경은 로컬에 남는다 | [5] |
| Orca 휴대폰 앱 | 앱이 강제로 끝난 뒤 저장하지 않은 파일 편집을 되살릴지 묻는다 | [6] |
| Claude Code | 프롬프트마다 체크포인트를 만들고 `/rewind` 로 코드와 대화를 되돌린다. 셸 명령만으로 바뀐 파일은 담지 않는다 | [7] |

**지금 otterminal**

- 저장하지 않은 편집은 브라우저 메모리에만 있다. 새로고침 전에 묻지만(D-UQF-2), 브라우저가 죽거나 휴대폰이 탭을 버리면 물을 틈 없이 사라진다.
- 저장한 뒤에는 앞의 내용으로 돌아갈 길이 Git 뿐이다. 메모장과 Git 저장소가 아닌 폴더에는 그것도 없다.
- 탐색기의 삭제는 영구 삭제다. Git 의 `Discard` 는 "되살릴 값이 없다" 고 알리고, 미리 stash 로 남기는 명령을 보여 주기만 한다.

**안**

**RC-1. 지운 파일과 버린 변경의 보관함.** 탐색기 삭제, Git 의 `Discard`·`Revert lines`, 충돌의 `Ours`·`Theirs` 가 파일을 바꾸기 직전에 원래 내용을 `$OTTERMINAL_HOME` 아래에 옮겨 둔다. 실행 직후 토스트의 `되돌리기` 로 바로 되찾고, 나중에는 `최근에 지운 것` 목록에서 되찾는다.

- **왜 OS 휴지통이 아닌가**: 영구 삭제는 사용자 지시였고, 까닭은 OS 마다 휴지통의 규약이 다르다는 것이었다(`EDITOR_TAB_SRS` D-7). VS Code 도 원격 환경에서는 휴지통을 쓰지 못해 영구 삭제가 될 수 있다고 적는다[8]. 서버가 가진 폴더 하나를 쓰면 세 OS 와 원격이 모두 같다.
- **되돌릴 때**: 그사이 파일이 또 바뀌었으면 덮지 않고 차이를 보인다. 에이전트가 같은 파일을 고치는 일이 잦기 때문이다.
- **위험 MEDIUM**: 지운 줄 알았던 `.env` 의 사본이 남는다. 폴더 권한은 `0700` 으로 하고, 보관 기한과 전체 크기에 상한을 두고, `지금 비우기` 를 둔다. 상한을 넘는 폴더는 보관하지 않으며, 그때는 지금처럼 영구 삭제라고 묻는다.

**RC-2. 저장하지 않은 편집 되살리기.** 앞 조사의 E-1 이다. 임시본의 자리와 `.env` 제외 규칙은 그 안을 따른다. 이번에 더하는 것은 하나다. **임시본이 저장된 편집만 있으면 떠날 때 묻지 않는다.** Zed 가 이렇게 한다. 임시본에서 뺀 파일이나 저장에 실패한 편집이 있으면 지금처럼 묻는다. D-UQF-2 를 바꾸는 것이므로 사용자의 결정이 필요하다.

**RC-3. 파일의 로컬 이력.** 편집기에서 저장할 때 앞의 내용을 남기고, 파일 메뉴의 `이력` 에서 견주고 되돌린다. RC-1 의 보관함을 그대로 쓴다. RC-1 을 써 본 뒤에 정한다. 에이전트가 고친 것까지 담으려면 IntelliJ IDEA 처럼 밖의 변경도 기록해야 하는데, 큰 저장소에서 드는 비용을 재지 않았다.

### 4.2 파괴적 동작의 안전장치

**다른 제품**

| 제품 | 동작 | 출처 |
|---|---|---|
| Ghostty | 닫은 창·탭·분할을 되돌린다. 기본 5초이고 macOS 에서만 된다 | [9][10] |
| iTerm2 | `Undo Close` 가 닫은 세션을 되살린다. 제한 시간 동안 프로그램은 계속 돈다. 보관을 켜면 시간이 지나도 내용은 돌아온다 | [11] |
| Warp | 닫은 탭을 60초까지 다시 연다 | [12] |
| GitHub Desktop | 버린 변경을 날짜가 붙은 파일로 휴지통에 둔다 | [13] |
| GitButler | 큰 동작 전에 상태 전체를 스냅숏으로 남기고 `Revert` 로 되돌린다 | [14] |
| Ghostty | 위험해 보이는 글을 붙여넣기 전에 묻는다. 프로그램이 bracketed paste 를 켰으면 기본으로 안전하다고 본다 | [10] |

**지금 otterminal**

- 한가한 **창**을 닫으면 5초 동안 되돌릴 수 있다. **탭**은 되돌릴 수 없다. 한가한 셸이면 묻지도 않고 끝낸다. 창보다 탭을 훨씬 자주 닫으므로 거꾸로다.
- `닫은 탭 다시 열기`(`Ctrl+Shift+U`)는 편집기·Diff·Git 탭만 연다.
- 붙여넣기에서 제어 문자를 뺀다. bracketed paste 를 켜지 않은 셸(macOS 기본 bash 3.2)에 여러 줄을 붙이면 줄마다 실행된다. 정상 동작으로 정했다(`BRACKETED_PASTE_SRS` 5절).

**안**

**SF-1. 닫은 터미널 탭 되돌리기.** 한가한 터미널 탭을 닫아도 5초 동안 셸을 끝내지 않는다. 토스트의 `되돌리기` 와 `Ctrl+Shift+U` 가 원래 자리에 되돌린다. 창 닫기의 유예(`WINDOW_CLOSE_UNDO_SRS`)를 탭으로 넓히는 일이다.

- 그 스펙은 탭을 비목표로 두었다. 까닭은 창보다 잃는 것이 작다는 것이었다. Ghostty·iTerm2·Warp 는 모두 탭까지 되돌린다.
- 실행 중이라 확인창을 지난 탭은 지금처럼 바로 끝낸다(D-WCU-2). 확인창에 `백그라운드로` 가 이미 있다.

**SF-2. 확인창의 원칙을 하나로.** 되찾을 수 있으면 묻지 않고 `되돌리기` 를 보인다. 되찾을 수 없으면 묻는다. RC-1 이 들어오면 탐색기에서 파일 하나를 지울 때의 확인창을 없앨 수 있다. 강제 푸시와 원격 브랜치 삭제처럼 밖에 닿는 동작은 계속 묻는다. Enter 가 실행인 규칙(D-UQF-3)은 그대로 둔다.

**SF-3. 여러 줄 붙여넣기 확인.** 프로그램이 bracketed paste 를 켜지 않았고 글에 줄바꿈이 있을 때만 줄 수와 첫 줄을 보이고 묻는다. zsh 처럼 켜는 셸에서는 뜨지 않으므로 평소에는 보이지 않는다. 크기 소, 위험 LOW.

### 4.3 줄 단위 Git

**다른 제품**

| 제품 | 동작 | 출처 |
|---|---|---|
| VS Code | Diff 에서 고른 줄만 스테이지한다. Diff 의 변경 사이를 키로 오가고, 통합 패치 형식의 접근성 화면이 있다 | [8][15] |
| IntelliJ IDEA | 덩어리와 줄마다 체크 상자로 커밋에 넣는다 | [16] |
| GitHub Desktop | 줄을 눌러 커밋에서 뺀다. 더하고 지운 줄이 섞인 묶음에서는 한 줄 버리기를 막는다 | [13] |
| Zed | `StageAndNext` 로 덩어리를 스테이지하고 다음으로 간다. 모든 파일의 변경을 한 화면에서 고친다 | [17] |
| Orca | `F7`·`Shift+F7` 로 변경 사이를 오간다. 모든 파일의 변경을 한 화면에 모아 보인다 | [18] |
| VS Code | 에이전트의 변경에서 본 파일에 `Mark as Reviewed` 를 단다. 파일이 또 바뀌면 표시가 풀린다 | [19] |

**지금 otterminal**

- 줄 단위 스테이지와 되돌리기는 이제 고른 줄에만 걸린다. 기능은 다른 제품과 같은 수준이다.
- Diff 머리의 `‹ ›` 는 앞뒤 **파일**로 간다. 한 파일 안에서 다음 변경으로 가는 단추나 키는 찾지 못했다. 스크롤바의 색 눈금을 보고 직접 내려간다.
- 파일이 40개면 Diff 를 40번 연다. 어디까지 보았는지는 사용자가 기억한다. 에이전트가 한 번에 많은 파일을 고치므로 이 부담이 커졌다.

**안**

**GT-1. Diff 를 키보드로 끝까지.** `F7`·`Shift+F7` 로 변경 사이를 오가고, 마지막 변경에서 한 번 더 누르면 다음 파일로 간다. `스테이지하고 다음으로` 를 둔다. 크기 소, 위험 LOW.

**GT-2. 본 파일 표시.** 변경 목록의 행에 `봤음` 을 둔다. 그 파일이 다시 바뀌면 저절로 풀린다. 목록 머리에 `12/40 봤음` 을 보인다. Diff 에 의견을 달아 에이전트에게 보내는 기능은 하지 않기로 했고(`TODO_CORE_SRS` 5절), 이 안은 거기에 닿지 않는다. 크기 소~중, 위험 LOW.

**GT-3. 모든 변경을 한 화면에서.** 파일마다 접을 수 있는 긴 화면 하나로 본다. 크기 대, 위험 MEDIUM. 큰 변경에서 느려지지 않게 하는 일이 대부분이다. GT-1 과 GT-2 를 써 본 뒤에 정한다.

### 4.4 터미널 기록과 명령 묶음

**다른 제품**

| 제품 | 동작 | 출처 |
|---|---|---|
| VS Code | 화면 위에 지금 출력의 명령을 고정한다. 누르면 그 명령으로 간다. 명령 메뉴에 `Copy Output` 과 `Rerun Command` 가 있다 | [20] |
| Warp | 긴 출력의 머리를 위에 고정한다. 기본이 켜짐이다. 명령·출력을 따로 또는 함께 복사하고, 한 묶음 안에서만 찾거나 줄을 거른다 | [21][22] |
| iTerm2 | 명령마다 표식을 두고 실패하면 붉게 바꾼다. 마지막 명령의 출력을 고른다 | [23] |
| Windows Terminal | 명령이나 출력 전체를 고르는 동작이 있다 | [24] |
| Warp | 창·탭·최근 묶음을 디스크의 SQLite 에 저장하고 다시 열 때 되살린다. 민감한 묶음을 지우는 방법을 따로 안내한다 | [25] |

**지금 otterminal**

- 명령 표식, 명령 사이 이동, 출력 복사, 끝남 알림이 있다. 표식의 원본은 데몬이 가지므로 숨은 탭에서도 정확하다.
- 긴 빌드 출력을 읽는 중에는 그것이 어느 명령의 출력인지 보이지 않는다.
- 명령 다시 실행, 명령 글 기록, 출력 접기는 비목표다(`COMMAND_MARKS_SRS` 6절).

**안**

**TM-1. 명령 고정.** 명령의 시작 줄이 화면 위로 밀려나면 그 줄을 맨 위에 고정한다. 누르면 시작 줄로 간다. 편집기의 고정 줄과 같은 모양을 쓴다. 이미 화면에 있던 글을 그리는 것이므로 명령 글을 신호에 싣지 않는다는 결정(D-CMK-5)을 지킨다. 전체 화면 프로그램에서는 보이지 않는다. 크기 소~중, 위험 LOW.

**TM-2. 표식 메뉴 넓히기.** `명령 복사`, `명령과 출력 복사`, `이 출력에서 찾기` 를 더한다. 오류를 에이전트나 동료에게 넘길 때 명령이 함께 있어야 뜻이 통한다. 크기 소, 위험 LOW.

**하지 않기를 권하는 것**: 명령 다시 실행은 되돌릴 수 없는 명령을 한 번의 클릭으로 돌린다. 셸의 `↑` 와 `Ctrl+R` 로 충분하다. PC 를 껐다 켠 뒤 옛 화면을 되살리는 것은 화면 내용을 디스크에 남겨야 한다. 화면의 비밀을 디스크에 이름 있는 파일로 남기지 않는다는 사용자 결정(D-DSK-12)과 부딪친다.

### 4.5 에이전트 상태와 알림

**다른 제품**

| 제품 | 동작 | 출처 |
|---|---|---|
| Claude Code agent view | `Space` 로 마지막 출력이나 물음을 들여다보고, 그 자리에서 답한다. 답이 필요한 것을 위에 둔다 | [26] |
| Orca | 알림을 다시 읽지 않음으로 돌린다. 작업 공간마다 소리를 끄되 점은 남긴다 | [27] |
| Orca | 끝난 일과 기다리는 일을 시간 순서로 모은 목록이 있다. 답이 필요한 항목은 지울 수 없다. 일부는 실험 기능이다 | [28] |
| Zed | 에이전트의 상태가 지금 창에 보이지 않을 때만 알림을 띄운다 | [29] |

**지금 otterminal**

- 상태·까닭·마지막 답·`다음 알림으로` 가 있고, 이번에 `오류로 멈춤` 이 더해졌다. 조사한 제품과 견주어도 모자라지 않는다.
- 탭을 한 번 보면 알림이 사라진다. 잠깐 들여다보고 "이따 답하자" 하면 다시 찾을 길이 없다. 알람의 이력과 "나중에" 는 별도 묶음으로 미뤄 두었다(`ATTENTION_FIRING_SRS` 의 비목표).

**안**

**AG-1. 나중에 보기와 최근 알림.** 알림과 카드 메뉴에 `나중에 보기` 를 두면 알림이 다시 선다. 종 목록 아래에 `최근 알림` 을 접어 두고 지나간 알림을 보인다. 메모리에만 두고 개수에 상한을 둔다. 크기 소~중, 위험 LOW.

**AG-2. 카드에서 들여다보고 답하기.** 카드를 펼치면 마지막 답 전체와 답 칸이 나온다. 보낸 글은 채팅의 사용자 글과 같은 길로 프롬프트가 된다. 입력창에 글을 넣지 않으므로 D-PSM-8 을 지킨다. 권한 확인에는 여기서 답하지 않고 터미널로 보낸다. 무엇을 허용하는지 화면 전체를 보고 정해야 하기 때문이다. 크기 중, 위험 MEDIUM.

**AG-3. 탭마다 알림 끄기.** 소리와 데스크톱 알림만 끄고 표시는 남긴다. 크기 소, 위험 LOW.

카드를 상태 순서로 다시 줄 세우는 것은 권하지 않는다. 상태가 바뀌어도 자리를 지키는 지금 방식은 정해진 동작이고, 자리가 움직이면 누르려던 카드가 바뀐다. `다음 알림으로` 가 같은 일을 한다.

### 4.6 재연결

**다른 제품**

| 제품 | 동작 | 출처 |
|---|---|---|
| Mosh | 끊기면 알리고 망이 돌아오면 이어진다. 친 글자를 먼저 그리고, 확인되지 않은 글자에 밑줄을 긋는다 | [30] |
| VS Code | 창을 다시 불러오면 도는 프로세스에 다시 붙는다 | [31] |
| Orca 휴대폰 앱 | PC 에 닿지 않으면 채팅 글을 줄 세워 두었다가 차례로 보낸다 | [6] |
| Claude Code Remote Control | PC 가 잠들거나 망이 끊겨도 돌아오면 저절로 다시 붙는다 | [32] |

**지금 otterminal**

- 데몬이 세션을 지키고, 끊긴 동안 친 글은 `보내기`·`버리기` 로 묻는다. 터미널 입력은 자동으로 보내지 않는 지금 방식이 더 안전하다. 그사이 다른 프로그램이 입력을 기다리고 있을 수 있기 때문이다.
- 띠는 끊겼다는 사실만 말한다. 얼마나 되었는지, 돌던 일이 안전한지는 말하지 않는다.

**안**

**CN-1. 끊김 띠가 안심시키게.** `연결 끊김 · 2분 전 · 실행 중인 작업은 서버에서 계속됩니다` 처럼 적는다. 서버가 멈췄는지 망이 끊겼는지 알 수 없을 때는 계속된다고 단정하지 않는다. 다시 붙으면 그사이 끝난 일을 AG-1 의 `최근 알림` 에서 본다. 크기 소, 위험 LOW.

친 글자를 먼저 그리는 방식(Mosh)은 지금은 권하지 않는다. 한글 조합과 전체 화면 프로그램에서 틀리게 그릴 위험이 크다. 원격에서 입력이 느리다는 불편이 확인되면 지연부터 잰다.

### 4.7 키보드와 접근성

**다른 제품**

| 제품 | 동작 | 출처 |
|---|---|---|
| VS Code | 터미널 출력·알림·호버를 글자 단위로 읽는 화면(Accessible View)이 있다. 터미널 안에서는 명령 사이를 오간다 | [15] |
| VS Code | 구역 사이를 옮기는 명령(`Focus Next Part`)과, 지금 자리에 맞는 접근성 도움말이 있다 | [15] |
| Claude Code | 화면 낭독기 모드가 상자와 애니메이션 대신 차례로 읽히는 글을 낸다 | [33] |

**지금 otterminal**

- 이번 수정으로 목록·탭·알림 센터를 키보드로 쓰고, `Ctrl+Shift+L` 로 터미널에서 나온다.
- 터미널 출력은 화면 낭독기가 읽지 못한다. 스펙은 xterm 의 화면 낭독기 모드에 맡긴다고 적었지만(`ACCESSIBILITY_BASELINE_SRS` E-1), 코드에서 그 모드를 켜는 자리를 찾지 못했다.
- 휴대폰의 글자 선택은 보이는 화면 안에서만 되고, 새 출력이 오면 풀린다.

**안**

**KB-1. 글로 보기.** 터미널의 출력을 보통 글(선택할 수 있는 HTML)로 보이는 읽기 전용 화면을 둔다. `마지막 명령의 출력` 과 `전체 기록` 을 고른다. 서버의 기록을 읽으므로 새 출력이 와도 움직이지 않는다.

- **한 화면이 세 가지를 푼다**: 화면 낭독기가 출력을 읽는다. 휴대폰에서 여러 화면에 걸친 글을 고른다. 브라우저의 찾기와 확대가 그대로 듣는다.
- 명령 표식이 있으면 명령마다 제목을 달아 낭독기의 제목 이동으로 오간다.
- 크기 중, 위험 LOW. 지연 묶음에 두면 부팅 크기가 거의 늘지 않는다. 긴 기록은 나눠서 싣는다.

**KB-2. 구역 이동을 하나로.** `Ctrl+Shift+L` 을 누를 때마다 목록 → 작업 영역 → 작업 패널로 돌게 한다. 지금은 목록과 작업 영역 사이만 오간다. `F6` 은 쓰지 않는다. htop 같은 터미널 프로그램이 쓴다. 크기 소, 위험 LOW.

**KB-3. 지금 자리의 단축키.** 단축키 목록(`Ctrl+Shift+/`)을 열면 지금 화면에서 듣는 키를 맨 위에 보인다. 크기 소, 위험 LOW.

### 4.8 모바일

**다른 제품**

| 제품 | 동작 | 출처 |
|---|---|---|
| Orca 휴대폰 앱 | 기다리는 에이전트에게 짧게 답하고, 사진을 붙인다. 키 줄에 에이전트 동작용 줄(Smart rail)을 켤 수 있다. 저장한 명령을 PC 와 함께 쓴다 | [6] |
| Claude Code | 일이 끝나거나 결정이 필요하면 휴대폰에 푸시를 보낸다. 연결된 터미널에 입력하는 동안에는 보내지 않는다 | [32] |

**지금 otterminal**

- 터치 스크롤, 키바, 알림 목록, 뒤로 가기, 저장 단추가 갖춰졌다.
- 브라우저를 닫으면 알림은 Telegram 으로만 온다. Telegram 에서는 답하지 못한다. 계정을 빼앗겨도 PC 를 움직일 수 없게 한 결정이다(D-URT-2). 이 결정은 유지하는 편이 맞다.
- 키바에 `⏎`·`Esc`·화살표는 있지만 숫자는 없다. 번호로 고르는 물음에 답하려면 화살표로 옮기거나 소프트 키보드를 올려야 한다. 키보드가 올라오면 물음이 보이는 자리가 줄어든다.

**안**

**MB-1. 에이전트용 키 줄.** 보고 있는 탭의 에이전트가 `기다림` 이면 키바 끝에 `1` `2` `3` 을 더 보인다. 화면의 물음을 해석하지 않고 키만 보낸다. 사용자가 누를 때만 나가므로 D-PSM-8 에 맞는다. 크기 소, 위험 LOW. 상태가 바뀌는 순간 손가락 밑의 단추가 달라지지 않도록 다른 키의 자리는 옮기지 않는다.

**MB-2. 긴 글 고르기.** KB-1 이 푼다. 따로 만들지 않는다.

웹 푸시는 뒤로 미룬다. 알림이 브라우저 회사의 푸시 서버를 지나므로 회사 규정에 따라 정보보호팀 승인이 먼저다. Orca 도 푸시에 프로젝트와 에이전트의 글이 실려 푸시 서버와 APNs·FCM 에 닿을 수 있다고 적는다[27].

## 5. 권장 순서

| 차례 | 안 | 효과 | 크기 | 위험 | 바꾸는 결정 |
|:-:|---|:-:|:-:|:-:|---|
| 1차 | SF-1 닫은 터미널 탭 되돌리기 | 높음 | 소 | LOW | `WINDOW_CLOSE_UNDO_SRS` 비목표 1 |
| 1차 | RC-1 지운 것의 보관함 | 높음 | 중 | MEDIUM | `EDITOR_TAB_SRS` D-7, FR-EDT-83 |
| 1차 | RC-2 편집 되살리기 | 높음 | 중 | MEDIUM | D-UQF-2 |
| 1차 | TM-1 명령 고정 | 높음 | 소~중 | LOW | 없음 |
| 1차 | KB-1 글로 보기 | 높음 | 중 | LOW | `ACCESSIBILITY_BASELINE_SRS` E-1 |
| 2차 | AG-1 나중에 보기·최근 알림 | 중간 | 소~중 | LOW | 알람 이력 비목표 |
| 2차 | GT-1 Diff 키보드 | 중간 | 소 | LOW | 없음 |
| 2차 | GT-2 본 파일 표시 | 중간 | 소~중 | LOW | 없음 |
| 2차 | MB-1 에이전트용 키 줄 | 중간 | 소 | LOW | 없음 |
| 2차 | TM-2 표식 메뉴 | 중간 | 소 | LOW | 없음 |
| 2차 | CN-1 끊김 띠 | 중간 | 소 | LOW | 없음 |
| 2차 | SF-2 확인창 원칙 | 중간 | 소 | MEDIUM | 삭제 확인 필수(FR-EDT-83). RC-1 뒤에 한다 |
| 3차 | AG-2 카드에서 답하기 | 중간 | 중 | MEDIUM | 없음 |
| 3차 | SF-3 · AG-3 · KB-2 · KB-3 | 낮음 | 소 | LOW | SF-3 은 `BRACKETED_PASTE_SRS` 비목표 2 |
| 써 보고 정함 | RC-3 로컬 이력, GT-3 한 화면 Diff | 중간 | 중~대 | MEDIUM | 없음 |

순서의 까닭은 셋이다. 잃는 것을 먼저 막는다. 이미 있는 부품(창 닫기의 유예, 명령 표식, 서버 기록)을 잇는 일을 먼저 한다. 사용자 결정을 바꾸는 일은 답을 받은 뒤에 한다.

부팅 JS 상한은 1,151,500 B 이고 마지막 측정은 ko 1,141,062 B(`cfa13e7d1`)다. 남은 자리가 10 KB 남짓이므로 새 화면은 모두 지연 묶음에 둔다.

## 6. 사용자가 정할 것

**사용자의 답(2026-12-28)**

- Q1: 보관하지 않는다. 지금처럼 영구 삭제다. RC-1 은 만들지 않는다.
- Q2: 지금대로 둔다. 임시본을 만들지 않고 D-UQF-2 를 유지한다. RC-2 는 만들지 않는다.
- Q3: Q1 이 되지 않았으므로 묻지 않는다. 확인창을 그대로 둔다. RC-1 뒤에 하기로 한 SF-2 도 전제가 없어졌다.
- Q4: TM-1(명령 고정)과 KB-1(글로 보기)만 만든다. 순서는 TM-1 → KB-1 이다. SF-1(닫은 탭 되돌리기)은 필요 없다고 했다.
- Q4 개정(2026-12-28): TM-1 을 만든 뒤 KB-1 은 만들지 않기로 했다. 무엇인지 설명을 들은 사용자의 결정이다.

아래 표는 답을 받기 전의 물음과 권장이다.

앞의 답이 뒤의 답을 바꾸므로 하나씩 정한다.

| # | 물음 | 권장 |
|:-:|---|---|
| Q1 | 지운 파일과 버린 변경을 서버에 잠시 보관할까. 영구 삭제로 정한 결정을 바꾼다 | 보관한다. 기한 7일, 크기 상한과 `지금 비우기` 를 둔다. 기한은 올린 첨부 파일의 보관 기한과 맞췄다 |
| Q2 | 편집을 되살릴 수 있으면 떠날 때 묻지 않을까. D-UQF-2 를 바꾼다 | 임시본이 있는 편집만 묻지 않는다 |
| Q3 | Q1 이 되면 파일 하나를 지울 때의 확인창을 없앨까 | 보관함을 써 본 뒤에 정한다 |
| Q4 | 1차의 다섯을 어떤 순서로 만들까 | SF-1 → RC-1 → RC-2 → TM-1 → KB-1 |

## 7. 앞 조사에서 낸 안의 지금 상태

| 안 | 상태 |
|---|---|
| A-1 다음 알림으로, A-2 완료 알림에 마지막 답, A-3 이미지·파일 넣기 | 2.1.1 에 들어갔다 |
| E-1 저장하지 않은 편집 되살리기 | 만들지 않았다. 이 문서의 RC-2 로 잇는다 |
| A-4 고른 내용 넣기, A-5 지난 세션 찾기, A-6 한도 뒤 이어 하기, T-1 자주 쓰는 명령, T-2 터미널 모드 초기화, E-2 PDF·Mermaid | 변경 기록에서 찾지 못했다. 앞 문서의 권장이 그대로 유효하다. 터미널 우클릭의 `화면 지우기` 는 T-2 와 다른 기능이다 |

## 8. 권하지 않는 것

| 기능 | 까닭 |
|---|---|
| 에이전트 작업의 체크포인트 | Claude Code 가 `/rewind` 로 이미 한다. 앱이 하나 더 만들면 되돌리는 길이 둘이 되어 어긋난다 |
| 에이전트의 변경을 하나씩 받아들이기(Zed·VS Code) | 에이전트가 터미널에서 직접 파일을 쓴다. 가로챌 자리가 없다. GT-2 와 줄 단위 되돌리기로 푼다 |
| 자동 저장 | 앞 조사의 결론과 같다. 에이전트가 같은 파일을 고치므로 저장 시점은 사용자가 정한다 |
| 명령 다시 실행, 옛 화면의 디스크 보관 | 4.4 |
| 친 글자를 먼저 그리기 | 4.6 |
| Telegram 에서 권한 답하기, 웹 푸시 | 4.8 |

## 9. 확인하지 못한 것

- 다른 제품은 문서로만 보았다. 문서와 실제 동작이 다를 수 있다.
- 크기와 위험은 어림이다. RC-1 의 디스크 사용량, KB-1 의 긴 기록에서의 속도, GT-3 의 큰 Diff 에서의 속도는 재지 않았다.
- KB-1 이 실제 화면 낭독기에서 잘 읽히는지, MB-1 이 실제 휴대폰에서 편한지는 기기로 확인해야 한다.
- 사용 빈도 자료가 없다. 효과의 높고 낮음은 감사의 발견과 동작의 성격으로 판단했다.

## 10. 출처 (2026-12-28 확인)

VS Code 의 문서는 공식 문서 저장소의 원문으로 읽었다.

1. VS Code, Save / Auto Save · Hot Exit: <https://github.com/microsoft/vscode-docs/blob/main/docs/editing/codebasics.md>
2. VS Code, Local file history: <https://github.com/microsoft/vscode-docs/blob/main/docs/editing/getting-started/userinterface.md>
3. IntelliJ IDEA, Local History: <https://www.jetbrains.com/help/idea/local-history.html>
4. Zed, All settings(`session`): <https://github.com/zed-industries/zed/blob/main/docs/src/reference/all-settings.md>
5. Zed, Remote development: <https://github.com/zed-industries/zed/blob/main/docs/src/remote-development.md>
6. Orca, Mobile companion: <https://orca.dev/docs/mobile>
7. Claude Code, Checkpointing: <https://code.claude.com/docs/en/checkpointing>
8. VS Code, Staging and committing: <https://github.com/microsoft/vscode-docs/blob/main/docs/sourcecontrol/staging-commits.md>
9. Ghostty, Keybind actions(`undo`): <https://ghostty.org/docs/config/keybind/reference>
10. Ghostty, Config(`undo-timeout`, `clipboard-paste-protection`): <https://ghostty.org/docs/config/reference>
11. iTerm2, Menu items(`Undo Close`): <https://iterm2.com/documentation-menu-items.html>
12. Warp, Tabs: <https://docs.warp.dev/terminal/windows/tabs/>
13. GitHub Desktop, Committing and reviewing changes: <https://docs.github.com/en/desktop/making-changes-in-a-branch/committing-and-reviewing-changes-to-your-project-in-github-desktop>
14. GitButler, Operations History: <https://docs.gitbutler.com/features/timeline>
15. VS Code, Accessibility: <https://github.com/microsoft/vscode-docs/blob/main/docs/configure/accessibility/accessibility.md>
16. IntelliJ IDEA, Commit and push changes: <https://www.jetbrains.com/help/idea/commit-and-push-changes.html>
17. Zed, Git: <https://github.com/zed-industries/zed/blob/main/docs/src/git.md>
18. Orca, Diff viewer: <https://orca.dev/docs/review/diff-viewer>
19. VS Code, Review and revert agent changes: <https://github.com/microsoft/vscode-docs/blob/main/docs/agents/run/review-code-edits.md>
20. VS Code, Terminal shell integration: <https://github.com/microsoft/vscode-docs/blob/main/docs/terminal/shell-integration.md>
21. Warp, Sticky command header: <https://docs.warp.dev/terminal/blocks/sticky-command-header/>
22. Warp, Block actions: <https://docs.warp.dev/terminal/blocks/block-actions/>
23. iTerm2, Shell integration: <https://iterm2.com/documentation-shell-integration.html>
24. Windows Terminal, Shell integration: <https://learn.microsoft.com/en-us/windows/terminal/tutorials/shell-integration>
25. Warp, Session restoration: <https://docs.warp.dev/terminal/sessions/session-restoration/>
26. Claude Code, Agent view(연구 미리보기): <https://code.claude.com/docs/en/agent-view>
27. Orca, Notifications: <https://orca.dev/docs/notifications>
28. Orca, Agents feed: <https://orca.dev/docs/activity>
29. Zed, Agent panel: <https://github.com/zed-industries/zed/blob/main/docs/src/ai/agent-panel.md>
30. Mosh: <https://mosh.org/>
31. VS Code, Terminal advanced(persistent sessions): <https://github.com/microsoft/vscode-docs/blob/main/docs/terminal/advanced.md>
32. Claude Code, Remote Control: <https://code.claude.com/docs/en/remote-control>
33. Claude Code, Accessibility: <https://code.claude.com/docs/en/accessibility>

Grok Build 의 체크포인트(<https://docs.grok.com/build/agents-window/agent/overview>)도 확인했다. 파일만 되돌리고 대화는 지우지 않는다. 8절의 판단과 같은 까닭으로 안에 넣지 않았다.
