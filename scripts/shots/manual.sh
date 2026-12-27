#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

PORT=58198
DEMO=/tmp/otter-manual
HOME_DIR=$DEMO/home
USER_HOME=$DEMO/user
BIN="${BIN:-./otterminal}"
export BIN
PATH="$(printf '%s' "$PATH" | tr ':' '\n' | grep -v '/\.otterminal/' | paste -sd: -)"
export PATH

usage() {
  cat <<'USAGE'
그림 사용 설명서(docs/manual)의 그림을 다시 찍는다.

  scripts/shots/manual.sh [playwright 인자]   모든 그림을 찍는다
  scripts/shots/manual.sh --serve             빈 격리 인스턴스를 새로 띄워 둔다
  scripts/shots/manual.sh --stop              띄워 둔 인스턴스를 끈다

BIN=<경로> 로 바이너리를 고른다 (기본 ./otterminal).
운영 서버와 닿지 않는 임시 홈·전용 포트(58198)에서만 찍는다.
USAGE
}

[[ -x "$BIN" ]] || { echo "먼저 빌드: scripts/build.sh (또는 BIN=<경로>)" >&2; exit 1; }

stop() { "$BIN" stop --all --port "$PORT" --home "$HOME_DIR" >/dev/null 2>&1 || true; }

fresh() {
  bash scripts/shots/demo-repo.sh
  stop
  rm -rf "$HOME_DIR" "$USER_HOME" && mkdir -p "$HOME_DIR" "$USER_HOME"
  printf 'export PS1="$ "\nexport BASH_SILENCE_DEPRECATION_WARNING=1\n' >"$USER_HOME/.bash_profile"
  cp "$USER_HOME/.bash_profile" "$USER_HOME/.bashrc"
  env -u OTTERMINAL_HOME -u OTTERMINAL_TOOL_ID -u OTTERMINAL_HISTFILE \
    HOME="$USER_HOME" SHELL=/bin/bash "$BIN" start --port "$PORT" --home "$HOME_DIR" >/dev/null
  curl -fsS -X PUT -H 'Content-Type: application/json' -d '{"name":"demo-mac"}' \
    "http://127.0.0.1:$PORT/api/profile" >/dev/null
}

host_names() {
  hostname
  hostname -s
  scutil --get LocalHostName 2>/dev/null || true
  scutil --get ComputerName 2>/dev/null || true
}

local_ips() {
  { ifconfig 2>/dev/null || ip -4 addr 2>/dev/null; } | awk '/inet /{sub("addr:","",$2); split($2,a,"/"); print a[1]}' | grep -v '^127\.'
}

case "${1:-}" in
  -h|--help) usage; exit 0 ;;
  --stop) stop; exit 0 ;;
  --serve) fresh; echo "http://127.0.0.1:$PORT"; exit 0 ;;
esac

trap stop EXIT
mkdir -p docs/manual/images
SHOT_BASE="http://127.0.0.1:$PORT" \
SHOT_DIR=docs/manual/images \
SHOT_FORBID="$(id -un),$HOME" \
SHOT_MASK_HOST="$(host_names | sort -u | paste -sd, -)" \
SHOT_MASK_IP="$(local_ips | sort -u | paste -sd, -)" \
  npx playwright test scripts/shots/manual.spec.ts \
  --config=scripts/shots/playwright.config.ts --reporter=line "$@"

node scripts/check-manual.mjs
