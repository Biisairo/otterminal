# 모바일 터미널 한국어 입력·키보드·알람 이동 — 착수 문서 (MOBILE-IME-1)

- 작성: 2026-12-01. 앞 세션(UIUX-전수조사-4)이 맥락 한도로 넘긴다.
- 작업 위치: 저장소 루트(`main`). 문서와 코드가 다르면 코드가 기준이다.
- 사용자 지시: **문제를 다 해결한 다음 v2.0.0 릴리즈를 다시 한다.** 커밋 메시지에 AI 서명을 넣지 않는다. 새 코드에 주석을 쓰지 않는다. 푸시는 위임됐다.
- 미추적 `docs/internal/TREE_ROOM_LOSS_ANALYSIS.md` 는 다른 작업의 것이다 — 건드리지 않는다.

## 착수 블록 — 이 순서로 한다

1. `git status` 로 작업 트리를 확인한다. 직전 커밋은 이 문서를 넣은 커밋이다.
2. **결함 1·2 (갤럭시 Chrome 터미널).** 아래 §2 의 실기기 진단으로 원인이 거의 특정됐다. SDD/TDD 로 고친다 — 스펙은 `ALERT_MOBILE_CONTEXT_SRS`(FR-MKB-2~7·13·14) 에 개정으로 적고, e2e(mobile-touch) 로 잴 수 있는 불변식(예: ⌨ 로 열 때 `inputmode` 를 걷은 뒤 포커스를 **다음 프레임**에 다시 준다 — 같은 틱에 blur·focus 를 하지 않는다)을 시험으로 둔다.
3. **실기기 확인.** 사용자의 서버는 오래된 `dev` 빌드다(2026-12-01 기준 47시간 가동, 오늘 커밋 전). 고친 코드를 사용자 PC 에 띄우는 것은 **사용자에게 먼저 묻는다**(`otterminal start` 는 데몬 세션을 유지하며 서버를 교체한다 — 이 세션 자체가 그 위에서 돈다). 띄운 뒤 사용자에게 갤럭시에서 `<주소>/?diag=1` 로 §2.3 의 재현 순서를 다시 해 달라고 하고, [전송] 로그(`/tmp/otterminal-diag-<ms>.txt`, 서버가 /api/upload 로 받는다)를 읽어 한국어가 `compositionstart`/`beforeinput insertCompositionText` 로 들어오는지, ⌨ 재오픈에 `vv.resize kbH>0` 이 생기는지 본다.
4. **결함 3 (알람 목록 → 탭 이동).** §3. 실기기 자료가 아직 없다 — 사용자에게 `?diag=1` 로 알람 카드(상단 "Work" 시트)를 누르는 순간을 기록해 달라고 한다. 원인을 모른 채 고치지 않는다.
5. 게이트 전부(`UIUX_SWEEP_HANDOFF.md` §5 — `make gates` 의 `check-server-target.sh` 는 로컬 전용 기존 실패. 그 뒤 검사들은 개별로 돌린다) → 커밋 → 푸시 → CI 세 OS.
6. **릴리즈 v2.0.0 다시.** §4. 사용자가 `.app` 번들을 2.0.0 에 넣을지 아직 답하지 않았다 — 묻는다(§5).

## 1. 지금 상태

- main = 6bcdd8ef(+ 이 문서 커밋). 판은 `2.0.0`(rust/Cargo.toml), CHANGELOG 의 [2.0.0] 은 옛 2.0.1·2.0.2 를 합친 것이다.
- 사용자 지시로 **v2.0.0·v2.0.1·v2.0.2 태그와 v2.0.1 Release 를 모두 지웠다.** 지금 원격의 v2.x 는 태그 `v2.0.0`(6bcdd8ef) 하나뿐이고 Release 는 없다(Latest 는 v1.3.7).
- v2.0.0 release 실행 46585594896 은 2회차에서 게이트 셋은 통과했고 e2e-gate 가 실패한 뒤 **사용자가 취소했다.** 결함을 고친 뒤 다시 낸다.
- 이 세션이 끝낸 것: 067fe4af(FR-CIM-22 시험) · f98eaa0b(런처 미리보기 줄바꿈 FR-UXS-56) · ebaab08b(모바일 첨부 칩 E8) · b22ad031(런처 자리표시 D6) · 21b8b9f0(TC-UXF-94 개정) · 241622ef·0d0065a6(linux·win32 레이아웃 기준선) · cd40c6d0(문서 정리) · 6bcdd8ef(2.0.0).
- `e2e/attention-mobile-touch.spec.ts`: 모바일 활동 시트의 알람 카드 클릭 → 그 탭으로 이동을 재는 시험(에뮬레이션 통과). 카드 생성은 `app.testing.onToolActivity` 로 넣는다 — 서버 활동 목록 재동기화가 가짜 활동을 곧 지우므로 넣고 같은 evaluate 안에서 누른다.

