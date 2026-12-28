# 착수 문서 — claude 에만 있는 기능을 codex · omp · pi 에서도 되게 한다

- 씀: 2026-12-28, 인터뷰를 마치고 본편 스펙을 승인받은 세션이 고쳐 썼다
- 읽는 사람: 이 일을 잇는 다음 세션. 아래 착수 블록이 지시 전부다

## 착수 블록

사용자의 말(2026-12-28, 원문):

> 다음 기능구현은 현재 claude 만 되어있는 구현들을 codex, omp, pi coding agent에서도 되도록 하는거야.
> 각각을 설치해보고 기능을 뜯어서 가장 동일하게 작동 가능하도록, 추가 설치나 별도의 설정없이 실행 시 주입만으로 가능하도록 만들어야해.

1. 읽는다: 이 문서 → [`AGENT_PARITY_SRS.md`](./AGENT_PARITY_SRS.md) 전부 → [`AGENT_PARITY_RESEARCH_2026-12-28.md`](./AGENT_PARITY_RESEARCH_2026-12-28.md) 4·5·7·9·10절 → [`FEATURE_DEV_RULES.md`](./FEATURE_DEV_RULES.md) 2·4·5절.
2. 상태를 확인한다: worktree `~/personal/otterminal-uxqa/term`, 브랜치 `feat/agent-parity`, `otterctl todo list`. 제품 코드는 고치지 않았다.
3. **SRS 5절의 확인 11건(PV-AGP-1~11)을 한다.** 격리 실행과 가짜 모델로 한다. 결과를 조사 문서에 적는다. 요구와 다르면 구현하지 않고 스펙을 고쳐 사용자에게 묻는다.
4. **`AGENT_ACCOUNTS_SRS.md` 를 쓴다.** 다중 계정(등록, 탭·폴더별 지정, 한도 조회, 전환, 자동 전환)과 omp 의 한도다. 본보기는 `CLAUDE_ACCOUNTS_SRS`, 사실은 조사 9절, 승인 범위는 D-AGP-4 다. 갈리는 것은 한 번에 하나씩 권장안과 함께 묻는다. 진짜 계정이 필요한 확인은 하기 전에 사용자에게 묻는다. 사용자가 확인하기 전에는 구현하지 않는다.
5. 본편을 구현한다: 실패하는 시험 → 구현 → 검증(SRS 6절). 다중 계정의 확인을 기다리지 않아도 된다(D-AGP-9). SRS 8절의 개정 표시도 함께 한다.
6. 보고하고 main 병합과 push 를 묻는다. 확인 뒤에만 한다. 사용자는 **이 기능을 넣은 뒤 push 하기로 했다.** push 하면 5절의 CI 확인을 한다.

## 1. 요구의 뜻

| 요구 | 뜻 |
|---|---|
| 대상 | codex, omp(oh my pi), pi(pi coding agent). pi 는 지금 어댑터가 없다 |
| 가장 동일하게 | claude 에서의 동작이 기준이다. 흉내가 안 되는 것은 숨기지 않고 표에 적는다 |
| 추가 설치 없이 | 사용자가 확장·플러그인·패키지를 따로 설치하지 않는다 |
| 별도 설정 없이 | 사용자의 `~/.codex`·`~/.omp`·`~/.pi` 를 고치지 않는다. 사용자가 켜야 하는 스위치도 없다 |
| 실행 시 주입 | otterminal 탭에서 그 명령을 실행할 때 shim 이 인자·환경 변수·otterminal 이 만든 파일을 붙인다. 탭 밖에서 실행한 에이전트는 바뀌지 않는다 |

## 2. 지금 상태

- 조사와 인터뷰가 끝났다. 정한 것은 SRS 4절(D-AGP-1~12)이다. 다시 묻지 않는다.
- 본편 SRS 는 승인됐다. 다중 계정의 SRS 는 아직 없다.
- codex 의 전용 서버와 `turn/steer` 는 되는 것을 확인하고 알렸으나 사용자가 고르지 않았다(D-AGP-6). 다시 권하지 않는다.

시험 재료는 `/private/tmp/otter-agent-parity` 에 있다. 임시 폴더라 사라질 수 있다.

| 파일 | 하는 일 |
|---|---|
| `scripts/box.sh <홈> <명령>` | 외부 네트워크, 사용자 홈, 키체인을 막고 실행한다. 변수는 `BOX_ENV` 로 준다 |
| `scripts/fake2.mjs <포트> <기록>` | 가짜 모델. codex 의 설정은 47811 포트를 본다. `RUNTOOL`·`LONG`·`SLOW` 같은 말로 동작을 고른다 |
| `scripts/tui.py <spec.json>` | 의사 터미널에 키를 넣고 화면을 찍는다 |
| `scripts/run-ov5.sh`, `out/spec-ov5.json` | 겹친 폴더와 큐를 함께 돌린 예 |
| `codex-src/codex/codex-rs` | codex 0.180 의 소스 |

