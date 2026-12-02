# 인계: 테마색 HSV (THEME_COLOR_HSV_SRS) — 2차 착수 문서

> 작성: 2026-12-02 (1차 세션, 맥락 기준에 닿아 넘김). 이 문서의 「착수 블록」이 다음 세션의 지시 전부다.

## 착수 블록

1. 이 문서 전체와 `docs/internal/THEME_COLOR_HSV_SRS.md` 전체를 읽는다(상태 `승인·구현중`, 결정 D-TCH-1~10, 가정 A-1~7 은 사용자 승인됨).
2. 1차 작업은 WIP 커밋 하나로 들어가 있다(`git log -1`). Rust GUI·e2e 가 아직 옛 `seedColor`·`seedTheme` 을 보므로 그 시험들은 지금 깨진 상태다 — 남은 일에서 고친다. push 하지 않았다.
3. 「남은 일」을 순서대로 한다. 사용자 지시: 남은 구현을 **전부 끝낸 뒤 시험을 한 번에** 돌린다(항목마다 e2e 금지). 질문은 사용자 결정이 꼭 필요할 때만, 선택지와 권장안을 붙여 한 번에 하나.
4. 커밋 메시지에 AI 서명 금지. push 는 사용자가 시킬 때만 `git push git@bii:Biisairo/otterminal.git main:main`.

## 한 것 (WIP 커밋)

| 파일 | 내용 |
|---|---|
| `docs/internal/THEME_COLOR_HSV_SRS.md` | 새 SRS(승인). D-TCH-10(중간 밝기 대비는 사용자가 감수) 추가됨 |
| `web/js/core/theme-vars.js` | `seedTheme` 구간을 `themeColorTheme(theme,color)`·`themeBgHue`·`tcFlipL`·`tcMove`·`THEME_BG_HUE`(무채색 16종 표)·`TC_*` 상수로 교체. `applyThemeObj`·`getAppliedTheme` 가 새 함수를 부른다 |
| `web/js/core/contrast.js` | `hsvOfHex`·`hexOfHsv` 추가 |
| `web/js/ui/themes.js` | 전역 `seedColor` → `themeColor` |
| `web/js/core/settings-table.js`·`settings-schema.js` | 키 `seedColor` → `themeColor`(저장 몸통이 스키마 키로만 서고 PUT 이 통째로 바꾸므로 옛 키는 다음 저장 때 사라진다) |
| `web/js/core/constants.js` | `SEED_LAST_KEY` → `THEME_COLOR_LAST_KEY='otter.themeColorLast'` |
| `web/js/core/settings-theme.js` | `_renderThemeColorRow`(스위치·지금 색·hex·초기화·견본 8개(H 만)·H/S/V range 셋·막대 색 띠), `_themeColorChanged`, `_paintThemeColorHint`. HSV 상태는 `this._tcHsv`(S=0 에서 색상이 사라지지 않게) |
| `web/index.html` | `#theme-color-row` + `#theme-color-sliders`, 편집기 안내 `.tc-hint` |
| `web/js/i18n/{ko,en}.js` | `html.theme_color`·`_hint`·`_reset`·`_h`·`_s`·`_v` (옛 `theme_seed*` 삭제) |
| `web/style-modal.css` | 옛 `#theme-seed-row`·`.seed-*` 규칙을 `#theme-color-row`·`.tc-*` 로 교체(모바일 터치 하한 포함) |
| `scripts/check-contrast.mjs` | 메인색 표본 → 테마색 표본(색상 8 × L {0.15,0.95} × C {0,0.04}), 강조색 대비(3:1 또는 원래의 80%) 검사 추가 |
| `web/js/test/theme-color.test.mjs` | 새 단위 시험 14건 — **전부 통과** |
| `web/js/test/seed-color.test.mjs` | `git rm` 함(TC-FR1-2 의 Nord 고정값 시험도 함께 빠졌다 — SRS §8 에 적을 것) |

## 남은 일 (이 순서로)

