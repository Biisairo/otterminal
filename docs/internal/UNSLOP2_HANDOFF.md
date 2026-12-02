# 인계: UI·UX 정리 2차 (unslop 2) — 3차 착수 문서

> 작성: 2026-12-02 (2차 세션이 다시 씀). 1차 세션이 점검·계획, 2차 세션이 SRS·U1·P1·C7·C5·U2·X4·U3 을 끝냈다.
> 이 문서의 「착수 블록」이 이번 세션의 지시 전부다.

## 착수 블록

1. 이 문서 전체를 읽는다. 이어서 `docs/internal/UNSLOP2_SRS.md` 전체(요구·결정 D-UN2-*·§9 개정 목록)를 읽는다. 방향은 `docs/internal/WEB_GUI_UNSLOP_SRS.md` §1.3·§1.4(다듬기 모드).
2. 아래 「남은 일」을 순서대로 한다. 항목마다 실패하는 테스트(단위 `web/js/test/unslop2-*.test.mjs` 에 더하거나 e2e `e2e/unslop2.spec.ts` 에 더함)를 먼저 쓰고 구현한다. SRS 의 해당 FR 을 코드에 맞게 구체화하고, 다른 SRS 를 개정하면 UNSLOP2_SRS §9 와 그 문서에 이전/새/이유를 적는다.
3. 묶음마다 커밋한다. 커밋 메시지에 AI 서명을 넣지 않는다. push 는 사용자가 시킬 때만, `git push git@bii:Biisairo/otterminal.git main:main`(origin 주소는 바꾸지 않는다 — 사용자 결정).
4. 사용자 결정이 필요한 갈림(특히 이전 SRS 결정과 부딪치는 것)은 **구현 전에** 선택지와 권장안을 붙여 묻는다. 모양을 묻는 질문에는 HTML 시안을 그려 PNG 로 보여 준다(아래 「시안 그리는 법」). 사용자는 예시를 원한다.

## 어디까지 왔나 (커밋)

| 커밋 | 항목 |
|---|---|
| `ffde68d6` | UNSLOP2_SRS 초안 |
| `55879f60` | U1 새 창 이름 = 첫 탭 폴더 이름(겹치면 ` 2`), P1-1 기본 탭 `셸`·창 `창`·내 사람 참가자 `나`(보이는 이름만, 저장값 `Shell`) |
| `3d09892e` | P1-2 테마 미리보기 목업 문구 카탈로그화(`themePreviewHtml()` 함수), C7 한 줄 빈 상태 마침표 제거 |
| `7059b895` | C5 손잡이 얇게(분할 1px·칸 3px·패널 1px, 끄는 폭 유지, 패널 손잡이 `--z-raised`), U2 레일 이름 단어 경계에서만 꺾음 |
| `d728c182` | X4 지난 대화: 데몬 `chat::Service` 의 `user_log`(방마다 200, 메모리), `history` 연산, `POST /api/chat/history`, 웹 `ChatStore.merge`·`_chatHistory`. PEER_CHAT_SRS 머리에 개정 |
| `3aff670c` | C6 닫음(D-UN2-15): 버그가 아니었다. e2e 로 고정 |
| `468235ec` | P7 레일 배지를 아이콘 옆 위쪽으로. U3 뒤 깨진 TC-UIP-6 바로잡음 |
| `9dc703a2` | U6 샌드박스 단추 영어 라벨 `Sandbox`·툴팁 영어 |
| `e89f8d97` | P2 Run 빈 상태 명령 `<code>`, C2 자동 전환 폼 2열, P6 터미널 설명 굵은 글 → 따로 된 줄 |
| `e02380ea` | C1·C4·P4·U4·X1·X2·X3, 패널 손잡이 끄는 자리 보정(편집기 스크롤바를 덮던 것) |
| `fe08b56a` | P3 노드 이름 한 줄·지문 툴팁, P5 칸 수 조절 이름 |
| `9fb8052a` | U3 다른 화면이 쥔 칸: 주의 띠(`--attn` 바탕·`--on-attn` 글자, 단추 없음), 흑백·0.55 본문, 주의선 점선 테두리, 포커스 칸 강조선 테두리, 열린 탭 아래에만 강조선(포커스)·회색선(그 밖) |

