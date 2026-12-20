#!/bin/bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_OS:-}" == macOS ]]
# A new, empty keychain on the disposable hosted runner. Never edit login items.
fixture="$(mktemp -d "$RUNNER_TEMP/upgrade.XXXXXX")/fixture.keychain-db"
password="$(openssl rand -hex 32)"
original="$(security default-keychain -d user | cut -d '"' -f 2)"
saved=()
while IFS='"' read -r _ file _; do
  [[ -z "$file" ]] || saved+=("$file")
done < <(security list-keychains -d user)
[[ -n "$original" && ${#saved[@]} -gt 0 ]]
security create-keychain -p "$password" "$fixture"
cleanup() {
  security default-keychain -d user -s "$original"
  security list-keychains -d user -s "${saved[@]}"
  security delete-keychain "$fixture"
}
trap cleanup EXIT
security unlock-keychain -p "$password" "$fixture"
security list-keychains -d user -s "$fixture"
security default-keychain -d user -s "$fixture"
old="$RUNNER_TEMP/old/Dino Browser.app"
new="$RUNNER_TEMP/reference/Dino Browser.app"
identity() {
  local hash
  hash="$(codesign -dv --verbose=4 "$1" 2>&1 | awk -F= '/^CDHash=/{print $2}')"
  [[ "$hash" =~ ^[0-9a-f]{40}$ ]] || exit 1
  printf 'cdhash:%s' "$hash"
}
first="$(identity "$old")"
second="$(identity "$new")"
[[ "$first" != "$second" ]]
# Grant only the two pinned binaries access to this synthetic credential.
security add-generic-password -a 'Dino Browser' -s 'Dino Browser Safe Storage' \
  -w "$(openssl rand -base64 16)" -T "$old" -T "$new" "$fixture"
security set-generic-password-partition-list -a 'Dino Browser' -s 'Dino Browser Safe Storage' \
  -S "$first,$second" -k "$password" "$fixture" >/dev/null
node test/e2e/mac-live-upgrade.js
