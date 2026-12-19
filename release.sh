#!/bin/bash
# Build the ZIP and signed feed locally. No upload or private key export.
set -euo pipefail
cd "$(dirname "$0")"
source ./sparkle.sh
account=local.relay.agentdesk.updates
version=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' src/Info.plist)
public=$(/usr/libexec/PlistBuddy -c 'Print :SUPublicEDKey' src/Info.plist)
if [[ "$("$sparkle/bin/generate_keys" --account "$account" -p)" != "$public" ]]; then
    echo "The Relay update signing key is not available in this Keychain." >&2
    exit 1
fi
stage=$(mktemp -d "$PWD/.build/release.XXXXXX")
RELAY_BUILD_DIR="$stage" bash build.sh
zipfile="Relay-$version-macOS-arm64.zip"
mkdir "$stage/assets"
(cd "$stage" && zip -Xqry "assets/$zipfile" Relay.app -x '*.DS_Store' '*/._*')
notes="docs/releases/$version.html"
if [[ -f "$notes" ]]; then
    cp "$notes" "$stage/assets/${zipfile%.zip}.html"
fi
"$sparkle/bin/generate_appcast" --account "$account" --maximum-deltas 0 --embed-release-notes \
    --download-url-prefix "https://github.com/Grizz1ya/Relay/releases/download/v$version/" "$stage/assets"
cd "$stage/assets"
"$sparkle/bin/sign_update" --account "$account" --verify appcast.xml
signature=$(python3 -c 'import xml.etree.ElementTree as ET; print(ET.parse("appcast.xml").find(".//enclosure").attrib["{http://www.andymatuschak.org/xml-namespaces/sparkle}edSignature"])')
"$sparkle/bin/sign_update" --account "$account" --verify "$zipfile" "$signature"
shasum -a 256 "$zipfile" > SHA256SUMS.txt
echo "Release files: $PWD"