전량 검사 마지막 결과(9fb8052a 시점): `npm run unit` 2158 통과, typecheck 통과, `make gates` 통과, 관련 e2e 통과, `cargo test --workspace --no-fail-fast` 실패 없음(d728c182 시점).

## 남은 일 (이 순서로)

3차 세션(2026-12-02) 뒤 남은 것: **U5**(6번), **C3**(7번), 마무리(8번). 나머지는 끝났다.

**진행 방식(사용자 지시, 2026-12-02):** 남은 일을 **전부 구현한 뒤 시험을 한 번에** 돌린다. 항목마다 e2e 를 돌리지 않는다(시험 대기가 시간 대부분이었다). 시험 코드는 구현 전에 써 두되 실행은 마지막에 몰아서 한다: `npm run unit`, `npm run typecheck`, `make gates`, 관련 e2e 전체(`--retries=1`, 로그는 파일로). 깨진 것을 그때 몰아서 고친다.

1. ~~**C6**~~ 끝남(D-UN2-15): 버그가 아니었다. 점검 스크립트가 닫기 뒤에 `Esc` 를 눌러 FR-UXF-4 대로 링이 섰다. e2e 로 고정만 했다.
2. ~~**P7**~~ 끝남. 레일 알림 배지 `1` 이 로봇 아이콘을 가린다 — `.ui-panel[data-rail] .sb-tab-badge`(`web/style-main-panel.css`, top:2px;right:2px). e2e 로 배지 rect 와 아이콘 rect 가 겹치지 않음을 잰다.
3. ~~**U6**~~ 끝남. 새 창 영역 단추: `web/index.html:200-201`. `#add-sandbox-window`(상자 아이콘, 라벨 `샌드박스`/`Box`, `새 창` 단추 **안**에 든 span) 와 `#add-preset`(책갈피 아이콘, 툴팁 `New window from default preset`, 라벨 `Preset`). 아이콘·라벨(데스크톱·모바일)·툴팁이 같은 기능을 말하게 맞춘다. 툴팁은 영어가 규칙(FR-TIP-2). 인계 1차 문서의 서술(한 단추에 셋이 섞임)은 코드와 달랐다 — 코드 기준.
4. ~~문구·글자~~ 끝남: P2·C2·P6.
5. ~~배치~~ 끝남: C1·U4·C4·P4·X1·X2·X3.
6. **U5** 모바일 상단 줄 + 탭 줄을 한 줄(48px)로 — 위험 R-3(단추 빠짐). 합치기 전에 단추 목록을 e2e 로 고정.
7. 세부: **C3**(대화상자 주 단추 채움·구분선 제거) — 남음. ~~P3·P5~~ 끝남.
   C3 메모(3차 세션): 채운 주 단추에는 강조색 위 글자 토큰이 없다(`--on-accent` 없음). `--on-attn` 처럼 `contrast.js` `deriveContrastTokens` 로 만들고 `theme-vars.js`·`style.css :root` 에 함께 둔다. `.ui-btn-primary` 를 전역으로 채우면 설정 저장 단추(FR-UXF-72)·커밋 단추도 바뀐다 — 대화상자(`.ui-modal-foot`)로 범위를 좁힐지 먼저 정한다. `UIKit.ask` 의 확인 상자는 이미 구분선이 없다(`.confirm-box>.confirm-btns{border-top:0}`); 구분선이 남은 곳은 `.ui-modal-foot{border-top}` 을 쓰는 킷 모달이다.
8. 끝나면: UNSLOP2_SRS 상태를 `승인·구현완료` 로(근거 줄 포함), `gen-decisions`, 점검 서버 탭 정리, 사용자에게 문서-코드 불일치 목록 보고.

각 항목의 점검 근거·고칠 방향은 아래 「점검에서 찾은 문제」(1차 세션 기록)에 있다.

## 사용자 결정 (유효)

UNSLOP2_SRS §2 의 D-UN2-1~14 가 정본이다. 요점:
- 범위 1~3순위 전부. U3 은 본문(칸 아무 데나) 클릭으로 가져온다(D-UN2-13). U3 모양은 D-UN2-14.
- 색은 **강조(색)·주의(색)·회색** 으로 부른다. "파란·노란" 이라 부르지 않는다(사용자 지적). 테마 토큰(`--accent`·`--attn`·`--text-muted`)을 쓴다.
- X4: 메모리 200, 디스크 없음(D-UN2-8). U2: 두 줄·단어 경계(D-UN2-9). C5: 두 단계 유지·얇게(D-UN2-12).
- X1(B) 접는 한 줄, X2 두 묶음(① 열린 방+온라인 사용자 = 전체, ② 들어간 방+들어간 개인채팅 = 내 것; 들어가도 ①에서 빠지지 않는다).

