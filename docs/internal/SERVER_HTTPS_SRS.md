# SRS: 서버 HTTPS (같은 포트 HTTP·HTTPS 겸용) — IEEE 29148

> **문서 상태**: 승인·구현완료
> **결정 번복**: `production/M5_NEXT_SESSION.md` 의 "TLS 코드를 넣지 마라 — `G1-5` 영구 제외" 를 사용자 결정(2026-12-17)으로 뒤집는다. 기밀성을 오버레이 망에만 맡기지 않고, 서버가 직접 HTTPS 를 받는다. 인증 부재 경계(`G10-1`)는 바꾸지 않는다.

## 1. 개요 (Introduction)

### 1.1 목적 (Purpose)

브라우저는 `http://<LAN·Tailscale IP>` 를 secure context 로 보지 않는다. 그래서 원격 접속에서 데스크톱 알림(`Notification`), `navigator.clipboard`, File System Access 같은 기능이 막힌다(`production/13-tls-tailscale.md` §1).
본 SRS 는 서버가 **같은 포트에서 HTTPS 도 받게** 한다. 인증서는 서버가 처음 뜰 때 자체 서명으로 만든다.

### 1.2 범위 (Scope)

**포함**
- 연결의 첫 바이트로 TLS 와 평문 HTTP 를 가른다.
- `$OTTERMINAL_HOME/tls/` 에 인증서·키가 없으면 자체 서명 인증서를 만든다.
- HTTPS 연결도 평문 연결과 같은 처리기·게이트·시한·리바인드를 지난다.

**미포함**: §5 비목표.

### 1.3 정의 (Definitions)

| 용어 | 정의 |
|---|---|
| **판별 (sniff)** | 연결의 첫 바이트를 읽지 않고 엿보아(peek) TLS 인지 가르는 일. TLS 레코드의 첫 바이트는 `0x16`(handshake) 이다 |
| **TLS 폴더** | `$OTTERMINAL_HOME/tls/`. `cert.pem`(인증서 체인), `key.pem`(개인 키) 두 파일을 둔다 |
| **SAN** | subjectAltName. 브라우저가 접속 주소와 대조하는 이름·IP 목록 |

### 1.4 참고 (References)

- `rust/crates/webserver/httpapi/src/rebind.rs` — `spawn_conn`, `handle`, `grace_redirect`
- `rust/crates/webserver/httpapi/src/run.rs` — `Server::run`
- `rust/crates/shared/edge/src/identity.rs` — rcgen 자체 서명 선례
- `docs/internal/production/13-tls-tailscale.md` — secure context 조사
- `docs/internal/HOT_REBIND_SRS.md` — 리스너 교체·유예 리다이렉트(FR-HRB-23·25)

## 2. 현황 (Current State)

- `spawn_conn` 은 `TcpStream` 을 `ConnIo` 로 감싸 곧바로 hyper http1 에 넘긴다. TLS 단계가 없다.
- otterctl·훅·runtimebin·샌드박스·e2e 는 `server.addr` 를 읽어 `http://` 로 붙는다(`otterenv::host.rs:97`).
- 프론트엔드는 `location.protocol` 로 `ws:`/`wss:` 를 정하고 나머지 호출은 상대 경로다. 출처 게이트(`reqgate::same_authority`)는 `https` 출처를 이미 받는다.
- `grace_redirect` 는 `http://` 를 박아 넣는다.
- `rustls`·`tokio-rustls`·`rcgen` 은 워크스페이스 의존성에 이미 있다.

## 3. 요구사항 (Requirements)

### 3.1 판별 (묶음 S)

- **FR-HTS-1** 서버는 한 리스너에서 평문 HTTP 와 HTTPS 를 함께 받아야 한다(shall). 첫 바이트가 `0x16` 이면 TLS 로, 아니면 평문 HTTP 로 처리한다.
- **FR-HTS-2** 판별은 바이트를 소비하지 않아야 한다(shall). 평문 연결이 받는 바이트는 지금과 같다.
- **FR-HTS-3** 첫 바이트를 기다리는 시간은 요청 머리 시한(`ConnTimeouts::read_header`)을 넘지 않아야 한다(shall). 넘으면 연결을 닫는다. 판별 중에도 강제 종료·정중 종료·노출 회수(연결 kill)에 응해야 한다(shall).
- **FR-HTS-4** TLS 핸드셰이크는 `ConnIo` 위에서 해야 한다(shall). 그래서 머리 시한·연결 추적·회수가 HTTPS 에도 그대로 걸린다. 핸드셰이크가 실패하면 그 연결만 닫는다.
- **FR-HTS-5** HTTPS 연결의 요청은 평문과 같은 `handle` 경로(Host 검사 → 유예 리다이렉트 → `Server::serve`)를 지나야 한다(shall). WebSocket 업그레이드도 같다.
- **FR-HTS-6** 유예 리다이렉트(FR-HRB-25)의 `Location` 은 요청이 온 연결의 스킴(`http`/`https`)을 써야 한다(shall).
- **FR-HTS-7** TLS 설정은 TLS 1.2·1.3 을 받고, ALPN 은 `http/1.1` 만 알린다(shall). 서버는 HTTP/1.1 만 말하기 때문이다.

