# 이슈 트리 삭제 — 인계 문서

## 착수 블록 — 이번 세션이 할 일

사용자 결정(2026-12-24, 실측 보고를 받은 뒤): **"이슈트리는 삭제하고 todo만으로 통일. 세션 이전시는 이동으로 가자."**

- 이슈 트리를 지운다. 여러 에이전트로 일을 나누는 방법은 Todo 의 맡기기(`otterctl todo delegate`) 하나로 남긴다.
- 세션 이전은 이미 이동이다(`todo hand-over`, D-TDO-11). 코드를 바꾸지 않는다.

순서:

1. 지울 것과 남길 것을 코드로 확인하고 경계를 정한다. 아래 「범위」 는 문자열 검색으로만 만든 초안이다.
2. 경계에서 갈리는 것은 **구현 전에 사용자에게 한 번에 묻는다.** 아래 「사용자에게 물을 것」 이 후보다. 기존 데이터를 지우는 일은 따로 확인한다.
3. 삭제 SRS(IEEE 29148)를 쓴다. 이전 동작 · 새 동작 · 이유와 옛 데이터의 처리를 적는다.
4. 시험을 먼저 고쳐 실패를 확인하고 지운다. 묶음마다 커밋한다.
5. 문서 · 도움말 · 골든 · `CHANGELOG` 를 맞추고 전체 시험과 게이트를 돌린다.

허락되지 않은 것: push, 운영 인스턴스(:58146) 반영, 사용자의 탭과 데이터(`~/.otterminal`)를 건드리는 일, GitHub 이슈를 고치거나 닫는 일.

## 범위 (초안, 코드로 확인할 것)

검색에 걸린 파일은 archive 를 빼고 218개다. 대부분은 언급만 있다.

**지울 후보**

| 묶음 | 자리 |
|---|---|
| 명령 | `rust/crates/shared/runtime/assets/agentplugin/commands/issue-tree.md`, `migration.md` 의 트리 언급(조율 자리 · 멤버 갈래의 노드 설명) |
| CLI | `runtimebin/src/otterctl/issue.rs`(`otterctl issue`), `run.rs` 의 `--tree` · `--issue` · `--issue-dir` · `--mode` · `--branch` · `run tree` · `close-branch`, `helptext.rs` |
| crate | `shared/issuefile` |
| 서버 | `httpapi/src/runs_tree.rs` · `runs_issue_tree.rs` · `runs_assign.rs` 와 `runs.rs` · `runs_worktree.rs` · `migration_advice.rs` 의 갈래, `domain/run/src/preamble.rs` 의 `tree_preamble`, 경로 `RUNS_TREE` · `RUNS_ISSUES`, `apierr` 의 코드 |
| 채팅 | `daemon/chat/src/service.rs` 의 트리 방 규칙(`tree {room, tools}`), 텔레그램의 트리 언급 |
| 화면 | `web/js/ui/run-tree.js` · `run-tree-issues.js` · `run-tree-list.js`, `style-run-view.css`, 설정의 이슈 트리 항목, 문구 |
| 시험 | `e2e/run-tree*.spec.ts`, `web/js/test/run-tree-*.test.mjs`, `preamble_local.rs` · `runs_local.rs` · `runs_issue_tree.rs`, 골든 |
| 주입하는 안내 | 에이전트 안내문의 「여러 에이전트로 일하기」 절과 SessionStart 훅 글의 `/otterminal:issue-tree`. Todo 의 맡기기 안내로 바꾼다 |
| 문서 | `ISSUE_AGENT_TREE_SRS` · `ISSUE_TREE_OPS_SRS` · `ISSUE_TREE_CLOSE_SRS` · `ISSUE_TREE_CHAT_SRS` 와 `_PROGRESS`, 외부 문서 `agent-orchestration.md` · `commands.md` · `api.md` · `features.md` |

**이름은 이슈 트리지만 다른 기능이 쓰는 것 (지우지 않는다)**

