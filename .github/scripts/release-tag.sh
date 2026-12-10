#!/usr/bin/env bash
# Tags the commit a release shipped, one tag per area that released successfully:
#   backend/<sha7>            web/<YYYY-MM-DD>-<sha7>            android/v<versionName>
# release-areas.sh reads these tags: an area is released again only for files that changed since its
# newest tag, so a release that failed (no tag) is retried by the next push to main.
# Only release.yml's tag job runs this, after the deploy jobs, with `contents: write` and no other secret.
#
# Env: GH_TOKEN, REPO (owner/name), SHA (the released commit)
#      BACKEND, WEB, ANDROID   result of each deploy job (success | failure | skipped | cancelled)
#      WEB_PROD                "true" when the website went to production (a preview is never tagged)
#      ANDROID_NAME            versionName of an Android build ("" after a promote, which tags nothing)
# A tag that cannot be created is a warning, not a failure: the release already shipped, and the worst
# case is one repeated release of that area on the next push.

set -uo pipefail
: "${GH_TOKEN:?GH_TOKEN is required}" "${REPO:?REPO is required}" "${SHA:?SHA is required}"
tmp=$(mktemp); trap 'rm -f "$tmp"' EXIT

warn() { echo "::warning title=Release tag::$*"; }

tag() { # NAME
  local name=$1 existing attempt
  # The name is built from a commit hash, a date and a validated version name; refuse anything else.
  [[ "$name" =~ ^(backend|web|android)/[A-Za-z0-9._-]+$ ]] || { warn "not creating tag '${name//[^A-Za-z0-9._\/-]/?}': unexpected characters"; return 0; }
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
exit 0
