#!/usr/bin/env bash
# 커서 깜빡임 비용 비교 (성능 이슈 5.4, FR-ACT-4). 유휴만, 켬·끔을 번갈아 N 번.
#   scripts/perf/m5-blink.sh <바이너리> <출력 폴더> <첫 포트> [반복 수]
set -uo pipefail
cd "$(dirname "$0")/../.."
BIN=$1; OUT=$2; PORT=$3; REPS=${4:-3}
mkdir -p "$OUT"
export PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/Library/Caches/ms-playwright}"
for ((rep = 0; rep < REPS; rep++)); do
  for mode in blink noblink; do
    flag=""; [[ $mode == noblink ]] && flag="--no-blink"
    # shellcheck disable=SC2086
    rust/scripts/hermetic.sh node scripts/perf/scenario.mjs --port "$PORT" --bin "./$BIN" --windows 1 --tabs 1 --visible 3 --hidden 0 \
      --phase-s 30 --only idle $flag --out "$OUT/$mode-$rep.json" > "$OUT/$mode-$rep.log" 2>&1
    echo "=== $mode $rep exit $?"
    PORT=$((PORT + 1))
  done
done
echo "=== BLINK DONE"
