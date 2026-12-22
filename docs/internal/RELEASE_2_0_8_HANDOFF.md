# 인계 문서 — v2.0.8 패치 릴리스 (보안 수정)

- 작성: 2026-12-22. 보안 검토와 수정을 한 세션이 썼다.
- 읽는 사람: 이 저장소에서 v2.0.8 을 릴리스하는 다음 세션.
- 문서와 코드가 다르면 코드가 기준이다.

## 착수 블록 — 이번 세션의 지시 전부

1. 이 문서를 끝까지 읽는다.
2. 저장소 상태를 확인한다. `git status`, `git branch -vv`, `git log --oneline -3` 을 쓴다.
   - 작업 위치: `/Users/dykim/personal/otterminal`, 브랜치 `main`.
   - `main` 은 `origin/main` 보다 커밋 2개 앞선다(보안 수정 `b061f4c0` 과 이 문서의 커밋). 작업 트리는 깨끗하다.
3. `docs/internal/RELEASE_SRS.md` 를 읽는다. 릴리스 절차와 게이트의 원본이다.
4. §3 의 순서로 v2.0.8 을 릴리스한다.
5. 끝나면 §6 의 항목을 사용자에게 보고한다.

## 1. 어디까지 왔나

| 항목 | 상태 | 근거 |
|---|---|---|
| 보안 검토 | 끝남. 재현한 결함 3건(중간 1, 낮음 2) | `docs/internal/SECURITY_REVIEW_FIXES_SRS.md` §2 |
| 수정 구현 | 끝남. 묶음 X·H·M·D 전부 | 커밋 `b061f4c0` (main) |
| 스펙 | `승인·구현완료`. 결정 D-SRF-1~6 | 같은 문서 §6 |
| 직전 릴리스 | v2.0.7 = `bec11ca8` = `origin/main` | `git tag`, `git rev-parse` |
| push | **하지 않았다** | `git status -sb` |

`b061f4c0` 에서 통과를 확인한 검사:

- `cargo test --workspace` (종료 코드 0), `cargo clippy --workspace --all-targets -- -D warnings` (종료 코드 0), `cargo fmt --all -- --check`
- JS 단위 시험 2278개 통과(1개 건너뜀), `npm run typecheck` 통과
- `make e2e` 8샤드: 2523개 통과, 1개 건너뜀, flaky 0
- 문서·구조 게이트 가운데 직접 돌린 것은 모두 통과했다. **`make gates` 전체는 돌리지 않았다.**

## 2. 먼저 읽을 것

1. `docs/internal/RELEASE_SRS.md` — 릴리스 절차, 게이트, 커밋 메시지의 건너뛰기 표시(FR-RGT-6).
2. `.github/workflows/release.yml` — `v*` 태그 push 가 릴리스를 시작한다.
3. 직전 릴리스의 커밋 `ff7bcc09`·`bec11ca8` — 판 번호와 변경 이력을 고친 실제 모양이다. `git show --stat ff7bcc09` 로 본다.
4. `CHANGELOG.md` 의 `[Unreleased]` — 이번 판의 내용이 이미 적혀 있다.
5. `SECURITY.md` §6 의 2026-12-22 항목 — "다음 판에서 고침" 으로 적혀 있다.

## 3. 남은 일과 순서

1. `make gates` 를 돌린다. 실패하면 고치고 다시 돌린다.
2. 판 번호를 2.0.8 로 올린다. 지금 `2.0.7` 이 있는 자리는 `rust/Cargo.toml` 의 `[workspace.package] version` 이다. `Cargo.lock` 과 그 밖의 자리는 `ff7bcc09` 의 변경 파일로 확인한다.
3. `CHANGELOG.md` 의 `[Unreleased]` 내용을 `## [2.0.8] — <날짜>` 로 옮긴다. `[Unreleased]` 제목은 빈 채로 남긴다.
4. `SECURITY.md` §6 의 2026-12-22 항목에서 "다음 판" 을 `v2.0.8` 로 고친다(제목과 "고친 판"). 2026-09-27 항목의 "다음 판" 은 건드리지 않는다. 이 일의 범위가 아니다.
5. 릴리스 커밋을 만든다. 메시지 형식은 직전 릴리스 커밋을 따른다. AI 서명(`Co-Authored-By` 등)을 넣지 않는다.
6. `main` 을 push 하고 `v2.0.8` 태그를 push 한다. 순서와 조건은 `RELEASE_SRS` 를 따른다.
7. 릴리스 워크플로가 끝날 때까지 본다(`gh run watch` 등). 실패하면 원인을 찾아 고친다.
8. 사용자에게 운영 바이너리를 다시 빌드할지 묻는다. 묻기 전에 빌드하지 않는다.

