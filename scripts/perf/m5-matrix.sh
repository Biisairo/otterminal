#!/usr/bin/env bash
# M5 측정 매트릭스 (성능 이슈 5.1·5.6). 회마다 새 격리 인스턴스를 띄운다.
#   scripts/perf/m5-matrix.sh <바이너리> <출력 폴더> <첫 포트> [반복 수]
set -uo pipefail
cd "$(dirname "$0")/../.."
BIN=$1; OUT=$2; PORT=$3; REPS=${4:-1}
mkdir -p "$OUT"
export PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/Library/Caches/ms-playwright}"
RUNS=(
  "R1-v3-line|--visible 3 --hidden 9 --hog-factor 1"
  "R2-v8-line|--visible 8 --hidden 6 --hog-factor 2"
  "R3-v8-tui|--visible 8 --hidden 6 --hog-factor 2 --tui"
  "R4-chrome-v8-line|--visible 8 --hidden 6 --hog-factor 2 --browser chrome --headed"
  "R5-chrome-v8-tui|--visible 8 --hidden 6 --hog-factor 2 --browser chrome --headed --tui"
)
for ((rep = 0; rep < REPS; rep++)); do
  for r in "${RUNS[@]}"; do
    name=${r%%|*}; extra=${r#*|}
    echo "=== $name rep $rep port $PORT"
    # shellcheck disable=SC2086
    rust/scripts/hermetic.sh node scripts/perf/scenario.mjs --port "$PORT" --bin "./$BIN" --windows 5 --tabs 3 --rate 60 \
      --phase-s 30 --idle-s 30 --probes 20 --only idle,load,contention,attn $extra --out "$OUT/$name-$rep.json" \
      > "$OUT/$name-$rep.log" 2>&1
    echo "=== $name rep $rep exit $?"
    PORT=$((PORT + 1))
  done
done
echo "=== MATRIX DONE"