- 새로 돌리기 전에 `box.sh` 안의 `curl https://example.com` 이 실패하는지부터 확인한다.
- codex 는 `cd /private/tmp/otter-agent-parity/work` 를 한 뒤 부른다. 사용자 홈 아래에서 부르면 샌드박스가 현재 폴더 읽기를 막아 실패한다. 이것 때문에 두 번 헛짚었다.
- 두 시험을 동시에 돌리지 않는다. 가짜 모델의 포트가 하나다.

## 3. 관련 스펙 (`docs/internal/`)

| 스펙 | 다루는 것 |
|---|---|
| `CLAUDE_ACCOUNTS_SRS` | 다중 계정의 본보기. 코드는 `webserver/domain/claudeacct` |
| `OMP_AGENT_SUPPORT_SRS` | omp 를 더한 방법. pi 를 더할 때의 본보기 |
| `AGENT_ADAPTER_COMPLETION_SRS` | 에이전트 이름을 어댑터 한 자리에 모으는 규칙. `check-agent-names` 게이트가 지킨다 |
| `AGENT_EVENT_ABSTRACTION_SRS` | 신호 선언과 알람 |
| `AGENT_PROMPT_SUBMIT_SRS` · `AGENT_MSG_REWAKE_SRS` | 외부 글을 프롬프트로 넣는 길 |
| `AGENT_MEMORY_INJECTION_SRS` · `SKILL_INJECTION_SRS` | 메모리와 명령 주입 |
| `TODO_CORE_SRS` · `AGENT_INTERRUPT_SRS` · `PEER_NETWORK_SRS` | Todo, 중단, 채팅 |

## 4. 조사할 때 지킬 것

- **사용자의 설정과 로그인 정보를 건드리지 않는다.** 설치는 `/private/tmp` 아래의 새 폴더에 하고, 실행할 때 `HOME` 과 설정 폴더를 임시 폴더로 바꾼다. 인증 파일을 읽거나 복사하지 않는다.
- **codex 의 설치는 사용자가 지시했다.** 전역으로 설치하지 않는다.
- **회사 규정:** 외부로 데이터가 나가는 새 AI 도구는 정보보호팀 승인 뒤에 쓴다. 설치, 도움말·소스 읽기, 가짜 모델 서버로 훅을 확인하는 것은 데이터를 내보내지 않는다. 진짜 모델을 부르는 확인이 필요하면 먼저 사용자에게 승인 여부를 묻는다. 부를 때도 회사가 발급한 API 키를 쓰고, 개인·회사 구독 계정을 자동화에 연결하지 않으며, 소스 코드를 입력하지 않는다. 키를 코드·문서·대화에 적지 않는다.
- claude 의 동작은 바꾸지 않는다. 기존 시험이 그것을 지킨다.
- Windows 셸 훅(`shellhooks/windows/powershell-hook.ps1`)도 함께 본다. 셸 훅은 zsh·bash·PowerShell 세 벌이다.

## 5. CI — 다음 push 때 확인할 것

지난 push(`937bfaf24`)에서 `verify` 11건과 `e2e` 22건이 실패했다. 모두 고쳐 로컬 main 에 병합했다(`e7da0824e`). **Windows 에서 실제로 통과하는지는 확인하지 못했다.** push 뒤에 처음 드러난다. 지난 실패의 목록은 [`CI_WINDOWS_FIX_HANDOFF.md`](./CI_WINDOWS_FIX_HANDOFF.md) 2절, 로그는 `~/personal/otterminal-uxqa/reports/ci-937bfaf24/` 에 있다.

실패가 나오면 새 기능 때문인지 이 수정 때문인지 먼저 가른다. 아래는 Windows 의 동작을 짐작해서 고친 자리다.

| 시험 | 짐작한 것 |
|---|---|
| `editor-uxqa-state` UQF-52·54·62, `editor-uxqa-explorer` UQF-64(하위 폴더) | `e2e/osenv.ts` 의 `denyRead`·`denyWrite` 가 `icacls /deny` 로 접근을 막는다. 가장 불확실한 것은 UQF-54 의 "읽을 수 없게 된 저장소" 다. git 의 실행이 실패하고 `git/core/src/exec.rs` 의 `denied` 가 `read_dir` 로 권한 오류를 알아본다고 보았다 |
| `editor-uxqa-state` UQF-51 | 읽기 전용 속성을 풀고 덮은 뒤 되돌린다(`platform/src/atomic.rs` `replace_read_only`) |
| `uqf-agents-bg`·`uqf-agents-todo`·`ux-fix-layout` FR-UQF-10 | `holdCmd` 가 `ping -n` 을 자식 프로세스로 띄운다. Windows 는 전경 이름을 알 수 없어(`foreground_pgid` 가 늘 `None`) busy 로 기다린다 |
| `skill-contract` msg | node 가 콘솔 입력을 되울린다 |
| `editor-external-change` V-EXC-3 | 구분자가 섞인 경로가 원인이라고 보았다 |