## 이 세션이 값을 치르고 배운 것

- **`$` 안에서 `cd` 를 쓰면 REPL 셸의 작업 폴더가 바뀐다**(`cd rust && cargo fmt` 뒤 모든 명령이 rust/ 에서 돌았다). `.cwd(경로)` 를 쓴다.
- 단위 시험 하네스(`web/js/test/harness.mjs` 의 `load`)는 vm 컨텍스트라 배열이 다른 realm 이다 — `assert.deepEqual` 은 `Array.from(...)` 로 꺼내 비교한다. 영어 카탈로그는 ko·en 을 함께 싣고 `expose:['I18N']` 뒤 `I18N.locale='en'`.
- 묶음 JS 를 싣는 시점에 `t()` 를 부르면 카탈로그 없이 싣는 시험들이 깨진다(`settings-sections` 등) — 문구는 그릴 때 부르는 함수 안에서 만든다.
- 타이밍 상수(`*_MS`)는 `core/constants*.js` 에만(TC-FR2-5). `constants.js` 에서는 `MS_PER_SEC` 정의 **뒤**에 둔다(앞이면 TDZ 로 전부 깨진다). `chat-store.js` 는 부팅 묶음, `constants-chat.js` 는 지연 `[chat]` 묶음이다.
- 탭 이름 표시는 `toolDisplayName`(layout-tree.js) 한 곳이고 전경 이름 설정이 꺼진 갈래가 따로 있다 — 거기를 놓치면 e2e `tab-names` 가 실패하고 그 시험이 설정을 끈 채로 끝나 뒤 시험 5개가 연쇄 실패한다.
- 부모가 `overflow-wrap:break-word`(`html:lang(ko) body`)를 물려준다 — 줄바꿈 규칙은 `overflow-wrap:normal` 을 직접 적는다. 말줄임표가 낀 줄은 `Range.getClientRects()` 가 같은 줄에 rect 둘을 준다 — 줄 수는 top 값의 개수로 센다.
- 얇은 손잡이의 넓힌 끄는 자리(`.ui-resize-handle::before`)는 옆 패널이 덮는다 — 손잡이에 `z-index` 를 준다. `elementFromPoint` 로 양옆 6px 를 잰다.
- 대비: `--on-attn` 은 `contrast.js` 의 `deriveContrastTokens` 가 만든다(ui.bg·textBright 중 나은 쪽을 흑/백 쪽으로 `liftContrast`). 새 색 토큰은 `theme-vars.js` 맵과 `style.css :root` 첫 페인트 값(기본 테마 파생값)을 함께 둔다.
- `release` 크레이트의 `latest_transport_error_is_go_url_error` 는 전체 실행에서 가끔 panic 하고 단독으로는 통과한다(네트워크 — 이번 변경과 무관).
- 시안 그리는 법: `/private/tmp/otterminal-unslop/shots/u3-mock*.html` + 같은 이름 `.cjs`(playwright chromium 으로 PNG). `otterctl open-url` 은 `file://` 을 못 연다 — 경로를 알려 주고 이 세션에서 `Read` 로 보여 준다. 마지막 확정 시안은 `u3-mock5.png`.
- e2e 산출물 경로를 고정하려면 `--output=/private/tmp/otterminal-unslop/pw-out`.

### 1차 세션이 배운 것

