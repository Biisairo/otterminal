#!/usr/bin/env bash
#
# CLI 판에 GUI 의존이 들어가지 않았는가 (GUI_APP_SRS FR-GUI-8·C-1, TC-GUI-5).
#
# GUI 판은 `otterminal` 의 `gui` 기능으로만 egui 를 끌어온다. 기능을 끈 CLI 판의 정상
# 의존 그래프에 eframe·egui·winit·rfd 가 하나라도 있으면 CLI 판이 창 시스템 라이브러리를
# 싣게 된다 — 서버·SSH 호스트에서 도는 판이다.
#
# 빈 통과를 막는다: 같은 이름이 GUI 판 그래프에는 **있어야** 한다. 없으면 이름표가
# 낡은 것이고, 그때 CLI 판의 "없음" 은 아무것도 말하지 않는다.
#
# 사용: scripts/check-gui-deps.sh
set -uo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
export RUSTUP_TOOLCHAIN="${RUSTUP_TOOLCHAIN:-$(sed -n 's/^channel = "\(.*\)"/\1/p' rust/rust-toolchain.toml)}"

FORBIDDEN=(eframe egui winit rfd)

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  cat <<'EOF'
CLI 판 GUI 의존 검사

  cargo tree -p otterminal -e normal 에 eframe·egui·winit·rfd 가 없는지 본다.
  같은 이름이 --features gui 그래프에는 있는지도 본다(빈 통과 방지).
EOF
  exit 0
fi

names() {
  cargo tree --manifest-path rust/Cargo.toml -p otterminal -e normal --prefix none --format '{p}' "$@" \
    | awk '{print $1}' | sort -u
}

cli="$(names)" || { echo "cargo tree 실패 (CLI 판)"; exit 1; }
gui="$(names --features gui)" || { echo "cargo tree 실패 (GUI 판)"; exit 1; }

fail=0
for n in "${FORBIDDEN[@]}"; do
  if grep -qx "$n" <<<"$cli"; then
    echo "❌ CLI 판 의존에 $n 가 있습니다 (FR-GUI-8)"
    fail=1
  fi
  if ! grep -qx "$n" <<<"$gui"; then
    echo "❌ GUI 판 의존에 $n 가 없습니다 — 이름표가 낡았습니다 (빈 통과 방지)"
    fail=1
  fi
done

if [[ $fail -eq 0 ]]; then
  echo "✅ CLI 판 의존에 GUI crate(${FORBIDDEN[*]})가 없습니다"
fi
exit "$fail"