- `ISSUE_AGENT_TREE_SRS` 의 statusLine 프록시(FR-SLP-*), window 그룹(FR-WGR-*), 순서 명령(FR-ORD-*). 문서를 통째로 archive 로 보내면 살아 있는 요구를 잃는다.
- `ISSUE_TREE_CHAT_SRS` 의 채팅 화면(FR-CUX-*), 부르기와 알림 단계(FR-CAL-*), 텔레그램 토픽(FR-TGT-*).
- `ISSUE_TREE_CHAT_PROGRESS.md` 의 「격리 실측 방법」. 다른 문서가 가리킨다.
- `ISSUE_TREE_OPS_SRS` 의 맥락 migration 제안(FR-ITM-*).

## 사용자에게 물을 것 (코드를 본 뒤 한 번에)

1. **Run 자체는 남기는가.** "todo만으로 통일" 이 Run(`otterctl run` · Run 대시보드)까지 뜻하는지 분명하지 않다. 권장: 이번에는 이슈 트리만 지우고 Run 은 남긴다. Run 은 세션 승계와 복구에도 쓰인다. Todo 의 맡기기가 Run 에 기대는지는 코드로 확인한다.
2. **로컬 이슈 폴더(`otterctl issue`)도 지우는가.** 권장: 지운다. 이슈 트리 말고 쓰는 곳이 있는지 먼저 본다.
3. **지난 트리 Run 의 기록과 worktree.** 권장: 읽을 때 트리 필드를 무시하고 보통 Run 으로 보인다. 파일과 worktree 는 자동으로 지우지 않는다. 열린 트리가 있으면 사용자가 닫을 길이 있어야 한다.

## 어디까지 왔나

- `73705c45` 서브에이전트 값을 mod 로 읽는다. `1dc0c2d0` HTTPS 설명. `7084b719` 진짜 claude 실측에서 찾은 결함 둘과 실측 기록. 모두 push 하지 않았다.
- Todo · 세션 복원 · 채팅 · 서브에이전트는 진짜 claude 로 확인했다(`TODO_CORE_SRS` §6.1 등). 격리 인스턴스는 내렸고 로그인 링크는 지웠다. 그 연결의 허락은 그 실측에 대한 것이었다. 다시 필요하면 사용자에게 묻는다.
- 이슈 트리 삭제는 시작하지 않았다.

이 일과 별개로 남은 것: 텔레그램 실측, V-CMK-9(세 OS 의 Chrome), push 와 운영 반영.

## 값을 치르고 안 것

- 앞 인계 문서 `AGENT_INTERRUPT_HANDOFF.md` 의 「값을 치르고 안 것」 과 「변하지 않는 규약」 이 그대로 유효하다. 먼저 읽는다.
- **폴링은 쓰지 않는다**(사용자 지적, 2026-12-24). 주기적으로 읽는 설계가 필요해 보이면 사건으로 풀 길을 먼저 찾고, 그래도 필요하면 묻는다.
- 도구 셸에는 `cargo +1.96.0` 이 없다. PATH 앞에 `~/.rustup/toolchains/1.96.0-aarch64-apple-darwin/bin` 을 넣거나 `rustup run 1.96.0 cargo` 를 쓴다.
- 전체 Rust 시험은 약 7분, `make -k gates` 는 2~6분이다.
- 진짜 claude 로만 드러나는 결함이 있다. mod 는 `classic.*` 사건을 받지 못한다. `claude plugin test` 로는 보이지 않는다.
- 부팅 JS 상한이 거의 찼다. 삭제로 자리가 난다. 상한 값은 사용자 결정으로만 바꾼다.
- 지금 사용자가 쓰는 운영 인스턴스는 옛 판이라 `otterctl todo` 가 없다. migration 의 8b 는 실패해도 된다.

## 변하지 않는 규약

- Spec → Test → Code. 새 주석을 쓰지 않는다. 커밋에 AI 서명을 넣지 않는다. 커밋 전에 `make gates`. 결정을 고치면 색인을 다시 만든다. e2e 전량은 사용자가 말하지 않으면 돌리지 않는다.
- 진행 여부는 묻지 않고 이어 간다. 맥락이 기준(50%)쯤 되면 `/otterminal:migration` 으로 넘긴다. 위 「사용자에게 물을 것」 은 예외다.
