#!/usr/bin/env bash
# Tags the commit a release shipped, one tag per area that released successfully:
#   backend/<sha7>            web/<YYYY-MM-DD>-<sha7>            android/v<versionName>
#   ios/v1.<build>            extension/v1.<n>.0                 mac/v1.<n>.0
# release-areas.sh reads these tags: an area is released again only for files that changed since its
# newest tag, so a release that failed (no tag) is retried by the next push to main.
# Only release.yml's tag jobs run this, with `contents: write` and no other secret: `tag` after backend,
# web, Android and iOS; `github-extension` and `github-mac` right after their own build (the next run
# numbers itself from those tags, so they must not wait for the other areas).
#
# Env: GH_TOKEN, REPO (owner/name), SHA (the released commit)
#      BACKEND, WEB, ANDROID, IOS, EXTENSION, MAC   result of each deploy job (success | failure | skipped | cancelled)
#      WEB_PROD                "true" when the website went to production (a preview is never tagged)
#      ANDROID_NAME, IOS_NAME, EXTENSION_NAME, MAC_NAME
#                              the version the job shipped. Empty when it shipped no new build: an Android
#                              promote, an iOS submit (no rebuild), or a store area that skipped itself
#                              (secrets not set yet, a Web Store review still pending). A reusable workflow
#                              whose jobs all skipped still reports success, so an empty name tags nothing,
#                              and the next push retries the area.
# extension/ and mac/ tags are also what their GitHub Release attaches to (release-assets.sh).
# A tag that cannot be created is a warning, not a failure: the release already shipped, and the worst
# case is one repeated release of that area on the next push.

set -uo pipefail
: "${GH_TOKEN:?GH_TOKEN is required}" "${REPO:?REPO is required}" "${SHA:?SHA is required}"
tmp=$(mktemp); trap 'rm -f "$tmp"' EXIT

warn() { echo "::warning title=Release tag::$*"; }

tag() { # NAME
  local name=$1 existing attempt
  # The name is built from a commit hash, a date and a validated version name; refuse anything else.
  [[ "$name" =~ ^(backend|web|android|ios|extension|mac)/[A-Za-z0-9._-]+$ ]] || { warn "not creating tag '${name//[^A-Za-z0-9._\/-]/?}': unexpected characters"; return 0; }
  for attempt in 1 2; do
    if gh api -X POST "repos/$REPO/git/refs" -f ref="refs/tags/$name" -f sha="$SHA" >/dev/null 2>"$tmp"; then
      echo "Tagged $name at ${SHA:0:7}"; return 0
    fi
    existing=$(gh api "repos/$REPO/git/ref/tags/$name" --jq .object.sha 2>/dev/null || true)
    if [ "$existing" = "$SHA" ]; then echo "$name already points at ${SHA:0:7}"; return 0; fi
    if [ -n "$existing" ]; then
      warn "tag $name already exists at ${existing:0:7}, not ${SHA:0:7}. The next push may release this area again."
      return 0
    fi
    [ "$attempt" = 1 ] && sleep "${TAG_RETRY_DELAY:-3}"
  done
  warn "could not create tag $name: $(head -c 200 "$tmp" | tr '\n' ' '). The next push may release this area again."
  return 0
}

[ "${BACKEND:-}" = success ] && tag "backend/${SHA:0:7}"
[ "${WEB:-}" = success ] && [ "${WEB_PROD:-}" = true ] && tag "web/$(date -u +%Y-%m-%d)-${SHA:0:7}"
[ "${ANDROID:-}" = success ] && [ -n "${ANDROID_NAME:-}" ] && tag "android/v${ANDROID_NAME}"
[ "${IOS:-}" = success ] && [ -n "${IOS_NAME:-}" ] && tag "ios/v${IOS_NAME}"
[ "${EXTENSION:-}" = success ] && [ -n "${EXTENSION_NAME:-}" ] && tag "extension/v${EXTENSION_NAME}"
[ "${MAC:-}" = success ] && [ -n "${MAC_NAME:-}" ] && tag "mac/v${MAC_NAME}"
exit 0
