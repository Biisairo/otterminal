# SRS: 끊긴 뒤 다시 연결한 채널이 밀린 토픽 재생으로 곧바로 닫히는 문제 (IEEE 29148 준수)

> **문서 상태**: 승인·구현완료
>
> 사용자 확인: 2026-12-03 설치본에서 확인했다
> **개정 2026-12-03**: 비목표 1·2 를 범위에 넣었다(사용자 지시 "고치지 못한 문제까지 고치자"). 묶음 B(FR-MRC-5·6)·묶음 C(FR-MRC-7)
> **접수**: 2026-12-03. 사용자 보고: "모바일 브라우저로 쓰다가 다른 앱으로 갔다 돌아오면 연결이 끊겨 있다. 바로 다시 연결되지 않고 화면이 깜빡이기만 한다. 새로고침해야 연결된다"
> **진행 근거**: 인계 문서(`MOBILE_RECONNECT_HANDOFF.md`)와 2026-12-03 사용자 결정 — 사용자가 재현 시험을 할 수 없으면 로그와 코드로 원인을 좁히고 진행한다

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)
채널(`/channel`)이 끊겼다가 다시 연결될 때, 서버가 놓친 토픽 변화를 다시 보내다가 채널 상한을 넘겨 **스스로 채널을 닫는 일**을 없앤다. 그래서 모바일 기기가 앱 전환·네트워크 끊김 뒤 새로고침 없이 다시 붙는다.

### 1.2 범위 (Scope)
- 포함
  - 묶음 A: 채널 Outbox 의 상태 차선 흐름 제어(`rust/crates/webserver/httpapi/src/channel/outbox.rs`), 서버가 상한 초과로 채널을 닫을 때의 기록(`channel/mod.rs`)
  - 묶음 B: 채널 `runs` 토픽이 싣는 멤버 항목(`state_topics.rs`)
  - 묶음 C: 클라이언트 채널의 깨움(`web/js/core/channel.js` `kick`)
- 비포함: §6 비목표

### 1.3 정의 (Definitions)
| 용어 | 정의 |
|---|---|
| Outbox | 채널 하나가 보낼 것을 모아 두는 곳. 차선은 제어 > 터미널 > 위로 받기 > 상태 순이다 (`perf/CHANNEL_PROTOCOL.md` §6) |
| 재생 | 재구독(`sub{topic,seq,epoch}`)의 `seq` 가 토픽 링(`TOPIC_RING` = 64) 안이면, 서버가 그 뒤 델타를 모두 다시 넣는 것 (`topics.rs` `catch_up`) |
| 접기 | 한 토픽에 밀린 델타를 버리고, 보낼 때 지금 상태의 full 하나를 만드는 것 (`Pending::NeedFull`) |
| 채널 상한 | `CHANNEL_PENDING_MAX` = 8 MiB. Outbox 에 밀린 양이 이것을 넘으면 채널을 닫는다 |

### 1.4 근거 (2026-12-03 조사)
- **고리의 모양**(`~/.otterminal/server.log`, 모바일 `100.116.181.53`): 17:35:19~27 과 17:52:58~17:53:09 두 번, 0.6~0.9초 간격으로 `/channel` 을 열기를 10여 번 되풀이했다. 매번 `channel connected`(서버가 클라이언트 `hello` 를 받음)가 찍히고, 20~50ms 뒤 온 `PUT /api/fs/watch` 는 400(`SSE 구독이 없는 clientId` — 그 채널이 서버에서 이미 끝났다)이었다. 사용자가 새로고침(`GET / 304` + 자산 일괄)한 뒤에야 200 으로 돌아왔다
- **간격이 늘지 않는 이유**: 클라이언트는 서버 `hello` 를 받으면 재연결 지연을 `CHAN_RETRY_MIN_MS`(500ms)로 되돌린다(`web/js/core/channel.js` `_onMessage`). 매 연결이 hello 를 주고받은 뒤 끊기므로 지연이 자라지 않는다
- **계기**: 첫 번째는 앱 복귀(`GET /` = `VersionWatch.check()`)에서, 두 번째는 사용 중(17:52:52 까지 요청이 이어졌다)에 원래 채널이 끊긴 뒤 시작했다. 계기와 상관없이 **한 번 끊기면 다시 여는 채널마다 곧 닫히는 상태**에 빠진다
- **`runs` 토픽의 크기**(실서버 실측, 읽기 전용 채널): full 911,744 바이트. 15초 동안 델타 25개, 합 22,794,150 바이트, 하나에 최대 911,766 바이트 — 델타 하나가 full 과 맞먹고 초당 1.5MB 쯤 나간다
- **재현**(실서버, 읽기 전용 채널): `runs` 를 지금보다 3 뒤의 `seq` 로 재구독하면 델타 3개를 받고 채널이 유지됐다. **20 뒤**(링 안)로 재구독하면 **8ms 만에 서버가 채널을 닫았다**
- **사슬**: 끊긴 동안 `runs` 델타가 10개 넘게 쌓인다(5~10초면 된다) → 재연결의 `sub{runs,seq}` 에 서버가 델타를 한꺼번에 Outbox 에 넣는다 → 8 MiB 초과 → 로그 없이 닫는다 → 클라이언트는 받은 것이 없어 `seq` 가 그대로다 → 0.5초 뒤 같은 재구독 → 같은 초과. 새로고침은 `seq` 없이 full 하나만 받으므로 풀린다. 연결 표시가 붙었다 떨어지기를 되풀이하는 것이 "깜빡임"이다
- **기각한 가설**: 토픽 full 합(0.94MB)으로 인한 초과, 묵은 `epoch` 재구독(서버가 full 로 답한다), fs 감시 해제 경쟁(epoch 로 막혀 있다), 서버 panic(기록 없음), 명령 구독 상한·큐 넘침(기록 없음), 클라이언트가 스스로 닫음(로컬 재현 세 가지에서 정상 복구)
- **진단의 빈틈**: 상한 초과로 닫을 때 서버는 아무 기록도 남기지 않았다. 원인을 찾는 데 실측 재현이 필요했던 이유다

