# Chart

Stack: 바닐라 JS(프레임워크 없음, `web/js`)·CSS(`web/*.css`) 웹 UI + Rust 서버·데몬. 데스크톱 앱(`Otterminal.app`)은 같은 웹 UI 를 띄운다
Platforms: web 데스크톱(브라우저·앱), 모바일 웹(412×839 기준, `body.mobile`)
Visits: on

## Top tasks
1. 여러 터미널·에이전트 탭을 오가며 일한다 — 작업 영역(창·분할 칸·탭)
2. 에이전트 상태(진행·대기·완료)와 알람을 보고 그 탭으로 간다 — 오른쪽 작업 패널, 모바일 `에이전트` 칸
3. 저장소의 변경을 보고 커밋한다 — 저장소 탭 → Repo 창(변경·탐색기·편집기), Diff

## Users and context
개발자 한 사람이 책상에서 하루 종일 쓰는 도구(밀도 높음). 이동 중에는 폰 브라우저로 에이전트를 확인하고 짧게 답한다.

## Brand
- Color: Tokyo Night 계열 다크 기본 — `--bg #1a1b26`, `--accent #7aa2f7`, `--accent2 #9ece6a`(`web/style.css:152`). 테마는 사용자가 고른다(설정 ▸ 테마)
- Type: 시스템 UI 글꼴(`--sans` -apple-system), 터미널·코드는 `--mono`(Menlo 계열)
- Keep: 수달 마스코트(`web/assets/brand/otter-*.svg`, 빈 상태·연결 끊김), 상태 아이콘 세 가지(진행 `loader-circle`·대기 `hourglass`·완료 `circle-check`), Lucide 선 아이콘 한 벌(ICON_SET_SRS)
- Style: none

## Accepted
- AU-21 Git 사이드 밀도·커밋과 푸시 분리: 사용자 결정(15차·4차) "그대로"
- AU-29 셸 탭의 `Claude 계정…` 메뉴: 사용자 결정 2026-12-14, FR-CAC-83
- AU-22 작업 패널 계정 상세 기본 펼침: 사용자 결정 2026-12-14
- AU-17 `Telegram`·`Claude` 라벨 글꼴 차이(`lang="en"`, FR-B-5): 사용자 결정 2026-12-14
- AU-07 영어 UI 에서 왼쪽 패널 탭이 아이콘만: D-35(사용자 지시)
- 모바일 서랍의 `×`: 사용자 지시 2026-12-14(AU-05 되돌림)
- status-dot (상태 점): 연결·작업 중·업데이트 표시는 상태이고 툴팁·aria-label 을 함께 가진다

## Off limits
- 터미널 렌더링(xterm 벤더 코드 `web/js/vendor`)
- 단축키 기본값·탭/창/분할 구조(사용자 결정 없이 바꾸지 않음)
