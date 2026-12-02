# 인계: 글꼴 변경 기능 + v2.0.1 릴리스 마무리

> 작성: 2026-12-03 (theme-color-2 세션, 맥락 기준에 닿아 넘김). 이 문서의 「착수 블록」이 다음 세션의 지시 전부다.

## 착수 블록

1. 이 문서 전체를 읽는다. 작업 트리는 깨끗하다(`git status`). 직전 커밋은 이 문서를 더한 커밋이고, 그 앞이 `1b85aa5d` 다.
2. 사용자 지시(2026-12-03): **"e2e 잠시 멈추고 터미널 및 UI 글꼴 변경 기능을 넣어서 2.0.1 로 올리자."** — 글꼴 기능을 먼저 만들고, 그것까지 넣어 v2.0.1 로 낸다.
3. 「남은 일」을 순서대로 한다. 사용자 CLAUDE.md 규칙: 중·대 규모는 **인터뷰 → 스펙(IEEE 29148, `docs/internal/`) → 시험 → 구현**. 질문은 한 번에 하나, 권장안을 붙여서. 새 코드에 주석을 쓰지 않는다. 커밋에 AI 서명 금지.
4. push 는 `git push git@bii:Biisairo/otterminal.git main:main`, 태그도 같은 원격.

## 지금 상태

- `main` 은 원격과 같다(`1b85aa5d` 까지 push 됨, 이 문서 커밋은 아직 push 전).
- 원격 태그 `v2.0.1` 은 `1b85aa5d` 를 가리킨다. **릴리스는 아직 한 번도 나가지 않았다**(GitHub Release 없음).
  - 첫 태그(`34045936`)는 gate 의 Linux 단위 시험 경합(`gittest` ETXTBSY)으로 실패 → `1b85aa5d` 에서 재시도로 고침 → 사용자 승인으로 태그를 옮김.
  - 두 번째 릴리스 실행 `46985499041`: gate·빌드 전부 성공, **e2e-gate 실패** — 같은 커밋의 e2e 워크플로 `46985499120` 에서 **ubuntu 8번 조각(job 143858053970)** 이 실패했다. 사용자가 e2e 를 잠시 멈추라고 해 원인 로그는 아직 보지 못했다.
  - **유력한 원인**: `e2e/ui-layout-defaults.spec.ts` V-LAY-1 의 OS 별 기준선. 이 세션은 `e2e/baseline/ui-layout.darwin.json` 만 다시 떴다(`LAYOUT_BASELINE=write`). `ui-layout.linux.json`·`ui-layout.win32.json` 은 테마색 행·테마 목록 높이 변경 이전 값이다. 스펙 주석에 따르면 러너가 새로 뜬 기준선을 아티팩트로 올린다 — `gh api repos/Biisairo/otterminal/actions/runs/46985499120/artifacts` 로 찾아 받아 `e2e/baseline/` 에 커밋한다. 로그: `gh run view --repo Biisairo/otterminal --job 143858053970 --log`(ANSI 를 걷고 `failed`·`Error:` 로 찾는다). Windows 8번 조각도 같은지 본다.
- 이 PC 의 `gh` 계정은 저장소 관리자 권한이 없어 **실패 잡 다시 돌리기(`gh run rerun`)가 안 된다**. 다시 돌리려면 사용자가 GitHub 화면에서 누르거나, 새 커밋에 태그를 다시 붙여 push 한다.
- 릴리스 워크플로(`.github/workflows/release.yml`)는 태그 push 로 돈다. gate(3 OS 단위 시험, 13~30분) → 빌드 → e2e-gate(같은 커밋의 e2e 워크플로 결과를 최대 75분 기다림) → publish.

## 남은 일 (이 순서로)

1. **글꼴 변경 기능 — 인터뷰부터.** 사용자 요청 원문: "터미널 및 UI 글꼴 변경 기능". 설계 전에 코드베이스를 조사한다:
   - 이미 있는 것: 설정 `termFontSize`·`uiFontSize`·`chatFontSize`(크기만, `web/js/core/settings-schema.js`), 데스크톱 GUI 의 글꼴(`rust/crates/ctl/gui/src/font.rs`·`fonts.rs`, 임베드 NotoSansKR 부분 글꼴, GUI_APP_SRS §3.9 묶음 F), 웹 CSS 변수 `--mono` 등.
   - 정할 것(예): 글꼴 목록을 고르게 할지 자유 입력인지, 시스템 글꼴 감지, 웹 글꼴 내려받기 여부, 터미널(xterm) 과 편집기(CodeMirror) 를 함께 바꿀지, 데스크톱 GUI 도 따를지, 저장 위치(서버 설정 한 값).
   - 스펙 → 시험 → 구현. 부팅 JS 상한(NFR-PRF-12, 1,151,500 B)의 지금 여유는 약 59 KB 다(`node scripts/check-boot-bytes.mjs`). 화면 코드는 지연 묶음 `[settings]`(`web/bundles.txt`)에 둔다.
