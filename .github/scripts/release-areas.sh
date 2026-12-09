#!/usr/bin/env bash
# Which deployable areas does a release have to ship? Used by .github/workflows/release.yml.
#
# Usage: bash .github/scripts/release-areas.sh      (prints backend=… web=… android=… guard=…; also
#                                                    writes them to $GITHUB_OUTPUT when that is set)
# Env:   EVENT    push | workflow_dispatch
#        SHA      the commit being released (the tip of main)
#        BEFORE   push only: where main pointed before this push (github.event.before)
#        IN_BACKEND IN_WEB IN_ANDROID IN_PROD   workflow_dispatch only: "true" when the box was ticked
#                 (IN_PROD: the website goes to production, not to a draft preview)
#
# guard=true when this release can reach production, so the deploy guard has to run: any pushed
# release, and a manual one unless it is only a website preview. A release with nothing to ship
# (a docs-only push) needs no guard and no deploy job at all.
#
# A manual run ships exactly the ticked areas, changed or not.
#
# A push ships an area when its files changed SINCE THE LAST RELEASE OF THAT AREA, not merely since
# the previous push. Every successful release tags the commit it shipped (backend/<sha>,
# web/<date>-<sha>, android/v<name>), so a release that failed, was cancelled or was refused by the
# deploy guard is retried by the next push to main instead of being forgotten. (On 9 Dec 2026 ten PRs
# merged while Actions was blocked, every deploy died at start, and path-filtered workflows would
# never have shipped them.) An area that has no tag yet falls back to this push's own changes.
#
# Which files belong to which area is defined once, in `pr-gate.sh areas` (the same rules the PR
# gate uses). Docs and Markdown never release anything; a deleted file does.

set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
GATE="$HERE/pr-gate.sh"
AREAS="backend web android"
ZERO=0000000000000000000000000000000000000000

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
    for area in $AREAS; do
      var=IN_$(tr '[:lower:]' '[:upper:]' <<<"$area")
      [ "${!var:-false}" = true ] && value=true || value=false
      out "$area" "$value"
      note "$area" "$value" "ticked by hand"
    done
    # Anything but a website preview can reach production.
    if [ "${IN_BACKEND:-}" = true ] || [ "${IN_ANDROID:-}" = true ] || { [ "${IN_WEB:-}" = true ] && [ "${IN_PROD:-}" = true ]; }; then out guard true; else out guard false; fi
    summarize
    exit 0 ;;
  push) ;;
  *) echo "::error::release-areas.sh: EVENT must be push or workflow_dispatch (got '${EVENT:-}')"; exit 2 ;;
esac

: "${SHA:?SHA is required}"
git rev-parse --verify -q "$SHA^{commit}" >/dev/null || { echo "::error::release-areas.sh: $SHA is not a commit in this checkout (fetch-depth: 0?)"; exit 2; }

# The comparison point when an area has no release tag: this push's parent commit.
push_base=${BEFORE:-}
if [ -z "$push_base" ] || [ "$push_base" = "$ZERO" ] || ! git rev-parse --verify -q "$push_base^{commit}" >/dev/null; then
  push_base=$(git rev-parse --verify -q "$SHA^1" 2>/dev/null || git hash-object -t tree /dev/null)
fi

any=false
for area in $AREAS; do
  # --first-parent: only tags on main's own line count. A tag planted on a develop-side commit (the
  # second parent of the promotion merge) would otherwise become the base and hide a real release.
  tag=$(git describe --first-parent --tags --abbrev=0 --match "$area/*" "$SHA" 2>/dev/null || true)
  if [ -n "$tag" ]; then
    base=$(git rev-parse "$tag^{commit}"); from="last release $tag"
  else
    base=$push_base; from="this push (no $area/* release tag yet)"
  fi
  if [ "$base" = "$(git rev-parse "$SHA")" ]; then
    value=false; from="$from, already at ${SHA:0:7}"
  else
    value=$(GITHUB_OUTPUT='' AREAS_SKIP_DOCS=1 AREAS_DIFF_FILTER=ACDMR bash "$GATE" areas "$base" "$SHA" | sed -n "s/^$area=//p")
    value=${value:-false}
  fi
  echo "release-areas: $area=$value (compared with $from)" >&2
  note "$area" "$value" "$from"
  [ "$value" = true ] && any=true
  out "$area" "$value"
done
out guard "$any"
summarize
