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
# Discover Electron's storage label in an empty keychain with a throwaway profile.
# Read only the service/account attributes, never the generated password.
node <<'JS'
const { launchBrowser } = require('./test/e2e/harness');
const path = require('node:path');
(async () => {
  const probe = await launchBrowser({
    installedExecutable: path.join(process.env.RUNNER_TEMP, 'old/Dino Browser.app/Contents/MacOS/Dino Browser'),
    userDataDir: path.join(process.env.RUNNER_TEMP, 'name-probe')
  });
  await probe.electronApp.close();
})().catch(err => { console.error(err); process.exit(1); });
JS
attributes="$(security find-generic-password "$fixture")"
account="$(awk -F'"' '/"acct"/{print $4}' <<< "$attributes")"
service="$(awk -F'"' '/"svce"/{print $4}' <<< "$attributes")"
echo "Fixture service: $service, account: $account"
[[ "$service" == *" Safe Storage" && -n "$account" ]]
security delete-generic-password -a "$account" -s "$service" "$fixture"
# Grant only the two pinned executables access to this synthetic credential.
security add-generic-password -a "$account" -s "$service" \
  -w "$(openssl rand -base64 16)" -T "$old/Contents/MacOS/Dino Browser" -T "$new/Contents/MacOS/Dino Browser" "$fixture"
security set-generic-password-partition-list -a "$account" -s "$service" \
  -S "$first,$second" -k "$password" "$fixture" >/dev/null
node test/e2e/mac-live-upgrade.js
