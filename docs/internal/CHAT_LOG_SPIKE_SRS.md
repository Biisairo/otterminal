# SRS: 채팅 방 사본의 서명 로그 — p2panda-core 시험 구현(스파이크) (IEEE 29148)

> **문서 상태**: 승인·구현완료
>
> **접수**: 2026-12-04. 사용자 요청: "채팅을 소통의 창구로 두고 여러 에이전트가 동적으로 협업하게 하고 싶다". 논의 끝에 방의 사본을 참가자마다 들고 서로 감시하는 구조로 정했고(§4), 사용자가 "실제 안전한 블록체인 라이브러리로 구현할 수 있는지 분석해 봐"를 요청했다
> **승인**: 2026-12-04 사용자 결정 Q9 ① — p2panda-core 로 시험 구현부터 하고, 결과를 보고 A안(p2panda-core)과 B안(직접 구현)을 확정한다
> **범위 주의**: 이 문서는 스파이크만 다룬다. 협업 기능 본체의 SRS 는 스파이크 결과를 받은 뒤 따로 쓴다. §4 의 결정은 그 SRS 로 옮긴다

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)

방의 글을 참가자마다 메모리에 사본으로 들고, 작성자별 해시 사슬과 서명으로 서로 검증하는 구조(§4 D-CLS-8~10)를 `p2panda-core` 로 만들 수 있는지 확인한다. 결과로 A안(`p2panda-core` 사용)과 B안(`ed25519-dalek`·`sha2` 위에 직접 구현) 가운데 하나를 고른다.

### 1.2 범위 (Scope)

- 별도 git 워크트리(가지 `spike/chatlog-p2panda`)에서 한다. `main` 의 코드·의존성·`rust/DEPENDENCIES.md` 를 바꾸지 않는다.
- 작업 공간 밖의 시험 crate 하나(`spikes/chatlog`)와, 워크트리에서의 툴체인 판 올림 확인을 한다.
- 채팅 프로토콜·MCP·데몬은 바꾸지 않는다.

### 1.3 정의 (Definitions)

| 용어 | 뜻 |
|---|---|
| 방 사본 | 참가자 하나가 메모리에 든 그 방의 글 전체. 방을 나가면 지운다 |
| 작성자 로그 | 한 작성자가 한 방에 쓴 글을 `seq_num` 순서로 이은 것. 각 글은 앞 글의 해시(`backlink`)를 담고 서명된다 |
| 포크 | 같은 작성자·같은 방에서 같은 `seq_num`(또는 같은 `backlink`)을 가진 서로 다른 글 둘. 작성자가 참가자마다 다른 글을 보냈다는 증거다 |
| 가지치기 | 방 상한을 넘을 때 작성자 로그의 앞부분을 버리는 것 |
| 따라잡기 | 새로 들어온 참가자가 방에 있는 참가자에게서 사본을 받아 검증하는 것 |

### 1.4 참고 (References)

- `PEER_CHAT_SRS` (D-PCH-4·8·9·17·19·26·27), `ISSUE_TREE_CHAT_SRS` (D-ITH-22·23)
- p2panda-core 0.8.2, p2panda-store 0.8.2, p2panda-sync 0.8.2 (docs.rs, 2026-12-04 확인)
- `rust/rust-toolchain.toml` (1.95.0), `rust/DEPENDENCIES.md` (C-RSP-3)

## 2. 현황 (Identified Facts)

- 채팅 글은 노드 키(ECDSA P-256)로 서명되고 `(epoch, seq)` 가 붙지만, 앞 글의 해시는 없다. 노드는 글을 들지 않는다(D-PCH-26).
- p2panda-core 0.8.2 는 `rust-version = 1.96` 이다. 이 저장소는 1.95.0 에 고정되어 있다.
- p2panda-core 는 `ed25519-dalek 2.2` 를 쓴다. 이 저장소는 `3.0` 을 쓴다.
- p2panda-store 의 기본 구현은 SQLite 다. 메모리 전용 구현은 `LogStore` 계열 trait 를 직접 구현해야 한다.
- p2panda-sync 의 `LogSync` 는 `futures` 의 `Sink`/`Stream` 위에서 돈다.

## 3. 요구 (Requirements)

