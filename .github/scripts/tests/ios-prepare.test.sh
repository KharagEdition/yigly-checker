#!/usr/bin/env bash
# Tests for .github/scripts/ios-prepare.sh (the iOS release's project preparation). A copy of the iOS
# files and a fake `xcodegen` stand in for the Mac; nothing is installed.
# Run: bash .github/scripts/tests/ios-prepare.test.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../../.." && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
PASS=0 FAILN=0
expect() { if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "ok   - $1"; else FAILN=$((FAILN+1)); echo "FAIL - $1"; echo "       want: $2"; echo "       got:  $3"; [ -n "${OUT:-}" ] && echo "$OUT" | sed 's/^/       | /'; fi; }

# Two PATH folders: "ready" has a fake xcodegen that logs its call, "bare" has none.
mkdir -p "$WORK/bare" "$WORK/ready"
printf '#!/usr/bin/env bash\necho "xcodegen $*" >> "$LOG"\n' > "$WORK/ready/xcodegen"
chmod +x "$WORK/ready/xcodegen"

# fresh → a copy of the files the script touches, laid out like the repository
fresh() {
  rm -rf "$WORK/c" && mkdir -p "$WORK/c/.github/scripts" "$WORK/c/iOS/Config" "$WORK/c/iOS/App"
  cp "$ROOT/.github/scripts/ios-prepare.sh" "$WORK/c/.github/scripts/"
  cp "$ROOT/iOS/project.yml" "$WORK/c/iOS/"
  cp "$ROOT/iOS/Config/Project.xcconfig" "$WORK/c/iOS/Config/"
  : > "$WORK/log"
}
RID=com.googleusercontent.apps.123-abc_D
plist() { printf '<?xml version="1.0"?>\n<plist version="1.0"><dict>\n<key>REVERSED_CLIENT_ID</key>\n<string>%s</string>\n</dict></plist>\n' "$1" | base64 | tr -d '\n'; }
good=(BUILD_NUMBER=42 APPLE_TEAM_ID=ABCDE12345 "IOS_GOOGLE_REVERSED_CLIENT_ID=$RID" "IOS_GOOGLE_SERVICE_INFO_PLIST_BASE64=$(plist "$RID")")
BIN=ready
run() { # VAR=VALUE... (added to a clean environment)
  OUT=$(env -i PATH="$WORK/$BIN:/usr/bin:/bin" LOG="$WORK/log" "$@" bash "$WORK/c/.github/scripts/ios-prepare.sh" 2>&1); CODE=$?
}

fresh; run "${good[@]}"
expect "a valid run succeeds" 0 "$CODE"
expect "build number is the one passed in" 'CURRENT_PROJECT_VERSION: "42"' "$(grep -E '^ *CURRENT_PROJECT_VERSION' "$WORK/c/iOS/project.yml" | sed 's/^ *//')"
expect "marketing version is 1.<build>" 'MARKETING_VERSION: "1.42"' "$(grep -E '^ *MARKETING_VERSION' "$WORK/c/iOS/project.yml" | sed 's/^ *//')"
expect "Secrets.xcconfig carries the team and the Google ID" "YIGLY_TEAM_ID = ABCDE12345|GOOGLE_REVERSED_CLIENT_ID = com.googleusercontent.apps.123-abc_D" "$(paste -sd'|' "$WORK/c/iOS/Config/Secrets.xcconfig")"
expect "GoogleService-Info.plist is restored where the app target reads it" "$RID" "$(sed -n 's|.*<string>\(.*\)</string>.*|\1|p' "$WORK/c/iOS/App/GoogleService-Info.plist")"
# Narrow exception: Git Bash on Windows cannot store Unix permissions (chmod 600 reads back as 644), so
# there this one check cannot pass whatever the script does. A probe file decides, never the OS name:
# wherever permissions are kept (Linux, macOS, CI), the check runs and can fail.
: > "$WORK/mode-probe"; chmod 600 "$WORK/mode-probe" 2>/dev/null
if [ "$(stat -c %a "$WORK/mode-probe" 2>/dev/null || stat -f %Lp "$WORK/mode-probe")" = 600 ]; then
  expect "Secrets.xcconfig is private to its owner" "600" "$(stat -c %a "$WORK/c/iOS/Config/Secrets.xcconfig" 2>/dev/null || stat -f %Lp "$WORK/c/iOS/Config/Secrets.xcconfig")"