- **브라우저 컨텍스트를 동시에 여러 개 붙이면** 터미널 소유권이 옮겨 다녀 `.pn-dimmed` 흐림이 생긴다 — 점검 결과가 오염된다. **한 번에 하나**씩 붙인다.
- `app.testing.onToolActivity` 로 넣은 가짜 에이전트 활동은 서버 재동기화(FR-RSF-3)가 곧 지운다. 카드가 찬 활동 패널을 찍으려면 넣고 바로 찍거나 실제 에이전트를 띄운다.
- `e2e` 는 `npx playwright test e2e/<파일>.spec.ts` 로 따로 돌릴 수 있다(첫 실행에 서버 빌드 약 2분). `node_modules` 는 설치되어 있다.
- `make gates` 가 프론트 토큰(글자 크기·간격·색·전환·z-index·대비·i18n·조사·존댓말)을 강하게 잡는다. CSS 값은 토큰으로, 문구는 `web/js/i18n/{ko,en}.js` 카탈로그로만 넣는다. SRS 상태 값은 `초안 승인대기 승인·구현중 승인·구현완료 폐기 대체` 중 하나. SRS 를 바꾸면 `cargo run -q --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions` 로 `docs/internal/decisions.md` 를 다시 만든다.
- Serena 에는 이 프로젝트가 등록되어 있지 않다(등록하면 `.serena` 가 생긴다). 편집은 Edit 로 한다.


## 점검에서 찾은 문제 (1차 세션 기록 — 끝난 것: U1·U2·U3·C5·C7·P1·X4) (점검 근거: 아래 「점검 환경」)

### 1순위 — 쓰기 불편한 곳
- **U1** 창 이름이 모두 `Window` — `web/js/core/layout-controller.js:150`, `web/js/core/git-controller.js:71`. 결정 U1.
- **U2** 레일 모드에서 이름이 글자 중간에서 꺾인다(`Windo/w`, `api-/server`, `review/#128`) — 사이드바 레일, 활동 레일 카드. 줄바꿈 대신 말줄임.
- **U3** `.pn-dimmed`(다른 화면이 쥔 칸)가 blur + 회색 막 + 가운데 `클릭하여 포커스` 로 내용을 못 읽게 한다 — `web/style-modal.css:405-413`, 안내 요소는 `web/js/ui/renderer-pane.js:326`. 칸 둘에 같은 창을 띄우면 한쪽이 늘 이 상태. 라이트에서 특히 무겁다. 결정 U3 + Q1.
- **U4** 모바일 검색 막대: 입력칸이 단추 하나 폭(`검색...`), 긴 글 단추 `이전 기록에서 찾기` 가 자리를 먹는다. 입력이 남은 폭을 쓰고, 긴 글 단추는 아이콘으로. placeholder 는 `검색`.
- **U5** 모바일 상단 줄과 탭 줄이 각각 약 64px(실픽셀 기준 세로 화면의 15%). 가로 모드는 키바까지 더해 터미널이 절반 남짓. 한 줄(48px)로 합치는 방향.
- **U6** `새 창` 옆 아이콘 단추: 데스크톱 툴팁은 "New window from default preset", 아이콘은 상자, 모바일 라벨은 `샌드박스`. 실제 기능을 코드로 확인하고 아이콘·라벨·툴팁을 맞춘다.
- **X1** 모바일 채팅: `참가자` 를 누르면 목록이 채팅 전체를 덮는다 — `web/style-chat.css:109`(`position:absolute;inset:0`). 방 머리도 세 줄로 세로 화면의 약 30%. 결정 X1(B): 머리 아래 접고 펴는 한 줄 + 머리를 한 줄(이름 · 참가자 수 · `…`)로 줄이고 목적·만든 이는 머리를 눌러 펼친다.
- **X2** 들어간 방과 들어갈 수 있는 방의 차이가 이름 굵기(600)뿐 — `web/style-activity.css:140`(`.chat-room.joined`). 결정 X2 의 두 묶음.
- **X3** 탐색기 머리에 루트 이름(`~`)만 보이고 전체 경로·고른 파일 경로가 없다 — `web/style-editor.css:116`(`.ed-head-name`). 모바일도 같다. 머리에 루트 전체 경로(홈 아래는 `~/…`, 넘치면 앞쪽 말줄임 + 툴팁), 고른 파일의 경로를 탐색기 아래 한 줄(또는 편집기 탭 머리)에 보이고 복사 단추.
- **X4** 다른 화면에서 같은 방을 열면 지난 글이 없다. 결정 X4 + Q2.