### 3.2 인증서 (묶음 C)

- **FR-HTS-10** 서버는 `Server::run` 이 리스너를 세우기 전에 TLS 폴더의 인증서를 준비해야 한다(shall). 판별은 항상 켜져 있고 끄는 설정은 없다. 홈 경로가 비어 있으면(격리 시험 등) TLS 를 준비하지 않고 평문만 받는다.
- **FR-HTS-11** `cert.pem`·`key.pem` 이 **둘 다 없을 때만** 새로 만든다(shall). 둘 다 있으면 내용을 읽기만 하고 고치지 않는다(사용자가 넣은 인증서 보존). 하나만 있으면 만들지 않고 FR-HTS-14 로 간다.
- **FR-HTS-12** 새로 만드는 인증서는 다음을 따른다(shall).
  - 키: ECDSA P-256. 자체 서명. CN `otterminal`. `is_ca` 아님. EKU serverAuth.
  - 유효기간: 만든 시각부터 825일.
  - SAN DNS: `localhost`, 호스트 이름, 호스트 이름의 첫 마디, 첫 마디 + `.local` (중복 제거, 호스트 이름을 얻지 못하면 `localhost` 만).
  - SAN IP: `127.0.0.1`, `::1`, 이 컴퓨터의 모든 인터페이스 주소(`platform::interface_addrs`, 중복 제거).
- **FR-HTS-13** TLS 폴더는 0700, `key.pem` 은 0600, `cert.pem` 은 0644 로 원자적으로 써야 한다(shall). Windows 에서는 권한 비트를 적용하지 않는다(`write_file_atomic` 규약).
- **FR-HTS-14** 인증서를 준비·적재하지 못하면(파일 하나만 있음, PEM 파싱 실패, 키·인증서 불일치, 쓰기 실패) 서버는 경고 로그를 남기고 **평문 HTTP 만** 받아야 한다(shall). 서버 기동은 실패하지 않는다. 이때 TLS 연결은 평문으로 처리되어 hyper 가 400 으로 닫는다.
- **FR-HTS-16** TLS 폴더는 홈 구성표(`homelayout.rs`)에 `kept_dir` 로 올린다. `backup` 이 담고, 맨 `uninstall` 이 남긴다. 개인 키가 들어가므로 사용자 문서(`getting-started.md`)에 백업 파일 취급 주의를 적는다.
- **FR-HTS-15** 인증서를 다시 만들려면 사용자가 TLS 폴더의 두 파일을 지우고 서버를 다시 띄운다. 기동 중 재적재는 하지 않는다.

### 3.3 비기능 (NFR)

- **NFR-HTS-1** 평문 HTTP 클라이언트(otterctl·훅·샌드박스·e2e)의 동작은 바뀌지 않아야 한다(shall). `server.addr` 형식도 그대로다.
- **NFR-HTS-2** 새 외부 의존성을 들이지 않는다. 워크스페이스에 있는 `rustls`·`tokio-rustls`·`rcgen` 만 쓴다(테스트는 `x509-parser` 추가 사용).
- **NFR-HTS-3** 개인 키를 로그·응답에 쓰지 않는다.

## 4. 검증 (Verification)

