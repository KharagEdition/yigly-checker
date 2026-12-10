#!/usr/bin/env bash
# Which deployable areas does a release have to ship, and how? Used by .github/workflows/release.yml.
#
# Usage: bash .github/scripts/release-areas.sh      (prints one NAME=VALUE line per area, then guard=…;
#                                                    also writes them to $GITHUB_OUTPUT when that is set)
# Env:   EVENT    push | workflow_dispatch
#        SHA      the commit being released (the tip of main)
#        BEFORE   push only: where main pointed before this push (github.event.before)
#        IN_<AREA> workflow_dispatch only: the area's Release input (IN_BACKEND, IN_WEB, IN_ANDROID: "true"
#                 when ticked; IN_IOS, IN_EXTENSION, IN_MAC: the chosen mode, "none" or empty = not released)
#        IN_PROD  workflow_dispatch only: the website goes to production, not to a draft preview
#
# The areas, in one table (add a row to add an area):
#
#   area       gate key    tag prefix    a push ships it as   a manual run may choose
#   backend    backend     backend/      true                 true | false
#   web        web         web/          true                 true | false
#   android    android     android/      true                 true | false
#   ios        ios         ios/          testflight           none | testflight | submit
#   extension  extension   extension/    draft                none | draft | submit
#   mac        desktop     mac/          draft                none | draft | publish
#
# Output: backend/web/android are true or false (their jobs take no mode: Android's build/promote is its
# own input). ios/extension/mac carry the MODE their reusable workflow runs in, "none" when not released.
# A push only ever produces the push column: TestFlight, a Web Store draft, a draft GitHub Release. Store
# review and public releases (submit, publish) come only from a manual run, where someone picks them.
#
# guard=true when this release can reach production, so the deploy guard has to run: any pushed
# release, and a manual one unless it is only a website preview. A release with nothing to ship
# (a docs-only push) needs no guard and no deploy job at all.
#
# A push ships an area when its files changed SINCE THE LAST RELEASE OF THAT AREA, not merely since
# the previous push. Every successful release tags the commit it shipped (release-tag.sh), so a release
# that failed, was skipped (store secrets not set yet), was cancelled or was refused by the deploy
# guard is retried by the next push to main instead of being forgotten. (On 9 Dec 2026 ten PRs merged
# while Actions was blocked, every deploy died at start, and path-filtered workflows would never have
# shipped them.) An area that has no tag yet falls back to this push's own changes.
#
# Which files belong to which area is defined once, in `pr-gate.sh areas` (the same rules the PR
# gate uses). Docs, Markdown and IDE settings never release anything; a deleted file does.

set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
GATE="$HERE/pr-gate.sh"
ZERO=0000000000000000000000000000000000000000

# area:gatekey:tagprefix:pushvalue:allowed-manual-values(comma-separated)
TABLE="backend:backend:backend:true:true,false
web:web:web:true:true,false
android:android:android:true:true,false
ios:ios:ios:testflight:none,testflight,submit
extension:extension:extension:draft:none,draft,submit
mac:desktop:mac:draft:none,draft,publish"

off_value() { [ "$1" = "true,false" ] && echo false || echo none; }   # ALLOWED → the "not released" value

out() { # NAME VALUE
  echo "$1=$2"
  [ -n "${GITHUB_OUTPUT:-}" ] && echo "$1=$2" >> "$GITHUB_OUTPUT"
  return 0
}

SUMMARY=""
note() { SUMMARY="$SUMMARY| $1 | $2 | $3 |"$'\n'; }
summarize() {
  [ -n "${GITHUB_STEP_SUMMARY:-}" ] || return 0
  { echo "### Release plan"; echo; echo "| Area | Release? | Compared with |"; echo "|---|---|---|"; printf '%s' "$SUMMARY"; } >> "$GITHUB_STEP_SUMMARY"
}

case "${EVENT:-}" in
  workflow_dispatch)
    any=false
    while IFS=: read -r area _ _ _ allowed; do
      var=IN_$(tr '[:lower:]' '[:upper:]' <<<"$area")
      off=$(off_value "$allowed")
      value=${!var:-$off}
      # A dispatch input is text: only the listed values pass (a choice input enforces this in the UI,
      # the API does not).
      case ",$allowed," in
        *",$value,"*) ;;
        *) echo "::error::release-areas.sh: $var must be one of ${allowed//,/, } (got '${value//[^A-Za-z0-9_-]/?}')"; exit 2 ;;
      esac
      out "$area" "$value"
      note "$area" "$value" "chosen by hand"
      # Anything but a website preview can reach production (or a store, or a GitHub Release).
      if [ "$value" != "$off" ] && { [ "$area" != web ] || [ "${IN_PROD:-}" = true ]; }; then any=true; fi
    done <<<"$TABLE"
    out guard "$any"
    summarize
    exit 0 ;;
  push) ;;
  *) echo "::error::release-areas.sh: EVENT must be push or workflow_dispatch (got '${EVENT:-}')"; exit 2 ;;
esac

: "${SHA:?SHA is required}"
git rev-parse --verify -q "$SHA^{commit}" >/dev/null || { echo "::error::release-areas.sh: $SHA is not a commit in this checkout (fetch-depth: 0?)"; exit 2; }
head=$(git rev-parse "$SHA")

# The comparison point when an area has no release tag: this push's parent commit.
push_base=${BEFORE:-}
if [ -z "$push_base" ] || [ "$push_base" = "$ZERO" ] || ! git rev-parse --verify -q "$push_base^{commit}" >/dev/null; then
  push_base=$(git rev-parse --verify -q "$SHA^1" 2>/dev/null || git hash-object -t tree /dev/null)
fi

any=false
while IFS=: read -r area key prefix push allowed; do
  off=$(off_value "$allowed")
  # --first-parent: only tags on main's own line count. A tag planted on a develop-side commit (the
  # second parent of the promotion merge) would otherwise become the base and hide a real release.
  tag=$(git describe --first-parent --tags --abbrev=0 --match "$prefix/*" "$SHA" 2>/dev/null || true)
  if [ -n "$tag" ]; then
    base=$(git rev-parse "$tag^{commit}"); from="last release $tag"
  else
    base=$push_base; from="this push (no $prefix/* release tag yet)"
  fi
  if [ "$base" = "$head" ]; then
    changed=false; from="$from, already at ${SHA:0:7}"
  else
    changed=$(GITHUB_OUTPUT='' AREAS_DIFF_FILTER=ACDMR bash "$GATE" areas "$base" "$SHA" | sed -n "s/^$key=//p")
  fi
  if [ "${changed:-false}" = true ]; then value=$push; any=true; else value=$off; fi
  echo "release-areas: $area=$value (compared with $from)" >&2
  note "$area" "$value" "$from"
  out "$area" "$value"
done <<<"$TABLE"
out guard "$any"
summarize