### 3.1 묶음 T — 툴체인

- **FR-CLS-1** 워크트리에서 `rust/rust-toolchain.toml` 과 `rust-version` 을 1.96.0 으로 올린 뒤 `cargo check --workspace --all-targets`, `cargo clippy --workspace --all-targets`, `cargo test --workspace` 를 돌려 결과를 기록한다. 실패하면 원인과 고칠 양을 기록한다.

### 3.2 묶음 L — 로그

시험 crate `spikes/chatlog` 는 p2panda-core 0.8.2 를 쓴다. 디스크와 SQLite 를 쓰지 않는다.

- **FR-CLS-10** 참가자 키(Ed25519)를 메모리에서 만들고, 방 id 를 로그 id 로 써서 글을 작성자 로그에 덧붙인다.
- **FR-CLS-11** 받은 글을 검증한다: 서명, `seq_num` 연속성, `backlink` 일치, 본문 해시.
- **FR-CLS-12** 본문이나 헤더를 고친 글을 거절한다.
- **FR-CLS-13** 중간 글이 빠진 것을 알아내고, 빠진 `seq_num` 범위를 돌려준다.
- **FR-CLS-14** 포크를 알아내고, 두 글을 증거로 돌려준다.
- **FR-CLS-15** 방 상한(글 수)을 넘으면 작성자 로그의 앞부분을 버리고, 버린 뒤에도 남은 글의 검증이 된다.
- **FR-CLS-16** 메모리 저장소는 방 하나를 통째로 지우는 동작을 갖는다(방 나가기).

### 3.3 묶음 S — 따라잡기

- **FR-CLS-20** 두 참가자의 메모리 저장소 사이에서 `p2panda-sync` `LogSync` 를 메모리 이중 통로(tokio duplex + 길이 구분 코덱) 위에 돌려, 새 참가자가 기존 참가자의 사본을 받는다. 받은 글은 모두 FR-CLS-11 검증을 지난다.
- **FR-CLS-21** `LogSync` 를 쓸 수 없으면, 같은 일을 하는 최소 교환(작성자별 마지막 `seq_num` 을 보내고 모자란 글을 받기)을 직접 만들고 그 양을 기록한다.

### 3.4 묶음 M — 측정

- **FR-CLS-30** 의존성 수: `cargo tree` 로 시험 crate 가 새로 끌어오는 crate 수와 이름을 기록한다(이 저장소가 이미 쓰는 것과 겹치는 것 표시).
- **FR-CLS-31** 크기: release·strip 바이너리 크기를, 같은 일을 `ed25519-dalek 3`·`sha2` 만으로 하는 기준 바이너리와 비교한다.
- **FR-CLS-32** 양: 메모리 저장소 구현과 따라잡기 연결에 든 코드 줄 수를 기록한다.

### 3.5 판정 기준

아래 가운데 하나라도 해당하면 B안을 권한다. 모두 지나면 A안을 권한다. 기준값은 가정이며 사용자가 고칠 수 있다(§10).

| # | 기준 |
|---|---|
| J-1 | 1.96 으로 올렸을 때 작업 공간 빌드·시험이 깨지고, 고칠 양이 작지 않다 |
| J-2 | 메모리 저장소 구현이 400줄을 넘거나 SQLite 없이는 만들 수 없다 |
| J-3 | 포크 감지(FR-CLS-14)나 가지치기(FR-CLS-15)를 라이브러리로 할 수 없고 직접 만들어야 한다 |
| J-4 | release 바이너리 크기 증가가 2 MiB 를 넘는다 |

## 4. 결정 (Decisions)

협업 기능의 방향을 정한 D-CLS-1~10·13~18 은 `CHAT_COLLAB_SRS` §4 로 옮겼다. 이 문서에는 스파이크의 결정만 남긴다.

| # | 결정 | 근거 |
|---|---|---|
| D-CLS-11 | 라이브러리는 p2panda-core 를 시험 구현으로 먼저 확인한다 | 사용자 결정(Q9 ①). 블록체인 프레임워크는 합의가 핵심이라 D-PCH-4·19 와 맞지 않는다 |
| D-CLS-12 | `p2panda-core`(와 `p2panda-store` 기본 기능 끔)만 쓴다. 따라잡기 교환은 `compare_logs` 로 차이를 구하고 지금 채팅 연결 위에 직접 만든다. `p2panda-sync` 는 쓰지 않는다 | 사용자 결정(Q-CLS-1 ①, 2026-12-04). F-3·F-4 를 피한다 |

