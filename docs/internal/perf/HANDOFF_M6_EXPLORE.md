# 인계 — M5 다음: 추가 최적화 탐색 (2026-11-28)

## 착수 블록 (다음 세션의 지시 전부)

**할 일**: otterminal 프론트(`web/`)와 서버(`rust/` — webserver·daemon·shared)에서 **추가로 최적화할 수 있는 부분을 탐색해 보고한다.** 구현하지 않는다(구현은 사용자 확인 뒤). 보고는 항목마다 ① 무엇이 비싼가 ② 측정 근거(숫자·도구·조건, 없으면 "추정"이라고 적고 재는 법) ③ 기대 효과 ④ 위험 ⑤ 우선순위(높음/중간/낮음) ⑥ 이미 한 일(M0~M5)과 겹치지 않음의 근거. 보고는 한국어, 쉽게, 끝에 어린아이도 이해할 비유.

**순서**
1. 아래 「먼저 읽을 것」을 읽는다 — 이미 한 것과 겹치지 않게.
2. 후보를 찾는다. 텍스트·파일 검색은 rg, 심볼 추적은 LSP → Serena(사용자 CLAUDE.md §1).
3. 측정이 필요하면 `scripts/perf/` 도구로 잰다(아래 규약).
4. 보고서를 `docs/internal/perf/EXPLORE_M6_<날짜>.md` 로 남기고 사용자에게 요약한다. 다음 마일스톤(M6) 이슈는 사용자 확인 뒤에 만든다.

## 어디까지 왔나

- M0~M4: `perf-m1` → main 병합 끝. 결과 `docs/internal/PERF_OPTIMIZATION_SRS.md` §7.1~7.5.
- M5(활성 부하 입력, FR-ACT-1~5): 브랜치 `perf-m5`, worktree `/Users/me/personal/otterminal-pf5`, 커밋 **`bbb2961a`**(이 문서는 그 뒤 커밋). main 병합은 **사용자 확인 대기**. 결과 SRS §7.6, `perf/M5_RESULT_2026-11-28.md`.
  - 포커스가 아닌 보이는 터미널 출력은 공용 타이머 100 ms 묶음(D-67, `web/js/ui/term-output.js`).
  - 알림 맥박: 규칙 하나 + 합성 레이어, 초당 8회, 지연 묶음 `attnpulse`(D-65·D-66·D-68, `web/js/core/attn-pulse.js`).
  - 커서 깜빡임은 입력·포커스 뒤 10초(D-69, `web/js/ui/term-blink.js`).
  - `--app` 창과 일반 탭은 렌더러를 나눠 쓰지 않는다(FR-ACT-5).

## 먼저 읽을 것

- `docs/internal/PERF_OPTIMIZATION_SRS.md` §1.4(결정 D-1~D-69), §2.4(비목표), §3(요구), §7(단계별 결과)
- `docs/internal/perf/M5_BASELINE_2026-11-28.md` §4(발견), `M5_RESULT_2026-11-28.md` §2~§6(남은 위험)
- `docs/internal/perf/SPA_PROFILE_2026-11-24.md` §2·§2-1·§3 — 아직 재지 않은 것: **Run 그래프·채팅**
- `docs/internal/perf/M4_RESULT_2026-11-25.md` §4 — 남은 서버 깨어남(채널 ping·`stats:` 발행·toolclient 심장박동)
- `docs/internal/perf/AGENT_RULES.md`(경로·운영 보호), `perf/STATUS.md`

## 탐색 후보 (이 세션이 본 실마리 — 확인되지 않은 것이다)

- M5 뒤에도 load 에서 Chrome CPU 27~44%, GPU 10~17% 다. 포커스 칸만 출력할 때의 비용, 보이는 칸 8개의 WebGL 컨텍스트 수(칸마다 하나), xterm 해석 비용.
- 알림 맥박의 메인 스레드 2.5~3.0%(초당 8회 스타일 재계산) — 규칙이 맞추는 요소 수를 줄일 여지.
- 서버·데몬 활성 부하: M4 는 유휴만 쟀다. load 의 서버 CPU 1~3%·CSW 200/초 (5.1 짧은 시험).
- 부팅 JS 상한 여유 25 B(1,149,975 / 1,150,000) — 다음 변경은 곧바로 걸린다.
- 큰 파일 diff·문서 렌더 202 ms(SPA_PROFILE §2-1-3) 같은 1회성 긴 작업.
- Run 그래프·채팅 미측정.