## 2. 결함 1·2 — 실기기 진단 (갤럭시, Android 10 UA, Chrome 158, 360×731 dpr3)

### 2.1 사용자 보고
- 터미널에서 **한국어만** 입력되지 않는다(영어는 된다).
- 새로고침 직후 ⌨ 로 키보드가 **한 번만** 열린다. 키보드를 닫으면 새로고침 전에는 다시 열리지 않는다.

### 2.2 로그 요지 (`/tmp/otterminal-diag-1796108064354.txt`, 145줄 — /tmp 라 사라질 수 있어 요지를 옮긴다)
```
0.81 active=body  kbUp=false
1.89 touchstart tgt=mkb-btn(⌨) → 1.90 focusin textarea.xterm-helper-textarea   (첫 ⌨: 포커스가 없던 상태에서 새로 잡음)
2.03 vv.resize h=403 kbH=356                                               (키보드 올라옴)
8.75 SEND "f" / keydown key="f" code=70 comp=false dp=true ime=- q=0      (영문: 진짜 키코드, 229 아님)
8.98 "y" 9.18 "g" 9.35 "f" 9.54 "f" → 10.08~11.32 Backspace ×20          (사용자가 한국어도 쳤다 — 그 입력은 이벤트가 0건)
13.92 vv.resize kbH=0                                                      (키보드 닫힘 → keyboard-up true→false → _kbSuppressAll 로 inputmode=none)
15.26 ⌨ → focusout/focusin (allow) · 15.84 ⌨(sticky) → focusout (suppress) · … 이 짝이 18.05 까지 3번 되풀이
     — 그동안 vv.resize 가 한 번도 없다 = 키보드가 다시 올라오지 않았다
```
- keydown/beforeinput/composition/input 리스너는 window 캡처로 모두 걸려 있다(`web/js/ui/diag.js:172`). 한국어 입력이 **아무 이벤트도 내지 않았다**는 것이 핵심이다.

### 2.3 해석 (가설 — 실기기로 확인할 것)
- 키가 진짜 키코드(70)로 오고 한글 자모는 0건 = Chrome 이 키보드에 **텍스트 입력 연결을 주지 않은(TYPE_NULL 류) 상태**의 모습이다. 그 상태의 키보드는 키코드로만 보낼 수 있어 영문은 오고 한글은 버려진다.
- 그 상태를 만드는 것으로 보이는 자리: `web/js/ui/term-input.js` 의 `_kbApply`(모바일이면 `inputmode='none'`)·`_kbAllow`(속성을 걷고 **같은 틱에** `blur()` → `focus()`). Chrome 이 입력 연결을 다시 세울 틈이 없어 `none` 일 때의 연결이 남는 것으로 본다. 첫 ⌨ 가 열린 것은 그때 포커스가 없어(`active=body`) 새 연결이 섰기 때문이다.
- 결함 2(재오픈 실패)도 같은 자리다: 닫힘 → `_kbSuppressAll`(`mobile-controller.js` `_mobileVvApply` 의 `wasUp&&!isUp`) → 다음 ⌨ 의 `_kbAllow` 가 같은 틱 blur/focus → 키보드가 안 뜬다.
- 고칠 후보: `_kbAllow` 에서 `inputmode` 를 걷고 blur 한 뒤 **다음 프레임(`TIMERS` 의 rAF 경로)** 에 focus. 사용자 제스처의 일시 활성(약 5초) 안이므로 키보드 표시는 허용된다. 그래도 안 되면 `inputmode` 방식 자체를 재검토한다(ALERT_MOBILE_CONTEXT_SRS D-10 이 그 결정을 적었다 — 바꾸면 이전/새/이유를 기록).
- `interactive-widget=resizes-visual`(index.html:9) 이라 Android 에서도 `vv` 로 오르내림을 잰다 — 로그의 kbH=356/0 이 그것을 보인다.