| ID | 대상 | 방법 |
|---|---|---|
| V-HTS-1 | FR-HTS-11·12·13 | 빈 홈에서 준비 → 두 파일 생성, 권한, SAN(localhost·127.0.0.1·::1·주입한 IP·호스트 이름·`.local`), 유효기간 825일, CA 아님 (unit, x509-parser) |
| V-HTS-2 | FR-HTS-11 | 두 파일이 이미 있으면 바이트가 그대로다 (unit) |
| V-HTS-3 | FR-HTS-11·14 | 하나만 있으면 만들지 않고 오류다. 깨진 PEM 은 적재 오류다 (unit, failure) |
| V-HTS-4 | FR-HTS-1·5 | 실서버 한 포트에 평문 `GET /api/ping` 200, TLS `GET /api/ping` 200 (integration) |
| V-HTS-5 | FR-HTS-5 | TLS 위 WebSocket 업그레이드가 101 이다 (integration) |
| V-HTS-6 | FR-HTS-6 | 유예 중인 옛 포트에 TLS 로 `GET /` → `Location: https://...` (integration) |
| V-HTS-7 | FR-HTS-3 | 아무것도 보내지 않는 연결은 머리 시한 뒤 닫힌다 (integration, edge) |
| V-HTS-8 | FR-HTS-14 | 깨진 `cert.pem` 으로 기동해도 평문 ping 이 200 이다 (integration, failure) |
| V-HTS-9 | FR-HTS-7 | 협상된 ALPN 이 `http/1.1` 이다 (integration) |
| V-HTS-10 | FR-HTS-10 | 빈 홈 경로면 TLS 를 준비하지 않는다 (unit) |
| V-HTS-11 | FR-HTS-16 | `make gates` 의 홈 전수 목록·문서 대조와 `backup --help` golden 이 `tls/` 를 담는다 |

## 5. 비목표 (Non-goals)

- 로컬 CA 발급·CA 설치 안내. 브라우저 경고는 기기마다 한 번 넘긴다.
- IP·호스트 이름이 바뀔 때 자동 재발급, 만료 자동 갱신, 기동 중 재적재.
- Tailscale MagicDNS 이름을 SAN 에 넣는 일(필요하면 `tailscale cert` 결과를 TLS 폴더에 넣는다).
- HTTP → HTTPS 강제 리다이렉트, HSTS, `Secure` 쿠키, HTTP/2.
- 인증. `G10-1` 경계는 그대로다.
- 설정 화면·otterctl 에 HTTPS 주소를 보이는 일.

## 6. 결정 (Decisions)

| ID | 결정 | 이유 |
|---|---|---|
| D-HTS-1 | 한 포트에서 첫 바이트로 HTTP 와 HTTPS 를 가른다 | 사용자 결정. otterctl·훅·샌드박스·e2e 가 `server.addr` 로 `http://` 에 붙는다. 포트를 나누거나 HTTPS 만 받으면 그 경로를 모두 고쳐야 한다 |
| D-HTS-2 | 인증서는 앱이 rcgen 으로 자체 서명해 만든다 | 사용자 결정. 외부 도구(openssl)가 없어도 된다. 로컬 CA 는 설치 안내·관리가 늘어 고르지 않았다 |
| D-HTS-3 | HTTPS 는 항상 켠다. 끄는 설정을 두지 않는다 | 사용자 결정. 평문 경로가 그대로이므로 끌 까닭이 거의 없다 |
| D-HTS-4 | 인증서는 두 파일이 다 없을 때만 만든다. 자동 재발급·재적재를 하지 않는다 | 사용자 결정. 사용자가 넣은 인증서를 덮어쓰지 않는다. 재발급마다 모든 기기가 경고를 다시 넘겨야 한다 |
| D-HTS-5 | Let's Encrypt 자동 발급을 하지 않는다. 직접 구한 인증서를 `tls/` 에 넣는 길로 받는다 | 사용자 결정. 공인 도메인이 없으면 발급할 수 없다(사설 IP·`.local` 불가, HTTP-01 은 인터넷 도달 필요). `tailscale cert` 결과는 파일 교체로 쓸 수 있다 |
| D-HTS-6 | `G1-5`(TLS 영구 제외)를 뒤집는다. 인증 부재 경계(`G10-1`)는 그대로다 | 사용자 결정(2026-12-17). 원격 접속에서 secure context 가 필요한 기능(데스크톱 알림·클립보드)을 쓰기 위해서다 |

## 7. 변경 기록

| 날짜 | 내용 |
|---|---|
| 2026-12-17 | 초판. 결정: 같은 포트 판별, 앱이 자체 서명 생성, 항상 켬, 없을 때만 생성. Let's Encrypt 자동 발급은 도메인이 없어 비목표로 두고, 직접 구한 인증서를 TLS 폴더에 넣는 방식으로 받는다 |
| 2026-12-17 | 구현 완료. FR-HTS-16 추가, 빈 홈 규칙 추가 |
