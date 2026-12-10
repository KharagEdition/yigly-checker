#!/usr/bin/env bash
# Attaches a store build to its GitHub Release:
#   extension/v1.<n>.0   the Chrome Web Store zip (for Edge Add-ons, or loading it unpacked)
#   mac/v1.<n>.0         the signed, notarized DMG and its .sha256 file
# Only release.yml's `github-extension` and `github-mac` jobs run this, right after release-tag.sh created
# the tag (a draft release does not create its tag), with `contents: write` and no store secret: the
# build jobs hand the files over as workflow artifacts.
#
# Usage: bash .github/scripts/release-assets.sh <extension|mac> <version> <draft|publish> FILE...
# Env:   GH_TOKEN, REPO (owner/name), SHA (the released commit)
#
# draft    a push, or a manual extension draft / Mac draft: a DRAFT release, visible to maintainers only
# publish  a manual extension submit / Mac publish: a published release (the Mac one becomes "Latest")
# The tag must point at SHA: if another run already took this version for another commit (two releases
# numbered the same before either was tagged), this fails instead of attaching files to the wrong commit.
# A re-run uploads the files again (--clobber) instead of failing; publish turns an earlier draft public.

set -euo pipefail
: "${GH_TOKEN:?GH_TOKEN is required}" "${REPO:?REPO is required}" "${SHA:?SHA is required}"
area=${1:-} version=${2:-} mode=${3:-}
shift 3 || { echo "::error::usage: release-assets.sh <extension|mac> <version> <draft|publish> FILE..."; exit 2; }

case "$area" in extension|mac) ;; *) echo "::error::release-assets.sh: unknown area '${area//[^a-z]/?}'"; exit 2 ;; esac
case "$mode" in draft|publish) ;; *) echo "::error::release-assets.sh: mode must be draft or publish"; exit 2 ;; esac
[[ $version =~ ^1\.[0-9]{1,6}\.0$ ]] || { echo "::error::release-assets.sh: version must be 1.<n>.0 (got '${version//[^0-9A-Za-z.]/?}')"; exit 2; }
[ "$#" -gt 0 ] || { echo "::error::release-assets.sh: no files to attach"; exit 2; }
for f in "$@"; do [ -s "$f" ] || { echo "::error::release-assets.sh: $f is missing or empty"; exit 2; }; done

tag="$area/v$version"
at=$(gh api "repos/$REPO/git/ref/tags/$tag" --jq .object.sha 2>/dev/null || true)
if [ -z "$at" ]; then
  echo "::error title=GitHub Release::Tag $tag does not exist, so its release cannot be made (the tag job warns why). Run Release again by hand for this area."
  exit 1
fi
if [ "$at" != "$SHA" ]; then
  echo "::error title=GitHub Release::Tag $tag belongs to commit ${at:0:7}, not ${SHA:0:7}: another release took this version first. Nothing was attached; run Release again by hand for $area (it numbers past the taken version)."
  exit 1
fi

sha256() { if command -v sha256sum >/dev/null; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi; }
notes=$(mktemp); trap 'rm -f "$notes"' EXIT
{
  if [ "$area" = mac ]; then
    echo "Yigly for Mac $version: one universal app (Apple silicon and Intel), signed with a Developer ID and notarized by Apple."
    echo
    echo "| File | SHA-256 |"
    echo "|---|---|"
    for f in "$@"; do case "$f" in *.dmg) echo "| \`$(basename "$f")\` | \`$(sha256 "$f")\` |" ;; esac; done
    echo
    echo "Install: open the DMG and drag Yigly to Applications, then open it from Applications."
  else
    if [ "$mode" = publish ]; then state="submitted to the Chrome Web Store for review (published there once Google approves it)"
    else state="uploaded to the Chrome Web Store as a draft (not submitted for review)"; fi
    echo "Yigly Checker browser extension $version: the package that was $state."
    echo
    for f in "$@"; do echo "- \`$(basename "$f")\`, SHA-256 \`$(sha256 "$f")\`"; done
    echo
    echo "For Edge Add-ons, upload this zip. To try it without a store: unzip it, open chrome://extensions (or edge://extensions), turn on Developer mode, Load unpacked."
  fi
  echo
  echo "Built by the Release workflow from commit $SHA."
} > "$notes"

if [ "$area" = mac ] && [ "$mode" = publish ]; then latest=--latest; else latest=--latest=false; fi
title="$([ "$area" = mac ] && echo "Yigly for Mac" || echo "Yigly Checker extension") $version"

if gh release view "$tag" -R "$REPO" --json tagName >/dev/null 2>&1; then
  gh release upload "$tag" "$@" -R "$REPO" --clobber
  if [ "$mode" = publish ]; then gh release edit "$tag" -R "$REPO" --draft=false "$latest" --notes-file "$notes"; fi
  echo "Updated release $tag"
else
  args=(release create "$tag" "$@" -R "$REPO" --verify-tag --title "$title" --notes-file "$notes" "$latest")
  [ "$mode" = draft ] && args+=(--draft)
  gh "${args[@]}"
  echo "Created $([ "$mode" = draft ] && echo "draft ")release $tag"
fi
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  { echo "### 📦 GitHub Release $tag ($([ "$mode" = draft ] && echo draft || echo published))"; cat "$notes"; } >> "$GITHUB_STEP_SUMMARY"
fi
