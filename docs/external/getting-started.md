# 시작하기

## 요구사항

**받아서 쓰는 데 필요한 것은 없습니다.** 의존이 없는 단일 바이너리이고, 프론트엔드와
런타임 헬퍼까지 안에 들어 있습니다. Rust 도 필요 없습니다.

| 항목 | 필요 여부 |
|---|---|
| macOS · Linux · WSL · **Windows 10 1809+** | 넷 다 지원 |
| Rust 툴체인 | **불필요** (소스에서 빌드할 때만 — [rustup](https://rustup.rs)) |
| zsh · bash · PowerShell | 셸은 자동으로 고릅니다 |
| `claude`·`codex`·`omp`·`pi` CLI | 선택 — 쓰는 에이전트만 있으면 됩니다 |

Windows 최소 버전이 1809 인 이유는 ConPTY(`CreatePseudoConsole`)입니다. Windows 에서
PTY 의미론을 얻는 유일한 공식 경로이며 그 버전에서 도입됐습니다.

### 브라우저

**화면은 브라우저에 있습니다.** 서버가 어디서 돌든 여러분이 보는 것은 브라우저이고,
그래서 그쪽의 최소 버전이 이 제품의 요구사항입니다.

| 브라우저 | 최소 | 비고 |
|---|---|---|
| Chrome · Edge · Brave 등 Chromium 계열 | 111 | **권장.** `otterminal window` 의 frameless 창(`--app`)이 여기만 있습니다 |
| Safari | 16.4 | 동작합니다. frameless 창은 기본 브라우저로 내려갑니다 |
| Firefox | 121 | 동작합니다. 같음 |

버전 하한은 CSS `:has()` 와 중첩 규칙이 정합니다 — 스타일이 그 위에 서 있어서,
그보다 낮으면 화면이 어긋난 채로 뜹니다.

### 모바일

**읽고 가볍게 만지는 데까지**를 지원합니다. 터미널 칸에는 키바가 있고,
아래 막대(창·저장소·채팅·에이전트)로 목록과 작업 패널을 엽니다. 상태 표시줄은 없고, 키바는 설정 ▸ 터미널 ▸ 모바일 키바 에서 고칩니다. 가로로 돌려도 모바일 화면이
유지됩니다. 하지만 **긴 작업의 자리로 설계하지 않았습니다** — 분할 칸과 다중 창이
모바일에서 뜻을 잃습니다. 자세한 동작은 [기능 › 모바일](./features.md#모바일)에 있습니다.

- iOS Safari 16.4+ · Android Chrome 111+
- **데스크톱 알림은 동작하지 않습니다** (§보안 참고 — 평문 접속이면 어디서나 같습니다)
- 홈 화면에 추가하면 독립 창으로 뜹니다 (웹 앱 매니페스트)

### 선택 의존 — 없으면 어떻게 되나

**셋 다 없어도 서버는 뜹니다.** 없으면 그 기능만 조용히 빠지는 것이 아니라,
**화면이 그 사실을 말합니다.**

| 도구 | 쓰는 곳 | 없으면 |
|---|---|---|
| `git` | Git 화면 전부 · 편집기의 dirty-diff | Git 표면이 `git_missing` 코드로 답합니다. 터미널·편집기는 그대로 동작합니다 |
| `docker` | 샌드박스 창 | 샌드박스 창을 만들 때 *"컨테이너 런타임이 설치되어 실행 중인지 확인하세요"* 가 뜹니다. **설치됐는데 멎어 있는 경우와 가릅니다** — 사용자가 할 일이 다르기 때문입니다 |
| `rg` (ripgrep) | 파일 내용 검색 | 느린 내장 검색으로 내려갑니다. 결과는 같고 큰 저장소에서 시간이 걸립니다 |

### `linux/arm64` 는 검증되지 않았습니다

릴리스에 `otterminal-linux-arm64` 를 올리지만 **그 대상에서 실기 검증을 하지
않습니다.** CI 는 `ubuntu-latest`(x86_64) · `windows-latest` · `macos`(arm64)
셋에서 돌고, 리눅스 ARM 은 **교차 컴파일만 확인**합니다.

빌드가 되는 것과 도는 것은 다른 물음입니다. 라즈베리파이나 ARM 서버에서 쓰시면
동작할 가능성이 높지만 **우리가 그것을 보증하지 않습니다.** 문제가 있으면
알려 주세요 — 그 보고가 이 칸을 채우는 유일한 길입니다.

## 설치

[Releases](https://github.com/Biisairo/otterminal/releases/latest) 에서 자기 OS 것
**하나만** 받으면 됩니다.

### macOS

macOS 는 앱 하나(`Otterminal.app`, Apple Silicon·Intel 공용)가 창(런처)과 CLI 를 모두 합니다.

```bash
curl -fL -o Otterminal.app.zip https://github.com/Biisairo/otterminal/releases/latest/download/Otterminal-darwin-universal.app.zip
ditto -x -k Otterminal.app.zip /Applications
xattr -dr com.apple.quarantine /Applications/Otterminal.app   # 서명·공증을 하지 않았으므로 필요합니다
open /Applications/Otterminal.app                             # 런처 창이 뜹니다
```

CLI 로 쓸 때는 앱 안의 실행 파일을 부릅니다.

```bash
/Applications/Otterminal.app/Contents/MacOS/otterminal start
/Applications/Otterminal.app/Contents/MacOS/otterminal window   # 창을 띄웁니다 (선택)
```

`xattr` 를 건너뛰면 macOS 가 **"개발자를 확인할 수 없어 열 수 없습니다"** 로 막습니다.
프로그램이 깨진 것이 아닙니다.

### Linux · WSL

```bash
curl -fL -o otterminal https://github.com/Biisairo/otterminal/releases/latest/download/otterminal-linux-amd64
# ARM64 면 linux-arm64

chmod +x otterminal
./otterminal start
```

WSL 은 별도 대상이 아닙니다 — `linux-amd64` 를 그대로 씁니다.

데스크톱이면 앱(AppImage)도 있습니다 — `Otterminal-linux-x86_64.AppImage`(ARM 은 `aarch64`)를 받아
실행 권한을 주고 실행합니다. 처음 실행할 때 `~/.local/share/otterminal/app/<판>/` 에 실행 파일을
복사해 그 자리에서 돕니다.

### Windows 10 1809+

Windows 는 앱(`Otterminal-windows-amd64.exe`) 하나가 창(런처)과 CLI 를 모두 합니다. 더블클릭하면
런처가 뜹니다. SmartScreen 이 막으면 '추가 정보 ▸ 실행' 을 누릅니다.

앱은 창 프로그램이라 셸이 끝나기를 기다리지 않습니다. PowerShell 에서 CLI 로 쓸 때는 출력을
받도록 `| Out-Host` 를 붙입니다(cmd 는 `start /wait Otterminal.exe start`).

```powershell
curl.exe -fL -o Otterminal.exe https://github.com/Biisairo/otterminal/releases/latest/download/Otterminal-windows-amd64.exe
.\Otterminal.exe start | Out-Host
.\Otterminal.exe window | Out-Host      # 창을 띄웁니다 (선택)
```

otterminal 터미널 안에서는 `otterminal start` 만 치면 됩니다 — 헬퍼(`otterminal.exe`)는 콘솔 판이라
셸이 기다립니다.

### 받은 파일 확인

```bash
curl -fLO https://github.com/Biisairo/otterminal/releases/latest/download/SHA256SUMS
sha256sum -c SHA256SUMS --ignore-missing
```

### 판 확인

```bash
otterminal version
# otterminal v2.2.0 darwin/arm64
```

`dev` 가 나오면 릴리스가 아니라 소스에서 빌드한 것입니다.

## 소스에서 빌드 (선택)

고치려는 사람만 필요합니다. [rustup](https://rustup.rs) 이 있으면 됩니다 — 판은
저장소의 `rust/rust-toolchain.toml` 이 정하고, 빌드할 때 rustup 이 알아서 받습니다.

```bash
git clone https://github.com/Biisairo/otterminal
cd otterminal
./scripts/build.sh             # 호스트용 → ./otterminal
./otterminal start
```

교차 컴파일은 `./scripts/build.sh --help` 를 보세요. 대상마다 `rustup target add` 와
그 대상의 링커가 필요합니다. **`cargo build` 를 손으로 부르지 마세요** — `build.sh` 가
판(`VERSION`)과 데몬 지문을 새기고, 재현 가능한 빌드 플래그를 붙이고, 산출물을
`./otterminal`·`dist/` 에 놓습니다.

## 실행

운영 동작은 모두 바이너리의 **액션**입니다. 액션 없이 실행하면 도움말이 나옵니다.

```bash
./otterminal                    # 도움말 (-h, --help 도 동일)
./otterminal <action> --help    # 액션별 옵션
```

| 액션 | 설명 |
|---|---|
| `start` | 서버를 띄운다 |
| `stop` | 서버를 정지한다 |
| `migrate` | 워크스페이스 데이터를 최신 스키마로 변환한다 (1회성) |
| `health` | 서버와 otterminald 의 상태를 확인한다 |
| `doctor` | 이 호스트에서 플랫폼 계층이 실제로 도는지 계층별로 진단한다 |
| `verify` | 격리 인스턴스를 띄워 종단간 표면을 훑는다 (개발·CI) |
| `window` | 돌고 있는 서버에 주소창 없는 창을 연다 |
| `config` | 설정의 실효값과 출처를 보고, 바인드를 바꾼다 |
| `backup` · `restore` | 홈을 zip 하나로 담고 되돌린다 |
| `rollback` | `workspace.json` 을 앞서 저장된 판으로 되돌린다 |
| `update` | 새 판이 있는지 확인하고(`--check`), 받아서 바꾼다(`--install`) |
| `service` | launchd·systemd 에 넣을 서비스 정의를 만든다 (macOS·Linux) |
| `otp` | 채팅의 사람 명령에 쓰는 OTP 도우미를 다룬다 (macOS) |
| `uninstall` | 지울 것을 보이고, `--yes` 를 주면 지운다 |
| `version` | 판과 대상을 찍는다 (`--version` 도 동일) |

`start` 는 다음을 수행합니다.

1. `--expose` 를 해석해 바인드 주소 결정 (기본 `127.0.0.1`).
2. otterminald 가 돌고 있으면 **서버를 끄기 전에** 세션을 유지하며 새 바이너리로 교체하라고 요청합니다. 교체에 실패하면 서버·데몬·세션을 그대로 두고 종료 코드 1로 끝납니다. `--server-only` 면 이 단계를 건너뛰고, `--refresh-daemon` 이면 데몬을 정지합니다.
3. 대상 포트를 점유한 이전 프로세스가 있으면 `lsof` 로 종료. **`--isolated` 일 때는 하지 않습니다.**
4. 자기 자신을 `start --foreground` 로 재실행해 백그라운드로 띄우고, 로그를 `$OTTERMINAL_LOG` 로 리다이렉트.
5. `/api/ping` 이 응답할 때까지 최대 5초 대기.
6. 결과 안내 출력 (`local-only` / `LAN 노출` 표기).

창은 `start` 가 열지 않습니다 — `otterminal window` 가 따로 엽니다.

`start` 는 데몬을 **세션을 유지한 채** 새 바이너리로 교체합니다. 셸과 에이전트는
끊기지 않고, 화면 내용과 활동 카드·알람·사용량 기록도 그대로 이어집니다. 그래서 판을
올리면 `otterminal start` 한 번으로 서버와 데몬이 모두 새 판이 됩니다.

- 데몬은 늘 `$OTTERMINAL_HOME/bin/otterminal` 에서 돕니다. `start` 는 그때마다 자기
  바이너리를 그 자리에 복사한 뒤 교체를 요청합니다. 그래서 앱(`Otterminal.app`)·저장소의
  `./otterminal`·AppImage 중 어느 것으로 `start` 해도, 런처의 `다시 시작` 을 눌러도
  세션을 유지하며 교체됩니다.
- 2.0.0 의 첫 배포본처럼 데몬이 다른 자리에서 돌고 있으면 `start` 는
  `reload_exe`(데몬 자신의 실행 파일이 아님)로 거절당하고 종료 코드 1로 끝납니다. 이때는
  한 번만 `otterminal start --refresh-daemon` 으로 데몬을 새로 띄웁니다(터미널 세션을
  잃습니다). 그 뒤로는 `start` 가 교체합니다.
- 돌고 있는 데몬이 교체를 모르는 옛 판이면, `start` 는 서버만 다시 띄우고 그 사실을
  알립니다. 이때는 한 번만 `otterminal start --refresh-daemon` 으로 데몬을 새로 띄웁니다
  (터미널 세션을 잃습니다). 그 뒤로는 `start` 가 교체합니다.
- 인계 판이 2 로 올랐습니다(서버 화면 상태를 넘기기 위해서). 그 전 판의 데몬은 새
  바이너리의 판이 달라 교체를 거절하고, `start` 는 서버·데몬·세션을 그대로 두고 종료
  코드 1로 끝납니다. 이때도 한 번만 `otterminal start --refresh-daemon` 으로 데몬을 새로
  띄웁니다(터미널 세션을 잃습니다). 새 서버는 옛 판의 데몬과 함께 쓰지 않습니다 —
  `--server-only` 로 옛 데몬에 붙이면 터미널이 열리지 않습니다.
- 세션 유지 교체는 macOS·Linux 에서만 됩니다. Windows 의 `start` 는 교체를 거절받고
  아무것도 끄지 않은 채 끝납니다. Windows 에서는 `--server-only` 나 `--refresh-daemon`
  을 씁니다.

빌드는 하지 않습니다 — `./scripts/build.sh` 의 책임입니다.

### 훅이 죽을 때 — `health`

에이전트 훅이 `bin/otterctl: No such file or directory` 로 실패하면 설치된 헬퍼가
깨진 것입니다. `otterminal health` 가 그 사실을 알려 줍니다.

```bash
./otterminal health
```

고치는 방법은 서버를 다시 띄우는 것입니다 — 기동이 헬퍼를 다시 설치합니다.

### 안 될 때 — `doctor`

터미널이 뜨지 않거나 비어 보이면 먼저 이것을 돌립니다.

```bash
./otterminal doctor
```

서버가 쓰는 **바로 그 코드**를 계층별로 실제 실행합니다 — 헬퍼·셸 훅 설치, 셸 선택,
의사 터미널 기동과 명령 왕복, 도구 계층, 콘솔 없는 프로세스, 로컬 IPC, 프로세스 제어.
어느 계층에서 무슨 오류로 막혔는지 그대로 나오므로, 증상만으로 추측하지 않아도 됩니다.

「의사 터미널」이 세 단계인 것이 요점입니다 — **[단순 명령]** 이 실패하면 셸과 무관한
배관 문제이고, [맨 셸] 은 되는데 [훅 얹은 셸] 이 안 되면 범인은 훅입니다.

### `start` 옵션

| 옵션 | 설명 |
|---|---|
| `--expose` | `0.0.0.0` 에 바인드 (사내망 다른 기기에서 접근 가능) |
| `--server-only` | otterminald 에 아무것도 묻지 않고 서버만 다시 띄웁니다 |
| `--refresh-daemon` | otterminald 를 새로 띄웁니다 (터미널 세션을 잃습니다). otterminal 도구 안에서 실행하면 재시작을 대리 프로세스가 이어서 수행하고 출력은 `$OTTERMINAL_HOME/restart.log` 에 남습니다 — 데몬을 내리는 순간 명령 자신도 함께 끊기기 때문입니다 |
| `--isolated` | 임시 홈 + 비어 있는 포트로 띄웁니다. 운영 인스턴스를 건드리지 않습니다. 도구 셸도 그 아래의 빈 홈(`tool-home`)에서 뜨므로 사용자 rc·git config·자격증명이 없습니다 — 기동 출력이 두 경로를 찍습니다 (`--foreground` 에서도) |
| `--foreground` | 터미널을 점유하며 실행 (`^C` 로 정지) |
| `--port <n>` / `--home <path>` | 모든 액션 공통. 환경변수보다 우선합니다 |

### 창 열기 — `window`

```bash
./otterminal window
```

**돌고 있는 서버에 주소창 없는 창을 하나 엽니다. 서버를 띄우지도, 죽이지도
않습니다.** 서버가 떠 있지 않으면 창을 열지 않고 그 사실을 알립니다 — 빈 화면을
띄우고 원인을 찾게 하지 않기 위해서입니다.

`--port` 로 겨눌 서버를 고릅니다(기본은 `start` 와 같은 규칙). 창을 여는 수단은
Chrome/Chromium 계열의 `--app` 이고, 없으면 기본 브라우저로 내려갑니다.

### 외부 노출/비노출 선택

기본값은 **localhost 전용**(127.0.0.1) 으로, 동일 PC 외에는 접근할 수 없습니다. 사내망의 다른 기기에서도 접근하려면 `--expose` 로 띄워야 합니다.

```bash
./otterminal start                              # 127.0.0.1 바인딩 (동일 PC 에서만 접근)
./otterminal start --expose                     # 0.0.0.0 바인딩 (사내망 다른 기기에서도 접근)
```

`--expose` 와 `--port` 는 `$OTTERMINAL_HOME/server.json` 에 저장됩니다. 그래서 다음 `start` 도
같은 호스트·포트로 뜹니다. 환경변수 `OTTERMINAL_HOST` 로는 바인드를 바꿀 수 없습니다.

서버를 끄지 않고 바꿀 수도 있습니다. 설정 ▸ **서버** 에서 포트와 expose 를 고쳐 적용하거나,
CLI 로 바꿉니다. 바꾼 값은 `server.json` 에 남습니다.

```bash
otterminal config set port 9100      # 포트를 옮깁니다 — 열린 화면은 설정을 들고 새 주소로 옮겨 갑니다
otterminal config set expose off     # 노출을 끕니다 — 같은 망에서 맺은 연결을 바로 끊습니다
otterminal config get                # 지금 바인드와 server.json 의 값
```

서버가 돌고 있지 않으면 `config set` 은 `server.json` 만 고칩니다. 바인드는 서버가 도는
컴퓨터(localhost)에서만 바꿀 수 있습니다. 포트를 옮기면 옛 포트는 30초 뒤 닫히고, 터미널
세션은 끊기지 않습니다.

**`--expose` 만으로는 아무 보호가 없습니다.** 이 서버가 여는 것은 터미널·파일·명령
실행이므로, 노출된 상태에서 그 네트워크의 누구나 그 전부에 접근할 수 있습니다.

#### 접속 허용 목록 (설정 ▸ 접근)

들여보낼 출발지를 지정합니다. 토글을 켜야 적용되며, 기본값은 꺼짐(지금까지의 동작)입니다.

| 넣는 값 | 예 |
|---|---|
| IP | `ipaddress` |
| 대역(CIDR) | `192.168.0.0/24` |
| 이름 | `myaddress`, `myaddress.example` |

- 이름은 서버가 주기적으로 **정방향 해석**해 IP 와 대조합니다. 해석된 주소는 설정
  화면의 줄 끝에 보이고, 해석되지 않으면 그 줄은 아무도 통과시키지 않습니다.
  `*.local`(mDNS)은 해석되지 않습니다.
- **서버가 도는 컴퓨터에서는 목록과 무관하게 언제나 접속됩니다.** 이름·VPN 종류와
  무관합니다 — 잘못 설정해도 그 컴퓨터에서 되돌릴 수 있습니다.
- 같은 기기라도 **Tailscale 로 붙을 때와 같은 LAN 에서 붙을 때 출발지가 다릅니다.**
  두 경로를 다 쓴다면 두 값을 모두 넣으세요. 설정 화면이 "지금 내 주소" 를 보여줍니다.
- 목록은 `$OTTERMINAL_HOME/access.json` 에 저장됩니다.

이것은 **기기**를 가리는 수단이지 인증이 아닙니다. 허용된 출발지 뒤의 사람이 누구인지
서버는 알지 못합니다. 통신은 `https://` 로 접속할 때만 암호화되고, `http://` 접속은
평문입니다.

#### 이 컴퓨터의 도메인 (설정 ▸ 접근)

접속에는 축이 둘입니다. 위의 허용 목록이 **누가 들어오는가**(출발지 IP)를 보고, 이 칸이
**뭐라고 불리며 들어오는가**(`Host` 이름)를 봅니다. 이 칸에는 도메인만 넣습니다. 이 기기의
이름은 설정 ▸ **프로필** 에서 정합니다.

서버는 자기 이름을 운영체제 컴퓨터 이름으로만 압니다. 그것이 접속에 쓰는 이름과 다르면
(예: macOS 컴퓨터 이름은 `MyMac`, Tailscale 노드 이름은 `myaddress`) **정적 화면은
뜨지만 `/api/*`·`/channel` 이 421 로 끊깁니다.** 그 이름을 이 칸에 넣으면 통합니다.

| 넣는 값 | 예 |
|---|---|
| MagicDNS 짧은 이름 | `myaddress` |
| FQDN | `myaddress.example` |
| mDNS 이름 | `myaddress.local` |

- **적용 토글과 무관하게 항상 적용됩니다.** 이름 판정은 DNS 리바인딩 방어이고, 그것은
  허용 목록을 켰는지와 별개로 돌아야 합니다.
- 이름은 **해석하지 않고 그대로 비교**합니다. 그래서 위 목록과 달리 `.local` 도 유효합니다.
- **와일드카드(`*.ts.net`)는 쓸 수 없습니다.** 이 칸은 리바인딩 방어의 화이트리스트이므로
  넓힐 수 있는 문법을 두지 않습니다 — 넣을 것은 이 컴퓨터가 불리는 이름뿐입니다.
- 이미 이름으로 막힌 브라우저에서는 이 칸을 고칠 수 없습니다(설정 화면도 `/api/*` 를
  씁니다). 서버가 도는 컴퓨터에서, 또는 IP 로 접속해 고치세요.
- 목록은 같은 `access.json` 의 `hosts` 에 저장됩니다.

### 격리 실행

운영 인스턴스(`~/.otterminal`, 포트 58146)를 건드리지 않고 별도 인스턴스를 띄웁니다. 검증·실험용입니다.

```bash
./otterminal start --isolated
# → 임시 홈과 빈 포트를 골라 띄우고, 정지 명령을 함께 출력합니다.
#   격리 홈은 자동으로 지우지 않습니다.
```

`--port` / `--home` 을 함께 주면 그 값이 이깁니다.

### 중지 / 헬스 체크

```bash
./otterminal stop                  # 서버만 정지 (otterminald 는 세션 유지)
./otterminal stop --all            # otterminald 까지 정지
./otterminal health                # HTTP 응답 + otterminald 소켓·pid 확인
```

### 새 판으로 바꾸기

새 판이 나오면 상태바와 휴대폰의 `창` 시트에 알림이 보입니다. 서버는 GitHub 릴리스를 하루 한 번,
그리고 화면을 열 때 확인합니다. 설정 ▸ **알림** 의 `업데이트 알림` 을 끄면 확인하지 않습니다.

| 어디서 | 방법 |
|---|---|
| 설정 ▸ **서버** | 새 버전을 확인하고, 받아서 설치하고, 서버를 다시 시작합니다. 접속이 허용된 다른 기기에서도 됩니다 |
| 앱의 런처 | `업데이트` 영역에서 받아 바꾼 뒤 `다시 시작` 을 누릅니다. 앱은 직접 닫았다 엽니다 |
| CLI | `otterminal update --install` 뒤에 `otterminal start` 를 실행합니다 |

- 받은 파일은 `SHA256SUMS` 로 검증한 뒤 바꿉니다. 설치해도 서버는 저절로 다시 시작하지 않습니다.
- **설정 ▸ 서버 의 다시 시작은 웹 서버만 바꿉니다.** 데몬까지 새 판으로 바꾸려면 서버가 도는 컴퓨터에서
  `otterminal start` 를 실행합니다. 둘 다 열린 터미널을 유지합니다(데몬 교체는 macOS·Linux).
- CLI 의 `--install` 은 앱 묶음(`.app`) 안의 파일과 AppImage 를 바꾸지 않습니다. 그때는 런처나 설정 ▸ 서버
  를 씁니다.
- 설치 폴더에 쓸 권한이 없으면 권한을 올리지 않고 멈춥니다.

## 환경 변수

여기 있는 것이 **전부**입니다. 코드에 있는데 이 표에 없는 변수(또는 그 반대)는
CI 가 잡습니다 (`scripts/check-env-docs.sh`) — 문서는 조용히 낡으므로 사람의 눈을
집행자로 두지 않습니다.

### 서버 기동

| 변수 | 기본 | 설명 |
|------|------|------|
| `PORT` | (없음) | **서버의 포트를 정하지 않습니다.** 포트는 `--port` 와 `server.json` 이 정합니다(아래 "우선순위"). 설정돼 있으면 `start` 가 경고를 한 줄 냅니다 |
| `OTTERMINAL_PORT` | (없음) | **서버의 포트를 정하지 않습니다** — 설정된 채로 `start` 하면 경고를 한 줄 냅니다. 호스트의 `otterctl`·`edit` 도 읽지 않고 `run/server.addr` 로 서버를 찾습니다. 샌드박스 컨테이너 안에서만, 주소 파일이 없을 때 쓰는 기동 때의 포트입니다 |
| `OTTERMINAL_HOST` | (없음) | **서버의 바인드를 정하지 않습니다** — 노출은 `--expose` 와 `server.json` 의 `host` 가 정합니다. 샌드박스 컨테이너 안에서만 `host.docker.internal` 로 넣어, `otterctl` 이 호스트의 서버를 부릅니다 |
| `OTTERMINAL_HOME` | `~/.otterminal` | 설치 루트. `bin/`(런타임 헬퍼), `server.json`, `settings.json`, `access.json`(접속 허용 목록), `workspace.json`, `tools.json`, `notes/`(메모장) 모두 이 아래. 없으면 서버 기동 시 자동 생성 |
| `OTTERMINAL_LOG` | `$OTTERMINAL_HOME/server.log` | `start` 가 배경 모드에서 서버 로그를 리다이렉트할 파일 |
| `OTTERMINAL_LOG_LEVEL` | `info` | 로그 수준 — `debug`·`info`·`warn`·`error`. 알 수 없는 값은 `info` 로 떨어집니다 |
| `OTTERMINAL_NO_UPDATE_CHECK` | (없음) | `1` 이면 서버가 새 판을 **확인하지 않습니다**. `server.json` 의 `updateCheck` 와 설정 화면의 토글보다 **먼저** 이깁니다 — 에어갭·CI 환경에서 한 줄로 막는 자리입니다. `otterminal update --check` 는 사람이 직접 친 명령이므로 이 변수와 무관하게 동작합니다 |
| `OTTERMINAL_RESTART_RUNNER` | (내부) | **직접 설정하지 마세요.** `--refresh-daemon` 이 재시작을 대리 프로세스에 넘길 때 그 대리에게 심는 표시입니다 — 대리가 다시 위임하지 않게 하는 것이 전부입니다 |

### 도구 셸에 주입되는 값

서버가 도구(터미널 탭)의 셸에 직접 심는 값입니다. **사용자가 설정할 것이
아니라**, 그 셸 안에서 도는 프로그램이 자기 자리를 알기 위해 읽는 값입니다.

| 변수 | 기본 | 설명 |
|------|------|------|
| `OTTERMINAL_TOOL_ID` | (주입) | 이 셸이 어느 도구 안인지. `otterctl` 이 자기 정체를 이것으로 압니다 |
| `OTTERMINAL_TOOL_HOME` | 사용자 홈 | 도구 셸이 자기 `HOME` 으로 여길 곳. 비면 사용자 홈입니다. 검사·격리 기동이 도구 셸을 사용자 홈에서 떼어내는 자리입니다 |
| `OTTERMINAL_HISTFILE` | `<home>/tool-history/…` | 도구 셸이 쓸 히스토리 파일. macOS `/etc/zshrc` 가 `HISTFILE` 을 무조건 덮으므로, 값은 서버가 정하고 zdotdir 의 rc 가 이 변수로 되살립니다 |
| `OTTERMINAL_SHELL` | (Windows) `pwsh.exe` → `powershell.exe` → `cmd.exe` | **Windows 전용.** 도구 셸로 띄울 프로그램을 강제합니다. macOS·Linux 는 이 값을 읽지 않고 `$SHELL` 을 따릅니다 |
| `OTTERMINAL_AGENT_BIN_DIR` | (없음) | 어댑터 계약 검사(`-tags agentdrift`)가 에이전트 실행 파일을 **먼저** 찾을 디렉터리. 거기에 에이전트 이름(`claude`·`codex`·`omp`·`pi`)의 파일이 있으면 그것을, 없으면 `PATH` 를 씁니다 |

### 동작 조정

| 변수 | 기본 | 설명 |
|------|------|------|
| `OTTERMINAL_ATTENTION_IDLE_MS` | `10000` | 도구가 이만큼 조용하면 "대기" 로 봅니다(L2 판정). `0` 이면 그 판정을 끕니다 |
| `OTTERMINAL_ATTENTION_BELL` | (꺼짐) | `1` 이면 맨 BEL(`\a`) 하나도 주의 신호로 셉니다. 기본이 꺼짐인 것은 BEL 이 시끄럽기 때문입니다 — 탭 자동완성 하나에도 울립니다 |
| `OTTERMINAL_CMD_RESULT_TIMEOUT_MS` | `3000` | 명령 결과를 기다리는 long-poll 상한 |
| `OTTERMINAL_SCREEN_IDLE_COMPACT_MS` | `300000` | 터미널 출력이 이만큼 멈추면 데몬이 그 터미널의 화면 위 기록을 압축한 줄 저장소로 옮겨 메모리를 줄입니다. 검사에서 시간을 당길 때 씁니다 |
| `OTTERMINAL_URL_OPEN` | (자동 판정) | `local` 또는 `viewer`. 서버가 URL 을 **어디서** 열지의 판정을 강제합니다 |

### 빌드

| 변수 | 기본 | 설명 |
|------|------|------|
| `BINARY` | `otterminal` | `./scripts/build.sh` 가 만들 바이너리 이름 |

### 우선순위

**플래그 > 환경변수 > `$OTTERMINAL_HOME/server.json` > 기본값** 입니다.
단, 바인드(`host`·`port`)에는 환경변수 계층이 없습니다 — **플래그 > `server.json` > 기본값** 입니다.
`start` 에 준 `--port`·`--expose` 는 `server.json` 에 저장됩니다.
레포 루트의 `.env` 는 더 이상 읽히지 않습니다.

`stop`·`health`·`window` 와 `otterctl`·`edit` 는 겨눌 서버를 **플래그 > `$OTTERMINAL_HOME/run/server.addr`(지금 리슨하는 주소) >
`server.json` > 기본값** 순으로 찾습니다.

빈 값은 "정하지 않음" 이라 다음 계층으로 넘어갑니다. 지금 실효값이 무엇이고
**어디서 왔는지**는 이것으로 봅니다:

```bash
otterminal config show          # 값과 출처(flag/env/file/default)
otterminal config validate      # 설정 파일을 스키마에 대조 (불일치가 있으면 exit 1)
otterminal config get           # 지금 리슨하는 바인드와 server.json 의 값
```

### `server.json` — 기계마다 다른 기동값을 고정합니다

`$OTTERMINAL_HOME/server.json` 에 두면 셸 프로필이나 래퍼 스크립트 없이 기동값이
따라옵니다. 없는 것이 정상이고, 없으면 조용히 넘어갑니다.

```json
{
  "host": "127.0.0.1",
  "port": "58146",
  "logLevel": "info",
  "logFile": "/tmp/otterminal.log"
}
```

`host` 가 loopback(`127.0.0.1`·`::1`·`localhost`)이 아니면 전부 "노출" 입니다 — `192.168.x` 같은
주소도 노출입니다. 노출할 때는 설정 ▸ 접근 의 허용 목록을 켜세요.

**깨져 있어도 서버는 뜹니다.** `port` 가 숫자가 아니거나 1~65535 밖이어도 같습니다.
경고를 내고 다음 계층으로 갑니다 — 설정 파일
하나가 서버를 못 뜨게 만들면 그것을 고칠 화면에 닿을 수 없기 때문입니다.
(`access.json` 은 반대로 읽지 못하면 loopback 만 통과시킵니다. 그쪽은 **경계**고
이쪽은 **편의**라 답이 갈립니다.)

브라우저 설정(테마·단축키·상태바·레이아웃)은 여기가 아니라 `settings.json` 이며,
**서버는 그것을 해석하지 않습니다.** `otterminal config validate` 로 대조할 수는
있지만, 그것은 사람이 부를 때만 도는 진단이고 요청 경로에 없습니다.

### 런타임 헬퍼 배포 (자동)

서버 기동 시 런타임 모듈(`rust/crates/shared/runtime`)이 `$OTTERMINAL_HOME/bin/` 을 채웁니다. helper CLI 는 otterminal 바이너리를 가리키는 symlink, 셸 훅은 바이너리에 번들한 실제 파일입니다.

- `bin/otterminal` — otterminal CLI 자체입니다. symlink 가 아니라 바이너리의 복사본이고, 데몬(otterminald)도 이 파일로 돕니다. `start` 와 서버 기동이 내용이 바뀌었을 때만 새로 씁니다
- `bin/otterctl` — 워크스페이스 원격 제어 CLI (분할/탭/포커스/목록/알림)
- `bin/edit` — 내장 편집기 탭으로 파일 열기
- `bin/download` — 파일을 브라우저로 다운로드
- `bin/detach` — 현재 도구를 백그라운드로 보내고 탭 닫기
- `bin/bash-hook.sh`, `bin/zdotdir/` — 현재 디렉터리 OSC 리포트 훅. zsh 는 사용자의 `.zshenv`·`.zprofile`·`.zshrc`·`.zlogin`·`.zlogout` 을 보통 터미널과 같은 순서로 읽습니다
- `bin/agent-hooks/` — shim 이 주입하는 파일. claude 의 hooks settings, omp·pi 의 확장
- `bin/agent-shims/by-command/<명령>/` — 아래 shim 을 명령마다 하나씩 담은 폴더. 셸 훅이 프롬프트마다, 진짜 명령이 설치된 것만 PATH 맨 앞에 둡니다. `bin/agent-shims/` 바로 아래의 같은 파일은 업데이트 전에 열린 탭이 씁니다
- `claude` shim — 탭에서 `claude` 를 치면 먼저 도는 shim. 훅 인자와, 탭·폴더에 연결한 Claude 계정(`otterctl account pin`·`map`)을 넣고 진짜 claude 를 실행합니다. 계정 지정을 적용하지 못하면(서버 오류·3초 초과) claude 를 실행하지 않습니다. 서버가 꺼져 있으면 기본 계정으로 실행합니다
- `codex`·`omp`·`pi` shim — 같은 방식입니다. 훅이나 확장을 붙이고 진짜 명령을 실행합니다. codex 와 pi 에는 탭·폴더에 지정한 계정이나 로그인 묶음도 넣습니다(`otterctl account --agent codex|pi`). 지정을 적용하지 못하면 까닭을 알리고 실행하지 않습니다. 서버가 꺼져 있으면 기본 로그인으로 실행합니다. 사용자의 설정 파일은 바꾸지 않습니다
- `gh` shim — 등록한 [Git 계정](./features.md#git-계정)이 있으면 탭·폴더에서 정한 계정의 토큰을 그 실행에만 넣고 진짜 `gh` 를 실행합니다. 토큰이 없으면 까닭을 알리고 멈추되, `gh completion`·`config`·`alias` 처럼 로그인이 필요 없는 명령은 실행합니다. 등록한 계정이 없으면 그대로 실행합니다

각 터미널 도구의 shell 은 서버가 다음을 주입한 환경으로 스폰되므로 PATH 를 수동 설정할 필요가 없습니다.

- `PATH=<기존 PATH>:$OTTERMINAL_HOME/bin` (셸 훅이 사용자 rc 를 읽은 뒤 설치된 명령의 shim 폴더를 맨 앞에 더합니다)
- zsh → `ZDOTDIR=$OTTERMINAL_HOME/bin/zdotdir`
- bash → 환경 변수가 아니라 `--rcfile $OTTERMINAL_HOME/bin/bash-hook.sh` 인자로 띄웁니다. 이 파일이 `/etc/profile` 과 사용자의 `.bash_profile`·`.bash_login`·`.profile` 가운데 처음 있는 것을 읽고, 셋 다 없으면 `.bashrc` 를 읽습니다
- `TERM=xterm-256color`, `COLORTERM=truecolor`, `LANG/LC_ALL/LC_CTYPE=en_US.UTF-8`
- `OTTERMINAL_HOME=<홈>`, `OTTERMINAL_TOOL_ID=<도구 id>`
- `GIT_CONFIG_COUNT`·`GIT_CONFIG_KEY_<n>`·`GIT_CONFIG_VALUE_<n>` — `$OTTERMINAL_HOME/git-accounts/` 의 설정을 git 이 함께 읽게 합니다. 등록한 계정이 없으면 그 설정은 비어 있어 동작이 바뀌지 않습니다. 사용자가 이미 정한 값은 남기고 뒤에 더합니다

서버의 포트는 주입하지 않습니다. `otterctl`·`edit` 는 요청마다 `$OTTERMINAL_HOME/run/server.addr` 를 읽어 서버를
찾으므로, 서버가 포트를 바꿔도 이미 열린 셸이 따라갑니다.

외부 터미널에서도 `otterminal`·`otterctl`·`edit` 를 쓰고 싶다면 셸 설정(`~/.zshrc` 등)에서 `PATH` 에 `$OTTERMINAL_HOME/bin` 을 더하면 됩니다(기본은 `~/.otterminal/bin`). 홈이 기본값이
아니면 `OTTERMINAL_HOME` 도 export 합니다.

## 접속

브라우저에서 `http://localhost:<PORT>/` 를 열면 즉시 터미널이 뜨고 첫 도구가 자동 생성됩니다.

## 데이터가 어디 있나요

전부 `$OTTERMINAL_HOME`(기본 `~/.otterminal`) 아래에 있습니다. **이 폴더 밖에
상태를 두지 않습니다.**

| 자리 | 무엇 | 옮겨지나 |
|---|---|---|
| `workspace.json` | 창·칸·탭의 배치 | ✅ `backup` 이 담습니다 |
| `settings.json` | 테마(테마색 포함)·단축키·상태바·레이아웃 프리셋·모바일 키바 | ✅ |
| `access.json` | 접속 허용 목록 | ✅ |
| `lsp-paths.json` | 언어 서버 실행 파일 경로 (설정 ▸ 코드) | ✅ |
| `todos.json` | 에이전트마다의 할 일 목록 | ✅ |
| `agent-sessions.json` | 탭마다의 마지막 에이전트 세션 (이어 열기) | ✅ |
| `tools.json` | 도구의 이름·작업 폴더 | ✅ |
| `server.json` | 서버 기동값 | ✅ |
| `sandbox.json` | 샌드박스 프로파일 | ✅ |
| `edges.json` | 노드 간 통신 설정과 간선 목록 | ✅ |
| `edge-cert.pem` · `edge-key.pem` | 노드 인증서와 개인키 (노드의 신원) | ✅ 개인키가 들어가므로 백업 파일을 남에게 주지 마세요 |
| `tls/` | HTTPS 인증서와 개인키 (`cert.pem`·`key.pem`, 없으면 서버가 자체 서명으로 만듭니다) | ✅ 개인키가 들어가므로 백업 파일을 남에게 주지 마세요 |
| `telegram.json` | Telegram 알림 설정 (봇 token·허용 계정·무음 시간) | ✅ 봇 token 이 들어가므로 백업 파일을 남에게 주지 마세요 |
| `telegram-topics.json` | 채팅 방과 Telegram 토픽의 짝 | ✅ |
| `telegram-posts.json` | 채팅 글과 Telegram 글의 짝. 답장을 이을 때 씁니다. id 만 있고 본문은 없습니다 | ✅ |
| `claude-accounts/` | Claude 다중 계정 (계정 목록·자격증명 백업·사용량 캐시) | ✅ macOS 가 아닌 OS 에서는 자격증명이 들어가므로 백업 파일을 남에게 주지 마세요 |
| `git-accounts/` | git 계정 (계정 목록·SSH 키·관리하는 git 설정·폴더와 탭 지정) | ✅ SSH 개인 키가 들어가므로 백업 파일을 남에게 주지 마세요 |
| `agent-accounts/` | Codex 의 여러 계정과 pi 의 로그인 묶음 (계정 목록·로그인 파일·폴더와 탭 지정) | ✅ 로그인이 들어가므로 백업 파일을 남에게 주지 마세요 |
| `notes/` | 메모장 | ✅ |
| `git-worktrees/` | Git 창에서 만든 worktree | ✅ |
| `holt/` | 에이전트 홈. 텔레그램에서 연 에이전트의 작업 폴더 | ✅ 에이전트가 만든 파일이 모두 들어갑니다 |
| `panes.json` | 변환 전 레이아웃 (`migrate` 가 옮깁니다) | ✅ |
| `bin/` | 런타임 헬퍼 | ❌ 기동마다 다시 채웁니다 |
| `ext/` | 편집기 플러그인·언어 서버 | ❌ 다시 받을 수 있습니다 |
| `cache/` | 컨테이너용 리눅스 헬퍼 | ❌ |
| `worktrees/` | 앞 판의 Run 이 만든 worktree | ❌ |
| `agent-homes/` | codex 와 pi 의 설정 폴더(`~/.codex`·`~/.pi/agent`)를 링크로 겹친 폴더와 기억해 둔 codex 의 판. 대화 기록은 원래 폴더에 남습니다. pi 의 폴더는 로그인 묶음을 지정한 탭에서만 만듭니다 | ❌ |
| `tool-history/` | 도구 셸의 히스토리 | ❌ |
| `tool-home/` | `--isolated` 기동에서 도구 셸이 쓰는 홈 | ❌ |
| `paned.sock` · `paned.pid` · `paned.build` | 데몬 IPC 와 코드 지문 | ❌ |
| `.lastexit` | 마지막 종료가 정상이었는지 | ❌ |
| `run/` | 서버가 지금 리슨하는 주소 `run/server.addr` (`host:port` 한 줄). 샌드박스 컨테이너에 읽기 전용으로 붙습니다 | ❌ 정상 종료면 파일을 스스로 지웁니다 |
| `server.log` · `daemon.log` · `restart.log` | 로그 | ❌ |
| `doctor/` · `doctor-tools/` · `doctor-probe.txt` | `doctor` 의 작업 자리 | ❌ |
| `verify-too-large.bin` | `verify` 가 413 을 확인할 때 쓰는 큰 파일 | ❌ 정상 종료면 스스로 치웁니다 |

배경 모드 기동 로그는 `$OTTERMINAL_LOG`, 정하지 않았으면
**`$OTTERMINAL_HOME/server.log`** 입니다. 홈은 `0700` 이라 같은 기계의 다른
사용자가 읽지 못합니다. `start` 가 기동할 때마다 홈의 권한을 `0700` 으로 맞춥니다.

```bash
otterminal backup --out ~/otter-backup.zip   # 옮겨지는 것 전부
otterminal restore ~/otter-backup.zip --yes  # 되돌리기
otterminal uninstall --dry-run            # 지울 것을 먼저 봅니다
```

`backup` 이 만드는 zip 은 소유자만 읽을 수 있습니다(`0600`). 이미 있던 파일을
덮어쓸 때도 권한을 `0600` 으로 바꿉니다. 노드 개인키가 들어가기 때문입니다.

**채팅의 사람 명령 도우미는 홈 밖에 삽니다**(macOS). 프로그램은
`/Library/PrivilegedHelperTools/com.otterminal.helper`, 비밀은
`/Library/Application Support/com.otterminal.helper/` 에 있고 관리자만 읽습니다.
`backup`·`uninstall` 은 이것을 다루지 않습니다. 지우려면
`sudo otterminal otp uninstall` 을 씁니다([기능 안내](./features.md#사람-명령-강제-삭제강퇴)).

**브라우저에도 일부가 삽니다.** 기기별 취향(알림 켬/끔·슬롯 방향)은
`localStorage` 에, 탭별 값(표시 모드)은 `sessionStorage` 에 있습니다.
설정 ▸ 백업 의 내보내기가 그 셋을 한 파일로 담습니다.

패널 배치(폭·좌우 위치·목록 패널 접힘·작업 패널 열림)는 탭별 값이라
`sessionStorage` 에 있습니다. *화면 ▸ 패널 레이아웃*에서 저장한 배치는
`localStorage` 에 있고, 새 탭이 처음 열릴 때 그 값으로 시작합니다. 둘 다
Backup 의 내보내기에 들어가지 않습니다.

## 지원 범위와 폐기 정책

### 지원하는 것

- **최신 릴리스 한 판.** 옛 판의 수정본을 따로 내지 않습니다. 문제가 있으면
  최신으로 올려 주세요 — `otterminal update --check` 가 그것이 있는지 알려 줍니다.
- 위 §요구사항의 OS·브라우저 조합.

### 스키마 호환 약속

- **`workspace.json` 의 `schemaVersion` 은 위아래 모두 거부합니다.** 판이 뒤진
  서버가 앞선 파일을 열면 빈 배치를 저장해 **덮어쓰기** 때문입니다. 판을 올릴 때
  `otterminal migrate` 가 변환합니다.
- **`settings.json` 은 모르는 키를 무시합니다.** 판이 앞선 브라우저가 쓴 값이
  뒤진 서버에서 지워지지 않습니다. `otterminal config validate` 로 대조할 수는
  있지만, 알 수 없는 키는 **경고이지 오류가 아닙니다.**
- **`server.json` 은 깨져도 기동을 막지 않습니다.** 경고를 내고 다음 계층으로
  갑니다 — 설정 파일 하나가 서버를 못 뜨게 하면 그것을 고칠 화면에 닿을 수 없습니다.

### 폐기 정책

- **없앨 것은 한 판 앞서 알립니다.** CHANGELOG 에 적고, 해당 표면이 경고를 냅니다.
- **환경변수의 이름은 계약입니다.** 바꾸지 않습니다.
- **인증은 확정된 비목표입니다.** 추가 예정이 아니며, 그 경계는
  [`SECURITY.md`](../../SECURITY.md) 에 적혀 있습니다.
- **HTTPS 는 같은 포트에서 함께 받습니다.** 인증서는 서버가 자체 서명으로 만듭니다.
  `http://` 접속도 그대로 되며, 서버가 HTTPS 로 옮기라고 강제하지 않습니다.

## 다음 단계

- **노출해서 쓸 때의 경계: [SECURITY.md](../../SECURITY.md)** — 무엇을 보증하고
  무엇을 보증하지 않는지
- 기능 전체: [features.md](./features.md)
- 오류 코드와 복구 안내: [errors.md](./errors.md)
- 단축키 커스터마이징: [shortcuts.md](./shortcuts.md)
- 터미널 안에서 쓰는 `otterctl` / `edit` / `download` CLI: [commands.md](./commands.md)
- 에이전트 오케스트레이션: [agent-orchestration.md](./agent-orchestration.md)
- HTTP/WebSocket(채널)/OSC: [api.md](./api.md)
