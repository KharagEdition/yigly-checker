#!/bin/bash
# Xcode Cloud runs this right after it clones the repository (docs/engineering/IOS-RELEASE.md).
#
# The Xcode project is generated from project.yml and is not committed, so this script:
#   1. restores the two gitignored files the build needs from the workflow's environment variables:
#      Config/Secrets.xcconfig and App/GoogleService-Info.plist,
#   2. numbers the build: CURRENT_PROJECT_VERSION = CI_BUILD_NUMBER (Xcode Cloud counts up by itself),
#      MARKETING_VERSION = 1.<CI_BUILD_NUMBER> (the convention Android uses: versionName 1.<versionCode>),
#   3. installs XcodeGen and generates YiglyChecker.xcodeproj.
# Only edits the throwaway clone on Xcode Cloud, never the repository.
#
# Workflow environment variables (Xcode Cloud → workflow → Environment; mark both as secret):
#   YIGLY_TEAM_ID                  Apple Developer Team ID (10 characters)
#   GOOGLE_REVERSED_CLIENT_ID      REVERSED_CLIENT_ID from GoogleService-Info.plist
#   GOOGLE_SERVICE_INFO_PLIST_BASE64  the iOS GoogleService-Info.plist, base64: base64 -i GoogleService-Info.plist | pbcopy
# Provided by Xcode Cloud: CI_BUILD_NUMBER.

set -euo pipefail
cd "$(dirname "$0")/.."   # iOS/

: "${CI_BUILD_NUMBER:?CI_BUILD_NUMBER is not set (this script runs on Xcode Cloud)}"
: "${YIGLY_TEAM_ID:?Set YIGLY_TEAM_ID in the Xcode Cloud workflow environment}"
: "${GOOGLE_REVERSED_CLIENT_ID:?Set GOOGLE_REVERSED_CLIENT_ID in the Xcode Cloud workflow environment}"
: "${GOOGLE_SERVICE_INFO_PLIST_BASE64:?Set GOOGLE_SERVICE_INFO_PLIST_BASE64 in the Xcode Cloud workflow environment}"

# The values go into an xcconfig and a YAML file, so only plain shapes are accepted.
[[ $CI_BUILD_NUMBER =~ ^[0-9]{1,9}$ ]] || { echo "error: CI_BUILD_NUMBER '$CI_BUILD_NUMBER' is not a number" >&2; exit 1; }
[[ $YIGLY_TEAM_ID =~ ^[A-Z0-9]{10}$ ]] || { echo "error: YIGLY_TEAM_ID is not a 10-character team ID" >&2; exit 1; }
[[ $GOOGLE_REVERSED_CLIENT_ID =~ ^com\.googleusercontent\.apps\.[0-9A-Za-z_-]+$ ]] || { echo "error: GOOGLE_REVERSED_CLIENT_ID does not look like com.googleusercontent.apps.<id>" >&2; exit 1; }

umask 077
cat > Config/Secrets.xcconfig <<XCCONFIG
YIGLY_TEAM_ID = $YIGLY_TEAM_ID
GOOGLE_REVERSED_CLIENT_ID = $GOOGLE_REVERSED_CLIENT_ID
XCCONFIG

# Firebase sign-in needs the plist, and it must be the one whose REVERSED_CLIENT_ID the app registers as
# its URL scheme (the xcconfig above), so a mismatch fails here instead of as a broken sign-in.
printf '%s' "$GOOGLE_SERVICE_INFO_PLIST_BASE64" | base64 --decode > App/GoogleService-Info.plist 2>/dev/null || true
grep -qF "<string>$GOOGLE_REVERSED_CLIENT_ID</string>" App/GoogleService-Info.plist 2>/dev/null \
  || { rm -f App/GoogleService-Info.plist; echo "error: GOOGLE_SERVICE_INFO_PLIST_BASE64 is not a GoogleService-Info.plist for GOOGLE_REVERSED_CLIENT_ID" >&2; exit 1; }

marketing="1.$CI_BUILD_NUMBER"
# project.yml pins both values in its base settings, which beat an xcconfig, so edit the spec.
sed -E -i.bak \
  -e "s/^( *MARKETING_VERSION: ).*$/\\1\"$marketing\"/" \
  -e "s/^( *CURRENT_PROJECT_VERSION: ).*$/\\1\"$CI_BUILD_NUMBER\"/" project.yml
rm -f project.yml.bak
grep -q "^ *MARKETING_VERSION: \"$marketing\"$" project.yml \
  && grep -q "^ *CURRENT_PROJECT_VERSION: \"$CI_BUILD_NUMBER\"$" project.yml \
  || { echo "error: could not set the version in project.yml (did its settings block change?)" >&2; exit 1; }
echo "Version $marketing (build $CI_BUILD_NUMBER)"

# Generated last: it picks up App/GoogleService-Info.plist and the new version.
if ! command -v xcodegen >/dev/null 2>&1; then
  HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALL_CLEANUP=1 brew install xcodegen
fi
xcodegen generate