- **`runs` 델타가 큰 이유**(실서버 실측): Run 은 1개, 멤버 98명이다. Run 하나의 직렬화가 585,839 바이트이고 그중 `members` 가 578,950 바이트다. 멤버마다 지시문 전문 `brief`(합 459,363)·`summary`·`assign`·`handoffSummary`·`worktree` 가 실린다. 연속한 델타 넷은 모두 **멤버 한 명의 `contextBytes`·`contextTokens`·`contextRatio`·`contextAt` 가운데 1~4개**만 바뀐 것이었다. diff 의 단위가 Run 이라 숫자 하나에 Run 전체가 나간다
- **목록이 멤버에서 읽는 것**(`web/js/ui/runs-panel.js` `runMemberCounts`·`runLastActivity`·`_runsRow`·`_onMemberActivity`): `state`·`headless`·`contextLevel`·`createdAt`·`reportedAt`·`contextAt`·`toolId`. 지시문·요약은 Run 탭이 `run:<id>` 토픽(그래프)으로 따로 받는다
- **깨움 중복**(로컬 재현): 복귀 때 `visibilitychange` 와 `focus` 가 연달아 `kick()` 을 부른다. 첫 번째가 연 소켓은 아직 연결 중(`readyState` 0)이라 "열려 있음"이 아니므로, 두 번째가 그것을 버리고 새로 연다. 모바일 회선에서는 연결 한 번이 비싸다

### 1.5 가정 (Assumptions)
- A-1: 토픽 하나의 full 은 `TOPIC_PENDING_BYTES` 보다 작거나 비슷하다. 지금 가장 큰 `runs` full 이 0.9MB 다. full 이 이보다 훨씬 커도 접기는 그 full 하나를 보낼 뿐이라 지금보다 나빠지지 않는다

## 2. 요구 (Requirements)

**FR-MRC-1** — Outbox 는 한 토픽에 밀린 델타의 **바이트 합**이 `TOPIC_PENDING_BYTES`(1 MiB)를 넘으면 그 토픽을 접는다. 기존 개수 규칙(`TOPIC_PENDING_MAX` = 64 개)과 함께 쓰며, 둘 중 하나라도 넘으면 접는다.

**FR-MRC-2** — FR-MRC-1 은 재생으로 들어온 델타와 실시간 발행 델타에 똑같이 적용한다. 그래서 링 안의 `seq` 로 재구독해도, 델타의 합이 크면 채널을 닫지 않고 지금 상태의 full 하나를 보낸다.

**FR-MRC-3** — 접힌 뒤 클라이언트가 받는 것은 지금과 같은 full 프레임이다(`{"t":"full","topic",...,"seq"}`). 클라이언트 규약(`CHANNEL_PROTOCOL` §5.1)은 바뀌지 않는다.

**FR-MRC-4** — 서버가 채널 상한(`CHANNEL_PENDING_MAX`)을 넘겨 채널을 닫으면 로그에 한 줄을 남긴다. 그 줄에는 상대 주소가 있다. 명령 구독이 닫혀 채널을 닫는 경우(허브가 이미 기록한다)는 이 줄을 남기지 않는다.

