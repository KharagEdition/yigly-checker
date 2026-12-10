#!/usr/bin/env bash
# Tests for iOS/ci_scripts/ci_post_clone.sh (Xcode Cloud). A copy of the iOS folder and fake
# `xcodegen`/`brew` stand in for the Mac; nothing is installed. Run: bash .github/scripts/tests/ios-ci-post-clone.test.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../../.." && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
PASS=0 FAILN=0
expect() { if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "ok   - $1"; else FAILN=$((FAILN+1)); echo "FAIL - $1"; echo "       want: $2"; echo "       got:  $3"; [ -n "${OUT:-}" ] && echo "$OUT" | sed 's/^/       | /'; fi; }

# Two PATH folders: "bare" has only a fake brew (whose `install xcodegen` drops a fake xcodegen next
# to itself, like Homebrew does); "ready" already has xcodegen.
mkdir -p "$WORK/bare" "$WORK/ready"
for d in bare ready; do
cat > "$WORK/$d/brew" <<X
#!/usr/bin/env bash
echo "brew \$*" >> "\$LOG"
[ "\$1 \$2" = "install xcodegen" ] && { printf '#!/usr/bin/env bash\necho "xcodegen \$*" >> "\$LOG"\n' > "$WORK/$d/xcodegen"; chmod +x "$WORK/$d/xcodegen"; }
exit 0
X
done
printf '#!/usr/bin/env bash\necho "xcodegen $*" >> "$LOG"\n' > "$WORK/ready/xcodegen"
chmod +x "$WORK"/bare/brew "$WORK"/ready/brew "$WORK"/ready/xcodegen

# fresh DIR [no-xcodegen] → a copy of the iOS files the script touches
fresh() {
  rm -rf "$WORK/c" && mkdir -p "$WORK/c/iOS/ci_scripts" "$WORK/c/iOS/Config"
  cp "$ROOT/iOS/ci_scripts/ci_post_clone.sh" "$WORK/c/iOS/ci_scripts/"
  cp "$ROOT/iOS/project.yml" "$WORK/c/iOS/"
  cp "$ROOT/iOS/Config/Project.xcconfig" "$WORK/c/iOS/Config/"
  mkdir -p "$WORK/c/iOS/App"
  : > "$WORK/log"
}
RID=com.googleusercontent.apps.123-abc_D
plist() { printf '<?xml version="1.0"?>\n<plist version="1.0"><dict>\n<key>REVERSED_CLIENT_ID</key>\n<string>%s</string>\n</dict></plist>\n' "$1" | base64 | tr -d '\n'; }
good=(CI_BUILD_NUMBER=42 YIGLY_TEAM_ID=ABCDE12345 "GOOGLE_REVERSED_CLIENT_ID=$RID" "GOOGLE_SERVICE_INFO_PLIST_BASE64=$(plist "$RID")")
BIN=bare
run() { # VAR=VALUE... (added to a clean environment)
  rm -f "$WORK/bare/xcodegen"
  OUT=$(env -i PATH="$WORK/$BIN:/usr/bin:/bin" LOG="$WORK/log" "$@" bash "$WORK/c/iOS/ci_scripts/ci_post_clone.sh" 2>&1); CODE=$?
}

fresh; run "${good[@]}"
expect "a valid run succeeds" 0 "$CODE"
expect "build number is Xcode Cloud's" 'CURRENT_PROJECT_VERSION: "42"' "$(grep -E '^ *CURRENT_PROJECT_VERSION' "$WORK/c/iOS/project.yml" | sed 's/^ *//')"
expect "marketing version is 1.<build>" 'MARKETING_VERSION: "1.42"' "$(grep -E '^ *MARKETING_VERSION' "$WORK/c/iOS/project.yml" | sed 's/^ *//')"
expect "Secrets.xcconfig carries the team and the Google ID" "YIGLY_TEAM_ID = ABCDE12345|GOOGLE_REVERSED_CLIENT_ID = com.googleusercontent.apps.123-abc_D" "$(paste -sd'|' "$WORK/c/iOS/Config/Secrets.xcconfig")"
expect "GoogleService-Info.plist is restored where the app target reads it" "$RID" "$(sed -n 's|.*<string>\(.*\)</string>.*|\1|p' "$WORK/c/iOS/App/GoogleService-Info.plist")"
expect "Secrets.xcconfig is private to its owner" "600" "$(stat -c %a "$WORK/c/iOS/Config/Secrets.xcconfig" 2>/dev/null || stat -f %Lp "$WORK/c/iOS/Config/Secrets.xcconfig")"
expect "xcodegen is installed and run" "brew install xcodegen|xcodegen generate" "$(paste -sd'|' "$WORK/log")"
bak=(); for f in "$WORK"/c/iOS/*.bak; do [ -e "$f" ] && bak+=("$f"); done
expect "no backup file is left behind" "0" "${#bak[@]}"
expect "the rest of project.yml is untouched" "" "$(diff <(grep -vE '^ *(MARKETING_VERSION|CURRENT_PROJECT_VERSION):' "$ROOT/iOS/project.yml") <(grep -vE '^ *(MARKETING_VERSION|CURRENT_PROJECT_VERSION):' "$WORK/c/iOS/project.yml"))"

fresh; run "${good[@]}"; : > "$WORK/log"; run "${good[@]}"
expect "running twice gives the same version" 'MARKETING_VERSION: "1.42"' "$(grep -E '^ *MARKETING_VERSION' "$WORK/c/iOS/project.yml" | sed 's/^ *//')"

fresh; BIN=ready run "${good[@]}"
expect "an installed xcodegen is not reinstalled" "xcodegen generate" "$(paste -sd'|' "$WORK/log")"

fresh; run CI_BUILD_NUMBER=42 GOOGLE_REVERSED_CLIENT_ID=com.googleusercontent.apps.1
expect "a missing team ID fails" "1" "$CODE"
fresh; run "${good[@]}" 'CI_BUILD_NUMBER=42; rm -rf /'
expect "a build number with shell characters is refused" "1" "$CODE"
fresh; run "${good[@]}" 'YIGLY_TEAM_ID=abc
OTHER = x'
expect "a team ID with a newline (xcconfig injection) is refused" "1" "$CODE"
fresh; run "${good[@]}" 'GOOGLE_REVERSED_CLIENT_ID=evil.example/x'
expect "a Google ID of the wrong shape is refused" "1" "$CODE"
expect "  ...and nothing was generated" "" "$(cat "$WORK/log")"
fresh; run CI_BUILD_NUMBER=42 YIGLY_TEAM_ID=ABCDE12345 "GOOGLE_REVERSED_CLIENT_ID=$RID"
expect "a missing plist fails" "1" "$CODE"
fresh; run "${good[@]}" "GOOGLE_SERVICE_INFO_PLIST_BASE64=$(plist com.googleusercontent.apps.OTHER)"
expect "a plist for a different Google ID is refused" "1" "$CODE"
expect "  ...and is not left behind" "no" "$([ -e "$WORK/c/iOS/App/GoogleService-Info.plist" ] && echo yes || echo no)"
fresh; run "${good[@]}" "GOOGLE_SERVICE_INFO_PLIST_BASE64=not-base64-at-all!!"
expect "a plist that is not base64 is refused" "1" "$CODE"
fresh; run "${good[@]}"; sed -i.bak '/MARKETING_VERSION/d' "$WORK/c/iOS/project.yml"; : > "$WORK/log"; run "${good[@]}"
expect "a project.yml without the version settings fails loudly" "1" "$CODE"

echo "$PASS passed, $FAILN failed"
[ "$FAILN" = 0 ]
