# otterminal 셸 훅 (Windows). POSIX 의 posix/bash-hook.sh · posix/zdotdir/.zshrc 와
# 같은 일을 한다 — cwd 통지, 에이전트 shim 폴더의 PATH 자리.
#
# 모든 정의에 global: 을 붙인다. 이 파일은 `powershell -NoExit -File` 로 실행되고,
# 스크립트 스코프에 정의한 것은 스크립트가 끝나는 순간 사라지기 때문이다.

# ── 인코딩 ────────────────────────────────────────────
# ConPTY 에는 부모가 자식 콘솔의 코드페이지를 정해 줄 방법이 없다. 셸이 스스로
# UTF-8 로 맞추지 않으면 한국어 출력이 깨진다.
try {
    $utf8 = [System.Text.UTF8Encoding]::new($false)
    [Console]::OutputEncoding = $utf8
    [Console]::InputEncoding = $utf8
    $global:OutputEncoding = $utf8
    chcp 65001 > $null 2>&1
} catch {
    # 인코딩을 못 바꿔도 셸은 떠야 한다.
}

# ── 히스토리 ──────────────────────────────────────────
# 이 도구만의 명령 기록을 되살린다 (HOST_PARITY_SRS FR-HPR-14).
#
# PSReadLine 은 `HISTFILE` 을 읽지 않는다 — 자기 자리(ConsoleHost_history.txt)를
# 쓰며 그것을 옮기는 길은 이 옵션 하나다. 그래서 Windows 에서는 도구별 히스토리
# 격리가 통째로 무효였고, 재기동 한 번에 모든 터미널의 기록이 합쳐졌다 (§2.5).
#
# 값은 서버가 정해 `OTTERMINAL_HISTFILE` 로 심는다. 여기서는 **대입만 한다** —
# 경로 규칙이 셸 스크립트로 복제되면 두 벌이 된다 (FR-THI-20·D-7).
if ($env:OTTERMINAL_HISTFILE) {
    try {
        Set-PSReadLineOption -HistorySavePath $env:OTTERMINAL_HISTFILE -ErrorAction SilentlyContinue
    } catch {
        # PSReadLine 이 없는 처지에서도 셸은 떠야 한다 (FR-HPR-15).
    }
}

# ── cwd 통지 ──────────────────────────────────────────
# 매 프롬프트마다 OSC 777 로 현재 디렉터리를 알린다. POSIX 훅의
# _rt_cwd_hook 과 **같은 시퀀스**여야 한다 — 받는 쪽이 하나다.
#
# 기존 prompt 를 보존해 위임한다. oh-my-posh 같은 프롬프트 도구를 쓰는
# 사용자의 화면을 빼앗지 않는다.
if (-not $global:__otterminalPrompt) {
    $global:__otterminalPrompt = $function:prompt
}
function global:prompt {
    __otterminalShimFront
    try {
        $cwd = (Get-Location).ProviderPath
        if ($cwd) {
            [Console]::Write("$([char]27)]777;Cwd;$cwd$([char]7)")
        }
    } catch {
        # 통지 실패는 프롬프트를 막지 않는다.
    }
    if ($global:__otterminalPrompt) { & $global:__otterminalPrompt } else { "PS $($executionContext.SessionState.Path.CurrentLocation)> " }
}

# ── 에이전트 래퍼 ─────────────────────────────────────
# 에이전트 주입은 셸 함수 대신 shim 이 맡는다 (CLAUDE_ACCOUNTS_SRS FR-CAC-83, D-CAC-24). shim 이 주입 인자와
# 탭·폴더의 Claude 계정을 넣고 진짜 명령을 실행한다. 사용자 프로필이 PATH 를 바꿀 수 있으므로
# 프로필을 읽은 뒤(이 파일은 프로필 뒤에 돈다) 맨 앞에 넣고, 프롬프트마다 다시 맞춘다. 진짜 명령이 PATH 에
# 있는 shim 의 폴더만 넣는다 (AGENT_SHIM_FIX_SRS FR-ASH-11).
# -eq·-ne 는 대소문자를 가리지 않는다 — Windows 경로와 같다.
function global:__otterminalShimFront {
    if (-not $env:OTTERMINAL_HOME) { return }
    $root = Join-Path $env:OTTERMINAL_HOME 'bin\agent-shims'
    $under = [StringComparison]::OrdinalIgnoreCase
    $rest = @($env:PATH -split ';' | Where-Object { $_ -and ($_ -ne $root) -and -not $_.StartsWith("$root\", $under) })
    $exts = @("$env:PATHEXT" -split ';' | Where-Object { $_ })
    if (-not $exts) { $exts = @('.COM', '.EXE', '.BAT', '.CMD') }
    $shims = Join-Path $root 'by-command'
    $front = @(foreach ($shim in @(Get-ChildItem -LiteralPath $shims -Directory -ErrorAction SilentlyContinue)) {
        :search foreach ($dir in $rest) {
            foreach ($ext in $exts) {
                if ([System.IO.File]::Exists("$dir\$($shim.Name)$ext")) {
                    Join-Path $shims $shim.Name
                    break search
                }
            }
        }
    })
    $path = ($front + $rest) -join ';'
    if ($env:PATH -cne $path) { $env:PATH = $path }
}
__otterminalShimFront
