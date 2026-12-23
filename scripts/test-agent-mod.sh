#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
runtime=rust/crates/shared/runtime
PATH="$(printf '%s' "$PATH" | tr ':' '\n' | grep -v '/agent-shims$' | paste -sd: -)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cp -R "$runtime/assets/agentmod" "$work/mod"
cp "$runtime/tests/agentmod/register.test.ts" "$work/mod/hooks/"
claude plugin validate "$work/mod"
claude plugin test "$work/mod"
