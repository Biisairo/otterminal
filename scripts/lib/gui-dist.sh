#!/usr/bin/env bash
GUI_LIB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
GUI_REPO_ROOT="$(cd "$GUI_LIB_DIR/../.." && pwd -P)"
GUI_APP_NAME="Otterminal"
GUI_BUNDLE_ID="com.otterminal.app"
GUI_EXE_NAME="otterminal"
GUI_DESKTOP_EXEC="otterminal-gui"
GUI_DESKTOP_FILE="otterminal.desktop"
GUI_OFL_NAME="NotoSansKR-OFL.txt"
GUI_OFL_SRC="$GUI_REPO_ROOT/rust/crates/ctl/gui/assets/$GUI_OFL_NAME"
GUI_CARGO_TOML="$GUI_REPO_ROOT/rust/Cargo.toml"

gui_triple() {
  case "$1" in
    darwin/arm64)  echo aarch64-apple-darwin ;;
    darwin/amd64)  echo x86_64-apple-darwin ;;
    linux/amd64)   echo x86_64-unknown-linux-gnu ;;
    linux/arm64)   echo aarch64-unknown-linux-gnu ;;
    windows/amd64) echo x86_64-pc-windows-msvc ;;
    *) echo "지원하지 않는 GUI 대상입니다: $1" >&2; return 1 ;;
  esac
}

gui_dist_name() {
  local os="$1" arch="$2"
  gui_triple "$os/$arch" >/dev/null || return 1
  case "$os" in
    darwin)  echo "$GUI_APP_NAME-darwin-$arch.app.zip" ;;
    windows) echo "otterminal-windows-$arch-gui.exe" ;;
    *)       echo "otterminal-$os-$arch-gui" ;;
  esac
}

gui_version() {
  local v="${1#v}"
  if [[ -z "$v" ]]; then
    v="$(sed -n 's/^version[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' "$GUI_CARGO_TOML" | head -n1)"
  fi
  [[ -n "$v" ]] || { echo "판을 정하지 못했습니다" >&2; return 1; }
  echo "$v"
}

gui_info_plist() {
  local v="$1"
  cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key>
  <string>$GUI_EXE_NAME</string>
  <key>CFBundleIdentifier</key>
  <string>$GUI_BUNDLE_ID</string>
  <key>CFBundleName</key>
  <string>$GUI_APP_NAME</string>
  <key>CFBundleDisplayName</key>
  <string>$GUI_APP_NAME</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleShortVersionString</key>
  <string>$v</string>
  <key>CFBundleVersion</key>
  <string>$v</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
EOF
}

gui_app_bundle() {
  local bin="$1" ver="$2" outdir="$3"
  [[ -f "$bin" ]] || { echo "GUI 판 바이너리가 없습니다: $bin" >&2; return 1; }
  [[ -f "$GUI_OFL_SRC" ]] || { echo "OFL 고지가 없습니다: $GUI_OFL_SRC" >&2; return 1; }
  local v; v="$(gui_version "$ver")" || return 1
  local app="$outdir/$GUI_APP_NAME.app"
  local stage; stage="$(mktemp -d "${TMPDIR:-/tmp}/otter-app.XXXXXX")"
  local tmp="$stage/$GUI_APP_NAME.app"
  mkdir -p "$tmp/Contents/MacOS" "$tmp/Contents/Resources"
  cp "$bin" "$tmp/Contents/MacOS/$GUI_EXE_NAME"
  chmod 755 "$tmp/Contents/MacOS/$GUI_EXE_NAME"
  cp "$GUI_OFL_SRC" "$tmp/Contents/Resources/$GUI_OFL_NAME"
  gui_info_plist "$v" > "$tmp/Contents/Info.plist"
  if command -v codesign >/dev/null; then
    codesign --force --sign - "$tmp" || { rm -rf "$stage"; echo "ad-hoc 서명에 실패했습니다: $tmp" >&2; return 1; }
  fi
  rm -rf "$app"
  mkdir -p "$outdir"
  mv "$tmp" "$app"
  rm -rf "$stage"
}

gui_app_zip() {
  local app="$1" zip="$2"
  [[ -d "$app" ]] || { echo "번들이 없습니다: $app" >&2; return 1; }
  local abs; abs="$(cd "$(dirname "$zip")" && pwd -P)/$(basename "$zip")"
  rm -f "$abs"
  if command -v ditto >/dev/null; then
    ditto -c -k --keepParent "$app" "$abs"
  else
    (cd "$(dirname "$app")" && zip -qry "$abs" "$(basename "$app")")
  fi
}

gui_desktop_entry() {
  cat <<EOF
[Desktop Entry]
Type=Application
Name=$GUI_APP_NAME
Comment=Terminal workspace launcher
Exec=$GUI_DESKTOP_EXEC
Terminal=false
Categories=Development;System;
EOF
}