## 5. 검증 (Verification)

| TC | 대상 | 방법 | 기대 |
|---|---|---|---|
| TC-CLS-1 | FR-CLS-1 | 워크트리에서 1.96.0 으로 check·clippy·test | 결과와 실패 원인 기록 |
| TC-CLS-10 | FR-CLS-10·11 | 단위: 세 작성자가 한 방에 글 여럿 | 모두 검증 통과 |
| TC-CLS-11 | FR-CLS-12 | 단위: 본문 한 바이트, 헤더 `seq_num` 을 바꾼 글 | 거절 |
| TC-CLS-12 | FR-CLS-13 | 단위: 0·1·3 번 글만 받음 | 빠진 범위 2 |
| TC-CLS-13 | FR-CLS-14 | 단위: 같은 `seq_num` 의 다른 글 둘 | 포크, 증거 둘 |
| TC-CLS-14 | FR-CLS-15 | 단위: 상한 5 에 글 8 | 앞 3 이 빠지고 남은 5 가 검증된다 |
| TC-CLS-15 | FR-CLS-16 | 단위: 방 지우기 | 그 방의 글 0, 다른 방은 그대로 |
| TC-CLS-20 | FR-CLS-20·21 | tokio 단위(`start_paused` 는 쓰지 않는다. 시간 없이 끝난다): 기존 참가자 사본 → 새 참가자 | 새 참가자의 글 = 기존 참가자의 글, 모두 검증 |
| TC-CLS-30 | FR-CLS-30~32 | `cargo tree`, `ls -l`, `wc -l` | 수치 기록 |

## 6. 비목표 (Non-goals)

- 채팅 프로토콜·MCP·데몬·화면의 변경
- `main` 의 의존성·툴체인 변경, `rust/DEPENDENCIES.md` 변경(A안 확정 뒤 본체 SRS 에서 한다)
- 참가자 키를 노드가 보증하는 방식의 설계(본체 SRS)
- 성능 측정(처리량·지연)

## 7. 위험 (Risks)

| # | 위험 | 등급 | 대응 |
|---|---|---|---|
| R-1 | p2panda 는 0.x 판이라 API 가 바뀐다 | MEDIUM | A안이면 판을 고정하고 얇은 경계 뒤에 둔다 |
| R-2 | 외부 보안 감사 여부를 확인하지 못했다 | MEDIUM | 결과 보고에 적는다. 서명·해시 원시 연산은 dalek·blake3 다 |
| R-3 | 1.96 판 올림이 다른 진행 중인 작업과 부딪친다 | LOW | 워크트리에서만 확인한다 |

## 8. 결과 (Results)

2026-12-04 실행. 워크트리 `otterminal-spike-chatlog`(가지 `spike/chatlog-p2panda`, 커밋하지 않음)에서 했고, 결과를 기록한 뒤 같은 날 지웠다. 시험 코드는 `rust/crates/daemon/chatlog` 의 시험으로 옮겼다(CHAT_COLLAB_SRS TC-CCB-1~3).

### 8.1 시험

| TC | 결과 |
|---|---|
| TC-CLS-1 | 1.96.0 에서 `cargo check --workspace --all-targets` · `cargo clippy --workspace --all-targets` · `cargo test --workspace` 모두 통과. 고친 코드 0줄, 경고 0건, 시험 4,600건 통과(로그 `/tmp/spike-toolchain.log`) |
| TC-CLS-10~15 | `spikes/chatlog/tests/log.rs` 6건 통과 |
| TC-CLS-20 | `spikes/chatlog/tests/sync.rs` 4건 통과: 새 참가자 따라잡기(15건, 모두 검증), 양쪽 수렴, 제공자가 위조한 글 거절, 들어가지 않은 방은 받지 않음 |

### 8.2 측정 (TC-CLS-30)

