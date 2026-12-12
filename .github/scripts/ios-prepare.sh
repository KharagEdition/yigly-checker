#!/bin/bash
# Prepares the iOS project in a CI checkout before the archive (.github/workflows/_ios.yml).
#
# The Xcode project is generated from iOS/project.yml and is not committed, so this script:
#   1. restores the two gitignored files the build needs from the environment:
#      iOS/Config/Secrets.xcconfig and iOS/App/GoogleService-Info.plist,
#   2. numbers the build: CURRENT_PROJECT_VERSION = BUILD_NUMBER (the highest build on App Store Connect
#      + 1, from appstore.mjs next-build), MARKETING_VERSION = 1.<BUILD_NUMBER> (the convention Android
#      uses: versionName 1.<versionCode>),
#   3. generates iOS/YiglyChecker.xcodeproj with XcodeGen (the workflow installs a pinned XcodeGen).
# It only edits the CI checkout. Nothing is committed back, so project.yml keeps 0.1.0 / 1 for local builds.
#
# Env (the workflow maps the repository secrets and variables of the same names):
#   BUILD_NUMBER                          the build number (digits)
#   APPLE_TEAM_ID                         Apple Developer Team ID (10 characters)
#   IOS_GOOGLE_REVERSED_CLIENT_ID         REVERSED_CLIENT_ID from GoogleService-Info.plist
#   IOS_GOOGLE_SERVICE_INFO_PLIST_BASE64  the iOS GoogleService-Info.plist, base64-encoded

set -euo pipefail
cd "$(dirname "$0")/../../iOS"

: "${BUILD_NUMBER:?BUILD_NUMBER is not set}"
: "${APPLE_TEAM_ID:?APPLE_TEAM_ID is not set}"
: "${IOS_GOOGLE_REVERSED_CLIENT_ID:?IOS_GOOGLE_REVERSED_CLIENT_ID is not set}"
: "${IOS_GOOGLE_SERVICE_INFO_PLIST_BASE64:?IOS_GOOGLE_SERVICE_INFO_PLIST_BASE64 is not set}"

# The values go into an xcconfig and a YAML file, so only plain shapes are accepted.
[[ $BUILD_NUMBER =~ ^[0-9]{1,9}$ ]] || { echo "error: BUILD_NUMBER '${BUILD_NUMBER//[^0-9A-Za-z]/?}' is not a number" >&2; exit 1; }
[[ $APPLE_TEAM_ID =~ ^[A-Z0-9]{10}$ ]] || { echo "error: APPLE_TEAM_ID is not a 10-character team ID" >&2; exit 1; }
[[ $IOS_GOOGLE_REVERSED_CLIENT_ID =~ ^com\.googleusercontent\.apps\.[0-9A-Za-z_-]+$ ]] || { echo "error: IOS_GOOGLE_REVERSED_CLIENT_ID does not look like com.googleusercontent.apps.<id>" >&2; exit 1; }
command -v xcodegen >/dev/null 2>&1 || { echo "error: xcodegen is not installed (the workflow installs a pinned release)" >&2; exit 1; }

umask 077
cat > Config/Secrets.xcconfig <<XCCONFIG
YIGLY_TEAM_ID = $APPLE_TEAM_ID
GOOGLE_REVERSED_CLIENT_ID = $IOS_GOOGLE_REVERSED_CLIENT_ID
XCCONFIG

# Firebase sign-in needs the plist, and it must be the one whose REVERSED_CLIENT_ID the app registers as
# its URL scheme (the xcconfig above), so a mismatch fails here instead of as a broken sign-in.
printf '%s' "$IOS_GOOGLE_SERVICE_INFO_PLIST_BASE64" | base64 --decode > App/GoogleService-Info.plist 2>/dev/null || true
grep -qF "<string>$IOS_GOOGLE_REVERSED_CLIENT_ID</string>" App/GoogleService-Info.plist 2>/dev/null \
  || { rm -f App/GoogleService-Info.plist; echo "error: IOS_GOOGLE_SERVICE_INFO_PLIST_BASE64 is not a GoogleService-Info.plist for IOS_GOOGLE_REVERSED_CLIENT_ID" >&2; exit 1; }

marketing="1.$BUILD_NUMBER"
# project.yml pins both values in its base settings, which beat an xcconfig, so edit the spec.
sed -E -i.bak \
  -e "s/^( *MARKETING_VERSION: ).*$/\\1\"$marketing\"/" \
  -e "s/^( *CURRENT_PROJECT_VERSION: ).*$/\\1\"$BUILD_NUMBER\"/" project.yml
rm -f project.yml.bak
if ! grep -q "^ *MARKETING_VERSION: \"$marketing\"$" project.yml || ! grep -q "^ *CURRENT_PROJECT_VERSION: \"$BUILD_NUMBER\"$" project.yml; then
  echo "error: could not set the version in project.yml (did its settings block change?)" >&2; exit 1
fi
echo "Version $marketing (build $BUILD_NUMBER)"

# Generated last: it picks up App/GoogleService-Info.plist and the new version.
xcodegen generate
