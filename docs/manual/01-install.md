# 01. 설치와 첫 실행

이 장을 마치면 Otterminal 이 컴퓨터에서 돌고, 브라우저에 터미널 화면이 열립니다.

## 내려받기

자기 OS 것 하나만 받습니다. 받은 파일 하나가 전부이고, 따로 설치할 것은 없습니다.

| OS | 받을 파일 | 모양 |
|---|---|---|
| macOS (Apple Silicon·Intel) | `Otterminal-darwin-universal.app.zip` | 앱 |
| Windows 10 1809 이상 | `Otterminal-windows-amd64.exe` | 앱 |
| Linux 데스크톱 | `Otterminal-linux-x86_64.AppImage` (ARM 은 `aarch64`) | 앱 |
| Linux 서버·WSL | `otterminal-linux-amd64` (ARM 은 `arm64`) | 명령줄(CLI) |

파일은 [GitHub 릴리스 페이지](https://github.com/Biisairo/otterminal/releases/latest)에 있습니다.

### macOS

1. 터미널에서 다음을 실행합니다.

   ```bash
   curl -fL -o Otterminal.app.zip https://github.com/Biisairo/otterminal/releases/latest/download/Otterminal-darwin-universal.app.zip
   ditto -x -k Otterminal.app.zip /Applications
   xattr -dr com.apple.quarantine /Applications/Otterminal.app
   ```

2. `응용 프로그램` 폴더의 **Otterminal** 을 더블클릭합니다.

> `xattr` 줄을 건너뛰면 macOS 가 "개발자를 확인할 수 없어 열 수 없습니다" 로 막습니다. 앱이 망가진 것이 아니라 코드 서명·공증을 하지 않았기 때문입니다. Finder 에서 앱을 우클릭 ▸ **열기** 로 열어도 됩니다.

### Windows

1. `Otterminal-windows-amd64.exe` 를 받습니다.
2. 더블클릭합니다. SmartScreen 이 막으면 **추가 정보** ▸ **실행** 을 누릅니다.

### Linux

- 데스크톱이면 AppImage 를 받아 실행 권한을 주고 더블클릭합니다. 처음 실행할 때 `~/.local/share/otterminal/app/` 에 실행 파일을 복사해 그 자리에서 돕니다.
- 서버나 WSL 이면 CLI 를 받아 실행합니다.

  ```bash
  curl -fL -o otterminal https://github.com/Biisairo/otterminal/releases/latest/download/otterminal-linux-amd64
  chmod +x otterminal
  ./otterminal start
  ```

## 런처 창

앱을 더블클릭하면 런처 창이 뜹니다. 서버를 띄우고 끄고, 브라우저 창을 여는 곳입니다.

![런처 창](images/01-launcher.png)

*런처 창. 위에는 판과 서버 상태(`실행 중`, 접속 주소)가 보이고, 아래에는 단추가 있습니다.*

| 단추 | 하는 일 |
|---|---|
| **창 열기** | Otterminal 화면을 주소창 없는 창으로 엽니다. 위의 `$ otterminal window` 는 같은 일을 하는 명령입니다 |
| **다시 시작** | 서버를 새 바이너리로 다시 띄웁니다. 터미널 세션은 끊기지 않습니다 |
| **정지** | 서버를 끕니다. 터미널 세션은 남습니다 |
| **주소 복사** | 접속 주소를 클립보드에 넣습니다 |
| **옵션** | 시작 옵션을 고릅니다. 다른 기기 접속 허용(`--expose`), 서버만 다시 띄우기, 데몬 새로 띄우기 등입니다 |
| **상태 확인** · **진단** | 10장의 `health`·`doctor` 와 같은 검사를 돌리고 결과를 런처 아래에 보입니다 |
| **백업** · **복원** | 설정·창 배치·메모를 zip 으로 묶어 두고 되돌립니다 |
| **업데이트 확인** | 새 판이 나왔는지 봅니다. 새 판이 있으면 받아서 바꿉니다 |

서버가 꺼져 있으면 **시작** 을 눌러 서버를 띄웁니다. 상태가 `실행 중` 으로 바뀌면 준비된 것입니다.

## 첫 화면

**창 열기** 를 누르거나 브라우저에서 `http://localhost:58146` 으로 들어갑니다.

![첫 화면](images/01-first-screen.png)

*첫 화면. 가운데에 터미널이 하나 열려 있고, 곧바로 명령을 칠 수 있습니다.*

창과 탭은 서버에 남습니다. 브라우저를 닫았다 다시 열어도, 다른 기기에서 들어와도 같은 배치로 이어집니다.

## 터미널 안의 `otterminal` 명령

Otterminal 터미널 안에서는 `otterminal` 명령을 바로 쓸 수 있습니다. 앱 안의 실행 파일 경로를 외울 필요가 없습니다.

```bash
otterminal health     # 서버·데몬·헬퍼가 괜찮은지 봅니다
otterminal start      # 서버를 새 판으로 다시 띄웁니다 (세션은 유지)
```

![터미널 안에서 otterminal health](images/01-terminal-cli.png)

*터미널에서 `otterminal health` 를 친 모습. 줄마다 ✅ 가 붙으면 정상입니다.*

이 명령은 `~/.otterminal/bin/otterminal` 에 있는 파일입니다. Otterminal 은 서버를 띄울 때마다 이 파일을 지금 판으로 새로 씁니다. 그래서 앱으로 시작하든 내려받은 CLI 로 시작하든 같은 명령을 씁니다.

Otterminal 밖의 터미널(macOS 터미널 앱, iTerm 등)에서도 쓰려면 셸 설정 파일에 한 줄을 더합니다.

```bash
echo 'export PATH="$PATH:$HOME/.otterminal/bin"' >> ~/.zshrc
```

## 다른 기기에서 접속하기

같은 네트워크의 노트북·휴대폰에서도 쓰려면 다음 순서를 따릅니다.

1. **설정 ▸ 접근** 에서 허용 목록을 켜고, 들어올 기기의 IP 나 대역을 넣습니다(08장).
2. 런처의 **옵션** 에서 다른 기기 접속을 켜고 **다시 시작** 합니다. 명령으로는 `otterminal start --expose` 입니다.
3. 다른 기기의 브라우저에서 `http://<서버 IP>:58146` 으로 들어갑니다.

> **Otterminal 에는 로그인이 없습니다.** 들어온 기기는 서버를 띄운 계정의 권한으로 파일을 읽고 씁니다. Tailscale 같은 사설 망 안에서만 열고, 공용 Wi-Fi 에서는 열지 마세요.

## 새 판으로 바꾸기

새 판이 나오면 상태 표시줄에 `새 판` 표시가 보입니다. 앱이면 런처에서, 브라우저면 설정에서 바꿉니다.

1. **설정 ▸ 서버** 에서 **업데이트 확인** 을 누릅니다.
2. 새 버전이 있으면 **업데이트** 단추를 누릅니다. 받은 파일을 검증한 뒤 지금 판과 바꿉니다.
3. **서버 다시 시작** 을 누릅니다. 화면이 잠시 끊기고, 열린 터미널은 그대로 남습니다.

접속이 허용된 휴대폰에서도 같은 방법으로 바꿉니다. 여기서는 웹 서버만 새 판이 됩니다. 데몬까지 바꾸려면 터미널에서 `otterminal start` 를 실행합니다. macOS·Linux 에서는 이때도 터미널이 끊기지 않습니다.

## 더 알아보기

- [설치·실행 자세히](../external/getting-started.md) — `start` 옵션, 환경 변수, 데이터 위치
- [보안 경계](../../SECURITY.md) — 노출해서 쓸 때 꼭 읽을 것
