export HISTFILE="$HOME/.zsh_history"
export SHELL_SESSIONS_DISABLE=1
export ZSH_COMPDUMP="$HOME/.zcompdump"
_otter_rc_in
[ -f "${ZDOTDIR:-$HOME}/.zshrc" ] && source "${ZDOTDIR:-$HOME}/.zshrc"
_otter_rc_out

# TOOL_HISTORY_ISOLATION_SRS FR-THI-23: 이 도구만의 히스토리를 **되살린다.**
#
# 값은 서버가 정해 `OTTERMINAL_HISTFILE` 로 심는다. 여기서 다시 대입하는 이유는
# 이 자리를 지나기 전에 두 번 덮이기 때문이다 — `/etc/zshrc` 가 `HISTFILE` 을
# `${ZDOTDIR:-$HOME}/.zsh_history` 로 무조건 덮고, 그다음 사용자의 `.zshrc` 가
# 자기 값을 넣을 수 있다. 그래서 **둘 다 지나간 뒤인 여기**여야 한다.
#
# 위의 1행(`$HOME/.zsh_history`)은 그대로 둔다. 그것은 서버가 심어 주지 못했을
# 때(구버전·주입 실패) `<ZDOTDIR>/.zsh_history` 로 흘러가는 것을 막는 자리다.
[ -n "$OTTERMINAL_HISTFILE" ] && export HISTFILE="$OTTERMINAL_HISTFILE"
_rt_cwd_hook() { printf '\033]777;Cwd;%s\007' "$PWD" }
autoload -Uz add-zsh-hook
add-zsh-hook precmd _rt_cwd_hook
add-zsh-hook chpwd _rt_cwd_hook

typeset -gi _otter_n=0
_otter_mark() { printf '\033]133;%s;aid=%s\007' "$1" "$$" }
_otter_mark_end() {
  local code=$?
  if [ -n "${_otter_ran-}" ]; then
    _otter_ran=
    _otter_mark "D;$code"
  else
    _otter_mark D
  fi
}
_otter_mark_prompt() { _otter_mark A }
_otter_mark_start() {
  _otter_ran=1
  _otter_mark "C;n=$((_otter_n += 1))"
}
typeset -ga precmd_functions
precmd_functions=(_otter_mark_end "${precmd_functions[@]}")

# otterminal: 진짜 명령이 PATH 에 있는 shim 의 폴더만 PATH 맨 앞에 둔다 (CLAUDE_ACCOUNTS_SRS FR-CAC-83,
# D-CAC-24, AGENT_SHIM_FIX_SRS FR-ASH-11).
# shim 이 훅 인자(--settings·--plugin-dir)와 탭·폴더의 Claude 계정을 넣고 진짜 claude 를 실행한다.
# 셸 함수와 달리 사용자의 함수·alias 래핑에 덮이지 않는다. 사용자 rc 가 PATH 를 바꿀 수 있으므로
# rc 뒤에 넣고, 프롬프트마다 다시 맞춘다(중복 없이).
_otter_shim_front() {
  emulate -L zsh
  [[ -n "$OTTERMINAL_HOME" ]] || return 0
  local root="$OTTERMINAL_HOME/bin/agent-shims"
  local rest= front= left="$PATH:" dir shim file
  while [[ -n "$left" ]]; do
    dir="${left%%:*}"
    left="${left#*:}"
    [[ "$dir" == "$root" || "$dir" == "$root"/* ]] || rest="$rest:$dir"
  done
  rest="${rest#:}"
  for shim in "$root"/by-command/*(N); do
    for dir in "${(@s.:.)rest}"; do
      file="$dir/${shim:t}"
      if [[ -f "$file" && -x "$file" ]]; then
        front="$front$shim:"
        break
      fi
    done
  done
  [[ "$PATH" == "$front$rest" ]] || PATH="$front$rest"
}
_otter_shim_front
add-zsh-hook precmd _otter_shim_front

# otterminal: 브라우저를 띄우는 명령을 **보고 있는 기기**로 돌린다
# (VIEWER_URL_OPEN_SRS FR-VUO-14). http/https URL 하나만 가로채고 나머지는
# 원래 명령에 그대로 넘긴다 — `open .` 이나 `open a.pdf` 를 삼키면 안 된다.
# $OTTERMINAL_HOME/bin 은 PATH 의 뒤에 있어 symlink 로는 /usr/bin/open 을 덮지
# 못한다. 그래서 함수여야 한다.
_otter_url_target() {
  [ $# -eq 1 ] || return 1
  [ -x "${OTTERMINAL_HOME}/bin/open-url" ] || return 1
  case "$1" in
    http://*|https://*) return 0 ;;
  esac
  return 1
}
open() {
  if _otter_url_target "$@"; then "${OTTERMINAL_HOME}/bin/open-url" "$1"
  else command open "$@"; fi
}
xdg-open() {
  if _otter_url_target "$@"; then "${OTTERMINAL_HOME}/bin/open-url" "$1"
  else command xdg-open "$@"; fi
}

add-zsh-hook precmd _otter_mark_prompt
add-zsh-hook preexec _otter_mark_start