## 4. 값을 치르고 배운 것

- **결정 색인의 재생성은 저장소 뿌리에서, 툴체인을 지정해 돌린다.** `rust/` 안에서 돌리면 출력 경로가 어긋나고, 툴체인을 지정하지 않으면 `requires rustc 1.96` 으로 실패한다. `scripts/check-decisions.sh` 가 쓰는 방식을 그대로 쓴다: `RUSTUP_TOOLCHAIN` 을 `rust/rust-toolchain.toml` 의 `channel` 값으로 두고 `cargo run -q --locked --manifest-path rust/Cargo.toml -p otter-scripts-gen-decisions`.
- **e2e 와 격리 인스턴스는 환경변수를 지우고 띄운다.** otterminal 탭 안의 셸에는 `OTTERMINAL_HOST`·`OTTERMINAL_PORT`·`OTTERMINAL_TOOL_ID`·`OTTERMINAL_HISTFILE`·`OTTERMINAL_HOME` 이 들어 있다. `env -u` 로 지우지 않으면 시험 인스턴스가 운영 값을 물려받는다.
- **운영 인스턴스는 포트 58146(노드 포트 58147)에서 돈다.** `start` 는 그 포트를 쥔 프로세스를 끝낸다. 시험은 다른 포트와 다른 홈으로만 한다. `otterminal stop` 을 쓰지 않는다.
- **`make e2e` 는 30분쯤 걸린다.** 출력이 길다. 파일로 받고 요약 줄만 읽는다.
- **Go 기준선 골든 시험은 새 헤더 둘(`X-Content-Type-Options`·`Cross-Origin-Resource-Policy`)을 양쪽에서 빼고 견준다.** 일부러 그렇게 했다(`tests/support.rs` 의 `post_go`). 그 헤더는 `tests/gate.rs` 가 직접 확인한다. 되돌리지 않는다.
- **자동 시험이 없는 항목이 둘 있다.** 101 업그레이드 응답에 헤더가 없다는 것(TC-SRF-3)과, 권한을 바꿀 수 없는 실제 홈(TC-SRF-22)이다. 스펙의 변경 기록에 적혀 있다.

## 5. 변하지 않는 규약

- 커밋 메시지에 AI 서명을 넣지 않는다.
- 코드에 주석을 넣지 않는다(사용자의 전역 규칙).
- 동작이 바뀌면 이전 / 새 / 이유를 커밋 메시지에 적는다.
- API 키·토큰·비밀번호를 코드·문서·대화에 적지 않는다.
- 스펙 없이 기능을 바꾸지 않는다. 이번 릴리스에 코드 수정이 필요하면 먼저 사용자에게 알린다.
- 사용자에게는 한국어로, 쉽고 자세하게 설명한다.

## 6. 유효한 사용자 결정과 보고할 것

**결정 (2026-12-22)**

- 결함 셋을 권장안대로 고친다 (D-SRF-1~6).
- 수정은 `main` 에 커밋한다. 끝났다.
- **패치 버전으로 릴리스한다.** 이 결정이 `main` 의 push 와 `v2.0.8` 태그 push 를 포함한다.

**공개 시점의 주의.** `SECURITY.md` §6 과 스펙에 재현 절차가 들어 있다. `main` 을 push 하면 그 내용이 공개된다. push 와 릴리스 사이를 벌리지 않는다. 게이트 때문에 릴리스가 오래 막히면 사용자에게 알린다.

**끝나면 보고할 것**

1. 릴리스의 주소와 워크플로 결과.
2. 운영 인스턴스는 옛 바이너리다. 다시 빌드해 띄우기 전까지 결함 1 은 그대로다.
3. 이 기계의 `~/.otterminal` 은 아직 `0755` 다. 새 판의 `start` 가 고친다. 지금 고치려면 `chmod 700 ~/.otterminal` 이다.
4. `getting-started.md` 의 `server.json` 예시에 `"logFile": "/tmp/otterminal.log"` 가 남아 있다. 예시 값이라 두었다. 고칠지는 사용자가 정한다.
5. 로컬 브랜치 `ux/redesign-2026-12` 는 v2.0.7(`bec11ca8`)을 가리킨 채 남아 있다.