## 값을 치르고 배운 것

- **CSS `steps()` 는 Chrome 의 프레임을 줄이지 않는다.** 무한 애니메이션은 BeginFrame 마다 그린다. 프레임은 트레이스 `viz` 의 `Display::DrawAndSwap`(ph X)로 센다(`scripts/perf/browser-metrics.mjs`).
- 표식마다 CSS 변수를 쓰면 상속 때문에 칸 전체가 스타일을 다시 계산한다(메인 5%대). 규칙 하나 + `will-change` 가 가장 쌌다.
- 측정은 **번갈아** 재야 한다(`scripts/perf/m5-ab.sh`). 다른 에이전트가 같은 기계에서 돌아 시각이 다른 회차는 0.3~0.8%p 흔들린다. 열린 직후의 일회성 일은 `scenario.mjs --settle-s` 로 구간 밖에 둔다.
- 긴 측정은 REPL 스크립트 안에서 기다리지 말고 **별도 탭에서** 셸 스크립트로 돌린다(스크립트가 끝나면 남은 반복이 멈춘다). 탭 화면에서 완료를 판정할 때 명령 줄에 찍힌 완료 문자열과 헷갈리지 않게 실행마다 다른 표시를 쓴다.
- 격리 인스턴스에 `otterctl` 을 쓰려면 브라우저가 구독을 마쳐야 한다 — `#boot` 가 사라진 뒤 2초 기다린다.
- e2e 의 `globalSetup` 은 소스에서 바이너리를 직접 빌드한다. 돌릴 때: `OTTER_E2E_RUN=/private/tmp/<이름> OTTER_E2E_KEEP_PEERS=1 PLAYWRIGHT_BROWSERS_PATH=$HOME/Library/Caches/ms-playwright rust/scripts/hermetic.sh npx playwright test <스펙>`.
- `hermetic.sh` 는 HOME 을 바꾸므로 `PLAYWRIGHT_BROWSERS_PATH` 를 줘야 한다.
- TimerHub `every` 는 `immediate` 로 한 번 돈 뒤 첫 주기 하나를 건너뛴다(단위 시험에서 안정 상태를 재라).
- 측정 바이너리: worktree 의 `otterminal-pf5base`(main `d455c3b2`)·`otterminal-pf5final`(M5). 커밋하지 않는다.

## 변하지 않는 규약

- 운영 인스턴스 `/Users/me/personal/otterminal/otterminal`·`~/.otterminal` 에 닿지 않는다. 바이너리·시험은 `rust/scripts/hermetic.sh` 로, 포트 60147 이상. `pkill` 금지, 띄운 PID 만 끈다.
- 사용자 CLAUDE.md: 중·대 규모는 스펙(IEEE 29148) → 시험 → 구현, 결정은 하나씩 권장안과 함께 묻는다. 커밋은 사용자 확인 뒤, AI 서명 금지. 문서와 코드가 다르면 코드가 기준이고 목록만 남긴 뒤 묻는다.
- 결정을 SRS 에 더하면 `cargo run -q --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions`.
- 커밋 전 웹 게이트(`make gates` 의 scripts/check-*), `npm run unit`·`npx eslint .`·`npm run typecheck`.

## 유효한 사용자 결정

- D-64: 브라우저 예약 단축키·Chrome 의존은 웹 코드로 풀 수 없어 범위 밖(창 껍데기의 문제).
- D-65·D-66·D-67·D-68·D-69(확인 2026-11-28). NFR-PRF-12 부팅 JS 상한 1,150,000 B 는 사용자 결정으로만 바꾼다(D-48).
- 사용자 지시(2026-11-28): "프론트·서버 전부 추가 최적화 가능한 부분을 탐색".
