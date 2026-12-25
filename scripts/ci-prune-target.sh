#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root/rust"
target="${CARGO_TARGET_DIR:-target}"
targets=$(rustc --print target-list)

before=$(du -sk "$target" | cut -f1)
for dir in "$target" "$target/llvm-cov-target"; do
  [[ -d "$dir" ]] || continue
  for profile in dev release; do
    cargo clean --quiet --workspace --profile "$profile" --target-dir "$dir"
    for triple in "$dir"/*-*-*/; do
      [[ -d "$triple/debug" || -d "$triple/release" ]] || continue
      name=$(basename "$triple")
      grep -qxF "$name" <<<"$targets" || continue
      cargo clean --quiet --workspace --profile "$profile" --target-dir "$dir" --target "$name"
    done
  done
done
find "$target" -type d -name incremental -prune -exec rm -rf {} +
after=$(du -sk "$target" | cut -f1)
echo "target: $((before / 1024))MB -> $((after / 1024))MB"
