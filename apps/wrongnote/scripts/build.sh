#!/bin/bash
# The Mac build (Catalyst, ad-hoc signed): scripts/build.sh  →  build/dd/Build/Products/Debug-maccatalyst/Wrong Note.app
set -uo pipefail
cd "$(dirname "$0")/.."
mkdir -p build
xcodegen generate >/dev/null
xcodebuild -project WrongNote.xcodeproj -scheme WrongNote -destination 'platform=macOS,variant=Mac Catalyst' \
  -derivedDataPath build/dd CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY="-" \
  AD_HOC_CODE_SIGNING_ALLOWED=YES PROVISIONING_PROFILE_SPECIFIER="" build > build/xcodebuild.log 2>&1
code=$?
grep -E 'error:|\*\* BUILD' build/xcodebuild.log | sort -u | cut -c1-300 | head -30
exit $code