### 2순위 — 일관성
- **C1** 설정의 저장 단추 위치가 탭마다 다르다(프로필·간선: 카드 밖 오른쪽 아래 흐린 단추, Claude: 왼쪽, 패널 레이아웃: 카드 안). 모든 탭 "카드 아래 오른쪽" 으로.
- **C2** Claude 설정 자동 전환 폼: 3열 격자에 라벨·입력 폭이 제각각, `자동 전환 꺼짐` 문장과 `켜기` 스위치가 중복. 라벨·입력 2열.
- **C3** 대화상자 주 단추(`만들기`)가 외곽선뿐이라 `취소` 와 같은 무게, 입력 아래 구분선이 걸린다. 주 단추를 채우고 구분선을 뺀다.
- **C4** 빈 상태 정렬: 활동 패널은 위, 메인 칸은 가운데. 가운데로 통일.
- **C5** 칸·패널 경계가 3~4px 회색 막대(다크는 밝은 회색, 라이트는 진한 회색). 1px 머리선, 끌기 자리는 hover 때만 드러낸다.
- **C6** 마우스로 설정을 닫아도 톱니 단추에 포커스 테두리가 남는다 → `:focus-visible`.
- **C7** 문장 끝 마침표가 섞였다(`열린 방이 없습니다.` 만 마침표).

### 3순위 — 다듬기
- **P1** 결정 P1. 테마 미리보기 목업의 `SESSIONS`(대문자 라벨 — slop 신호), `Split H`, `2 windows · 3 panes`, `ERR OK`.
- **P2** Run 빈 상태 `/otterminal:issue-tree 로 이슈 트리를 엽니다` 가 mono 와 본문 글꼴이 섞여 단어 중간에서 꺾인다.
- **P3** 채팅 온라인 목록: 노드 이름이 두 줄로 꺾이고 지문 해시(`967badc4cf03`)가 그대로 보인다 → 해시는 툴팁.
- **P4** 저장소 탭 빈 상태: `등록된 저장소가 없습니다` 아래가 비고 맨 아래 메모장·`~`·플러그인 목록이 떠 있어 관계가 안 보인다.
- **P5** 상단 칸 수 조절 `− 1 +` 에 이름이 없다.
- **P6** 터미널 설정 설명 안의 굵은 글 강조 → 색이나 따로 된 줄.
- **P7** 레일 알림 배지 `1` 이 로봇 아이콘을 가린다.

9단계 배치(스킬 순서): 간격(C5, U5, P7) → 색(U3, C6) → 아이콘(U6) → 문구(U1, P1, C7, P2, C2) → 글자(P6, U2) → 배치(C1, C2, U4, C4, P4, X1, X2, X3) → 세부(C3, P3, P5) → 그림(변경 없음, 수달은 빈 상태에만) → 움직임(변경 없음, 반복 움직임 3개는 실제 진행 상태).


## 점검 환경 (다시 쓸 수 있다)

- 따로 띄운 서버: otterminal 탭 `unslop-server`(탭 uuid `bead5d37-182e-43fa-9b4a-25811f284802`)에서 `rust/target/debug/otterminal start --foreground --port 61900`, 홈 `/private/tmp/otterminal-unslop`. 사용자의 실제 워크스페이스(포트 58146)는 건드리지 않는다. **2차 세션 시점에 그 탭은 이미 없었다**(`otterctl` 이 id 를 못 찾음) — 필요하면 새 탭을 열어 다시 띄운다. 바이너리를 새로 빌드하면 그 탭에서 다시 띄운다. 일이 끝나면 그 탭을 `otterctl close-tab --at bead5d37 --force` 로 닫는다.
- 찍기 스크립트: `/private/tmp/otterminal-unslop/shots/{shot,tour,tour2,tour3,tour4}.cjs` (`node <파일> desk|mob|tab`). 그림은 같은 폴더의 `*.png`.
- 지금 그 서버의 설정은 라이트 테마(GitHub Light)로 바뀌어 있고, 칸 2·나눈 칸·탭 몇 개와 채팅방 `#배포 점검` 이 있다.


## 변하지 않는 규약

- 전역 CLAUDE.md: 한국어 답, 스펙 → 테스트 → 코드, **새 코드에 주석 금지**, 커밋에 AI 서명 금지, 불명확하면 묻는다(질문은 선택지와 권장안을 함께).
- 완료 전: `npm run unit`, 관련 e2e, `npm run typecheck`, `make gates`(전부 통과). Rust 를 건드리면 `cargo test --workspace`.