**FR-MRC-5** — 채널 `runs` 토픽의 Run 항목에서 `members` 의 원소는 목록이 읽는 필드만 싣는다: `id`·`toolId`·`state`·`headless`·`contextLevel`·`createdAt`·`reportedAt`·`contextAt`. 값이 없는 필드는 지금처럼 빠진다. Run 의 다른 필드는 그대로다.

**FR-MRC-6** — `GET /api/runs`·`run:<id>` 토픽은 바뀌지 않는다(멤버 전체를 싣는다).

**FR-MRC-7** — 클라이언트 채널의 `kick()` 은 소켓이 연결 중이고 연결을 시작한 지 `CHAN_CONNECT_GRACE_MS`(5초)가 안 됐으면 아무것도 하지 않는다. 그 시간을 넘긴 연결 시도는 멈춘 것으로 보고 지금처럼 다시 연다. 열린 소켓·닫힌 소켓의 판정은 바뀌지 않는다.

**NFR-MRC-1** — 델타 합이 `TOPIC_PENDING_BYTES` 이하인 재생과 실시간 델타는 지금과 똑같이 하나씩 나간다(기존 시험 `hub_resub_within_ring_sends_only_missing`·`outbox_coalesces_full_and_overflowing_deltas` 가 그대로 통과한다).

## 3. 검증 (Verification)
| TC | 요구 | 방법 |
|---|---|---|
| TC-MRC-1 | FR-MRC-1 | unit: 구독 중인 토픽에 델타를 64개보다 적게, 바이트 합은 `TOPIC_PENDING_BYTES` 를 넘게 발행하면 꺼낼 때 full 하나(마지막 순번·마지막 상태)만 나오고 채널은 닫히지 않는다 |
| TC-MRC-2 | FR-MRC-2 | unit(회귀): 큰 델타를 링 안에 채널 상한을 넘을 만큼 쌓은 뒤 링 안의 `seq` 로 재구독하면 Outbox 가 닫히지 않고 full 하나를 받는다. 수정 전에는 닫힌다 |
| TC-MRC-3 | FR-MRC-1 | unit(경계): 바이트 합이 `TOPIC_PENDING_BYTES` 이하인 델타 여러 개는 접히지 않고 하나씩 나온다 |
| TC-MRC-4 | FR-MRC-4 | unit: 상한 초과로 닫힌 Outbox 는 넘침으로 닫혔다고 답하고, `close()` 로 닫힌 Outbox 는 그렇지 않다 |
| TC-MRC-5 | NFR-MRC-1 | 기존 채널 시험 전부가 통과한다 |
| TC-MRC-6 | FR-MRC-2 | 수동: 고친 서버에서 읽기 전용 채널로 `runs` 를 20 뒤의 `seq` 로 재구독하면 채널이 유지되고 full 을 받는다 |
| TC-MRC-8 | FR-MRC-5·6 | unit(Rust): 긴 `brief` 를 가진 멤버가 있는 Run 을 `runs` 토픽으로 받으면 멤버 원소의 키가 FR-MRC-5 의 목록 안에 있고 `brief` 가 없다. 같은 Run 의 `GET /api/runs` 응답에는 `brief` 가 있다 |
| TC-MRC-9 | FR-MRC-7 | unit(JS): 연결 중인 소켓에 `kick()` 을 불러도 새 소켓을 열지 않는다 |
| TC-MRC-10 | FR-MRC-7 | unit(JS, 경계): 연결 중으로 `CHAN_CONNECT_GRACE_MS` 를 넘긴 뒤의 `kick()` 은 새 소켓을 연다 |
| TC-MRC-7 | §1.1 | 수동(사용자): 모바일에서 다른 앱으로 갔다가 1분 뒤 돌아오면 새로고침 없이 다시 붙는다 |