| 항목 | 값 |
|---|---|
| 새 crate (core·store, sync 제외) | 이 저장소에 없는 이름 10개, 이미 있는 crate 의 다른 판 13개(`ed25519-dalek 2.2`·`curve25519-dalek 4`·`sha2 0.10`·`rand 0.8` 등) |
| 새 crate (sync 포함) | 없는 이름 30개(`sqlx` 계열 8개와 `libsqlite3-sys` 포함), 다른 판 15개 |
| 바이너리 크기 (release, strip) | 기준 535,160 B · core 634,024 B(+97 KiB) · core+sync 1,169,400 B(+619 KiB) |
| SQLite 링크 | sync 포함 바이너리에 `sqlite3_` 기호 0개. 컴파일은 되지만 링크되지 않는다 |
| 코드 줄 수 | `LogStore` 메모리 구현 90줄, 받기·검증·포크·상한·지우기 포함 `store.rs` 334줄, `LogSync` 연결 59줄 |

### 8.3 발견

| # | 발견 | 영향 |
|---|---|---|
| F-1 | `Header` 는 서명에 비공개 `extensions_cbor` 를 쓰고, 공개 필드 `extensions` 는 따로 든다. 메모리에서 `extensions` 를 바꾸면 서명은 통과하고 읽히는 값만 바뀐다 | 망에서 받은 바이트를 풀 때는 두 값이 같아 원격 공격은 아니다. 받는 쪽은 언제나 바이트에서 다시 푼 헤더를 쓴다(`store.rs` `ingest` 가 그렇게 한다, TC-CLS-11) |
| F-2 | 포크 증거 모으기와 받는 쪽의 상한 자르기는 라이브러리에 없다. 라이브러리는 `validate_backlink` 의 `BacklinkMismatch` 와, 작성자가 정하는 `PruneFlag` 만 준다 | 직접 만든 양은 각각 30줄·15줄 남짓이다. B안에서도 같은 코드가 필요하다 |
| F-3 | `p2panda-sync` 는 `p2panda-store` 를 기본 기능으로 끌어와 `sqlx`·`libsqlite3-sys` 를 언제나 컴파일한다 | 빌드 시간과 C 컴파일이 늘어난다. 상대 차이 계산(`compare_logs`)은 `p2panda-core` 에 있어 sync 없이도 쓸 수 있다 |
| F-4 | 이 Mac(ld 27106)에서 release 의 기본 strip 이 `sqlx_macros` proc-macro dylib 을 망가뜨려 sync 포함 release 빌드가 실패했다. `[profile.release] strip = "none"` 으로 피했다 | sync 를 쓰지 않으면 생기지 않는다 |
| F-5 | 헤더에 방 id 칸이 없다. 방 id 를 서명되는 `extensions` 에 넣어야 다른 방으로 옮긴 재전송을 막는다 | 설계에 반영한다 |

### 8.4 판정

| # | 기준 | 판정 |
|---|---|---|
| J-1 | 1.96 판 올림 | 통과(고칠 것 없음) |
| J-2 | 메모리 저장소 400줄 이하, SQLite 없이 | 통과(90줄). 단 sync 를 쓰면 SQLite 를 컴파일한다(F-3) |
| J-3 | 포크 감지·가지치기를 라이브러리로 | **일부 걸림**(F-2). 직접 만든 양은 작고 B안에서도 같다 |
| J-4 | 크기 증가 2 MiB 이하 | 통과(core +97 KiB, sync 포함 +619 KiB) |

권장: **A안을 `p2panda-core`(+ `p2panda-store` 기본 기능 끔)만 쓰는 형태로 좁힌다.** 따라잡기 교환은 `p2panda_core::logs::compare_logs` 로 차이를 구하고, 메시지 주고받기는 지금 채팅 연결 위에 직접 둔다. 최종 선택은 사용자가 한다(§9).

## 9. 미결 (Open Issues)

없음. Q-CLS-1 은 D-CLS-12 로 정했다.

## 10. 확인할 가정 (사용자 검토)

| # | 가정 |
|---|---|
| A-1 | 판정 기준값(J-2 400줄, J-4 2 MiB)은 대략값이다 |
| A-2 | 툴체인은 필요한 최소 판인 1.96.0 으로 확인한다(최신 안정판은 1.100.1) |
