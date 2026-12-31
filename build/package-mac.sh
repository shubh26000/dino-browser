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
  grep -E '^CodeDirectory .*flags=.*runtime' <<< "$signature"
  grep -q '^Timestamp=' <<< "$signature"
  identity="$(sed -n 's/^Authority=\(Developer ID Application: .*\)$/\1/p' <<< "$signature")"
fi
node test/e2e/macos-preview.js "$exe"
work="$(mktemp -d "$out/package.XXXXXX")"
stage="$work/image"
mkdir "$stage"
if [[ -n "${DINO_MAC_TEAM_ID:-}" ]]; then
  node build/mac-notary.js app "$app" "$work/submission.zip"
fi
ditto "$app" "$stage/Dino Browser.app"
ln -s /Applications "$stage/Applications"
hdiutil create -ov -volname 'Dino Browser' -srcfolder "$stage" -format UDZO "$work/$name.dmg"
if [[ -n "${DINO_MAC_TEAM_ID:-}" ]]; then
  DINO_MAC_DMG_IDENTITY="$identity" node build/mac-notary.js dmg "$app" "$work/$name.dmg"
fi
# The indexing service can briefly hold a just-created image on hosted Macs.
for attempt in 1 2 3 4; do
  if hdiutil verify "$work/$name.dmg" 2>"$work/verify.log"; then
    break
  fi
  cat "$work/verify.log" >&2
  if [[ "$attempt" == 4 ]] || ! grep -Fq 'Resource temporarily unavailable' "$work/verify.log"; then
    exit 1
  fi
  sleep "$((attempt * 2))"
done
# Recreate the ZIP after stapling so it contains the same app as the DMG.
ditto -c -k --keepParent "$app" "$work/$name.zip"
unzip -tq "$work/$name.zip"
mv "$work/$name.dmg" "$work/$name.zip" "$out/"
cd "$out"
shasum -a 256 "$name.dmg" "$name.zip" > SHA256SUMS