## 4. 설계 결정
| # | 결정 | 근거 |
|---|---|---|
| D-MRC-1 | 고치는 자리는 Outbox 의 상태 차선 한 곳이다 | 재연결 재생과 느린 회선의 적체가 같은 차선에서 같은 방식으로 상한에 닿는다. `catch_up` 만 고치면 적체 쪽이 남고, 클라이언트가 `seq` 를 버리게 하면 열려 있던 옛 탭이 구해지지 않는다 |
| D-MRC-2 | `TOPIC_PENDING_BYTES` = 1 MiB | 터미널 sid 하나의 상한(`TERM_PENDING_MAX` = 1 MiB)과 같다. 채널 상한 8 MiB 안에서 토픽 여럿과 터미널이 함께 밀려도 여유가 있다. 지금 가장 큰 full(0.9MB)보다 크므로 보통의 작은 델타는 지금처럼 하나씩 나간다 |
| D-MRC-3 | 델타 하나가 상한보다 커도 접는다 | 그 델타는 full 과 맞먹는다(§1.4). 규칙을 하나로 두는 편이 단순하다 |
| D-MRC-4 | 넘침으로 닫을 때만 기록한다 | 그 경로만 기록이 없었다(§1.4). 명령 구독이 닫혀 닫는 경로는 허브가 이미 남긴다 |
| D-MRC-5 | 줄이는 것은 채널 토픽뿐이고 `GET /api/runs` 는 둔다 | GET 은 CLI(`otterctl run`)도 쓴다. 목록 화면은 두 경로에서 같은 필드만 읽으므로 어느 쪽으로 받아도 같게 그린다 |
| D-MRC-6 | 멤버 필드는 허용 목록으로 고른다 | 앞으로 멤버에 큰 필드가 더해져도 토픽이 다시 커지지 않는다. 목록이 새 필드를 읽게 되면 이 목록에 더한다 |
| D-MRC-7 | `contextAt` 은 남긴다 | 목록의 "마지막 활동"이 읽는다. 남겨도 델타 하나는 Run 하나의 요약(멤버 98명에 약 15KB)이다 |
| D-MRC-8 | 연결 중 유예는 5초다 | 정상 연결은 1초 안에 끝난다(로그의 `GET /channel` → `channel connected` 가 수십 ms). 5초를 넘긴 시도는 멈춘 것으로 보아 지금처럼 다시 연다 |

## 5. 비목표
1. ~~`runs` 델타가 full 크기인 것.~~ **범위에 넣음(개정 2026-12-03)** — 묶음 B
2. ~~복귀 때 깨움이 두 번 오는 것.~~ **범위에 넣음(개정 2026-12-03)** — 묶음 C
3. **델타의 단위를 Run 보다 잘게 나누는 것.** 묶음 B 로 델타 하나가 수십 KB 가 되어 이득이 작고, 클라이언트 적용 규약(§11.2)을 바꿔야 한다
4. **클라이언트 재연결 지연 규칙.** 지연이 hello 에서 되돌아가는 것은 이번 결함의 증폭기였으나, 서버가 닫지 않으면 고리가 서지 않는다

## 6. 리스크
| 리스크 | 등급 | 대응 |
|---|---|---|
| 작은 델타가 잦은 토픽이 1 MiB 를 넘겨 full 로 접히면, full 이 델타보다 클 때 보내는 양이 는다 | LOW | 접히는 것은 이미 1 MiB 넘게 밀린 경우뿐이다. 그때 full 하나가 밀린 것 전부보다 작거나 비슷하다 |
| 모바일에 다른 원인이 겹쳐 있을 수 있다 | LOW | FR-MRC-4 의 기록과 기존 `diag` 줄로 다음 발생 때 가른다. TC-MRC-7 로 확인한다 |

## 7. 이전 동작 / 새 동작 / 이유
| 이전 | 새 | 이유 |
|---|---|---|
| 상태 토픽은 밀린 델타가 **64개**를 넘을 때만 full 로 접혔다. 델타가 큰 토픽은 그 전에 채널 상한에 닿아 채널이 닫혔고, 기록도 남지 않았다 | 밀린 델타가 64개를 넘거나 **바이트 합이 1 MiB** 를 넘으면 접는다. 상한 초과로 채널을 닫으면 주소와 함께 기록한다 | 끊긴 뒤 재연결이 `runs` 재생으로 곧바로 닫히고, 그것이 끝없이 되풀이되어 새로고침 전에는 연결되지 않았다(§1.4) |
| `runs` 토픽이 멤버마다 지시문·요약 전문을 실었다(Run 하나 0.59MB, 사용률 숫자 하나에도 전체가 나감) | 멤버는 목록이 읽는 8개 필드만 싣는다. GET·그래프는 그대로다 | 모든 화면에 초당 약 1.5MB 가 나갔다(§1.4) |
| `kick()` 이 연결 중인 소켓을 버리고 다시 열었다 | 연결을 시작한 지 5초 안이면 그대로 둔다 | 복귀 때 연결을 두 번 열었다(§1.4) |

## 8. 추적성
| 요구 | 코드 | 시험 |
|---|---|---|
| FR-MRC-1~3 | `rust/crates/webserver/httpapi/src/channel/outbox.rs` | `rust/crates/webserver/httpapi/src/tests/channel.rs` TC-MRC-1~3 |
| FR-MRC-4 | `channel/outbox.rs`, `channel/mod.rs` `write_loop` | 같은 파일 TC-MRC-4 |
| FR-MRC-5·6 | `rust/crates/webserver/httpapi/src/state_topics.rs` | `tests/state_topics.rs` TC-MRC-8 |
| FR-MRC-7 | `web/js/core/channel.js`, `web/js/core/constants.js` | `web/js/test/channel-cmd.test.mjs` TC-MRC-9·10 |