2. **CI e2e 실패 고치기** — 위 「지금 상태」 의 기준선 문제를 확인하고 고친다.
3. **CHANGELOG** `[2.0.1]` 항목에 글꼴 기능을 더한다(판 번호는 이미 2.0.1, `rust/Cargo.toml`).
4. **시험 한 번에**: `npm run unit`, `npm run typecheck`, `make gates`, 관련 `cargo test`, 그리고 `make e2e`(로컬 8조각 병렬, 약 30분. 직전 전체 실행은 2,404건 전부 통과).
5. **커밋 → push → v2.0.1 태그를 새 커밋으로 옮긴다.** 원격 태그를 덮어쓰는 일이므로 **옮기기 직전에 사용자에게 확인**한다(지난번 승인은 그때 한 번의 것이다). 옮기는 명령: `git push <원격> :refs/tags/v2.0.1 && git tag -d v2.0.1 && git tag -a v2.0.1 -m v2.0.1 && git push <원격> v2.0.1`.
6. 릴리스 실행을 `gh run watch <id> --repo Biisairo/otterminal --exit-status` 로 끝까지 보고, `gh release view v2.0.1` 로 애셋이 올라갔는지 확인한 뒤 사용자에게 보고한다.

## 이 세션에서 끝낸 것 (전부 `main` 에 있다)

| 커밋 | 내용 |
|---|---|
| `19be0080` | 테마색 HSV 마무리(Rust GUI `theme_color.rs`, e2e `theme-color.spec.ts`, 문서, HSV 함수 지연 묶음 `hsv.js`, 부팅 상한 1,151,500 B — PERF D-84) |
| `b547da5f` | 묶음 JS 줄 앞 들여쓰기 걷기(PERF D-85, 부팅 JS −59 KB), 레이아웃 기준선(darwin)·TC-CMP-19 전제 |
| `45f842b2`·`288f1ffe` | 데스크톱 GUI 자동 업데이트(`GUI_SELF_UPDATE_SRS` 구현완료)와 보안 보강 |
| `fe975446` | R1 e2e 를 D-83 에 맞춤, 테마 목록 높이 300px |
| `34045936` | 판 2.0.1·CHANGELOG |
| `1b85aa5d` | `gittest` ETXTBSY 재시도 |

## 배운 것 (같은 값을 다시 치르지 않게)

- REPL 의 `$` 는 작업 폴더가 바뀌는 일이 있다 — 모든 명령에 `.cwd(ROOT)` 를 준다(`ROOT=/Users/dykim/personal/otterminal`, cargo 는 `ROOT+'/rust'`).
- `AskUserQuestion` 이 다른 스크립트가 돌거나 오래 걸린 스크립트 안에서 부르면 창이 열리지 않고 멈춘 적이 두 번 있다. 열리지 않으면 스크립트를 멈추고 글로 묻는다.
- 게이트 규칙: `/bin/sh` 같은 OS 경로는 platform 크레이트 밖에 두지 못한다(`otter_shared_platform::POSIX_SH`). SRS 상태 필드는 enum 값만(`대체` 등 — 설명은 다음 줄로). `승인·구현중` 이면 상태 아래 `> **남은 것**:` 줄이 있어야 한다. SRS 에 `D-` 결정을 더하면 `cargo run -q --locked --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions` 로 `decisions.md` 를 다시 만든다.
- 설정 스키마·CLI 도움말을 바꾸면 Go 정답 자료(`rust/crates/ctl/cli/testdata/go_cli_golden*.json`)도 같이 고친다(전례 있음).
- 화면 배치가 바뀌면 `LAYOUT_BASELINE=write npx playwright test e2e/ui-layout-defaults.spec.ts` 로 darwin 기준선을 다시 뜬다. linux·win32 기준선은 로컬에서 뜰 수 없다 — CI 아티팩트에서 받는다.
- 설정 창 높이는 탭과 상관없이 고정이다(UI_KIT FR-UIK-12). 행을 더하면 그 탭이 넘치는지 잰다(`.modal-body` 의 scrollHeight vs clientHeight, 1280×720).
- 부팅 JS 게이트는 로케일 파일(`web/js/i18n/ko.js`)을 원본 그대로 센다. 화면에서만 쓰는 문구는 조각 파일(`settings.ko.js` 등)에 둔다.
- 점검 서버를 띄울 때는 반드시 `--home` 을 준다(사용자 `~/.otterminal` 을 건드린 사고가 있었다). e2e 하네스는 격리돼 있어 그걸 쓰는 편이 안전하다.

## 유효한 사용자 결정

- 테마색: D-TCH-1~11(`THEME_COLOR_HSV_SRS`). 강조색 대비는 재지 않는다(D-TCH-11).
- GUI 업데이트: D-GUP-1~6(`GUI_SELF_UPDATE_SRS`). cosign 서명 검증은 하지 않는다(R-1 감수).
- 판 번호는 패치(2.0.1)로 낸다 — 사용자 지시. 새 기능이 있어 semver 상으로는 마이너라는 점은 이미 알렸다.
