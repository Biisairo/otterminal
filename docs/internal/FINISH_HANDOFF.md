# 채팅 이미지·UI/UX 전수 조사 — 마무리 착수 문서 (UIUX-전수조사-4)

- 작성: 2026-12-01. 앞 세션(UIUX-전수조사-3)이 맥락 한도로 넘긴다.
- **상태: 끝남(2026-12-01, UIUX-전수조사-4).** 착수 블록 1~8 을 마쳤다(067fe4af~0d0065a6). 남은 것은 아래 「이 환경에서 못 하는 것」 둘이다. 조사 스펙 `e2e/uiux-sweep.spec.ts` 는 지웠다.
- 사용자 지시: **남은 일을 전부 하고, 끝나면 알린다.** 이번 일에 한해 푸시가 위임됐다(cf532b18 까지 푸시함). 커밋 메시지에 AI 서명을 넣지 않는다. 새 코드에 주석을 쓰지 않는다.
- 미추적 `docs/internal/TREE_ROOM_LOSS_ANALYSIS.md` 는 다른 작업의 것이다 — 건드리지 않는다. 미추적 `e2e/uiux-sweep.spec.ts` 는 조사용이다(아래 5에서 쓰고 지운다).

## 착수 블록 — 이 순서로 한다

1. **CI 확인.** `gh run list --limit 5` 로 cf532b18 의 verify·e2e·win-diag 를 찾아 `gh run watch <id> --interval 60`. 실패하면 원인을 고치고(SDD/TDD) 다시 푸시한다. `gh run rerun` 은 권한이 없다 — 흔들림이면 사용자에게 다시 돌려 달라고 한다.
2. **linux·win32 레이아웃 기준선.** CI 실패 아티팩트의 `test-results/ui-layout.<판>.json` 을 받아 **새 값 ∪ 옛 기준선에만 있는 키**(단, 옛 기준선에만 있는 키 가운데 스펙의 `EXPECTED_DIFF` 면제 패턴에 걸리는 것은 버린다 — 남기면 이름이 바뀐 새 키와 함께 면제 수가 늘어 게이트 40 을 넘는다, 0d0065a6) 로 `e2e/baseline/ui-layout.<판>.json` 에 합친다(`UIUX_SWEEP_HANDOFF.md` §2.4·§4.1). darwin 은 514fe664 에서 갱신했다. 커밋·푸시하고 CI 를 다시 본다.
3. **FR-UXS-56 의 남은 반쪽.** 런처 명령 미리보기(`rust/crates/ctl/gui/src/app.rs` `preview`)는 `break_anywhere=false` 로 낱말 중간 끊김을 고쳤다. 경로 구분자(`/`·`\\`)에서도 줄을 바꿀 수 있게 한다 — egui 가 어떤 글자에서 줄을 바꾸는지 먼저 확인하고(헤드리스 `egui::Context` 로 galley 를 만들어 줄 수를 재는 단위 시험), 복사되는 글(`line`)은 바꾸지 않는다.
4. **원 노드의 이미지 요청 거절 단위 시험.** `rust/crates/daemon/chat/src/tests_image.rs` 에 `img.get` 을 받은 원 노드가 방 참가자 아님·개인채팅 규칙(`party_ok`)으로 `img.none` 을 답하는 경우를 더한다(CHAT_IMAGE_SRS FR-CIM-22).
5. **전 화면 재조사.** `SWEEP_LOCALE=<ko|en> [SWEEP_THEME='GitHub Light'] E2E_PORT_BASE=62500 npx playwright test e2e/uiux-sweep.spec.ts --project chromium --retries 0 --reporter line --workers 1 --output /tmp/pw-out-x` 를 ko·en·ko+GitHub Light 로 차례로(동시에 돌리지 않는다) 돌리고 `/tmp/otter-uiux-sweep/*/findings.jsonl`·스크린숏을 본다. 새 결함은 `UIUX_SWEEP_FINDINGS.md` 에 적고 SDD/TDD 로 고친다. 끝나면 `e2e/uiux-sweep.spec.ts` 를 지운다. 새로 생긴 채팅 이미지 화면(칩·말풍선 격자·보기 창, 모바일 첨부 단추)도 본다.
6. **런처 화면 눈 확인(V-UXS-50~56).** 앞 세션은 창 캡처(`screencapture -l`)가 하얗게 나왔다. **사용자 화면 전체를 찍지 않는다**(사용자가 쓰는 화면이 찍혔다). 사용자 화면에 창을 띄우지 않는 방법(예: egui 헤드리스 렌더를 이미지로 뽑는 시험용 예제)을 찾고, 안 되면 사용자에게 확인 절차를 알린다. 임시 패치는 되돌린다.
7. 게이트 전부(`UIUX_SWEEP_HANDOFF.md` §5 — `make gates` 의 `check-server-target.sh` 는 로컬 전용 기존 실패) → 푸시 → CI 세 OS 초록.
8. **사용자에게 보고**: 한 일, CI 결과, 아래 「이 환경에서 못 하는 것」.

## 이 환경에서 못 하는 것 (보고에 넣는다)

- U1 실기기 확인 — 사용자가 나중에 Android Chrome 에서 한다고 했다(손잡이로 선택 늘리기, 탭 커서). 원인·수정은 bf6966bd.
- 텔레그램 이미지의 실제 봇 왕복 — 가짜 Bot API 로만 시험했다(V-CIM-13·14).

## 앞 세션이 끝낸 것 (참고)

채팅 이미지 P2 웹(83a841ef)·P3 MCP(16241129, 보안 수정 5716c916·80785a82·07a610e4)·P4 텔레그램(300a66af), 런처 묶음 D(c4614b1c), darwin 기준선(514fe664), U1 편집기 선택(bf6966bd: 터치 기기에서 선택 안 공백 표시·같은 낱말 강조를 끈다 — 선택 중 글자 노드를 쪼개 Android 손잡이가 범위를 놓쳤다), 게이트(08015f17·2b0ad245), FR-UXF-95 개정 표시(cf532b18).