else
  echo "SKIP - Secrets.xcconfig is private to its owner (this disk keeps no Unix permissions; Linux, macOS and CI check it)"
fi
expect "xcodegen generates the project" "xcodegen generate" "$(paste -sd'|' "$WORK/log")"
bak=(); for f in "$WORK"/c/iOS/*.bak; do [ -e "$f" ] && bak+=("$f"); done
expect "no backup file is left behind" "0" "${#bak[@]}"
expect "the rest of project.yml is untouched" "" "$(diff <(grep -vE '^ *(MARKETING_VERSION|CURRENT_PROJECT_VERSION):' "$ROOT/iOS/project.yml") <(grep -vE '^ *(MARKETING_VERSION|CURRENT_PROJECT_VERSION):' "$WORK/c/iOS/project.yml"))"

fresh; run "${good[@]}"; : > "$WORK/log"; run "${good[@]}"
expect "running twice gives the same version" 'MARKETING_VERSION: "1.42"' "$(grep -E '^ *MARKETING_VERSION' "$WORK/c/iOS/project.yml" | sed 's/^ *//')"

fresh; BIN=bare run "${good[@]}"
expect "no xcodegen installed → a clear failure (CI installs a pinned one; nothing is installed unpinned)" "1 true" "$CODE $(grep -q 'xcodegen is not installed' <<<"$OUT" && echo true || echo false)"
expect "  ...and nothing was written" "no" "$([ -e "$WORK/c/iOS/Config/Secrets.xcconfig" ] && echo yes || echo no)"

fresh; run BUILD_NUMBER=42 IOS_GOOGLE_REVERSED_CLIENT_ID=com.googleusercontent.apps.1
expect "a missing team ID fails" "1" "$CODE"
fresh; run "${good[@]}" 'BUILD_NUMBER=42; rm -rf /'
expect "a build number with shell characters is refused" "1" "$CODE"
fresh; run "${good[@]}" 'APPLE_TEAM_ID=abc
OTHER = x'
expect "a team ID with a newline (xcconfig injection) is refused" "1" "$CODE"
fresh; run "${good[@]}" 'IOS_GOOGLE_REVERSED_CLIENT_ID=evil.example/x'
expect "a Google ID of the wrong shape is refused" "1" "$CODE"
expect "  ...and nothing was generated" "" "$(cat "$WORK/log")"
fresh; run BUILD_NUMBER=42 APPLE_TEAM_ID=ABCDE12345 "IOS_GOOGLE_REVERSED_CLIENT_ID=$RID"
expect "a missing plist fails" "1" "$CODE"
fresh; run "${good[@]}" "IOS_GOOGLE_SERVICE_INFO_PLIST_BASE64=$(plist com.googleusercontent.apps.OTHER)"
expect "a plist for a different Google ID is refused" "1" "$CODE"
expect "  ...and is not left behind" "no" "$([ -e "$WORK/c/iOS/App/GoogleService-Info.plist" ] && echo yes || echo no)"
fresh; run "${good[@]}" "IOS_GOOGLE_SERVICE_INFO_PLIST_BASE64=not-base64-at-all!!"
expect "a plist that is not base64 is refused" "1" "$CODE"
fresh; run "${good[@]}"; sed -i.bak '/MARKETING_VERSION/d' "$WORK/c/iOS/project.yml"; : > "$WORK/log"; run "${good[@]}"
expect "a project.yml without the version settings fails loudly" "1" "$CODE"

# XcodeGen 2.46 writes a fixed "1.0" / "1" into Info.plist unless the target's info properties name the
# build settings: then every upload would carry the same build number. Both targets, app and keyboard.
expect "app and keyboard Info.plist take the version from MARKETING_VERSION" "2" "$(grep -c '^ *CFBundleShortVersionString: \$(MARKETING_VERSION)$' "$ROOT/iOS/project.yml")"
expect "app and keyboard Info.plist take the build from CURRENT_PROJECT_VERSION" "2" "$(grep -c '^ *CFBundleVersion: \$(CURRENT_PROJECT_VERSION)$' "$ROOT/iOS/project.yml")"

# Xcode Cloud is retired (2026-12-10): nothing may bring its hook back by accident.
expect "no Xcode Cloud ci_scripts folder in iOS/" "no" "$([ -e "$ROOT/iOS/ci_scripts" ] && echo yes || echo no)"

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
