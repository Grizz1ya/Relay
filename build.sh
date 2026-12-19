#!/bin/bash
set -eu
cd "$(dirname "$0")"
source ./sparkle.sh
bundle="${RELAY_BUILD_DIR:-.}/Relay.app"
app="$bundle/Contents"
mkdir -p "$app"/{Resources,MacOS,Frameworks}
ditto --noextattr "$sparkle/Sparkle.framework" "$app/Frameworks/Sparkle.framework"
cp "$sparkle/LICENSE" "$app/Resources/Sparkle.LICENSE"
swiftc -swift-version 5 -target arm64-apple-macosx14.0 -module-cache-path "${TMPDIR:-/tmp}/relay-swift-modules" -F "$sparkle" -framework Sparkle -Xlinker -rpath -Xlinker @executable_path/../Frameworks src/*.swift -o "$app/MacOS/Relay"
cp src/Info.plist "$app/"
cp src/Relay.icns src/vendor/markdown-it.LICENSE "$app/Resources/"
python3 - "$app" <<'GENERATE'
from pathlib import Path
import base64, hashlib, sys
data=Path('src/index.html').read_text()
modules=('vendor/markdown-it','roles','projects','permissions','runner','routing','intent','reviews','continuation','orchestrator','conversation','choices','chat')
script="'use strict';\n"+'\n'.join(Path('src',m+'.js').read_text() for m in modules)
for mod in modules[:-1]:
    data=data.replace(f'<script src="{mod}.js"></script>','')
digest=base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
data=data.replace("script-src 'self'", "script-src 'sha256-"+digest+"'")
data=data.replace('<link rel="stylesheet" href="style.css">','<style>'+Path('src/style.css').read_text()+'</style>')
data=data.replace('<script src="chat.js"></script>','<script>'+script+'</script>')
Path(sys.argv[1],'Resources/index.html').write_text(data)
GENERATE
codesign --force --sign "${RELAY_SIGN_IDENTITY:--}" "$bundle"
codesign --verify --deep --strict "$bundle"
