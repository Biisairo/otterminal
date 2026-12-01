#!/usr/bin/env bash
GUI_LIB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
GUI_REPO_ROOT="$(cd "$GUI_LIB_DIR/../.." && pwd -P)"
GUI_APP_NAME="Otterminal"
GUI_BUNDLE_ID="com.otterminal.app"
GUI_EXE_NAME="otterminal"
GUI_DESKTOP_FILE="otterminal.desktop"
GUI_ICON_DIR="$GUI_REPO_ROOT/rust/crates/ctl/gui/assets/icon"
GUI_ICNS="$GUI_ICON_DIR/AppIcon.icns"
GUI_PNG="$GUI_ICON_DIR/otterminal.png"
GUI_MIN_MACOS="11.0"
GUI_APP_CATEGORY="public.app-category.developer-tools"
GUI_LICENSE="$GUI_REPO_ROOT/LICENSE"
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

gui_appimage_arch() {
  case "$1" in
    amd64) echo x86_64 ;;
    arm64) echo aarch64 ;;
    *) echo "지원하지 않는 AppImage 아키텍처입니다: $1" >&2; return 1 ;;
  esac
}

gui_dist_name() {
  local os="$1" arch="$2"
  if [[ "$os/$arch" == "darwin/universal" ]]; then echo "$GUI_APP_NAME-darwin-universal.app.zip"; return; fi
  gui_triple "$os/$arch" >/dev/null || return 1
  case "$os" in
    darwin)  echo "$GUI_APP_NAME-darwin-$arch.app.zip" ;;
    windows) echo "$GUI_APP_NAME-windows-$arch.exe" ;;
    *)       echo "$GUI_APP_NAME-linux-$(gui_appimage_arch "$arch").AppImage" ;;
  esac
}

build_kind() {
  local os="$1" cli="$2" gui="$3"
  if [[ -n "$cli" ]]; then echo cli; return; fi
  if [[ -n "$gui" ]]; then echo app; return; fi
  case "$os" in
    linux) echo cli ;;
    *)     echo app ;;
  esac
}

gui_copyright() {
  grep -m1 '^Copyright' "$GUI_LICENSE"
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
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>LSMinimumSystemVersion</key>
  <string>$GUI_MIN_MACOS</string>
  <key>LSApplicationCategoryType</key>
  <string>$GUI_APP_CATEGORY</string>
  <key>NSHumanReadableCopyright</key>
  <string>$(gui_copyright)</string>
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
  cp "$GUI_ICNS" "$tmp/Contents/Resources/AppIcon.icns"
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
Exec=$GUI_EXE_NAME
Icon=$GUI_EXE_NAME
Terminal=false
Categories=Development;
EOF
}

gui_apprun() {
  local v="$1"
  cat <<EOF
#!/bin/sh
set -e
HERE="\$(dirname "\$(readlink -f "\$0")")"
DEST="\${XDG_DATA_HOME:-\$HOME/.local/share}/otterminal/app/$v"
BIN="\$DEST/$GUI_EXE_NAME"
if ! cmp -s "\$HERE/usr/bin/$GUI_EXE_NAME" "\$BIN"; then
  mkdir -p "\$DEST"
  cp "\$HERE/usr/bin/$GUI_EXE_NAME" "\$BIN.tmp.\$\$"
  chmod 755 "\$BIN.tmp.\$\$"
  mv -f "\$BIN.tmp.\$\$" "\$BIN"
fi
exec "\$BIN" "\$@"
EOF
}

gui_appdir() {
  local bin="$1" ver="$2" dir="$3"
  [[ -f "$bin" ]] || { echo "GUI 판 바이너리가 없습니다: $bin" >&2; return 1; }
  local v; v="$(gui_version "$ver")" || return 1
  rm -rf "$dir"
  mkdir -p "$dir/usr/bin" "$dir/usr/share/licenses/$GUI_EXE_NAME"
  cp "$bin" "$dir/usr/bin/$GUI_EXE_NAME"
  chmod 755 "$dir/usr/bin/$GUI_EXE_NAME"
  cp "$GUI_OFL_SRC" "$dir/usr/share/licenses/$GUI_EXE_NAME/$GUI_OFL_NAME"
  cp "$GUI_PNG" "$dir/$GUI_EXE_NAME.png"
  gui_desktop_entry > "$dir/$GUI_DESKTOP_FILE"
  gui_apprun "$v" > "$dir/AppRun"
  chmod 755 "$dir/AppRun"
}

gui_appimage() {
  local dir="$1" out="$2" arch="$3"
  [[ -x "${APPIMAGETOOL:-}" ]] || { echo "APPIMAGETOOL 에 appimagetool 경로를 주세요" >&2; return 1; }
  [[ -f "${APPIMAGE_RUNTIME:-}" ]] || { echo "APPIMAGE_RUNTIME 에 type2-runtime 경로를 주세요" >&2; return 1; }
  local a; a="$(gui_appimage_arch "$arch")" || return 1
  ARCH="$a" APPIMAGE_EXTRACT_AND_RUN=1 "$APPIMAGETOOL" --no-appstream --runtime-file "$APPIMAGE_RUNTIME" "$dir" "$out"
}
