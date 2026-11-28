#!/usr/bin/env bash
# 두 바이너리의 한 단계를 번갈아 잰다 (성능 이슈 5.6 — 회차 사이 기계 부하의 차이를 덜어 낸다).
#   scripts/perf/m5-ab.sh <바이너리 A> <바이너리 B> <출력 폴더> <첫 포트> [반복 수] [단계] [기다림 초]
set -uo pipefail
cd "$(dirname "$0")/../.."
A=$1; B=$2; OUT=$3; PORT=$4; REPS=${5:-3}; PHASE=${6:-idle}; SETTLE=${7:-0}
mkdir -p "$OUT"
export PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/Library/Caches/ms-playwright}"
for ((rep = 0; rep < REPS; rep++)); do
  for bin in "$A" "$B"; do
    rust/scripts/hermetic.sh node scripts/perf/scenario.mjs --port "$PORT" --bin "./$bin" --windows 1 --tabs 1 --visible 3 --hidden 0 \
      --phase-s 30 --only "$PHASE" --settle-s "$SETTLE" --out "$OUT/$bin-$rep.json" > "$OUT/$bin-$rep.log" 2>&1
    echo "=== $bin $rep exit $?"
    PORT=$((PORT + 1))
  done
done