### 2.3a 결론 (정정 2026-12-02) — 위 가설은 틀렸다
- 실기기에서 반증됐다. 다음 프레임 focus 를 넣은 판(9445672d)에서도 재오픈이 실패했고, 그 전 판(v1.3.7)도 같았다. 아무 속성이 없는 `textarea` 하나뿐인 실험 페이지에서도 한글 이벤트가 0건이었다. 사용자는 "어떤 페이지를 가도 똑같다" 고 확인했다.
- 원인은 otterminal 이 아니라 휴대폰의 Chrome·키보드 쪽이다. 같은 틱의 blur·focus 와는 관계가 없다.
- 사용자 결정: "무시하자, 알아서 고쳐지겠다" — 이 건(결함 1·2)은 닫는다. 9445672d 의 코드(다음 프레임 focus)는 해가 없어 그대로 둔다. ALERT_MOBILE_CONTEXT_SRS FR-MKB-4 의 개정 이유도 같은 내용으로 정정했다.

### 2.4 앞 세션이 배제한 것
- a1f3871c(편집기 렌더 포커스): 편집기 탭에만 건다 — 터미널과 무관.
- bbb2961a 의 `TermBlink`: `cursorBlink` 옵션만 바꾼다 — 입력칸을 건드리지 않는다.

## 3. 결함 3 — 상단 알람 목록을 눌러도 그 에이전트 탭으로 가지 않는다
- 모바일 상단에는 🔔(`#attn-badge`)가 없다(`display:none`). 사용자가 말한 "upper alarm list" 는 상단 **"Work — everything that is running"** 단추가 여는 활동 시트(에이전트 카드)로 본다 — 확인할 것.
- 카드 클릭 → `attn.jumpToTool` + `mobile.nav.actSheetLeave`(`agents-controller.js:447`). 에뮬레이션에서는 이동이 맞다(`e2e/attention-mobile-touch.spec.ts` 통과).
- 실기기 후보: 카드가 native DnD(`draggable`, FR-AAP-21)라 터치가 끌기로 해석되거나, 사용자 서버가 옛 빌드인 것. 자료(diag 로그) 없이 고치지 않는다.

## 4. 릴리즈 절차 (값을 치르고 배운 것)
- 순서: `rust/Cargo.toml` 판 → `cd rust && cargo update -w --offline` → CHANGELOG → `chore(release): vX` 커밋 → 푸시 → `git tag -a vX -m vX` → 태그 푸시 → `release.yml`(게이트 세 OS → 빌드 → e2e-gate → publish).
- **`gh run rerun`·`gh run cancel` 은 dongyo12 계정에 권한이 없다(403).** 사용자 PC 의 gh 에는 관리자 계정 Biisairo 도 로그인돼 있다(`gh auth switch` 는 사용자가 판단).
- macOS 게이트가 흔들린다: `otter-shared-humancmd tests::client_info`(no_helper), `otter-shared-edgerelay relay_end_to_end_rejects_non_edge`(loopback Post canceled). 로컬 60회는 통과. 다시 걸리면 사용자에게 재실행을 부탁하거나, 원인을 고친다(가짜 소켓 2초 마감·연결 대기).
- e2e-gate 실패(2회차)는 아직 보지 않았다 — `gh run view 46585594896 --log-failed` 로 먼저 본다.
- 판 링크 목록(CHANGELOG 끝)은 1.2.0 이후 갱신하지 않는 것이 관례다.

## 5. 사용자에게 아직 물어야 하는 것
- **macOS `.app`**: 빌드하면 CLI 바이너리만 나온다. GUI_APP_SRS FR-GUI-3~7·9(빌드·배포 — `Otterminal.app`·`-gui` 산출물·`.desktop`·릴리스 CI·OFL 고지)와 FR-GUI-8(CLI 의존 게이트)가 **구현되지 않았다**(`scripts/build.sh` 에 `--gui` 없음, release.yml 에 없음). 2.0.0 에 넣을지 다음 판으로 미룰지 답을 받지 못했다. 넣는다면 GUI_APP_HANDOFF §2.2~2.4 부터 읽는다.

## 6. 변하지 않는 규약
- CLAUDE.md: 중·대 규모는 SRS(IEEE 29148) → 시험(RED) → 구현(GREEN). 결정이 갈리면 질문은 한 번에 하나, 권장 답과 함께. 동작이 바뀌면 이전/새/이유를 기록한다. 새 코드에 주석 금지.
- 게이트: `make lint`·`make typecheck`·`npm run unit`·`node scripts/check-e2e-waits.mjs`·`scripts/check-e2e-private.sh`·`cd rust && cargo fmt --all --check`·clippy·`make gates`(server-target 제외).
- e2e 는 한 번에 한 회차만 돈다(`E2E_PORT_BASE=62500`, `--output /tmp/...`). 모바일 터치는 `--project mobile-touch`(`*-touch.spec.ts`).
- 빌드 캐시는 비웠다(`cargo clean`, 177.7 GiB) — 첫 빌드가 오래 걸린다.
- 사용자 화면 전체를 캡처하지 않는다.
