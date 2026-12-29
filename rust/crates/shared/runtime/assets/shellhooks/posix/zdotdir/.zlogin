_otter_rc_in
[ -f "${ZDOTDIR:-$HOME}/.zlogin" ] && source "${ZDOTDIR:-$HOME}/.zlogin"
_otter_rc_out
if [ -n "$OTTERMINAL_HISTFILE" ]; then export HISTFILE="$OTTERMINAL_HISTFILE"; fi