건너뛰게 한 것은 둘이다. 실행 권한만 바뀐 변경(UQF-82)과 감시하는 루트 자신의 이름 변경(UQF-64)이다.

사용자에게 보고했으나 답이 없는 것:

- Windows 에서는 탐색기에 열어 둔 루트 폴더의 이름이 바뀌어도 화면이 알리지 못한다. `WINDOWS_FS_WATCH_SRS` 는 주기 폴링을 비목표로 두었다.
- 같은 SRS 의 C-1 은 그 이름 변경이 막힌다고 적었으나, CI 에서는 막히지 않았다. 문서를 고치지 않았다.

## 6. 값을 치르고 배운 것

- 결정 색인은 저장소 루트에서 `RUSTUP_TOOLCHAIN` 을 `rust/rust-toolchain.toml` 의 판으로 주고 만든다. 주지 않으면 옛 rustc 로 실패한다.
- 실패를 가를 때는 러너의 조건을 로컬에서 흉내 낸다. bash 는 `SHELL=/bin/bash`, 도는 docker 는 `exit 0` 하는 가짜 `docker` 를 PATH 앞에, Windows 의 줄바꿈은 `GIT_CONFIG_SYSTEM` 에 `autocrlf=true` 를 둔 파일로 재현된다.
- 서버는 docker 의 경로를 뜰 때 한 번 정한다. 상태 확인만 매번 PATH 를 다시 본다.
- bash 는 백그라운드 작업의 완료를 다음 프롬프트에서야 알린다. zsh 는 곧바로 알리고 프롬프트를 다시 그린다.
- 시험 바이너리: `BINARY=otterminal-<이름> rust/scripts/hermetic.sh scripts/build.sh --cli` 로 만들어 저장소 밖으로 옮기고 `OTTER_E2E_PREBUILT_BIN` 으로 준다. 웹 코드를 고치면 다시 만든다.
- e2e 는 `npx playwright test <스펙> --reporter=list --retries=0` 에 `OTTER_E2E_RUN`(매번 빈 폴더), `OTTER_E2E_KEEP_PEERS=1`, `E2E_PORT_BASE=60800`, `PW_WORKERS`, `PLAYWRIGHT_BROWSERS_PATH` 를 준다. `PATH` 앞에 `/private/tmp/otter-uxqa-fakebin` 을 둔다.
- cargo 는 `rust/` 안에서, `rust/scripts/hermetic.sh` 를 앞에 붙여 부른다. Windows 대상의 검사는 `rust/scripts/cross-check.sh x86_64-pc-windows-msvc` 다.
- `uxqa-terminal` 의 FR-UQF-19 가 워커 4개의 부하에서 한 번 실패했다. 단독 12회는 모두 통과했다.
- `term-attach.spec.ts` 의 V-TMA-7 세 건은 이 PC 에서만 실패한다. 원인은 보지 않았다.

## 7. 유효한 사용자 결정

- 이 기능을 넣은 뒤 push 한다. 지금 main 은 origin/main 보다 앞서 있고 push 하지 않았다.
- 운영 앱의 다시 빌드는 나중에 한다.
- KB-1(글로 보기)과 SF-1(닫은 탭 되돌리기)은 만들지 않는다.
- 부팅 JS 상한 1,151,500 B 는 올리지 않는다(D-UQF-5).
- 가족 이모지의 폭은 지금대로 둔다(D-UQF-7).

## 8. 변하지 않는 규약

- 스펙(IEEE 29148) → 시험 → 구현 순서다. 스펙이 없으면 구현하지 않는다.
- 새 주석·TODO·`any`·미사용 import·하드코딩한 상수를 남기지 않는다. 커밋 메시지에 AI 서명을 넣지 않는다.
- 운영 서버(:58146·:58147, `~/.otterminal`)와 그 바이너리를 건드리지 않는다. 읽기 요청도 보내지 않는다. `pkill`·`killall` 을 쓰지 않는다.
- main 체크아웃에서 운영 이름으로 빌드하지 않는다.
- push·main 병합·운영 앱 빌드는 사용자 확인 뒤에만 한다.
- 다른 에이전트를 더 띄우는 것은 허락받지 않았다. 맥락이 차서 다음 세션으로 넘기는 것은 예외다.
- 자동 모드가 막은 명령은 우회하지 않는다.