1. **대비 게이트 미달 5건 — 사용자에게 보이고 정한다(FR-TCH-13 이 그렇게 요구한다).** 모두 VSCode Dark Modern 의 강조색 대 배경: `@oklch(0.15,0.04,90|135|180|225)` 2.65~2.84, `@oklch(0.95,0.04,315)` 2.90 (기준 3:1, 원래 3.64 의 80% = 2.91). 권장안: 강조색만 `liftContrast` 로 3:1 까지 끌어올린다(포커스 링과 같은 방식). 대안: 그대로 감수(D-TCH-10 과 같은 취지).
2. **Rust 데스크톱 GUI 포팅(GUI_APP_SRS FR-GUI-72)** — `rust/crates/ctl/gui/src/seed.rs` 의 `seed_theme` 을 웹 `themeColorTheme` 과 **같은 수식·같은 연산 순서**로 바꾼다(`theme_bg_hue` 는 카탈로그에서 bg·accent 가 같은 테마를 찾아 표를 쓴다, 표 16종을 Rust 에도 둔다). `settings.rs` 는 `themeColor` 를 읽는다(필드 이름도 바꾼다). `theme.rs` `resolve` 가 새 함수를 부른다. 시험: `tests/seed.rs`·`tests/theme.rs`·`tests/settings.rs`. 벡터 생성기 `rust/crates/ctl/gui/tools/gen_seed_vectors.mjs` 를 새 함수용으로 고쳐(잘라 싣는 구간 표지 `const SEED_MIN_CHROMA`·`/** FR-SEED-9a` 는 이제 없다 — `const TC_MIN_CHROMA` 부터 `function getAppliedTheme` 앞까지) `testdata/seed_vectors.json` 을 다시 만든다. 표본은 HSV 몇 개 + 각 테마의 기본 bg(동일 반환) + 형식 밖 + 알파.
3. **e2e** — `e2e/theme-seed.spec.ts` 를 `e2e/theme-color.spec.ts` 로 바꿔 쓴다(TC-TCH-7·8): 켜고 range 를 움직이면 `--bg` 가 그 색, 놓으면 `themeColor` 저장, 초기화 = 지금 테마의 기본 bg, 테마를 바꿔도 `--bg` 유지, 편집기 안내(`.tc-hint`), 390px 에서 손잡이·단추가 행 안·터치 하한. `seedColor` 를 쓰는 다른 e2e·단위 시험이 있는지 텍스트 검색으로 확인(`rg seedColor`).
4. **문서** — `THEME_SEED_COLOR_SRS` 상태를 `대체`(근거: THEME_COLOR_HSV_SRS), `GUI_APP_SRS` FR-GUI-72·TC-GUI-18 개정(이전/새/이유), THEME_COLOR_HSV_SRS §8 에 `REFACTOR3_FE_REST1_SRS` TC-FR1-2(삭제된 Nord 고정값 시험) 기록. 주석에 남은 옛 SRS 이름(`theme-vars.js:53`·`git/history.js:88`·`contrast.js:82`)은 뜻이 맞는지 보고 필요하면 고친다.
5. **화면 확인** — 점검 서버로 데스크톱·모바일(390px)·다크·라이트에서 테마색 행을 찍어 본다.
6. **시험 한 번에** — `npm run unit`(부팅 JS 상한 NFR-PRF-12 를 특히 본다 — 직전 여유가 약 300 B 였다), `npm run typecheck`, `make gates`, `cargo test -p otter-ctl-gui`(패키지 이름은 Cargo.toml 에서 확인), 관련 e2e(`theme-color`, `theme`, `settings*`, `touch-targets`, `a11y-axe`).
7. SRS 상태 `승인·구현완료`(근거 줄), `gen-decisions`, 커밋, 사용자에게 보고(문서-코드 불일치 목록 포함).

## 이 세션이 배운 것

- **점검 서버는 반드시 `--home` 을 준다**: `<release 바이너리> start --foreground --port 61900 --home /private/tmp/otterminal-unslop`. `HOME=` 만 바꾸면 사용자의 실제 `~/.otterminal` 데몬에 붙어 `server.json` 포트·`bin` 링크까지 바꾼다(실제로 사고가 났다 — 아래).
- 웹 자산은 바이너리에 임베드된다 — 화면 확인 전에 release 빌드를 다시 한다: `cargo build --quiet --release --locked -p otterminal --target aarch64-apple-darwin`(`.cwd('rust')`, RUSTFLAGS 는 `scripts/lib/repro-rustflags.sh`). e2e 도 이 자리를 쓴다.
- REPL 의 `$` 에 `.cwd(...)` 를 써도 이후 셸 작업 폴더가 바뀌는 일이 있었다 — 모든 명령에 `.cwd(ROOT)` 를 준다.
- 실제 무채색 판정 기준은 OKLCH 채도 0.005(그 아래는 hex 반올림이라 색상을 믿을 수 없다). 54종 중 16종.

## 열린 사고 (사용자에게 이미 보고함, 사용자 답 없음)

1차 이전 세션(unslop 2)에서 점검 서버를 `--home` 없이 띄워 사용자 `~/.otterminal` 이 바뀌었다. `server.json` 포트는 58146 으로 되돌렸다. 남은 것: `~/.otterminal/bin` 의 `otterctl`·`edit` 등 링크가 `rust/target/debug/otterminal` 을 가리킨다(그래서 `make gates` 의 debug 빌드가 그 파일을 바꾼다), 데몬이 그때의 바이너리로 교체됐다. 사용자가 앱을 다시 시작하면 정리될 것으로 본다(확인 안 됨). 다음 세션은 이것을 건드리지 않는다.
