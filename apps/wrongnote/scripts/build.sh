#!/bin/bash
# The Mac build (Catalyst, ad-hoc signed, optimized: a -Onone build's audio thread ran at 37%, -O at 4%; the debug hooks stay): scripts/build.sh  →  build/dd/Build/Products/Debug-maccatalyst/Wrong Note.app
set -uo pipefail
cd "$(dirname "$0")/.."
mkdir -p build
xcodegen generate >/dev/null
xcodebuild -project WrongNote.xcodeproj -scheme WrongNote -destination 'platform=macOS,variant=Mac Catalyst' \
  -derivedDataPath build/dd CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY="-" \
  AD_HOC_CODE_SIGNING_ALLOWED=YES PROVISIONING_PROFILE_SPECIFIER="" \
  SWIFT_OPTIMIZATION_LEVEL=-O SWIFT_COMPILATION_MODE=wholemodule build > build/xcodebuild.log 2>&1
code=$?
grep -E 'error:|\*\* BUILD' build/xcodebuild.log | sort -u | cut -c1-300 | head -30
exit $code
