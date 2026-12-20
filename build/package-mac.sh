#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "$(uname -sm)" == "Darwin arm64" ]] || { echo 'Run on an Apple Silicon Mac.' >&2; exit 1; }
out=dist/mac-preview
app="$out/mac-arm64/Dino Browser.app"
exe="$app/Contents/MacOS/Dino Browser"
version="$(node -p "require('./build/macos-preview').extraMetadata.version")"
name="Dino-Browser-$version-macOS-arm64-preview"
npm run build:mac:preview
[[ "$(lipo -archs "$exe")" == arm64 ]]
codesign --verify --deep --strict --verbose=2 "$app"
if [[ -n "${DINO_MAC_TEAM_ID:-}" ]]; then
  signature="$(codesign -dv --verbose=4 "$app" 2>&1)"
  grep -Fx "TeamIdentifier=$DINO_MAC_TEAM_ID" <<< "$signature"
  grep -F 'Authority=Developer ID Application:' <<< "$signature"
fi
node test/e2e/macos-preview.js "$exe"
stage="$(mktemp -d "$out/image.XXXXXX")"
ditto "$app" "$stage/Dino Browser.app"
ln -s /Applications "$stage/Applications"
hdiutil create -ov -volname 'Dino Browser' -srcfolder "$stage" -format UDZO "$out/$name.dmg"
hdiutil verify "$out/$name.dmg"
ditto -c -k --keepParent "$app" "$out/$name.zip"
unzip -tq "$out/$name.zip"
cd "$out"
shasum -a 256 "$name.dmg" "$name.zip" > SHA256SUMS
