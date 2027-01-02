# 10. 잘 안 될 때

## 먼저 상태를 봅니다 — `health`

터미널에서 칩니다(앱이면 런처의 **상태 확인**).

```bash
otterminal health
```

서버·데몬·헬퍼가 괜찮은지 한 줄씩 봅니다. 모두 ✅ 면 정상입니다(01장 그림). 에이전트 훅이 `otterctl: No such file or directory` 로 실패할 때도 이것으로 확인합니다. 헬퍼가 깨졌다고 나오면 서버를 다시 띄우면 다시 설치됩니다.

## 터미널이 뜨지 않으면 — `doctor`

```bash
otterminal doctor
```

셸 고르기, 의사 터미널 띄우기, 로컬 통신, 프로세스 제어를 차례로 실제로 돌려 보고 어디서 막혔는지 보여 줍니다(앱이면 런처의 **진단**).

![doctor 결과](images/10-doctor.png)

*`doctor` 결과의 마지막 부분. 항목마다 ✅ 가 붙으면 그 단계는 정상입니다. ❌ 가 붙은 항목이 막힌 곳입니다.*

## 화면이 이상하면 — 내부 새로고침

연결이 한동안 끊겼다 붙은 뒤 화면이 서버와 어긋나 보이면, 목록 패널 맨 아래의 새로고침 단추를 누르거나 `Ctrl+Shift+K` 를 누릅니다. 페이지를 다시 여는 것과 달리 저장하지 않은 편집 내용, 탐색기의 펼침, 열린 Git 탭이 그대로 남습니다.

## 서버를 다시 띄우기 — 세션은 유지

```bash
otterminal start
```

런처의 **다시 시작** 과 같습니다. 서버와 데몬을 새 판으로 바꾸지만 **열린 터미널과 에이전트는 끊기지 않습니다**(macOS·Linux). 데몬은 늘 `~/.otterminal/bin/otterminal` 에서 돌기 때문에, 앱으로 하든 다른 자리의 CLI 로 하든 똑같이 됩니다.

### "otterminald 교체 실패" 가 나오면

```text
❌ otterminald 교체 실패 (reload_exe): 데몬 자신의 실행 파일이 아닙니다 …
```

2.0.0 의 첫 배포본처럼 데몬이 다른 자리에서 돌고 있을 때 나옵니다. 아무것도 꺼지지 않았으니 안심해도 됩니다. 한 번만 데몬을 새로 띄우면, 그 뒤로는 `otterminal start` 가 세션을 유지하며 교체합니다.

```bash
otterminal start --refresh-daemon
```

> `--refresh-daemon` 은 데몬을 끝내고 새로 띄웁니다. **모든 터미널 세션과 백그라운드 도구가 끝납니다.** 하던 일을 저장한 뒤에 쓰세요.

### Windows

Windows 는 세션을 유지하는 교체를 지원하지 않습니다. 서버만 다시 띄우려면 `--server-only`, 데몬까지 새로 띄우려면 `--refresh-daemon` 을 씁니다. Windows 앱을 PowerShell 에서 부를 때는 출력을 받도록 `| Out-Host` 를 붙입니다.

## 계정을 등록한 뒤 push 가 안 되면

설정 ▸ Git 에 계정을 등록하면 Otterminal 안의 git 은 그 계정만 씁니다(05장). 차례로 확인합니다.

1. 그 저장소에서 `otterctl git-account which` 를 칩니다. 다른 계정이 나오면 폴더나 탭의 계정을 다시 고릅니다.
2. `Permission denied (publickey)` 가 나오면 그 계정의 공개 키가 GitHub 등에 등록되어 있는지 봅니다. 공개 키는 설정 ▸ Git 의 **편집** 에 있습니다.
3. `git remote -v` 의 주소를 봅니다. `git@` 이면 SSH 키, `https://` 이면 비밀번호(토큰)가 그 계정에 있어야 합니다. `~/.ssh/config` 의 별칭을 쓴 주소는 진짜 호스트 이름으로 바꿉니다.
4. 2.3.0 보다 앞선 판에서 열어 둔 탭이면 탭을 새로 엽니다.

## 멈추기

```bash
otterminal stop        # 서버만 끕니다. 터미널 세션은 남습니다
otterminal stop --all  # 데몬까지 끄고 세션을 정리합니다
```

## 로그는 어디에

| 무엇 | 자리 |
|---|---|
| 서버 로그 | `~/.otterminal/server.log` |
| 데몬 로그 | `~/.otterminal/daemon.log` |
| 설정·창 배치·메모 | `~/.otterminal/` 아래 |

## 더 알아보기

- [설치·실행 자세히 — 실행·중지·데이터 위치](../external/getting-started.md)
- [오류 코드 목록](../external/errors.md)
