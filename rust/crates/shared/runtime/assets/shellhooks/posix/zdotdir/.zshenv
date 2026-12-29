_otter_zdotdir="$ZDOTDIR"
_otter_user_zdotdir=
_otter_rc_in() {
  if [ -n "$_otter_user_zdotdir" ]; then typeset -gx ZDOTDIR="$_otter_user_zdotdir"
  else unset ZDOTDIR; fi
}
_otter_rc_out() {
  _otter_user_zdotdir="${ZDOTDIR-}"
  typeset -gx ZDOTDIR="$_otter_zdotdir"
}
_otter_rc_in
[ -f "${ZDOTDIR:-$HOME}/.zshenv" ] && source "${ZDOTDIR:-$HOME}/.zshenv"
_otter_rc_out
