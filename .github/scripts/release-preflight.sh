#!/usr/bin/env bash
# Is an area's release set up? The first job of _ios.yml, _extension.yml and _mac.yml runs this on a
# cheap Linux runner, so a missing secret is found before any macOS minute or store call is spent.
#
# Usage: bash .github/scripts/release-preflight.sh "<Area>" secret:NAME var:NAME ...
#        Each NAME's value is read from the environment variable of the same name (the workflow maps
#        secrets.NAME / vars.NAME into env; a value is never printed).
# Env:   EVENT   push | workflow_dispatch
# Output (stdout and $GITHUB_OUTPUT): ready=true | ready=false
#
#   everything set              ready=true
#   something missing, push     ready=false and a ::warning:: that names what is missing. The area
#                               builds and uploads nothing, and creates no tag, so the next push retries
#                               it; the Release run stays green. (Before the one-time setup is done, the
#                               first pushes to main must not fail every release.)
#   something missing, manual   ::error:: "Secret X is not set" for each, exit 1: someone asked for
#                               this release, so it fails loudly.

set -uo pipefail
SETUP_DOC=docs/engineering/STORE-RELEASE-SETUP.md
area=${1:?usage: release-preflight.sh <Area> secret:NAME|var:NAME ...}; shift

out() { echo "$1"; [ -n "${GITHUB_OUTPUT:-}" ] && echo "$1" >> "$GITHUB_OUTPUT"; return 0; }

missing=()
for spec in "$@"; do
  kind=${spec%%:*} name=${spec#*:}
  [[ $name =~ ^[A-Z][A-Z0-9_]*$ ]] || { echo "::error::release-preflight.sh: bad name '$spec'"; exit 2; }
  case "$kind" in
    secret) label="Secret $name" ;;
    var) label="Variable $name" ;;
    *) echo "::error::release-preflight.sh: '$spec' must start with secret: or var:"; exit 2 ;;
  esac
  [ -n "${!name:-}" ] || missing+=("$label")
done

if [ "${#missing[@]}" = 0 ]; then out ready=true; exit 0; fi

case "${EVENT:-}" in
  push)
    list=$(printf '%s, ' "${missing[@]}"); list=${list%, }
    echo "::warning title=$area release skipped::Not set up yet: $list. Do the one-time setup in $SETUP_DOC. Nothing was built, uploaded or tagged, so the next push to main tries again."
    if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
      {
        echo "### ⏭️ $area release skipped: not set up yet"
        for m in "${missing[@]}"; do echo "- $m is not set"; done
        echo "- One-time setup: \`$SETUP_DOC\`. Nothing was built, uploaded or tagged; the next push to \`main\` retries."
      } >> "$GITHUB_STEP_SUMMARY"
    fi
    out ready=false
    exit 0 ;;
  *)
    for m in "${missing[@]}"; do echo "::error::$m is not set (one-time setup: $SETUP_DOC)"; done
    out ready=false
    exit 1 ;;
esac
